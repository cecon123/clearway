import { useState } from "react";
import { KeyRound, Plus, ShieldAlert, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Address } from "viem";
import { CLEARWAY_VAULT_ABI } from "../lib/abi";
import {
  getLegacyGasPrice,
  getLegacyWalletClient,
  getPublicClient,
  type TreasurySnapshot,
} from "../lib/client";
import { formatDuration, formatTimestamp, formatTusd8, parseTusd8, shortAddress } from "../lib/format";

interface SessionsViewProps {
  snapshot: TreasurySnapshot;
  walletAddress: Address | null;
  onRefresh: () => void;
}

export function SessionsView({ snapshot, walletAddress, onRefresh }: SessionsViewProps) {
  const { overview, sessions, payees, deployment } = snapshot;
  const isOwner =
    walletAddress !== null && walletAddress.toLowerCase() === overview.owner.toLowerCase();

  const [label, setLabel] = useState("Operations Vendor Agent");
  const [signer, setSigner] = useState("");
  const [ephemeralPk, setEphemeralPk] = useState<string | null>(null);
  const [maxPerTx, setMaxPerTx] = useState("0.50");
  const [epochBudget, setEpochBudget] = useState("2.00");
  const [epochHours, setEpochHours] = useState("24");
  const [expiryDays, setExpiryDays] = useState("30");
  const [requireVerified, setRequireVerified] = useState(true);
  const [selectedAllowlist, setSelectedAllowlist] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const activePayees = payees.filter((p) => p.active);

  function handleGenerateKey() {
    const pk = generatePrivateKey();
    const acc = privateKeyToAccount(pk);
    setSigner(acc.address);
    setEphemeralPk(pk);
  }

  function toggleAllow(addr: string) {
    setSelectedAllowlist((prev) =>
      prev.includes(addr) ? prev.filter((a) => a !== addr) : [...prev, addr]
    );
  }

  async function handleTogglePause() {
    if (!walletAddress) return;
    setBusy(true);
    setStatus(null);
    try {
      const wallet = await getLegacyWalletClient(walletAddress);
      const gasPrice = await getLegacyGasPrice(deployment);
      const hash = await wallet.writeContract({
        address: deployment.vault,
        abi: CLEARWAY_VAULT_ABI,
        functionName: "setPaused",
        args: [!overview.paused],
        type: "legacy",
        gasPrice,
      });
      await getPublicClient(deployment).waitForTransactionReceipt({ hash });
      setStatus(`Kill switch updated (${!overview.paused ? "PAUSED" : "RESUMED"}): ${hash}`);
      onRefresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(sid: bigint) {
    if (!walletAddress) return;
    setBusy(true);
    setStatus(null);
    try {
      const wallet = await getLegacyWalletClient(walletAddress);
      const gasPrice = await getLegacyGasPrice(deployment);
      const hash = await wallet.writeContract({
        address: deployment.vault,
        abi: CLEARWAY_VAULT_ABI,
        functionName: "revokeSession",
        args: [sid],
        type: "legacy",
        gasPrice,
      });
      await getPublicClient(deployment).waitForTransactionReceipt({ hash });
      setStatus(`Session #${sid.toString()} revoked on-chain: ${hash}`);
      onRefresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    if (!walletAddress) return;
    setBusy(true);
    setStatus(null);
    try {
      const maxTxWei = parseTusd8(maxPerTx);
      const budgetWei = parseTusd8(epochBudget);
      const durationSec = BigInt(Math.max(1, Number(epochHours)) * 3600);
      const expiresAt = BigInt(Math.floor(Date.now() / 1000) + Math.max(1, Number(expiryDays)) * 86400);

      const wallet = await getLegacyWalletClient(walletAddress);
      const gasPrice = await getLegacyGasPrice(deployment);
      const hash = await wallet.writeContract({
        address: deployment.vault,
        abi: CLEARWAY_VAULT_ABI,
        functionName: "createSession",
        args: [
          signer.trim() as Address,
          label.trim(),
          maxTxWei,
          budgetWei,
          durationSec,
          expiresAt,
          requireVerified,
          selectedAllowlist as Address[],
        ],
        type: "legacy",
        gasPrice,
      });
      await getPublicClient(deployment).waitForTransactionReceipt({ hash });
      setStatus(`Session created on QDay Aevum: ${hash}`);
      setEphemeralPk(null);
      onRefresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Emergency Kill Switch Bar */}
      <section
        className={`rounded-xl border p-5 ${
          overview.paused
            ? "border-[#FECDD3] bg-[#FFF1F2]"
            : "border-[#E2E6EC] bg-white"
        }`}
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            {overview.paused ? (
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#BE123C]" />
            ) : (
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
            )}
            <div>
              <h1 className="text-base font-bold text-[#0F172A]">
                Emergency Treasury Kill Switch
              </h1>
              <p className="mt-0.5 text-xs text-[#475569]">
                One on-chain transaction from owner{" "}
                <span className="font-mono font-medium text-[#0F172A]">
                  {shortAddress(overview.owner)}
                </span>{" "}
                immediately freezes every active agent session while leaving owner custody intact.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleTogglePause}
            disabled={!isOwner || busy}
            className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors disabled:opacity-45 ${
              overview.paused
                ? "bg-[#0F766E] hover:bg-[#115E59]"
                : "bg-[#BE123C] hover:bg-[#9F1239]"
            }`}
          >
            {overview.paused ? "Resume All Agent Sessions" : "Engage Emergency Pause"}
          </button>
        </div>
        {!isOwner && (
          <p className="mt-2.5 font-mono text-[11px] text-[#64748B]">
            Connect owner wallet ({shortAddress(overview.owner)}) to toggle pause or modify session policies.
          </p>
        )}
      </section>

      {status && (
        <div className="rounded-lg border border-[#E2E6EC] bg-white p-3.5 font-mono text-xs break-all text-[#0F172A]">
          {status}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Existing Sessions */}
        <section className="min-w-0 space-y-3 lg:col-span-7">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Registered Agent Sessions ({sessions.length})
          </h2>
          {sessions.map((s) => {
            const pct =
              s.epochBudget > 0n ? Math.min(100, Number((s.epochSpent * 100n) / s.epochBudget)) : 0;
            return (
              <div key={s.id.toString()} className="rounded-xl border border-[#E2E6EC] bg-white p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-[#1D4ED8]" />
                      <h3 className="text-sm font-bold text-[#0F172A]">{s.label}</h3>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          s.active
                            ? "bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]"
                            : "bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]"
                        }`}
                      >
                        {s.active ? "Active" : "Revoked"}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-xs text-[#64748B]">
                      Session #{s.id.toString()} · Signer {s.signer}
                    </div>
                  </div>
                  {s.active && (
                    <button
                      type="button"
                      onClick={() => handleRevoke(s.id)}
                      disabled={!isOwner || busy}
                      className="inline-flex items-center gap-1 rounded-md border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-1.5 text-xs font-semibold text-[#BE123C] hover:bg-[#FFE4E6] disabled:opacity-40"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Revoke
                    </button>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-[#F8FAFC] p-3 text-xs">
                  <div>
                    <div className="text-[11px] text-[#64748B]">Per-Tx Cap</div>
                    <div className="mt-0.5 font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatTusd8(s.maxPerTx)} tUSD8
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">{formatDuration(s.epochDuration)}</div>
                    <div className="mt-0.5 font-mono font-semibold text-[#0F172A] tabular-nums">
                      {formatTusd8(s.epochSpent)} / {formatTusd8(s.epochBudget)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Expires</div>
                    <div className="mt-0.5 font-mono font-medium text-[#0F172A] tabular-nums">
                      {formatTimestamp(s.expiresAt)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EEF1F5]">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8]"
                    style={{ width: `${Math.max(pct, s.epochSpent > 0n ? 4 : 0)}%` }}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded bg-[#F0FDFA] px-2 py-0.5 font-medium text-[#0F766E]">
                    Confirmation of Payee: {s.requireVerifiedPayee ? "Mandatory" : "Optional"}
                  </span>
                  <span className="rounded bg-[#EFF6FF] px-2 py-0.5 font-medium text-[#1D4ED8]">
                    {s.strictAllowlist
                      ? `Strict Allowlist (${s.allowlist.length} payees)`
                      : "Any Verified Payee"}
                  </span>
                  <span className="rounded bg-[#F6F7F9] px-2 py-0.5 font-mono text-[#475569] tabular-nums">
                    {s.txCount.toString()} txs · {formatTusd8(s.totalSpent)} tUSD8 lifetime
                  </span>
                </div>
              </div>
            );
          })}
        </section>

        {/* Create Scoped Session Form */}
        <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#1D4ED8]" />
            <h2 className="text-sm font-semibold text-[#0F172A]">Issue New Scoped Agent Key</h2>
          </div>

          <form onSubmit={handleCreateSession} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#475569]">Agent Role Label</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-[#475569]">Agent Signer Address</label>
                <button
                  type="button"
                  onClick={handleGenerateKey}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                >
                  <Sparkles className="h-3 w-3" />
                  Generate ephemeral key
                </button>
              </div>
              <input
                type="text"
                value={signer}
                onChange={(e) => setSigner(e.target.value)}
                placeholder="0x..."
                required
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
              />
              {ephemeralPk && (
                <div className="mt-1.5 rounded border border-[#FDE68A] bg-[#FFFBEB] p-2 font-mono text-[10px] break-all text-[#92400E]">
                  Local ephemeral key (never sent to server — copy for agent runtime): {ephemeralPk}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#475569]">Per-Tx Cap (tUSD8)</label>
                <input
                  type="text"
                  value={maxPerTx}
                  onChange={(e) => setMaxPerTx(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569]">Epoch Budget (tUSD8)</label>
                <input
                  type="text"
                  value={epochBudget}
                  onChange={(e) => setEpochBudget(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#475569]">Epoch Window (hours)</label>
                <input
                  type="number"
                  min={1}
                  value={epochHours}
                  onChange={(e) => setEpochHours(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#475569]">Key Expiry (days)</label>
                <input
                  type="number"
                  min={1}
                  value={expiryDays}
                  onChange={(e) => setExpiryDays(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs tabular-nums focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#0F172A]">
              <input
                type="checkbox"
                checked={requireVerified}
                onChange={(e) => setRequireVerified(e.target.checked)}
                className="rounded border-[#CBD5E1]"
              />
              Require Confirmation of Payee (reject unverified addresses)
            </label>

            {activePayees.length > 0 && (
              <div>
                <div className="text-xs font-medium text-[#475569]">
                  Strict Vendor Allowlist (optional — leave unchecked for any verified payee)
                </div>
                <div className="mt-1.5 space-y-1.5">
                  {activePayees.map((p) => (
                    <label
                      key={p.handle}
                      className="flex items-center justify-between rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-2.5 py-1.5 text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedAllowlist.includes(p.wallet)}
                          onChange={() => toggleAllow(p.wallet)}
                        />
                        <span className="font-mono font-medium text-[#0F172A]">{p.handle}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B]">
                        {shortAddress(p.wallet)}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!isOwner || busy || !signer.trim()}
              className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-45"
            >
              {busy ? "Submitting Legacy Tx…" : "Create Scoped Session On-Chain"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
