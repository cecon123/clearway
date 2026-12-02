import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Search,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { explorerAddressUrl, explorerTxUrl } from "../config/aevum";
import { CLEARWAY_VAULT_ABI } from "../lib/abi";
import { getPublicClient, type PaymentReceiptData, type TreasurySnapshot } from "../lib/client";
import { formatDuration, formatTimestamp, formatTusd8, shortAddress } from "../lib/format";
import type { RouteId } from "./Navbar";

interface OverviewViewProps {
  snapshot: TreasurySnapshot;
  onNavigate: (r: RouteId) => void;
  onSelectSessionForSim: (sessionId: bigint) => void;
}

export function OverviewView({
  snapshot,
  onNavigate,
  onSelectSessionForSim,
}: OverviewViewProps) {
  const { overview, sessions, receipts, payees, deployment } = snapshot;
  const [invoiceQuery, setInvoiceQuery] = useState("");
  const [invoiceResult, setInvoiceResult] = useState<{
    checked: boolean;
    paid: boolean;
    receipt?: PaymentReceiptData;
    error?: string;
  } | null>(null);
  const [checkingInvoice, setCheckingInvoice] = useState(false);

  const payeeByAddress = new Map(payees.map((p) => [p.wallet.toLowerCase(), p]));
  const sessionById = new Map(sessions.map((s) => [s.id.toString(), s]));
  const activePayeesCount = payees.filter((p) => p.active).length;

  async function handleInvoiceLookup(e: React.FormEvent) {
    e.preventDefault();
    const ref = invoiceQuery.trim();
    if (!ref) return;
    setCheckingInvoice(true);
    try {
      const client = getPublicClient(deployment);
      const [paid, receipt] = await client.readContract({
        address: deployment.vault,
        abi: CLEARWAY_VAULT_ABI,
        functionName: "paymentOf",
        args: [ref],
      });
      setInvoiceResult({ checked: true, paid, receipt: paid ? { ...receipt } : undefined });
    } catch (err) {
      setInvoiceResult({
        checked: true,
        paid: false,
        error: err instanceof Error ? err.message : "Lookup failed",
      });
    } finally {
      setCheckingInvoice(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Executive Treasury Header */}
      <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {overview.paused ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-0.5 text-xs font-semibold text-[#BE123C]">
                  <ShieldOff className="h-3.5 w-3.5" />
                  Kill Switch Engaged — All Agents Frozen
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CCFBF1] bg-[#F0FDFA] px-2.5 py-0.5 text-xs font-semibold text-[#0F766E]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Guardrails Active on QDay Aevum
                </span>
              )}
              <a
                href={explorerAddressUrl(deployment.vault, deployment.explorerUrl)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-xs text-[#475569] hover:text-[#1D4ED8]"
              >
                Vault {shortAddress(deployment.vault)}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[28px]">
              Programmable tUSD8 Agent Treasury
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[#475569]">
              Give AI agents and ops teams bounded stablecoin budgets without exposing master vault keys.
              Every payment is verified on-chain against per-tx caps, rolling epoch budgets, and Confirmation of Payee.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("agent")}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
            >
              Test Agent Guardrails
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("deposit")}
              className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-[#F6F7F9]"
            >
              Deposit tUSD8
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column Institutional Metrics Strip */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E6EC] bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#64748B]">Vault Liquidity</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
              {formatTusd8(overview.balance)}
            </span>
            <span className="font-mono text-xs font-medium text-[#475569]">tUSD8</span>
          </div>
          <div className="mt-1.5 font-mono text-[11px] text-[#64748B] tabular-nums">
            Total deposited: {formatTusd8(overview.totalDeposited)} tUSD8
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E6EC] bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#64748B]">Autonomous Payouts</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
              {formatTusd8(overview.totalPaidOut)}
            </span>
            <span className="font-mono text-xs font-medium text-[#475569]">tUSD8</span>
          </div>
          <div className="mt-1.5 text-[11px] text-[#64748B] tabular-nums">
            {overview.receiptCount.toString()} settled invoice receipts
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E6EC] bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#64748B]">Scoped Agent Sessions</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
              {overview.activeSessionCount.toString()}
            </span>
            <span className="font-mono text-xs text-[#64748B]">
              / {overview.totalSessionCount.toString()} active
            </span>
          </div>
          <div className="mt-1.5 text-[11px] text-[#64748B]">Rolling caps &amp; expiry enforced</div>
        </div>

        <div className="rounded-xl border border-[#E2E6EC] bg-white p-4 sm:p-5">
          <div className="text-xs font-medium text-[#64748B]">Verified Payees</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
              {activePayeesCount}
            </span>
            <span className="text-xs text-[#0F766E] font-medium">CoP active</span>
          </div>
          <div className="mt-1.5 text-[11px] text-[#64748B]">Unverified addresses rejected</div>
        </div>
      </section>

      {/* Main Split: Sessions + Immutable Ledger */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Active Agent Sessions */}
        <section className="min-w-0 space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
              Scoped Agent Policies
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("sessions")}
              className="text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              Manage all →
            </button>
          </div>

          <div className="space-y-3">
            {sessions.length === 0 ? (
              <div className="rounded-xl border border-[#E2E6EC] bg-white p-6 text-center text-sm text-[#64748B]">
                No agent sessions created yet.
              </div>
            ) : (
              sessions.map((s) => {
                const pct =
                  s.epochBudget > 0n
                    ? Math.min(100, Number((s.epochSpent * 100n) / s.epochBudget))
                    : 0;
                return (
                  <div
                    key={s.id.toString()}
                    className="rounded-xl border border-[#E2E6EC] bg-white p-4 transition-colors hover:border-[#CBD5E1]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
                          <span className="truncate text-sm font-semibold text-[#0F172A]">
                            {s.label}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                          Session #{s.id.toString()} · Signer {shortAddress(s.signer)}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${
                          s.active
                            ? "bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]"
                            : "bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]"
                        }`}
                      >
                        {s.active ? "Active" : "Revoked"}
                      </span>
                    </div>

                    {/* Budget Utilization Bar */}
                    <div className="mt-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#475569]">
                          {formatDuration(s.epochDuration)} budget
                        </span>
                        <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                          {formatTusd8(s.epochSpent)} / {formatTusd8(s.epochBudget)} tUSD8
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF1F5]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            pct >= 85 ? "bg-[#BE123C]" : "bg-[#1D4ED8]"
                          }`}
                          style={{ width: `${Math.max(pct, s.epochSpent > 0n ? 4 : 0)}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3">
                      <div className="flex flex-wrap gap-1.5 font-mono text-[11px] text-[#475569]">
                        <span className="rounded bg-[#F6F7F9] px-1.5 py-0.5 tabular-nums">
                          Cap {formatTusd8(s.maxPerTx)}/tx
                        </span>
                        {s.requireVerifiedPayee && (
                          <span className="rounded bg-[#F0FDFA] px-1.5 py-0.5 text-[#0F766E]">
                            CoP Required
                          </span>
                        )}
                        {s.strictAllowlist && (
                          <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[#1D4ED8]">
                            {s.allowlist.length} Allowlisted
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectSessionForSim(s.id)}
                        className="text-xs font-semibold text-[#1D4ED8] hover:text-[#1E40AF]"
                      >
                        Simulate →
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Settlement Ledger + Invoice Idempotency Verifier */}
        <section className="min-w-0 space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
              Immutable Settlement Ledger
            </h2>
            <span className="hidden font-mono text-[11px] text-[#64748B] sm:inline">
              Direct on-chain state (0 eth_getLogs)
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#E2E6EC] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    <th className="px-3 py-2.5">Invoice</th>
                    <th className="px-3 py-2.5">Payee</th>
                    <th className="px-3 py-2.5">Session</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Amount</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Settled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {receipts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                        No settlements recorded yet.
                      </td>
                    </tr>
                  ) : (
                    receipts.map((r) => {
                      const payee = payeeByAddress.get(r.payee.toLowerCase());
                      const sess = sessionById.get(r.sessionId.toString());
                      return (
                        <tr key={r.id.toString()} className="hover:bg-[#F8FAFC]">
                          <td className="px-3 py-3 align-top">
                            <div className="font-mono font-semibold text-[#0F172A] whitespace-nowrap">
                              {r.invoiceRef || `REC-${r.id.toString()}`}
                            </div>
                            <div className="mt-0.5 max-w-[155px] truncate text-[11px] text-[#64748B]">
                              {r.memo}
                            </div>
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap">
                            <div className="font-medium text-[#0F172A]">
                              {payee ? payee.handle : shortAddress(r.payee)}
                            </div>
                            <a
                              href={explorerAddressUrl(r.payee, deployment.explorerUrl)}
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono text-[11px] text-[#64748B] hover:text-[#1D4ED8]"
                            >
                              {shortAddress(r.payee)}
                            </a>
                          </td>
                          <td className="px-3 py-3 align-top">
                            <div className="font-medium text-[#0F172A]">#{r.sessionId.toString()}</div>
                            <div className="max-w-[100px] truncate text-[11px] text-[#64748B]">
                              {sess?.label ?? "Agent"}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right align-top font-mono font-semibold text-[#0F172A] tabular-nums whitespace-nowrap">
                            {formatTusd8(r.amount)} <span className="font-normal text-[#64748B]">tUSD8</span>
                          </td>
                          <td className="px-3 py-3 text-right align-top font-mono text-[11px] text-[#64748B] tabular-nums whitespace-nowrap">
                            {formatTimestamp(r.timestamp)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Live Invoice Idempotency Verifier */}
            <div className="border-t border-[#E2E6EC] bg-[#F8FAFC] p-4">
              <form onSubmit={handleInvoiceLookup} className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#64748B]" />
                  <input
                    type="text"
                    value={invoiceQuery}
                    onChange={(e) => setInvoiceQuery(e.target.value)}
                    placeholder="Verify invoice receipt on-chain (e.g. INV-CW-1001)"
                    className="w-full rounded-md border border-[#CBD5E1] bg-white py-1.5 pr-3 pl-8 font-mono text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={checkingInvoice || !invoiceQuery.trim()}
                  className="rounded-md bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
                >
                  {checkingInvoice ? "Checking…" : "Verify paymentOf()"}
                </button>
              </form>

              {invoiceResult?.checked && (
                <div className="mt-2.5 text-xs">
                  {invoiceResult.error ? (
                    <span className="text-[#BE123C]">{invoiceResult.error}</span>
                  ) : invoiceResult.paid && invoiceResult.receipt ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-[#CCFBF1] bg-[#F0FDFA] px-3 py-2 text-[#0F766E]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span className="font-semibold">Settled on-chain:</span>
                      <span className="font-mono tabular-nums">
                        Receipt #{invoiceResult.receipt.id.toString()} ·{" "}
                        {formatTusd8(invoiceResult.receipt.amount)} tUSD8 →{" "}
                        {shortAddress(invoiceResult.receipt.payee)}
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-md border border-[#E2E6EC] bg-white px-3 py-2 text-[#475569]">
                      Invoice <span className="font-mono font-semibold">{invoiceQuery.trim()}</span> has not
                      been settled yet (eligible for first-time payment).
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {deployment.seedTxs.length > 0 && (
            <div className="rounded-xl border border-[#E2E6EC] bg-white p-4">
              <div className="text-xs font-semibold text-[#0F172A]">
                Verified Aevum Main Deployment Transactions
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {deployment.seedTxs.map((tx) => (
                  <a
                    key={tx.hash}
                    href={explorerTxUrl(tx.hash, deployment.explorerUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] text-[#475569] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                  >
                    {tx.label}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
