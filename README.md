<div align="center">
  <img src="./docs/screenshots/clearway-logo.png" alt="Clearway Logo" width="84" height="84" />
  <h1>Clearway</h1>
  <p><strong>Programmable tUSD8 Agent &amp; Team Treasury on QDay Aevum (Chain ID 44005)</strong></p>
  <p>
    Non-custodial stablecoin vault with cryptographically scoped agent session keys, per-tx caps, rolling epoch budgets, on-chain Confirmation of Payee, EIP-3009 gasless deposits, EIP-712 gasless agent payments, invoice idempotency receipts, and an instant emergency kill switch.
  </p>
  <p>
    <a href="https://cecon123.github.io/clearway/"><strong>Live Web App</strong></a> ·
    <a href="https://cecon123.github.io/clearway/clearway-demo.mp4"><strong>Narrated HD Demo Video</strong></a> ·
    <a href="https://explorer-test.qday.info/address/0xF8D80C2E60e4B9E15eeD918a4330aEa36577c2dE"><strong>ClearwayVault (Blockscout)</strong></a> ·
    <a href="https://explorer-test.qday.info/address/0xdBd279345413AC0A60892f18D66D032cECeC4fA2"><strong>PayeeRegistry (Blockscout)</strong></a>
  </p>
</div>

---

## The Problem

Autonomous AI agents and operations scripts need to pay cloud compute, RPC providers, security checks, and API invoices in stablecoins (`tUSD8`). Today, teams face an unacceptable binary choice:

1. **Hand the agent a funded EOA private key** — a single prompt injection, compromised dependency, or buggy retry loop can drain the entire treasury in one transaction.
2. **Require manual multisig clicks for every \$0.25 invoice** — breaking autonomous execution completely.

## How Clearway Solves It

Clearway separates **treasury custody** (held exclusively by the vault owner) from **bounded autonomous disbursement** (delegated to scoped session keys enforced directly inside `ClearwayVault` on QDay Aevum):

- **Scoped Session Keys:** Each agent receives a dedicated signer with a hard **per-transaction cap**, **rolling epoch budget** (e.g., `2.00 tUSD8 / 24h`), **expiry timestamp**, and optional **strict vendor allowlist**.
- **On-Chain Confirmation of Payee (`ClearwayPayeeRegistry`):** Human-readable merchant handles (`acme.cloud`, `qday.rpc`, `veritas.audit`) map to verified Aevum wallets. When a prompt-injected agent attempts to wire funds to an attacker address, `ClearwayVault` reverts atomically with `PayeeNotVerified(address)` — moving `0 tUSD8`.
- **Invoice Idempotency Receipts (`paymentOf(invoiceRef)`):** Every invoice reference is indexed on-chain so buggy agent retry loops cannot double-pay an already settled bill (`DuplicateInvoiceRef`).
- **Native `tUSD8` EIP-3009 Gasless Deposits & EIP-712 Relayed Agent Payments:** Treasuries fund `ClearwayVault` in a single signature (`depositWithAuthorization` using `tUSD8` domain `name="tUSD8", version="2", chainId=44005`), and agents can sign off-chain EIP-712 `AgentPaymentIntent` payloads relayed by any gas sponsor (`executeAgentPaymentWithSig`).
- **Instant Global Kill Switch:** One owner transaction (`setPaused(true)`) freezes every active agent session immediately while preserving full owner custody.
- **Engineered Specifically for QDay Aevum (`44005`):**
  - Compiled for **Shanghai EVM** (`evm_version = "shanghai"`, `solc 0.8.24` — zero Cancun opcodes).
  - All write paths use **legacy Type-0 transactions** (`--legacy` / `type: "legacy"`).
  - Zero `eth_getLogs` scans — direct on-chain view getters (`getVaultOverview`, `getSessions`, `getReceipts`, `getAllPayees`, `paymentOf`) hydrate the UI in one RPC round-trip without ever hitting Aevum's 1,000-block log limit.
  - Accurate **6-decimal `tUSD8`** arithmetic throughout contracts and UI.

---

## Product Screenshots (Live on QDay Aevum Testnet)

| Treasury Overview & Live `paymentOf()` Verifier | Live Agent Attack Simulator (`PayeeNotVerified` Revert) |
|---|---|
| ![Clearway Overview](./docs/screenshots/overview.png) | ![Clearway Agent Guardrails](./docs/screenshots/agent-guardrails.png) |

| Scoped Agent Sessions & Emergency Kill Switch | Confirmation of Payee Registry (`resolvePayee`) |
|---|---|
| ![Clearway Sessions](./docs/screenshots/sessions.png) | ![Clearway Payees](./docs/screenshots/payees.png) |

---

## Live Deployment & Verification (QDay Aevum · Chain ID `44005`)

All contracts are deployed on QDay Aevum Testnet at block **`4653194`** and verified on Blockscout:

