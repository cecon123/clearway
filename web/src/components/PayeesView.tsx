import { useState } from "react";
import { CheckCircle2, ExternalLink, Plus, SearchCheck, ShieldAlert, XCircle } from "lucide-react";
import type { Address } from "viem";
import { explorerAddressUrl } from "../config/aevum";
import { CLEARWAY_REGISTRY_ABI } from "../lib/abi";
import {
  getLegacyGasPrice,
  getLegacyWalletClient,
  getPublicClient,
  type TreasurySnapshot,
} from "../lib/client";
import { formatTimestamp, shortAddress } from "../lib/format";

interface PayeesViewProps {
  snapshot: TreasurySnapshot;
  walletAddress: Address | null;
  onRefresh: () => void;
}

export function PayeesView({ snapshot, walletAddress, onRefresh }: PayeesViewProps) {
  const { payees, overview, deployment } = snapshot;
  const isOwner =
    walletAddress !== null && walletAddress.toLowerCase() === overview.owner.toLowerCase();

  // Confirmation of Payee interactive check
  const [checkHandle, setCheckHandle] = useState<string>(payees[0]?.handle ?? "acme.cloud");
  const [checkWallet, setCheckWallet] = useState<string>(payees[0]?.wallet ?? "");
  const [checkResult, setCheckResult] = useState<{
    matched: boolean;
    registeredWallet: Address;
    active: boolean;
  } | null>(null);
  const [checking, setChecking] = useState(false);

  // Register form
  const [newHandle, setNewHandle] = useState("");
  const [newWallet, setNewWallet] = useState("");
  const [newCategory, setNewCategory] = useState("Cloud & API Vendor");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function runCopCheck(e: React.FormEvent) {
    e.preventDefault();
    if (!checkHandle.trim() || !checkWallet.trim()) return;
    setChecking(true);
    try {
      const client = getPublicClient(deployment);
      const [registeredWallet, active] = await client.readContract({
        address: deployment.registry,
        abi: CLEARWAY_REGISTRY_ABI,
        functionName: "resolvePayee",
        args: [checkHandle.trim()],
      });
      const matched =
        active &&
        registeredWallet.toLowerCase() === checkWallet.trim().toLowerCase();
      setCheckResult({ matched, registeredWallet, active });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!walletAddress) return;
    setBusy(true);
    setStatus(null);
    try {
      const wallet = await getLegacyWalletClient(walletAddress);
      const gasPrice = await getLegacyGasPrice(deployment);
      const hash = await wallet.writeContract({
        address: deployment.registry,
        abi: CLEARWAY_REGISTRY_ABI,
        functionName: "registerPayee",
        args: [newHandle.trim(), newWallet.trim() as Address, newCategory.trim()],
        type: "legacy",
        gasPrice,
      });
      await getPublicClient(deployment).waitForTransactionReceipt({ hash });
      setStatus(`Verified payee "${newHandle.trim()}" registered on Aevum: ${hash}`);
      setNewHandle("");
      setNewWallet("");
      onRefresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(handle: string) {
    if (!walletAddress) return;
    setBusy(true);
    setStatus(null);
    try {
      const wallet = await getLegacyWalletClient(walletAddress);
      const gasPrice = await getLegacyGasPrice(deployment);
      const hash = await wallet.writeContract({
        address: deployment.registry,
        abi: CLEARWAY_REGISTRY_ABI,
        functionName: "revokePayee",
        args: [handle],
        type: "legacy",
        gasPrice,
      });
      await getPublicClient(deployment).waitForTransactionReceipt({ hash });
      setStatus(`Payee "${handle}" revoked on-chain: ${hash}`);
      onRefresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Live Confirmation of Payee Verifier */}
      <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <SearchCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8]" />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
              Confirmation of Payee Registry
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#475569]">
              Verify a merchant&apos;s handle against its registered on-chain wallet before sending{" "}
              <span className="font-mono">tUSD8</span>. Prevents address-poisoning, spoofed invoices,
              and prompt-injected destination swaps.
            </p>
          </div>
        </div>

        <form onSubmit={runCopCheck} className="mt-4 grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-medium text-[#64748B]">Payee Handle</label>
            <input
              type="text"
              value={checkHandle}
              onChange={(e) => setCheckHandle(e.target.value)}
              placeholder="acme.cloud"
              className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-medium text-[#64748B]">Expected Wallet Address</label>
            <input
              type="text"
              value={checkWallet}
              onChange={(e) => setCheckWallet(e.target.value)}
              placeholder="0x..."
              className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div className="flex items-end gap-2 sm:col-span-3">
            <button
              type="submit"
              disabled={checking}
              className="w-full rounded-md bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
            >
              {checking ? "Verifying…" : "Verify Payee"}
            </button>
          </div>
        </form>

        <div className="mt-2.5 flex flex-wrap gap-2">
          {payees[0] && (
            <button
              type="button"
              onClick={() => {
                setCheckHandle(payees[0].handle);
                setCheckWallet(payees[0].wallet);
              }}
              className="text-[11px] font-medium text-[#0F766E] hover:underline"
            >
              Load valid match ({payees[0].handle})
            </button>
          )}
          <span className="text-[#CBD5E1]">|</span>
          <button
            type="button"
            onClick={() => {
              setCheckHandle(payees[0]?.handle ?? "acme.cloud");
              setCheckWallet("0xdead00000000000000000000000000000000beef");
            }}
            className="text-[11px] font-medium text-[#BE123C] hover:underline"
          >
            Test spoofed invoice wallet (mismatch)
          </button>
        </div>

        {checkResult && (
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
              checkResult.matched
                ? "border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E]"
                : "border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]"
            }`}
          >
            {checkResult.matched ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div>
              <div className="font-bold">
                {checkResult.matched
                  ? "Confirmation of Payee: EXACT MATCH"
                  : "Confirmation of Payee: MISMATCH — DO NOT SEND"}
              </div>
              <div className="mt-0.5 font-mono text-[11px]">
                Registered wallet for &quot;{checkHandle.trim()}&quot;:{" "}
                {checkResult.registeredWallet === "0x0000000000000000000000000000000000000000"
                  ? "Not registered"
                  : checkResult.registeredWallet}
              </div>
            </div>
          </div>
        )}
      </section>

      {status && (
        <div className="rounded-lg border border-[#E2E6EC] bg-white p-3.5 font-mono text-xs break-all text-[#0F172A]">
          {status}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Directory */}
        <section className="min-w-0 overflow-hidden rounded-xl border border-[#E2E6EC] bg-white lg:col-span-8">
          <div className="border-b border-[#E2E6EC] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Registered Payees ({payees.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  <th className="px-4 py-3">Handle</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Wallet</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {payees.map((p) => (
                  <tr key={p.handle} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0F172A]">{p.handle}</td>
                    <td className="px-4 py-3 text-[#475569]">{p.category}</td>
                    <td className="px-4 py-3">
                      <a
                        href={explorerAddressUrl(p.wallet, deployment.explorerUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[#1D4ED8] hover:underline"
                      >
                        {shortAddress(p.wallet)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          p.active
                            ? "bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]"
                            : "bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]"
                        }`}
                      >
                        {p.active ? `Verified · ${formatTimestamp(p.verifiedAt)}` : "Revoked"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.active && (
                        <button
                          type="button"
                          onClick={() => handleRevoke(p.handle)}
                          disabled={!isOwner || busy}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#BE123C] hover:underline disabled:opacity-35"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Register Payee Form */}
        <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 lg:col-span-4">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#1D4ED8]" />
            <h2 className="text-sm font-semibold text-[#0F172A]">Register Verified Payee</h2>
          </div>
          <form onSubmit={handleRegister} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#475569]">Handle</label>
              <input
                type="text"
                value={newHandle}
                onChange={(e) => setNewHandle(e.target.value)}
                placeholder="openai.billing"
                required
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569]">Destination Address</label>
              <input
                type="text"
                value={newWallet}
                onChange={(e) => setNewWallet(e.target.value)}
                placeholder="0x..."
                required
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569]">Vendor Category</label>
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!isOwner || busy}
              className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-45"
            >
              {busy ? "Registering…" : "Register On-Chain"}
            </button>
            {!isOwner && (
              <p className="font-mono text-[11px] text-[#64748B]">
                Owner wallet required to add or revoke payees.
              </p>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
