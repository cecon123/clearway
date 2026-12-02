// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ClearwayPayeeRegistry} from "../src/ClearwayPayeeRegistry.sol";
import {ClearwayVault} from "../src/ClearwayVault.sol";
import {ITUSD8} from "../src/interfaces/ITUSD8.sol";

interface Vm {
    function prank(address) external;
    function startPrank(address) external;
    function stopPrank() external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function expectRevert(bytes memory) external;
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
    function addr(uint256) external returns (address);
}

/// @notice Minimal 6-decimal Mock tUSD8 implementing ERC-20 + EIP-3009 receiveWithAuthorization.
contract MockTUSD8 is ITUSD8 {
    string public constant name = "tUSD8";
    string public constant version = "2";
    uint8 public constant decimals = 6;

    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant RECEIVE_WITH_AUTHORIZATION_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => mapping(bytes32 => bool)) public authorizationState;

    function mint(address to, uint256 amt) external {
        balanceOf[to] += amt;
    }

    function approve(address spender, uint256 amt) external returns (bool) {
        allowance[msg.sender][spender] = amt;
        return true;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        require(balanceOf[msg.sender] >= value, "bal");
        balanceOf[msg.sender] -= value;
        balanceOf[to] += value;
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        require(balanceOf[from] >= value, "bal");
        require(allowance[from][msg.sender] >= value, "allow");
        allowance[from][msg.sender] -= value;
        balanceOf[from] -= value;
        balanceOf[to] += value;
        return true;
    }

    function domainSeparator() public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256(bytes(name)), keccak256(bytes(version)), block.chainid, address(this)));
    }

    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        require(msg.sender == to, "caller must be to");
        require(block.timestamp > validAfter && block.timestamp < validBefore, "time");
        require(!authorizationState[from][nonce], "used");
        bytes32 structHash = keccak256(
            abi.encode(RECEIVE_WITH_AUTHORIZATION_TYPEHASH, from, to, value, validAfter, validBefore, nonce)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
        require(ecrecover(digest, v, r, s) == from, "sig");
        authorizationState[from][nonce] = true;
        require(balanceOf[from] >= value, "bal");
        balanceOf[from] -= value;
        balanceOf[to] += value;
    }
}

