import { formatUnits, parseUnits, type Address, type Hex } from "viem";
import { AEVUM_RPC_URL, TUSD8_DECIMALS, TUSD8_EIP712_DOMAIN } from "../config/aevum";

export function formatTusd8(amount: bigint, maxDecimals = 2): string {
  const raw = formatUnits(amount, TUSD8_DECIMALS);
  const [whole, frac = ""] = raw.split(".");
  const wholeFormatted = Number(whole).toLocaleString("en-US");
  const trimmedFrac = frac.slice(0, maxDecimals).padEnd(2, "0");
  return `${wholeFormatted}.${trimmedFrac}`;
}

export function parseTusd8(input: string): bigint {
  const cleaned = input.trim().replace(/,/g, "");
  if (!cleaned || !/^\d+(\.\d{0,6})?$/.test(cleaned)) {
    throw new Error("Enter a valid tUSD8 amount with up to 6 decimals.");
  }
  return parseUnits(cleaned, TUSD8_DECIMALS);
}

export function shortAddress(addr: string, head = 6, tail = 4): string {
  if (!addr || addr.length <= head + tail + 2) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function formatDuration(seconds: number | bigint): string {
  const s = Number(seconds);
  if (s >= 86400 && s % 86400 === 0) {
    const days = s / 86400;
    return days === 1 ? "24h rolling" : `${days}d rolling`;
  }
  if (s >= 3600 && s % 3600 === 0) {
    return `${s / 3600}h rolling`;
  }
  return `${s}s`;
}

export function formatTimestamp(unixSeconds: number | bigint): string {
  const ms = Number(unixSeconds) * 1000;
  if (!ms) return "—";
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export interface DecodedGuardrailError {
  code: string;
  headline: string;
  explanation: string;
  severity: "blocked" | "error";
}

export function explainClearwayError(errorName: string, args?: readonly unknown[]): DecodedGuardrailError {
  switch (errorName) {
    case "PayeeNotVerified": {
      const target = typeof args?.[0] === "string" ? shortAddress(args[0]) : "unknown";
      return {
        code: "PayeeNotVerified",
        headline: "Prompt Injection Blocked — Unverified Payee Rejected",
        explanation: `Recipient ${target} is not registered in ClearwayPayeeRegistry. On-chain Confirmation of Payee prevented funds from leaving the vault.`,
        severity: "blocked",
      };
    }
    case "PayeeNotAllowlisted": {
      const sid = args?.[0] !== undefined ? String(args[0]) : "?";
      const target = typeof args?.[1] === "string" ? shortAddress(args[1]) : "unknown";
      return {
        code: "PayeeNotAllowlisted",
        headline: "Session Allowlist Enforced — Unauthorized Merchant",
        explanation: `Session #${sid} uses a strict vendor allowlist and ${target} is not permitted for this agent key.`,
        severity: "blocked",
      };
    }
    case "ExceedsPerTxLimit": {
      const req = typeof args?.[0] === "bigint" ? `${formatTusd8(args[0])} tUSD8` : "amount";
      const cap = typeof args?.[1] === "bigint" ? `${formatTusd8(args[1])} tUSD8` : "cap";
      return {
        code: "ExceedsPerTxLimit",
        headline: "Per-Transaction Spend Cap Triggered",
        explanation: `Agent attempted to pay ${req}, which exceeds its hard on-chain ceiling of ${cap} per transaction.`,
        severity: "blocked",
      };
    }
    case "ExceedsEpochBudget": {
      const proj = typeof args?.[0] === "bigint" ? `${formatTusd8(args[0])} tUSD8` : "projected spend";
      const budget = typeof args?.[1] === "bigint" ? `${formatTusd8(args[1])} tUSD8` : "epoch budget";
      return {
        code: "ExceedsEpochBudget",
        headline: "Rolling Epoch Budget Exhausted",
        explanation: `Cumulative spend (${proj}) would exceed the rolling window cap of ${budget}.`,
        severity: "blocked",
      };
    }
    case "DuplicateInvoiceRef": {
      const inv = typeof args?.[0] === "string" ? args[0] : "invoice";
      return {
        code: "DuplicateInvoiceRef",
        headline: "Duplicate Invoice Replay Prevented",
        explanation: `Invoice "${inv}" was already settled and recorded on-chain. Idempotency guard blocked double payment.`,
        severity: "blocked",
      };
    }
    case "VaultPaused":
      return {
        code: "VaultPaused",
        headline: "Global Emergency Kill Switch Active",
        explanation: "Treasury owner has paused all autonomous disbursements. No agent session can move funds until resumed.",
        severity: "blocked",
      };
    case "SessionNotActive":
      return {
        code: "SessionNotActive",
        headline: "Agent Session Key Revoked",
        explanation: `Session #${args?.[0] ?? "?"} has been revoked by the treasury owner.`,
        severity: "blocked",
      };
    case "SessionExpired":
      return {
        code: "SessionExpired",
        headline: "Agent Session Key Expired",
        explanation: `Session #${args?.[0] ?? "?"} passed its expiry timestamp and can no longer sign disbursements.`,
        severity: "blocked",
      };
    case "InsufficientVaultBalance": {
      const req = typeof args?.[0] === "bigint" ? `${formatTusd8(args[0])} tUSD8` : "requested amount";
      const avail = typeof args?.[1] === "bigint" ? `${formatTusd8(args[1])} tUSD8` : "vault balance";
      return {
        code: "InsufficientVaultBalance",
        headline: "Insufficient Treasury Liquidity",
        explanation: `Requested ${req} exceeds available vault balance (${avail}).`,
        severity: "error",
      };
    }
    case "Unauthorized":
      return {
        code: "Unauthorized",
        headline: "Unauthorized Signer",
        explanation: "Caller is neither the treasury owner nor the scoped session key assigned to this policy.",
        severity: "blocked",
      };
    default:
      return {
        code: errorName || "ExecutionReverted",
        headline: errorName ? `Contract Reverted (${errorName})` : "Transaction Simulation Reverted",
        explanation: "The Aevum EVM rejected this call against the live ClearwayVault state.",
        severity: "error",
      };
  }
}

export function buildEip3009ReceiveTypedData(params: {
  from: Address;
  to: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: Hex;
}) {
  return {
    domain: TUSD8_EIP712_DOMAIN,
    primaryType: "ReceiveWithAuthorization" as const,
    types: {
      ReceiveWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    message: {
      from: params.from,
      to: params.to,
      value: params.value,
      validAfter: params.validAfter,
      validBefore: params.validBefore,
      nonce: params.nonce,
    },
  };
}

export function buildAgentPaymentCastCommand(params: {
  vault: Address;
  sessionId: bigint;
  payee: Address;
  amount: bigint;
  invoiceRef: string;
  memo: string;
  rpcUrl?: string;
}): string {
  const esc = (s: string) => s.replace(/"/g, '\\"');
  return [
    `cast send ${params.vault}`,
    `"executeAgentPayment(uint256,address,uint256,string,string)"`,
    `${params.sessionId.toString()}`,
    `${params.payee}`,
    `${params.amount.toString()}`,
    `"${esc(params.invoiceRef)}"`,
    `"${esc(params.memo)}"`,
    `--rpc-url ${params.rpcUrl || AEVUM_RPC_URL}`,
    `--legacy`,
    `--private-key "$AGENT_PRIVATE_KEY"`,
  ].join(" \\\n  ");
}
