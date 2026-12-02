// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ITUSD8
/// @notice Interface for QDay Aevum's tUSD8 stablecoin (6 decimals, ERC-20 + EIP-3009).
interface ITUSD8 {
    function decimals() external view returns (uint8);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);

    /// @notice EIP-3009 gasless authorization pull to `to` (msg.sender must be `to`).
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
    ) external;

    function authorizationState(address authorizer, bytes32 nonce) external view returns (bool);
}
