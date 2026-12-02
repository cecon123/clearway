import { useState } from "react";
import { ArrowDownToLine, ExternalLink, FileSignature, Layers } from "lucide-react";
import { parseSignature, type Address, type Hex } from "viem";
import { explorerAddressUrl, TUSD8_EIP712_DOMAIN } from "../config/aevum";
import { CLEARWAY_VAULT_ABI, TUSD8_ABI } from "../lib/abi";
import {
  getLegacyGasPrice,
  getLegacyWalletClient,
  getPublicClient,
  randomBytes32,
  type TreasurySnapshot,
} from "../lib/client";
import { buildEip3009ReceiveTypedData, formatTusd8, parseTusd8 } from "../lib/format";

interface DepositProtocolViewProps {
  snapshot: TreasurySnapshot;
  walletAddress: Address | null;
  walletTusd8: bigint | null;
  onRefresh: () => void;
}

export function DepositProtocolView({
  snapshot,
  walletAddress,
  walletTusd8,
  onRefresh,
}: DepositProtocolViewProps) {
  const { deployment, overview } = snapshot;

  const [amountInput, setAmountInput] = useState("1.00");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [signedAuth, setSignedAuth] = useState<{
    from: Address;
    value: bigint;
    validAfter: bigint;
    validBefore: bigint;
    nonce: Hex;
    v: number;
    r: Hex;
    s: Hex;
  } | null>(null);

  async function handleStandardDeposit() {
    if (!walletAddress) return;
    setBusy(true);
    setStatus(null);
    try {
      const amount = parseTusd8(amountInput);
      const wallet = await getLegacyWalletClient(walletAddress);
      const client = getPublicClient(deployment);
      const gasPrice = await getLegacyGasPrice(deployment);

      const allowance = await client.readContract({
        address: deployment.token,
        abi: TUSD8_ABI,
        functionName: "allowance",
        args: [walletAddress, deployment.vault],
      });

      if (allowance < amount) {
        setStatus("Step 1/2: Approving tUSD8 spend (legacy tx)…");
        const approveHash = await wallet.writeContract({
          address: deployment.token,
          abi: TUSD8_ABI,
          functionName: "approve",
          args: [deployment.vault, amount],
          type: "legacy",
          gasPrice,
        });
        await client.waitForTransactionReceipt({ hash: approveHash });
      }

      setStatus("Step 2/2: Depositing tUSD8 into ClearwayVault…");
      const depHash = await wallet.writeContract({
        address: deployment.vault,
        abi: CLEARWAY_VAULT_ABI,
        functionName: "deposit",
        args: [amount],
        type: "legacy",
        gasPrice,
      });
      await client.waitForTransactionReceipt({ hash: depHash });
      setStatus(`Deposit confirmed on QDay Aevum: ${depHash}`);
      onRefresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignEip3009() {
    if (!walletAddress) return;
    setBusy(true);
    setStatus(null);
    try {
      const value = parseTusd8(amountInput);
      const now = BigInt(Math.floor(Date.now() / 1000));
      const validAfter = now - 60n;
      const validBefore = now + 3600n;
      const nonce = randomBytes32();

      const typedData = buildEip3009ReceiveTypedData({
        from: walletAddress,
        to: deployment.vault,
        value,
        validAfter,
        validBefore,
        nonce,
      });

      const wallet = await getLegacyWalletClient(walletAddress);
      const sig = await wallet.signTypedData(typedData);
      const parsed = parseSignature(sig);
      const v = parsed.v ? Number(parsed.v) : parsed.yParity + 27;

      setSignedAuth({
        from: walletAddress,
        value,
        validAfter,
        validBefore,
        nonce,
        v,
        r: parsed.r,
        s: parsed.s,
      });
      setStatus("EIP-3009 ReceiveWithAuthorization signed off-chain (0 tQDAY spent). Ready to submit or relay!");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRelayEip3009() {
    if (!walletAddress || !signedAuth) return;
    setBusy(true);
    setStatus(null);
    try {
      const wallet = await getLegacyWalletClient(walletAddress);
      const gasPrice = await getLegacyGasPrice(deployment);
      const hash = await wallet.writeContract({
        address: deployment.vault,
        abi: CLEARWAY_VAULT_ABI,
        functionName: "depositWithAuthorization",
        args: [
          signedAuth.from,
          signedAuth.value,
          signedAuth.validAfter,
          signedAuth.validBefore,
          signedAuth.nonce,
          signedAuth.v,
          signedAuth.r,
          signedAuth.s,
        ],
        type: "legacy",
        gasPrice,
      });
      await getPublicClient(deployment).waitForTransactionReceipt({ hash });
      setStatus(`EIP-3009 gasless deposit settled in 1 transaction: ${hash}`);
      setSignedAuth(null);
      onRefresh();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Fund Vault Card */}
        <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-center gap-2">
            <ArrowDownToLine className="h-4 w-4 text-[#1D4ED8]" />
            <h1 className="text-base font-bold text-[#0F172A]">Fund Treasury Vault (tUSD8)</h1>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#475569]">
            Deposit native <span className="font-mono font-medium">tUSD8</span> (6 decimals) using
            either a standard ERC-20 transfer or a single-signature{" "}
            <span className="font-mono font-medium">EIP-3009 receiveWithAuthorization</span>{" "}
            (zero prior approve transaction required).
          </p>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-[#475569]">Deposit Amount (tUSD8)</label>
              {walletTusd8 !== null && (
                <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                  Wallet balance: {formatTusd8(walletTusd8)} tUSD8
                </span>
              )}
            </div>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="flex-1 rounded-md border border-[#CBD5E1] px-3 py-2 font-mono text-sm font-medium text-[#0F172A] tabular-nums focus:border-[#1D4ED8] focus:outline-none"
              />
              {["0.50", "1.00", "2.00"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(preset)}
                  className="rounded-md border border-[#E2E6EC] bg-[#F8FAFC] px-2.5 py-2 font-mono text-xs font-medium text-[#475569] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleSignEip3009}
              disabled={!walletAddress || busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-45"
            >
              <FileSignature className="h-3.5 w-3.5" />
              Sign EIP-3009 Gasless Auth
            </button>
            <button
              type="button"
              onClick={handleStandardDeposit}
              disabled={!walletAddress || busy}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] hover:bg-[#F6F7F9] disabled:opacity-45"
            >
              Approve + Standard Deposit
            </button>
          </div>

          {!walletAddress && (
            <p className="mt-3 font-mono text-[11px] text-[#64748B]">
              Connect a wallet on QDay Aevum (Chain ID 44005) to sign EIP-3009 authorizations or deposit tUSD8.
            </p>
          )}

          {signedAuth && (
            <div className="mt-4 space-y-2.5 rounded-lg border border-[#CCFBF1] bg-[#F0FDFA] p-3.5">
              <div className="text-xs font-semibold text-[#0F766E]">
                EIP-3009 Authorization Signed (Ready to Relay)
              </div>
              <div className="font-mono text-[11px] break-all text-[#115E59]">
                nonce: {signedAuth.nonce} · v={signedAuth.v}
              </div>
              <button
                type="button"
                onClick={handleRelayEip3009}
                disabled={busy}
                className="rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
              >
                Relay depositWithAuthorization() On-Chain
              </button>
            </div>
          )}

          {status && (
            <div className="mt-4 rounded-md border border-[#E2E6EC] bg-[#F8FAFC] p-3 font-mono text-[11px] break-all text-[#0F172A]">
              {status}
            </div>
          )}
        </section>

        {/* Verified Protocol & Aevum Engineering Spec */}
        <section className="rounded-xl border border-[#E2E6EC] bg-white p-5 sm:p-6 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[#0F766E]" />
            <h2 className="text-base font-bold text-[#0F172A]">Aevum Network &amp; Contracts</h2>
          </div>
          <p className="mt-1 text-xs text-[#475569]">
            Engineered natively for QDay Aevum&apos;s Shanghai EVM, legacy Type-0 transactions, and
            6-decimal <span className="font-mono">tUSD8</span> EIP-3009 domain.
          </p>

          <dl className="mt-4 divide-y divide-[#F1F5F9] text-xs">
            {[
              { label: "ClearwayVault", value: deployment.vault, isAddr: true },
              { label: "ClearwayPayeeRegistry", value: deployment.registry, isAddr: true },
              { label: "tUSD8 Stablecoin (6 dec)", value: deployment.token, isAddr: true },
              { label: "Treasury Owner", value: overview.owner, isAddr: true },
              { label: "Network / EVM Target", value: "QDay Aevum · Chain 44005 · Shanghai EVM", isAddr: false },
              {
                label: "tUSD8 EIP-712 Domain",
                value: `name="${TUSD8_EIP712_DOMAIN.name}", version="${TUSD8_EIP712_DOMAIN.version}"`,
                isAddr: false,
              },
            ].map((row) => (
              <div key={row.label} className="flex flex-col justify-between gap-1 py-2.5 sm:flex-row sm:items-center">
                <dt className="font-medium text-[#64748B]">{row.label}</dt>
                <dd className="font-mono text-[11px] text-[#0F172A]">
                  {row.isAddr ? (
                    <a
                      href={explorerAddressUrl(row.value, deployment.explorerUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline"
                    >
                      {row.value}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ) : (
                    row.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
