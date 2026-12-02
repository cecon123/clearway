# Clearway — Programmable Agent & Team Stablecoin Treasury on QDay Aevum (`44005`)

**Date:** 2026-12-02  
**Target Hackathon:** Aevum Builder Challenge #1 (QDay) — $1,500 USDT (Deadline: Dec 11, 2026 08:00 UTC)  
**Target Network:** QDay Aevum Testnet (`chainId: 44005`, `RPC: https://rpc-test.qday.info`, `Explorer: https://explorer-test.qday.info`, EVM: **Shanghai**, Legacy Type-0 txs)  
**Stablecoin:** `tUSD8` (`0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals, EIP-2612 + EIP-3009)  
**Project Folder:** `/home/catcat1204/Code/hackathon/dorahacks/clearway/`

---

## 1. Intent & Judging Alignment

Clearway is a non-custodial **tUSD8 Stablecoin Treasury & Scoped Agent Spend Control Plane** built natively for QDay Aevum (`44005`). It directly targets all 7 Aevum judging criteria:

1. **UX & Presentation:** Clean corporate-fintech control plane (inspired by Mercury / Ramp / Stripe Treasury) — warm slate-ivory ground (`#F6F7F9`), crisp white panels, deep navy-charcoal `#0F172A` ink, Cobalt (`#1D4ED8`) / Emerald (`#0F766E`) / Crimson (`#BE123C`) semantics, tabular numerals, zero AI slop.
2. **Clear Verifiable Demo:** End-to-end live `tUSD8` flows on Aevum (`44005`) with verifiable Blockscout tx links: fund treasury (standard or EIP-3009 gasless), verify payees in On-Chain Confirmation of Payee Registry, issue a scoped session key, execute an autonomous agent invoice payment, trigger a **Live Prompt-Injection / Over-Limit Attack Simulation** that visibly reverts on-chain, and hit the **Emergency Kill Switch**.
3. **Comprehensive Documentation:** Architecture diagrams, verified Aevum contract addresses, exact Foundry/Shanghai settings, ABI/API docs, and turnkey reproduction steps.
4. **Innovation & Agentic Mechanics:** Autonomous agent sessions execute `tUSD8` payments cryptographically bounded by per-tx caps, rolling 24h epoch budgets, verified payee allowlists, and hard expiries — without exposing the treasury owner's master key.
5. **Technical Quality & Idiomatic Aevum Integration:** Pure Shanghai-compatible Solidity (`evm_version = "shanghai"`), EIP-3009 `receiveWithAuthorization` gasless deposits, EIP-712 typed session-key spend authorizations (`executeWithSignature`), on-chain Confirmation of Payee (`ClearwayPayeeRegistry`), chunk-free on-chain audit ledger getters (respecting Aevum's `1,000`-block `eth_getLogs` ceiling!), and comprehensive Foundry unit + fuzz tests.
6. **Real-World Utility:** Solves the #1 blocker for enterprise & AI-agent stablecoin adoption: letting autonomous agents pay SaaS/API/merchant invoices in `tUSD8` without risking treasury drain from compromised session keys or prompt injection.
7. **Safety, Trust & Controls:** Least-privilege session scopes, rolling epoch spend caps, mandatory Payee Registry verification, instant single-session revocation, global vault emergency pause (kill switch), CEI + ReentrancyGuard, and immutable on-chain audit receipts.

---

## 2. Smart Contract Architecture (`contracts/`, Foundry, Solidity `^0.8.24`, `evm_version = "shanghai"`)

### Contract 1: `ClearwayPayeeRegistry.sol` (On-Chain Confirmation of Payee)
*(Built in-contract per official `aevum-starter-kit` guidance since QDay's ERC-8004 registry is internal-only.)*
- Maps normalized human-readable handles (`bytes32 handleHash = keccak256(bytes(handle))`, e.g., `"acme.cloud"`, `"qday.rpc"`, `"studio.design"`) to verified recipient metadata:
  - `Payee { string handle; address wallet; string category; address registrar; uint64 verifiedAt; bool active; }`
- Supports:
  - `registerPayee(string calldata handle, address wallet, string calldata category)` — Registers a verified payee handle (unique handle, non-zero wallet, emits `PayeeRegistered`).
  - `revokePayee(string calldata handle)` — Registrar or registry admin revokes a compromised payee immediately (emits `PayeeRevoked`).
  - `resolvePayee(string calldata handle) external view returns (address wallet, bool active)` — O(1) Confirmation-of-Payee lookup used by `ClearwayVault` before every agent transfer.
  - `isVerifiedWallet(address wallet) external view returns (bool)` & `getAllPayees() external view returns (Payee[] memory)` — Zero-`eth_getLogs` frontend hydration!

### Contract 2: `ClearwayVault.sol` (Programmable `tUSD8` Treasury, Scoped Session Keys & Invoices)
Holds `tUSD8` (`0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals) and enforces every policy on-chain:

- **Treasury Funding (Standard + EIP-3009 Gasless):**
  - `deposit(uint256 amount)` — Standard ERC-20 `transferFrom` deposit into the vault.
  - `depositWithAuthorization(address from, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)` — Calls `tUSD8.receiveWithAuthorization(...)` (EIP-3009) so a relayer can sponsor gas while the user signs an off-chain EIP-712 authorization!
  - `withdrawOwner(address to, uint256 amount)` — Treasury owner sweeps funds back out at any time (even while paused).
- **Scoped Session Keys (`SessionPolicy`):**
  ```solidity
  struct SessionPolicy {
      address signer;           // Scoped agent key (EOA / burner key)
      string label;             // e.g. "Cloud Infra Billing Agent"
      uint256 maxPerTx;         // Hard cap per single payment (6 decimals tUSD8)
      uint256 epochBudget;      // Max spend per rolling epoch
      uint64 epochDuration;     // e.g. 86400s (24h)
      uint64 epochStart;        // Current epoch start timestamp
      uint256 epochSpent;       // Amount spent in current epoch
      uint64 expiresAt;         // Hard session expiration timestamp
      bool requireVerifiedPayee;// Enforce ClearwayPayeeRegistry check
      bool strictAllowlist;     // If true, payee must ALSO be in session allowlist
      bool active;              // Instant kill-switch per session
      uint256 totalSpent;       // Lifetime spend telemetry
      uint32 txCount;           // Lifetime payment count
  }
  ```
  - `createSession(address signer, string calldata label, uint256 maxPerTx, uint256 epochBudget, uint64 epochDuration, uint64 expiresAt, bool requireVerifiedPayee, address[] calldata allowedPayees) returns (uint256 sessionId)`
  - `revokeSession(uint256 sessionId)` — Instant 1-tx session kill switch (owner-only).
  - `setGlobalPause(bool paused)` — Emergency vault-wide kill switch (blocks all agent spending immediately while owner retains withdrawal rights).
- **Scoped Agent Execution (Direct OR EIP-712 Relayed):**
  - `executeAgentPayment(uint256 sessionId, address payee, uint256 amount, string calldata invoiceRef, string calldata memo)` — Callable directly by `session.signer` (or `owner`).
  - `executeAgentPaymentWithSig(uint256 sessionId, address payee, uint256 amount, string calldata invoiceRef, string calldata memo, uint256 nonce, uint64 deadline, bytes calldata signature)` — **Gasless agent execution!** The scoped agent signs an EIP-712 `AgentPayment` intent off-chain (`chainId = 44005`) and ANY relayer submits it on-chain!
  - **Strict On-Chain Enforcement Checks (Custom Errors):**
    1. `VaultPaused()` if global kill switch is active.
    2. `SessionNotActive()` if revoked or non-existent.
    3. `SessionExpired()` if `block.timestamp > session.expiresAt`.
    4. `AmountZero()` / `ExceedsPerTxLimit(amount, maxPerTx)`.
    5. Automatic rolling epoch reset (`if block.timestamp >= epochStart + epochDuration { epochStart = block.timestamp; epochSpent = 0; }`) followed by `ExceedsEpochBudget(newSpent, epochBudget)`.
    6. `PayeeNotVerified(payee)` if `requireVerifiedPayee && !registry.isVerifiedWallet(payee)`.
    7. `PayeeNotAllowlisted(payee)` if `strictAllowlist && !sessionAllowedPayee[sessionId][payee]`.
    8. `InsufficientVaultBalance(amount, balance)` / `DuplicateInvoiceRef(invoiceHash)` (optional idempotency guard for non-empty `invoiceRef`, preventing replay / double-paying the same invoice!).
  - **Immutable On-Chain Audit Ledger & Invoice Receipts:**
    - Every payment appends a compact `PaymentReceipt { uint256 id; uint256 sessionId; address signer; address payee; uint256 amount; string invoiceRef; string memo; uint64 timestamp; }` + maps `receiptByInvoice[keccak256(invoiceRef)]` (`paymentOf(invoiceRef)` matching Aevum's Invoice Payments pattern!).
    - View getters `getVaultOverview()`, `getSessions()`, `getReceipts(uint256 offset, uint256 limit)` let the frontend render 100% live Aevum state via single RPC `eth_call`s without ever hitting Aevum's `1,000`-block `eth_getLogs` limit!

---

## 3. Anti-AI-Slop Frontend (`web/` — Vite + React 19 + TypeScript + Tailwind v4 + `viem`)

### Visual Direction: Corporate Treasury Control Plane (Zero AI Slop)
- **Palette:**
  - Ground: `#F6F7F9` (cool crisp ledger slate-white)
  - Elevated panels: `#FFFFFF` with `1px solid #E2E6EC` hairline borders
  - Inset controls: `#EEF1F5`
  - Primary ink & primary CTA: `#0F172A` (deep institutional navy-charcoal)
  - Secondary ink: `#475569`, Muted ink: `#64748B`
  - Semantic accents ONLY:
    - **Verified / Active / Paid:** Deep Teal-Emerald `#0F766E` (tint `#ECFDF5`, border `#A7F3D0`)
    - **Policy / Session Scope:** Institutional Cobalt `#1D4ED8` (tint `#EFF6FF`, border `#BFDBFE`)
    - **Blocked / Revoked / Kill-Switch:** Crimson `#BE123C` (tint `#FFF1F2`, border `#FECDD3`)
  - **ZERO violet/purple, ZERO gradients, ZERO glassmorphism, ZERO neon glows, ZERO fake numbers.**
- **Typography:**
  - Headings: `Instrument Serif` / `Newsreader` or crisp architectural sans `Plus Jakarta Sans` (`letter-spacing: -0.025em`) — let's use **`Plus Jakarta Sans`** (clean Mercury/Stripe institutional geometric sans) + **`IBM Plex Mono`** (`tabular-nums`) for every `tUSD8` figure, cap, address, block number, and tx hash! (Distinct from Meridian's Newsreader newspaper vibe — Clearway feels like a modern institutional banking OS!).
- **Custom Visual Assets:**
  - Bespoke geometric **Clearway** SVG mark (clean interlocking vault gate / payment channel).
  - Custom SVG **Spend Velocity & Budget Utilization Bars** per session key.
  - Interactive **On-Chain Guardrail Simulator** panel showing live green/red cryptographic pass/revert verdicts directly from Aevum `eth_call` simulation & real transactions!
- **Core Views (Hash-routed for GitHub Pages zero-backend hosting):**
  1. **Treasury Overview (`#/`)** — Live `tUSD8` vault balance, total settled volume, active session count, global kill-switch status, live session key cards with utilization meters, and recent immutable payment receipts with clickable `explorer-test.qday.info` links.
  2. **Agent Sandbox & Attack Simulator (`#/agent`)** — The Demo-Day showstopper! Pick an active scoped session (or create a live browser-local session key), pick a verified merchant invoice (`acme.cloud`, `qday.rpc`, `audit.firm`) to test a **Compliant Payment**, OR click **"Test Prompt Injection (Unverified Payee)"** / **"Test Runaway Spend (> Per-Tx Cap)"** — executes real `eth_call` simulation against the deployed Aevum contract (`44005`) and displays the exact decoded Solidity custom error (`PayeeNotVerified` / `ExceedsPerTxLimit`), proving zero funds can leave the vault!
  3. **Session Keys & Policies (`#/sessions`)** — Create new scoped session keys (set signer address or generate fresh keypair, label, max per tx, 24h epoch budget, expiry, payee allowlist), 1-click **Revoke Session**, and **Global Emergency Pause** via MetaMask / EIP-1193 wallet (`viem` legacy Type-0 tx on chain `44005`) + copyable `cast send --legacy` CLI commands!
  4. **Payee Registry (`#/payees`)** — On-chain Confirmation of Payee directory (`handle → verified address`), live address checker ("Verify payee before paying"), and register/revoke payee controls.
  5. **EIP-3009 Gasless Deposit & Architecture (`#/deposit`)** — Fund the vault with `tUSD8` via standard approve+deposit OR EIP-3009 `receiveWithAuthorization` typed signature preview, plus verified Aevum contract cards & Blockscout explorer links.

---

## 4. Verification & Deployment Plan

1. **Foundry Tests (`forge test -vvv`):** Full test suite with Mock `tUSD8` (implementing EIP-3009 `receiveWithAuthorization` + 6 decimals) covering:
   - Payee registration, lookup, revocation, duplicate prevention.
   - Standard & EIP-3009 gasless vault deposits + owner withdrawals.
   - Scoped session creation, compliant payments, rolling epoch budget auto-reset (`vm.warp`), duplicate invoice idempotency revert, EIP-712 `executeAgentPaymentWithSig` gasless agent execution + replay protection.
   - Adversarial security tests: prompt-injection unverified payee revert (`PayeeNotVerified`), non-allowlisted payee revert (`PayeeNotAllowlisted`), per-tx cap revert (`ExceedsPerTxLimit`), epoch budget revert (`ExceedsEpochBudget`), expired session revert (`SessionExpired`), revoked session revert (`SessionNotActive`), global pause kill-switch revert (`VaultPaused`), unauthorized caller revert.
   - Fuzz test (`testFuzz_SpendNeverExceedsBudget`).
2. **Live Deployment on Aevum (`44005`):**
   - Generate testnet deployer key (`cast wallet new`), fund via QDay Discord `/faucet <addr>` (`1 tQDAY + 5 tUSD8`), deploy `ClearwayPayeeRegistry` and `ClearwayVault` using `forge script --legacy --evm-version shanghai`, verify on Blockscout (`explorer-test.qday.info`), register 3 verified payees, fund vault with `tUSD8`, create 2 scoped agent sessions, and execute real on-chain `tUSD8` agent payments + verify real tx hashes on `explorer-test.qday.info`!
3. **Frontend & Demo Video:**
   - `vitest` + `tsc -b` + `vite build`, publish to `cecon123/clearway` + GitHub Pages (`https://cecon123.github.io/clearway/`), verify live on `1440px` & `390px` with 0 console errors, record 2-minute narrated HD demo video (`edge-tts` `en-US-AndrewNeural` + Playwright + `libopenh264`), and submit to DoraHacks Aevum Builder Challenge #1!
