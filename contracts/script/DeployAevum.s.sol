// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ClearwayPayeeRegistry} from "../src/ClearwayPayeeRegistry.sol";
import {ClearwayVault} from "../src/ClearwayVault.sol";
import {ITUSD8} from "../src/interfaces/ITUSD8.sol";

interface Vm {
    function envUint(string calldata) external returns (uint256);
    function addr(uint256) external returns (address);
    function startBroadcast(uint256) external;
    function stopBroadcast() external;
}

/// @notice Deploys ClearwayPayeeRegistry & ClearwayVault to QDay Aevum (44005)
/// and seeds verified payees, scoped agent sessions, and initial live tUSD8 payments.
contract DeployAevum {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address public constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;
    address private constant MERCHANT_CLOUD = 0x70997970C51812dc3A010C7d01b50e0d17dc79C8;
    address private constant MERCHANT_RPC = 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC;
    address private constant MERCHANT_AUDIT = 0x90F79bf6EB2c4f870365E785982E1f101E93b906;
    address private constant AGENT_INFRA = 0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65;
    address private constant AGENT_RESEARCH = 0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc;

    function run() external {
        uint256 deployerPk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPk);

        vm.startBroadcast(deployerPk);

        ClearwayPayeeRegistry registry = new ClearwayPayeeRegistry();
        ClearwayVault vault = new ClearwayVault(TUSD8, address(registry));

        // 1. Register 3 verified payees (Confirmation of Payee)
        registry.registerPayee("acme.cloud", MERCHANT_CLOUD, "Cloud Compute");
        registry.registerPayee("qday.rpc", MERCHANT_RPC, "Node Infrastructure");
        registry.registerPayee("veritas.audit", MERCHANT_AUDIT, "Security Audits");

        // 2. Create 2 scoped agent sessions
        address[] memory infraAllow = new address[](2);
        infraAllow[0] = MERCHANT_CLOUD;
        infraAllow[1] = MERCHANT_RPC;
        uint256 sid1 = vault.createSession(
            AGENT_INFRA,
            "Cloud & RPC Billing Agent",
            500_000, // 0.50 tUSD8 max per tx
            2_000_000, // 2.00 tUSD8 per 24h
            86400,
            uint64(block.timestamp + 30 days),
            true,
            infraAllow
        );

        address[] memory openAllow = new address[](0);
        uint256 sid2 = vault.createSession(
            AGENT_RESEARCH,
            "Autonomous Research & Data Agent",
            250_000, // 0.25 tUSD8 max per tx
            1_000_000, // 1.00 tUSD8 per 24h
            86400,
            uint64(block.timestamp + 14 days),
            true,
            openAllow
        );

        // 3. If deployer holds tUSD8, seed vault and execute verifiable live receipts
        ITUSD8 token = ITUSD8(TUSD8);
        uint256 bal = token.balanceOf(deployer);
        if (bal >= 1_000_000) {
            uint256 depositAmt = bal >= 4_000_000 ? 3_500_000 : (bal >= 2_000_000 ? 1_800_000 : 800_000);
            (bool ok,) = TUSD8.call(abi.encodeWithSignature("approve(address,uint256)", address(vault), depositAmt));
            require(ok, "approve failed");
            vault.deposit(depositAmt);

            // Execute real verifiable tUSD8 invoice settlements on Aevum
            vault.executeAgentPayment(sid1, MERCHANT_CLOUD, 350_000, "INV-CW-1001", "Aevum RPC & GPU inference cluster");
            vault.executeAgentPayment(sid1, MERCHANT_RPC, 200_000, "INV-CW-1002", "Dedicated Shanghai archive node");
            if (depositAmt >= 1_800_000) {
                vault.executeAgentPayment(sid2, MERCHANT_AUDIT, 150_000, "INV-CW-1003", "Automated static-analysis check");
            }
        }

        vm.stopBroadcast();
    }
}