| Component | Address / Proof | Explorer |
|---|---|---|
| **`ClearwayVault`** | `0xF8D80C2E60e4B9E15eeD918a4330aEa36577c2dE` | [View Verified Contract](https://explorer-test.qday.info/address/0xF8D80C2E60e4B9E15eeD918a4330aEa36577c2dE) |
| **`ClearwayPayeeRegistry`** | `0xdBd279345413AC0A60892f18D66D032cECeC4fA2` | [View Verified Contract](https://explorer-test.qday.info/address/0xdBd279345413AC0A60892f18D66D032cECeC4fA2) |
| **`tUSD8` Stablecoin (6 dec)** | `0x456569838f1d43009A91ebA4263147Afd7233483` | [View Token](https://explorer-test.qday.info/address/0x456569838f1d43009A91ebA4263147Afd7233483) |
| **Vault Deposit (`3.50 tUSD8`)** | `0x428e25eb1adbdf39f23727994798cf93818002b5accf064d42f5cdf413a664ee` | [View Tx](https://explorer-test.qday.info/tx/0x428e25eb1adbdf39f23727994798cf93818002b5accf064d42f5cdf413a664ee) |
| **Live Receipt `INV-CW-1001` (`0.35 tUSD8` → `acme.cloud`)** | `0x9112c69ffd0bc7177402a4b3b64c19a38194846c6729b940ffa7e03b182d7e3a` | [View Tx](https://explorer-test.qday.info/tx/0x9112c69ffd0bc7177402a4b3b64c19a38194846c6729b940ffa7e03b182d7e3a) |
| **Live Receipt `INV-CW-1002` (`0.20 tUSD8` → `qday.rpc`)** | `0x20deaa8bbaba22122ed8504e9fedab2b9a84d7aaf52833d8dcf6f77c7c2fa488` | [View Tx](https://explorer-test.qday.info/tx/0x20deaa8bbaba22122ed8504e9fedab2b9a84d7aaf52833d8dcf6f77c7c2fa488) |
| **Live Receipt `INV-CW-1003` (`0.15 tUSD8` → `veritas.audit`)** | `0x4d7a3c7539ce2a65b7b8bd81668deff8abf88240b131b69173925a0039da04a9` | [View Tx](https://explorer-test.qday.info/tx/0x4d7a3c7539ce2a65b7b8bd81668deff8abf88240b131b69173925a0039da04a9) |

Full deployment manifest: [`deployments/aevum-44005.json`](./deployments/aevum-44005.json).

---

## Architecture

```mermaid
flowchart LR
    Owner["Treasury Owner\n(Cold / Hardware Wallet)"] -->|"EIP-3009 Gasless Deposit\nor Standard Deposit"| Vault["ClearwayVault\n(Shanghai EVM · 44005)"]
    Owner -->|"createSession / revokeSession\nsetPaused (Kill Switch)"| Vault
    Owner -->|"registerPayee / revokePayee"| Registry["ClearwayPayeeRegistry\n(Confirmation of Payee)"]

    Agent["AI Agent / Ops Runtime\n(Scoped Session Signer)"] -->|"executeAgentPayment()\nor EIP-712 Relayed Sig"| Vault
    Vault -->|"isVerifiedWallet(payee)"| Registry
    Vault -->|"Enforce Caps, Epoch Budget,\nAllowlist & Invoice Idempotency"| TUSD8["tUSD8 Stablecoin\n(6 decimals · EIP-3009)"]
    TUSD8 -->|"Verified Settlement"| Merchant["Verified Merchant\n(acme.cloud / qday.rpc)"]
    Web["Clearway Web App\n(Zero Backend · Direct RPC)"] -->|"Direct View Getters &\nLive eth_call Simulator"| Vault
```

---

## Local Verification & Reproduction

### 1. Run Smart Contract Tests (Foundry)

```bash
cd contracts
forge test -vvv
```

Includes 6 comprehensive test suites (plus 256 fuzz runs) covering:
- Compliant agent settlements & `paymentOf()` invoice idempotency
- Prompt-injection unverified payee revert (`PayeeNotVerified`) & strict allowlist revert (`PayeeNotAllowlisted`)
- Per-transaction ceiling (`ExceedsPerTxLimit`) & rolling epoch budget reset after window elapses
- Session revocation, expiry, and global emergency kill switch (`VaultPaused`)
- Native `tUSD8` EIP-3009 gasless deposit (`depositWithAuthorization`) & EIP-712 gasless agent payment (`executeAgentPaymentWithSig`) with nonce replay protection
- Fuzz invariant verifying spend can never exceed per-tx or rolling epoch caps

### 2. Run Web App Tests & Dev Server

```bash
cd web
npm install
npm test
npm run dev
```

### 3. Deploy Fresh Instance to QDay Aevum (`44005`)

```bash
cd contracts
PRIVATE_KEY=0x... forge script script/DeployAevum.s.sol:DeployAevum \
  --rpc-url https://rpc-test.qday.info \
  --legacy \
  --broadcast
```

---

## Roadmap

- **Multi-Owner Policy Approvals:** Optional 2-of-3 threshold signature for raising session ceilings or adding high-limit payees.
- **Native QDay ERC-8004 Bridge:** Plug into QDay's official ERC-8004 merchant identity registry once opened to public Challenge builders.
- **Agent SDK & MCP Server:** Lightweight TypeScript/MCP tool exposing `clearway_pay_invoice` and `clearway_verify_payee` directly to Claude, Gemini, and OpenClaw agent runtimes.

---

## License

MIT
