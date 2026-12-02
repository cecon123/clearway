// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ITUSD8} from "./interfaces/ITUSD8.sol";
import {ClearwayPayeeRegistry} from "./ClearwayPayeeRegistry.sol";

/// @title ClearwayVault
/// @notice Non-custodial tUSD8 treasury with cryptographically scoped agent
/// session keys, per-tx caps, rolling epoch budgets, on-chain Confirmation of
/// Payee enforcement, EIP-3009 gasless deposits, EIP-712 gasless agent payments,
/// invoice idempotency receipts, and an instant global emergency kill switch.
///
/// Compiled for Shanghai EVM (QDay Aevum testnet, chainId 44005).
contract ClearwayVault {
    // --- Types ---

    struct SessionPolicy {
        uint256 id;
        address signer;
        string label;
        uint256 maxPerTx;
        uint256 epochBudget;
        uint64 epochDuration;
        uint64 epochStart;
        uint256 epochSpent;
        uint64 expiresAt;
        bool requireVerifiedPayee;
        bool strictAllowlist;
        bool active;
        uint256 totalSpent;
        uint32 txCount;
    }

    struct PaymentReceipt {
        uint256 id;
        uint256 sessionId;
        address signer;
        address payee;
        uint256 amount;
        string invoiceRef;
        string memo;
        uint64 timestamp;
    }

    struct VaultOverview {
        address owner;
        address token;
        address payeeRegistry;
        bool paused;
        uint256 balance;
        uint256 totalDeposited;
        uint256 totalPaidOut;
        uint256 activeSessionCount;
        uint256 totalSessionCount;
        uint256 receiptCount;
    }

    struct AgentPaymentIntent {
        uint256 sessionId;
        address payee;
        uint256 amount;
        string invoiceRef;
        string memo;
        uint256 nonce;
        uint64 deadline;
    }

    // --- Custom Errors (clear on-chain diagnostics for guardrails & attack demos) ---

    error Unauthorized();
    error VaultPaused();
    error ZeroAddress();
    error InvalidAmount();
    error InvalidPolicy();
    error SessionNotFound(uint256 sessionId);
    error SessionNotActive(uint256 sessionId);
    error SessionExpired(uint256 sessionId, uint64 expiresAt);
    error ExceedsPerTxLimit(uint256 requested, uint256 maxPerTx);
    error ExceedsEpochBudget(uint256 projectedSpent, uint256 epochBudget);
    error PayeeNotVerified(address payee);
    error PayeeNotAllowlisted(uint256 sessionId, address payee);
    error InsufficientVaultBalance(uint256 requested, uint256 available);
    error DuplicateInvoiceRef(string invoiceRef);
    error SignatureExpired(uint64 deadline);
    error InvalidSignature();
    error InvalidNonce(uint256 expected, uint256 provided);
    error TransferFailed();
    error ReentrancyDetected();

    // --- Events ---

    event Deposited(address indexed from, uint256 amount, bool gaslessEip3009);
    event OwnerWithdrawn(address indexed to, uint256 amount);
    event GlobalPauseUpdated(bool paused, address indexed updatedBy);
    event SessionCreated(
        uint256 indexed sessionId,
        address indexed signer,
        string label,
        uint256 maxPerTx,
        uint256 epochBudget,
        uint64 epochDuration,
        uint64 expiresAt
    );
    event SessionRevoked(uint256 indexed sessionId, address indexed signer);
    event AgentPaymentExecuted(
        uint256 indexed receiptId,
        uint256 indexed sessionId,
        address indexed payee,
        uint256 amount,
        string invoiceRef,
        bool relayedGasless
    );

    // --- EIP-712 Constants ---

    bytes32 private constant EIP712_DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant AGENT_PAYMENT_TYPEHASH = keccak256(
        "AgentPayment(uint256 sessionId,address payee,uint256 amount,bytes32 invoiceRefHash,bytes32 memoHash,uint256 nonce,uint64 deadline)"
    );
    // secp256k1n / 2 for EIP-2 low-s signature malleability guard
    uint256 private constant SECP256K1_HALF_N =
        0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    // --- State ---

    ITUSD8 public immutable token;
    ClearwayPayeeRegistry public immutable payeeRegistry;
    bytes32 public immutable domainSeparator;

    address public owner;
    bool public paused;
    uint256 public totalDeposited;
    uint256 public totalPaidOut;

    uint256 private _locked = 1;
    uint256 private _nextSessionId = 1;

    mapping(uint256 => SessionPolicy) private _sessions;
    mapping(uint256 => mapping(address => bool)) public sessionAllowedPayee;
    mapping(uint256 => address[]) private _sessionAllowlistArray;
    mapping(uint256 => uint256) public sessionNonces;

    PaymentReceipt[] private _receipts;
    mapping(bytes32 => uint256) private _receiptIdByInvoice; // 1-indexed receipt ID (0 = unpaid)

    // --- Modifiers ---

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier nonReentrant() {
        if (_locked != 1) revert ReentrancyDetected();
        _locked = 2;
        _;
        _locked = 1;
    }

    // --- Constructor ---

    constructor(address tokenAddress, address registryAddress) {
        if (tokenAddress == address(0) || registryAddress == address(0)) revert ZeroAddress();
        owner = msg.sender;
        token = ITUSD8(tokenAddress);
        payeeRegistry = ClearwayPayeeRegistry(registryAddress);
        domainSeparator = keccak256(
            abi.encode(
                EIP712_DOMAIN_TYPEHASH,
                keccak256(bytes("ClearwayVault")),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );
    }

    // --- Treasury Funding & Owner Controls ---

    /// @notice Deposits tUSD8 into the vault via standard ERC-20 transferFrom.
    function deposit(uint256 amount) external nonReentrant {
        if (amount == 0) revert InvalidAmount();
        if (!token.transferFrom(msg.sender, address(this), amount)) revert TransferFailed();
        totalDeposited += amount;
        emit Deposited(msg.sender, amount, false);
    }

    /// @notice Deposits tUSD8 gaslessly using EIP-3009 receiveWithAuthorization.
    /// Any relayer can submit the signed authorization on behalf of `from`.
    function depositWithAuthorization(
        address from,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        if (from == address(0)) revert ZeroAddress();
        if (value == 0) revert InvalidAmount();
        token.receiveWithAuthorization(from, address(this), value, validAfter, validBefore, nonce, v, r, s);
        totalDeposited += value;
        emit Deposited(from, value, true);
    }

    /// @notice Owner withdrawal remains available even when the global pause kill-switch is active.
    function withdrawOwner(address to, uint256 amount) external onlyOwner nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert InvalidAmount();
        uint256 bal = token.balanceOf(address(this));
        if (amount > bal) revert InsufficientVaultBalance(amount, bal);
        if (!token.transfer(to, amount)) revert TransferFailed();
        emit OwnerWithdrawn(to, amount);
    }

    /// @notice Global emergency kill switch blocking all agent payments immediately.
    function setGlobalPause(bool nextPaused) external onlyOwner {
        paused = nextPaused;
        emit GlobalPauseUpdated(nextPaused, msg.sender);
    }

    // --- Scoped Session Key Management ---

    /// @notice Issues a least-privilege session policy bound to `signer`.
    function createSession(
        address signer,
        string calldata label,
        uint256 maxPerTx,
        uint256 epochBudget,
        uint64 epochDuration,
        uint64 expiresAt,
        bool requireVerifiedPayee,
        address[] calldata allowedPayees
    ) external onlyOwner returns (uint256 sessionId) {
        if (signer == address(0)) revert ZeroAddress();
        if (
            bytes(label).length == 0 ||
            maxPerTx == 0 ||
            epochBudget < maxPerTx ||
            epochDuration < 60 ||
            expiresAt <= block.timestamp
        ) {
            revert InvalidPolicy();
        }

        sessionId = _nextSessionId++;
        bool strict = allowedPayees.length > 0;

        _sessions[sessionId] = SessionPolicy({
            id: sessionId,
            signer: signer,
            label: label,
            maxPerTx: maxPerTx,
            epochBudget: epochBudget,
            epochDuration: epochDuration,
            epochStart: uint64(block.timestamp),
            epochSpent: 0,
            expiresAt: expiresAt,
            requireVerifiedPayee: requireVerifiedPayee,
            strictAllowlist: strict,
            active: true,
            totalSpent: 0,
            txCount: 0
        });

        for (uint256 i = 0; i < allowedPayees.length; i++) {
            address p = allowedPayees[i];
            if (p == address(0)) revert ZeroAddress();
            if (!sessionAllowedPayee[sessionId][p]) {
                sessionAllowedPayee[sessionId][p] = true;
                _sessionAllowlistArray[sessionId].push(p);
            }
        }

        emit SessionCreated(sessionId, signer, label, maxPerTx, epochBudget, epochDuration, expiresAt);
    }

    /// @notice Instantly revokes an agent session key.
    function revokeSession(uint256 sessionId) external onlyOwner {
        SessionPolicy storage s = _sessions[sessionId];
        if (s.id == 0) revert SessionNotFound(sessionId);
        if (!s.active) revert SessionNotActive(sessionId);
        s.active = false;
        emit SessionRevoked(sessionId, s.signer);
    }

    // --- Agent Payment Execution (Direct & EIP-712 Gasless Relayed) ---

    /// @notice Executes a policy-bounded tUSD8 payment directly from the scoped session signer (or owner).
    function executeAgentPayment(
        uint256 sessionId,
        address payee,
        uint256 amount,
        string calldata invoiceRef,
        string calldata memo
    ) external nonReentrant returns (uint256 receiptId) {
        SessionPolicy storage s = _sessions[sessionId];
        if (s.id == 0) revert SessionNotFound(sessionId);
        if (msg.sender != s.signer && msg.sender != owner) revert Unauthorized();
        return _executePayment(s, payee, amount, invoiceRef, memo, false);
    }

    /// @notice Gasless agent payment: session signer signs an EIP-712 AgentPayment intent
    /// off-chain, and any relayer submits it on-chain.
    function executeAgentPaymentWithSig(
        AgentPaymentIntent calldata intent,
        bytes calldata signature
    ) external nonReentrant returns (uint256 receiptId) {
        if (block.timestamp > intent.deadline) revert SignatureExpired(intent.deadline);
        SessionPolicy storage s = _sessions[intent.sessionId];
        if (s.id == 0) revert SessionNotFound(intent.sessionId);

        uint256 expectedNonce = sessionNonces[intent.sessionId];
        if (intent.nonce != expectedNonce) revert InvalidNonce(expectedNonce, intent.nonce);

        bytes32 digest = _hashAgentPayment(intent);
        address recovered = _recoverSigner(digest, signature);
        if (recovered == address(0) || recovered != s.signer) revert InvalidSignature();

        sessionNonces[intent.sessionId] = expectedNonce + 1;
        return _executePayment(s, intent.payee, intent.amount, intent.invoiceRef, intent.memo, true);
    }

    function _executePayment(
        SessionPolicy storage s,
        address payee,
        uint256 amount,
        string calldata invoiceRef,
        string calldata memo,
        bool relayedGasless
    ) internal returns (uint256 receiptId) {
        if (paused) revert VaultPaused();
        if (!s.active) revert SessionNotActive(s.id);
        if (block.timestamp > s.expiresAt) revert SessionExpired(s.id, s.expiresAt);
        if (payee == address(0)) revert ZeroAddress();
        if (amount == 0) revert InvalidAmount();
        if (amount > s.maxPerTx) revert ExceedsPerTxLimit(amount, s.maxPerTx);

        // Enforce Confirmation of Payee & session allowlist
        if (s.requireVerifiedPayee && !payeeRegistry.isVerifiedWallet(payee)) {
            revert PayeeNotVerified(payee);
        }
        if (s.strictAllowlist && !sessionAllowedPayee[s.id][payee]) {
            revert PayeeNotAllowlisted(s.id, payee);
        }

        // Invoice idempotency guard (if invoiceRef provided, cannot be paid twice)
        bytes32 invHash = bytes(invoiceRef).length > 0 ? keccak256(bytes(invoiceRef)) : bytes32(0);
        if (invHash != bytes32(0) && _receiptIdByInvoice[invHash] != 0) {
            revert DuplicateInvoiceRef(invoiceRef);
        }

        // Rolling epoch budget check & automatic reset
        if (block.timestamp >= uint256(s.epochStart) + uint256(s.epochDuration)) {
            s.epochStart = uint64(block.timestamp);
            s.epochSpent = 0;
        }
        uint256 nextEpochSpent = s.epochSpent + amount;
        if (nextEpochSpent > s.epochBudget) {
            revert ExceedsEpochBudget(nextEpochSpent, s.epochBudget);
        }

        uint256 bal = token.balanceOf(address(this));
        if (amount > bal) revert InsufficientVaultBalance(amount, bal);

        // Effects before external transfer (CEI)
        s.epochSpent = nextEpochSpent;
        s.totalSpent += amount;
        s.txCount += 1;
        totalPaidOut += amount;

        receiptId = _receipts.length + 1;
        _receipts.push(
            PaymentReceipt({
                id: receiptId,
                sessionId: s.id,
                signer: s.signer,
                payee: payee,
                amount: amount,
                invoiceRef: invoiceRef,
                memo: memo,
                timestamp: uint64(block.timestamp)
            })
        );
        if (invHash != bytes32(0)) {
            _receiptIdByInvoice[invHash] = receiptId;
        }

        // Interaction
        if (!token.transfer(payee, amount)) revert TransferFailed();

        emit AgentPaymentExecuted(receiptId, s.id, payee, amount, invoiceRef, relayedGasless);
    }

    // --- EIP-712 Helpers ---

    function hashAgentPayment(AgentPaymentIntent calldata intent) external view returns (bytes32) {
        return _hashAgentPayment(intent);
    }

    function _hashAgentPayment(AgentPaymentIntent calldata intent) internal view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                AGENT_PAYMENT_TYPEHASH,
                intent.sessionId,
                intent.payee,
                intent.amount,
                keccak256(bytes(intent.invoiceRef)),
                keccak256(bytes(intent.memo)),
                intent.nonce,
                intent.deadline
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    function _recoverSigner(bytes32 digest, bytes calldata sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > SECP256K1_HALF_N) return address(0);
        return ecrecover(digest, v, r, s);
    }

    // --- Direct View Getters (Zero eth_getLogs dependency) ---

    function getVaultOverview() external view returns (VaultOverview memory ov) {
        uint256 total = _nextSessionId - 1;
        uint256 activeCount = 0;
        for (uint256 i = 1; i <= total; i++) {
            SessionPolicy storage s = _sessions[i];
            if (s.active && block.timestamp <= s.expiresAt) {
                activeCount++;
            }
        }
        return VaultOverview({
            owner: owner,
            token: address(token),
            payeeRegistry: address(payeeRegistry),
            paused: paused,
            balance: token.balanceOf(address(this)),
            totalDeposited: totalDeposited,
            totalPaidOut: totalPaidOut,
            activeSessionCount: activeCount,
            totalSessionCount: total,
            receiptCount: _receipts.length
        });
    }

    function getSession(uint256 sessionId) external view returns (SessionPolicy memory s, address[] memory allowlist) {
        s = _sessions[sessionId];
        allowlist = _sessionAllowlistArray[sessionId];
    }

    function getSessions() external view returns (SessionPolicy[] memory list) {
        uint256 total = _nextSessionId - 1;
        list = new SessionPolicy[](total);
        for (uint256 i = 0; i < total; i++) {
            list[i] = _sessions[i + 1];
        }
    }

    /// @notice Returns newest receipts first (up to `limit`).
    function getReceipts(uint256 offset, uint256 limit) external view returns (PaymentReceipt[] memory list) {
        uint256 n = _receipts.length;
        if (offset >= n || limit == 0) return new PaymentReceipt[](0);
        uint256 avail = n - offset;
        uint256 count = avail < limit ? avail : limit;
        list = new PaymentReceipt[](count);
        for (uint256 i = 0; i < count; i++) {
            list[i] = _receipts[n - 1 - offset - i];
        }
    }

    /// @notice Verifiable invoice lookup (Aevum Invoice Payments pattern).
    function paymentOf(string calldata invoiceRef) external view returns (bool paid, PaymentReceipt memory receipt) {
        uint256 rid = _receiptIdByInvoice[keccak256(bytes(invoiceRef))];
        if (rid == 0) return (false, receipt);
        return (true, _receipts[rid - 1]);
    }
}
