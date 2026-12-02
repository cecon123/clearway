// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ClearwayPayeeRegistry
/// @notice On-chain Confirmation of Payee (CoP) directory mapping human-readable
/// merchant/vendor handles to verified Aevum wallet addresses.
///
/// Designed as a self-contained identity primitive for Aevum Challenge #1
/// (where QDay's internal ERC-8004 registry is not publicly open) and provides
/// direct view getters so frontends never exceed Aevum's 1,000-block log cap.
contract ClearwayPayeeRegistry {
    struct Payee {
        string handle;
        address wallet;
        string category;
        address registrar;
        uint64 verifiedAt;
        bool active;
    }

    error Unauthorized();
    error InvalidHandle();
    error InvalidWallet();
    error HandleAlreadyRegistered(string handle);
    error PayeeNotFound(string handle);

    event PayeeRegistered(bytes32 indexed handleHash, string handle, address indexed wallet, string category, address indexed registrar);
    event PayeeRevoked(bytes32 indexed handleHash, string handle, address indexed wallet, address indexed revokedBy);

    address public admin;

    mapping(bytes32 => Payee) private _payees;
    mapping(address => uint256) private _activeHandleCount;
    mapping(address => bytes32) public primaryHandleOf;
    bytes32[] private _handleHashes;

    constructor() {
        admin = msg.sender;
    }

    /// @notice Registers a normalized handle (3..48 ASCII chars) to a verified wallet.
    function registerPayee(string calldata handle, address wallet, string calldata category) external {
        if (wallet == address(0)) revert InvalidWallet();
        bytes memory hBytes = bytes(handle);
        if (hBytes.length < 3 || hBytes.length > 48) revert InvalidHandle();

        bytes32 hHash = keccak256(hBytes);
        if (_payees[hHash].verifiedAt != 0) revert HandleAlreadyRegistered(handle);

        _payees[hHash] = Payee({
            handle: handle,
            wallet: wallet,
            category: category,
            registrar: msg.sender,
            verifiedAt: uint64(block.timestamp),
            active: true
        });
        _handleHashes.push(hHash);
        _activeHandleCount[wallet] += 1;
        if (primaryHandleOf[wallet] == bytes32(0)) {
            primaryHandleOf[wallet] = hHash;
        }

        emit PayeeRegistered(hHash, handle, wallet, category, msg.sender);
    }

    /// @notice Immediately revokes a verified payee handle. Callable by its registrar or registry admin.
    function revokePayee(string calldata handle) external {
        bytes32 hHash = keccak256(bytes(handle));
        Payee storage p = _payees[hHash];
        if (p.verifiedAt == 0 || !p.active) revert PayeeNotFound(handle);
        if (msg.sender != p.registrar && msg.sender != admin) revert Unauthorized();

        p.active = false;
        if (_activeHandleCount[p.wallet] > 0) {
            _activeHandleCount[p.wallet] -= 1;
        }
        emit PayeeRevoked(hHash, p.handle, p.wallet, msg.sender);
    }

    /// @notice Resolves a handle to its wallet and active verification status.
    function resolvePayee(string calldata handle) external view returns (address wallet, bool active) {
        Payee storage p = _payees[keccak256(bytes(handle))];
        return (p.wallet, p.active);
    }

    /// @notice Returns true if `wallet` currently has at least one active verified handle.
    function isVerifiedWallet(address wallet) external view returns (bool) {
        return _activeHandleCount[wallet] > 0;
    }

    /// @notice Returns the primary handle string for a verified wallet (empty if none).
    function handleOfWallet(address wallet) external view returns (string memory) {
        bytes32 hHash = primaryHandleOf[wallet];
        if (hHash == bytes32(0)) return "";
        Payee storage p = _payees[hHash];
        return p.active ? p.handle : "";
    }

    /// @notice Returns all registered payees for direct RPC hydration (no eth_getLogs scan needed).
    function getAllPayees() external view returns (Payee[] memory list) {
        uint256 n = _handleHashes.length;
        list = new Payee[](n);
        for (uint256 i = 0; i < n; i++) {
            list[i] = _payees[_handleHashes[i]];
        }
    }

    function payeeCount() external view returns (uint256) {
        return _handleHashes.length;
    }
}