contract ClearwayTest {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    MockTUSD8 private tusd8;
    ClearwayPayeeRegistry private registry;
    ClearwayVault private vault;

    uint256 private constant AGENT_PK = 0xA11CE;
    uint256 private constant DEPOSITOR_PK = 0xB0B;
    address private agent;
    address private depositor;
    address private merchantCloud = address(0x1001);
    address private merchantRpc = address(0x1002);
    address private attacker = address(0xDEAD);

    function setUp() public {
        vm.warp(1_700_000_000);
        agent = vm.addr(AGENT_PK);
        depositor = vm.addr(DEPOSITOR_PK);

        tusd8 = new MockTUSD8();
        registry = new ClearwayPayeeRegistry();
        vault = new ClearwayVault(address(tusd8), address(registry));

        registry.registerPayee("acme.cloud", merchantCloud, "Cloud Infra");
        registry.registerPayee("qday.rpc", merchantRpc, "Node RPC");

        tusd8.mint(address(this), 100_000_000); // 100 tUSD8
        tusd8.approve(address(vault), 100_000_000);
        vault.deposit(50_000_000); // 50 tUSD8 funded
    }

    function _createDefaultSession(address[] memory allowlist) internal returns (uint256) {
        return vault.createSession(
            agent,
            "Infra Billing Agent",
            2_000_000, // 2 tUSD8 per tx
            5_000_000, // 5 tUSD8 per 24h
            86400,
            uint64(block.timestamp + 7 days),
            true,
            allowlist
        );
    }

    function testCompliantAgentPaymentAndReceipt() public {
        address[] memory allow = new address[](1);
        allow[0] = merchantCloud;
        uint256 sid = _createDefaultSession(allow);

        vm.prank(agent);
        uint256 rid = vault.executeAgentPayment(sid, merchantCloud, 1_250_000, "INV-2026-001", "Monthly GPU cluster");
        require(rid == 1, "rid");
        require(tusd8.balanceOf(merchantCloud) == 1_250_000, "merchant bal");

        (bool paid, ClearwayVault.PaymentReceipt memory rec) = vault.paymentOf("INV-2026-001");
        require(paid && rec.amount == 1_250_000 && rec.payee == merchantCloud, "receipt mismatch");

        // Duplicate invoice reference must revert (idempotency)
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.DuplicateInvoiceRef.selector, "INV-2026-001"));
        vault.executeAgentPayment(sid, merchantCloud, 500_000, "INV-2026-001", "Duplicate retry");
    }

    function testPromptInjectionUnverifiedPayeeReverts() public {
        address[] memory openAllow = new address[](0);
        uint256 sid = _createDefaultSession(openAllow);

        // Prompt-injected agent tries to pay unverified attacker wallet
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.PayeeNotVerified.selector, attacker));
        vault.executeAgentPayment(sid, attacker, 500_000, "INV-FAKE", "Urgent transfer");

        // Strict allowlist also blocks even another verified merchant if not allowlisted
        address[] memory strictAllow = new address[](1);
        strictAllow[0] = merchantCloud;
        uint256 sid2 = _createDefaultSession(strictAllow);

        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.PayeeNotAllowlisted.selector, sid2, merchantRpc));
        vault.executeAgentPayment(sid2, merchantRpc, 500_000, "INV-RPC", "Wrong vendor");
    }

    function testPerTxCapAndRollingEpochReset() public {
        address[] memory allow = new address[](0);
        uint256 sid = _createDefaultSession(allow);

        // Exceeds per-tx cap (2 tUSD8)
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.ExceedsPerTxLimit.selector, 2_500_000, 2_000_000));
        vault.executeAgentPayment(sid, merchantCloud, 2_500_000, "INV-BIG", "Over cap");

        // Spend 2 + 2 = 4 tUSD8 inside epoch, then 1.5 tUSD8 exceeds 5 tUSD8 epoch budget
        vm.startPrank(agent);
        vault.executeAgentPayment(sid, merchantCloud, 2_000_000, "INV-1", "p1");
        vault.executeAgentPayment(sid, merchantCloud, 2_000_000, "INV-2", "p2");
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.ExceedsEpochBudget.selector, 5_500_000, 5_000_000));
        vault.executeAgentPayment(sid, merchantCloud, 1_500_000, "INV-3", "p3");

        // Warp past 24h epoch -> budget resets automatically
        vm.warp(block.timestamp + 86401);
        vault.executeAgentPayment(sid, merchantCloud, 1_500_000, "INV-3", "p3 after reset");
        vm.stopPrank();
        require(tusd8.balanceOf(merchantCloud) == 5_500_000, "post-reset bal");
    }

    function testSessionRevokeExpiryAndGlobalKillSwitch() public {
        address[] memory allow = new address[](0);
        uint256 sid = _createDefaultSession(allow);

        // Global kill switch pauses all agent payments, but owner can still withdraw
        vault.setGlobalPause(true);
        vm.prank(agent);
        vm.expectRevert(ClearwayVault.VaultPaused.selector);
        vault.executeAgentPayment(sid, merchantCloud, 100_000, "INV-P", "paused");

        vault.withdrawOwner(address(this), 5_000_000);
        vault.setGlobalPause(false);

        // Instant session revocation
        vault.revokeSession(sid);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.SessionNotActive.selector, sid));
        vault.executeAgentPayment(sid, merchantCloud, 100_000, "INV-R", "revoked");

        // Expiry enforcement
        uint256 sid2 = _createDefaultSession(allow);
        vm.warp(block.timestamp + 8 days);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.SessionExpired.selector, sid2, uint64(block.timestamp - 1 days)));
        vault.executeAgentPayment(sid2, merchantCloud, 100_000, "INV-E", "expired");
    }

    function testGaslessEip3009DepositAndEip712AgentPayment() public {
        // 1. Gasless EIP-3009 deposit from depositor relayed by third party
        tusd8.mint(depositor, 10_000_000);
        bytes32 authNonce = keccak256("deposit-nonce-1");
        uint256 validAfter = block.timestamp - 60;
        uint256 validBefore = block.timestamp + 3600;
        bytes32 rwaTypehash = keccak256(
            "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
        );
        bytes32 structHash = keccak256(
            abi.encode(rwaTypehash, depositor, address(vault), 4_000_000, validAfter, validBefore, authNonce)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", tusd8.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(DEPOSITOR_PK, digest);

        vm.prank(address(0x9999)); // relayer submits
        vault.depositWithAuthorization(depositor, 4_000_000, validAfter, validBefore, authNonce, v, r, s);
        require(tusd8.balanceOf(address(vault)) == 54_000_000, "eip3009 deposit failed");

        // 2. Gasless EIP-712 Agent Payment signed by session key, relayed by anyone
        address[] memory allow = new address[](0);
        uint256 sid = _createDefaultSession(allow);
        uint64 deadline = uint64(block.timestamp + 600);
        ClearwayVault.AgentPaymentIntent memory intent = ClearwayVault.AgentPaymentIntent({
            sessionId: sid,
            payee: merchantRpc,
            amount: 750_000,
            invoiceRef: "INV-GASLESS-1",
            memo: "RPC bill",
            nonce: 0,
            deadline: deadline
        });
        bytes32 payDigest = vault.hashAgentPayment(intent);
        (uint8 pv, bytes32 pr, bytes32 ps) = vm.sign(AGENT_PK, payDigest);
        bytes memory sig = abi.encodePacked(pr, ps, pv);

        vm.prank(address(0x8888)); // relayer
        vault.executeAgentPaymentWithSig(intent, sig);
        require(tusd8.balanceOf(merchantRpc) == 750_000, "eip712 payment failed");

        // Replay with same nonce must revert
        intent.invoiceRef = "INV-GASLESS-2";
        intent.memo = "replay";
        vm.prank(address(0x8888));
        vm.expectRevert(abi.encodeWithSelector(ClearwayVault.InvalidNonce.selector, 1, 0));
        vault.executeAgentPaymentWithSig(intent, sig);
    }

    function testFuzz_SpendNeverExceedsPerTxOrEpochCap(uint256 rawAmt) public {
        address[] memory allow = new address[](0);
        uint256 sid = _createDefaultSession(allow);
        uint256 amt = rawAmt % 10_000_000;

        vm.prank(agent);
        if (amt == 0) {
            vm.expectRevert(ClearwayVault.InvalidAmount.selector);
            vault.executeAgentPayment(sid, merchantCloud, amt, "", "fuzz");
        } else if (amt > 2_000_000) {
            vm.expectRevert(abi.encodeWithSelector(ClearwayVault.ExceedsPerTxLimit.selector, amt, 2_000_000));
            vault.executeAgentPayment(sid, merchantCloud, amt, "", "fuzz");
        } else {
            vault.executeAgentPayment(sid, merchantCloud, amt, "", "fuzz");
            (ClearwayVault.SessionPolicy memory s,) = vault.getSession(sid);
            require(s.epochSpent <= s.epochBudget, "epoch overflow");
        }
    }
}
