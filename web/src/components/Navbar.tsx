import { RefreshCw, ShieldAlert, Wallet } from "lucide-react";
import { formatTusd8, shortAddress } from "../lib/format";

export type RouteId = "overview" | "agent" | "sessions" | "payees" | "deposit";

const NAV_ITEMS: { id: RouteId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "agent", label: "Agent Guardrails" },
  { id: "sessions", label: "Sessions" },
  { id: "payees", label: "Payees" },
  { id: "deposit", label: "Deposit & Protocol" },
];

interface NavbarProps {
  route: RouteId;
  onNavigate: (r: RouteId) => void;
  blockNumber: bigint | null;
  paused: boolean;
  loading: boolean;
  onRefresh: () => void;
  walletAddress: string | null;
  walletTusd8: bigint | null;
  onConnect: () => void;
  connecting: boolean;
}

export function Navbar({
  route,
  onNavigate,
  blockNumber,
  paused,
  loading,
  onRefresh,
  walletAddress,
  walletTusd8,
  onConnect,
  connecting,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate("overview")}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <img src="./favicon.svg" alt="Clearway" className="h-8 w-8 rounded-lg" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold tracking-tight text-[#0F172A]">Clearway</span>
                <span className="hidden rounded border border-[#E2E6EC] bg-[#F6F7F9] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#475569] sm:inline-block">
                  AEVUM 44005
                </span>
              </div>
              <div className="hidden items-center gap-1.5 font-mono text-[10px] text-[#64748B] sm:flex">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    paused ? "bg-[#BE123C]" : "bg-[#0F766E]"
                  }`}
                />
                {blockNumber ? `Block #${blockNumber.toLocaleString("en-US")}` : "Connecting RPC…"}
              </div>
            </div>
          </button>
        </div>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-[#EEF1F5] text-[#0F172A]"
                    : "text-[#475569] hover:bg-[#F6F7F9] hover:text-[#0F172A]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {paused && (
            <span className="hidden items-center gap-1 rounded-md border border-[#FECDD3] bg-[#FFF1F2] px-2 py-1 text-[11px] font-semibold text-[#BE123C] lg:inline-flex">
              <ShieldAlert className="h-3.5 w-3.5" />
              PAUSED
            </span>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh live Aevum state"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#E2E6EC] bg-white text-[#475569] transition-colors hover:bg-[#F6F7F9] hover:text-[#0F172A] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          {walletAddress ? (
            <div className="flex items-center gap-2 rounded-md border border-[#E2E6EC] bg-[#F6F7F9] px-3 py-1.5">
              <span className="h-2 w-2 rounded-full bg-[#0F766E]" />
              <span className="font-mono text-xs font-medium text-[#0F172A]">
                {shortAddress(walletAddress)}
              </span>
              {walletTusd8 !== null && (
                <span className="hidden border-l border-[#CBD5E1] pl-2 font-mono text-xs text-[#475569] tabular-nums sm:inline">
                  {formatTusd8(walletTusd8)} tUSD8
                </span>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              disabled={connecting}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E293B] disabled:opacity-50"
            >
              <Wallet className="h-3.5 w-3.5" />
              {connecting ? "Connecting…" : "Connect Wallet"}
            </button>
          )}
        </div>
      </div>

      {/* Mobile tab strip */}
      <div className="flex gap-1 overflow-x-auto border-t border-[#E2E6EC] bg-[#F6F7F9] px-3 py-1.5 md:hidden">
        {NAV_ITEMS.map((item) => {
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
                active ? "bg-white text-[#0F172A] shadow-xs" : "text-[#475569]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
