import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ExternalLink } from "lucide-react";
import type { Address } from "viem";
import { AgentSimulatorView } from "./components/AgentSimulatorView";
import { DepositProtocolView } from "./components/DepositProtocolView";
import { Navbar, type RouteId } from "./components/Navbar";
import { OverviewView } from "./components/OverviewView";
import { PayeesView } from "./components/PayeesView";
import { SessionsView } from "./components/SessionsView";
import { explorerAddressUrl, getActiveDeployment } from "./config/aevum";
import {
  connectAevumWallet,
  fetchTreasurySnapshot,
  fetchWalletBalances,
  type TreasurySnapshot,
} from "./lib/client";

function parseHashRoute(): RouteId {
  const raw = window.location.hash.replace(/^#\/?/, "").split("?")[0];
  if (raw === "agent" || raw === "sessions" || raw === "payees" || raw === "deposit") {
    return raw;
  }
  return "overview";
}

export default function App() {
  const [route, setRoute] = useState<RouteId>(() => parseHashRoute());
  const [snapshot, setSnapshot] = useState<TreasurySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [walletAddress, setWalletAddress] = useState<Address | null>(null);
  const [walletTusd8, setWalletTusd8] = useState<bigint | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [simSessionId, setSimSessionId] = useState<bigint | null>(null);

  const navigate = useCallback((next: RouteId) => {
    setRoute(next);
    window.location.hash = next === "overview" ? "#/" : `#/${next}`;
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dep = getActiveDeployment();
      const data = await fetchTreasurySnapshot(dep);
      setSnapshot(data);
      if (walletAddress) {
        const bal = await fetchWalletBalances(walletAddress, dep);
        setWalletTusd8(bal.tusd8);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query QDay Aevum RPC.");
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleConnect() {
    setConnecting(true);
    setWalletError(null);
    try {
      const addr = await connectAevumWallet();
      setWalletAddress(addr);
      const bal = await fetchWalletBalances(addr, getActiveDeployment());
      setWalletTusd8(bal.tusd8);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : "Wallet connection failed.");
    } finally {
      setConnecting(false);
    }
  }

  function handleJumpToSim(sid: bigint) {
    setSimSessionId(sid);
    navigate("agent");
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7F9] text-[#0F172A]">
      <Navbar
        route={route}
        onNavigate={navigate}
        blockNumber={snapshot?.blockNumber ?? null}
        paused={snapshot?.overview.paused ?? false}
        loading={loading}
        onRefresh={refresh}
        walletAddress={walletAddress}
        walletTusd8={walletTusd8}
        onConnect={handleConnect}
        connecting={connecting}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {walletError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-4 py-2.5 text-xs text-[#BE123C]">
            <span>{walletError}</span>
            <button
              type="button"
              onClick={() => setWalletError(null)}
              className="font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && !snapshot ? (
          <div className="rounded-xl border border-[#FECDD3] bg-white p-8 text-center">
            <AlertCircle className="mx-auto h-7 w-7 text-[#BE123C]" />
            <h2 className="mt-3 text-base font-bold text-[#0F172A]">
              Unable to reach Clearway contracts on QDay Aevum
            </h2>
            <p className="mx-auto mt-1.5 max-w-lg font-mono text-xs text-[#64748B]">{error}</p>
            <button
              type="button"
              onClick={refresh}
              className="mt-4 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
            >
              Retry Live RPC
            </button>
          </div>
        ) : !snapshot ? (
          <div className="space-y-4">
            <div className="h-36 animate-pulse rounded-xl border border-[#E2E6EC] bg-white" />
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-xl border border-[#E2E6EC] bg-white" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {route === "overview" && (
              <OverviewView
                snapshot={snapshot}
                onNavigate={navigate}
                onSelectSessionForSim={handleJumpToSim}
              />
            )}
            {route === "agent" && (
              <AgentSimulatorView
                snapshot={snapshot}
                initialSessionId={simSessionId}
                walletAddress={walletAddress}
                onRefresh={refresh}
              />
            )}
            {route === "sessions" && (
              <SessionsView
                snapshot={snapshot}
                walletAddress={walletAddress}
                onRefresh={refresh}
              />
            )}
            {route === "payees" && (
              <PayeesView
                snapshot={snapshot}
                walletAddress={walletAddress}
                onRefresh={refresh}
              />
            )}
            {route === "deposit" && (
              <DepositProtocolView
                snapshot={snapshot}
                walletAddress={walletAddress}
                walletTusd8={walletTusd8}
                onRefresh={refresh}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-[#E2E6EC] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-[#64748B] sm:flex-row sm:px-6">
          <div>
            <span className="font-semibold text-[#0F172A]">Clearway</span> · Non-custodial tUSD8 Agent
            Treasury on QDay Aevum (Chain 44005)
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            {snapshot && (
              <a
                href={explorerAddressUrl(snapshot.deployment.vault, snapshot.deployment.explorerUrl)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-[#1D4ED8]"
              >
                Aevum Explorer
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <a
              href="https://github.com/cecon123/clearway"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1D4ED8]"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
