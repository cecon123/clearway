import { describe, expect, it } from "vitest";
import {
  buildAgentPaymentCastCommand,
  buildEip3009ReceiveTypedData,
  explainClearwayError,
  formatDuration,
  formatTusd8,
  parseTusd8,
  shortAddress,
} from "./format";

describe("Clearway tUSD8 formatting and protocol helpers", () => {
  it("formats and parses 6-decimal tUSD8 amounts accurately", () => {
    expect(formatTusd8(0n)).toBe("0.00");
    expect(formatTusd8(350_000n)).toBe("0.35");
    expect(formatTusd8(3_500_000n)).toBe("3.50");
    expect(formatTusd8(1_250_500_000n)).toBe("1,250.50");
    expect(parseTusd8("0.35")).toBe(350_000n);
    expect(parseTusd8("12.500001")).toBe(12_500_001n);
    expect(() => parseTusd8("1.1234567")).toThrow();
  });

  it("explains on-chain guardrail custom errors with human-readable details", () => {
    const injected = explainClearwayError("PayeeNotVerified", ["0xdead00000000000000000000000000000000dead"]);
    expect(injected.code).toBe("PayeeNotVerified");
    expect(injected.headline).toContain("Prompt Injection Blocked");
    expect(injected.explanation).toContain("0xdead");

    const perTx = explainClearwayError("ExceedsPerTxLimit", [1_200_000n, 500_000n]);
    expect(perTx.explanation).toContain("1.20 tUSD8");
    expect(perTx.explanation).toContain("0.50 tUSD8");

    const dup = explainClearwayError("DuplicateInvoiceRef", ["INV-CW-1001"]);
    expect(dup.explanation).toContain("INV-CW-1001");
  });

  it("constructs canonical Aevum tUSD8 EIP-3009 typed data and legacy cast CLI", () => {
    const typed = buildEip3009ReceiveTypedData({
      from: "0xb08C496C6b3A83E32DA9f093551ea2F722F5233D",
      to: "0x1111111111111111111111111111111111111111",
      value: 1_000_000n,
      validAfter: 0n,
      validBefore: 1_900_000_000n,
      nonce: "0x" + "ab".repeat(32) as `0x${string}`,
    });
    expect(typed.domain.name).toBe("tUSD8");
    expect(typed.domain.version).toBe("2");
    expect(typed.domain.chainId).toBe(44005);

    const cmd = buildAgentPaymentCastCommand({
      vault: "0x1111111111111111111111111111111111111111",
      sessionId: 1n,
      payee: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
      amount: 350_000n,
      invoiceRef: "INV-CW-2001",
      memo: "GPU cluster",
    });
    expect(cmd).toContain("--legacy");
    expect(cmd).toContain("https://rpc-test.qday.info");
    expect(formatDuration(86400)).toBe("24h rolling");
    expect(shortAddress("0xb08C496C6b3A83E32DA9f093551ea2F722F5233D")).toBe("0xb08C…233D");
  });
});
