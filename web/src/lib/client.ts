import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseGwei,
  type Address,
  type Hex,
} from "viem";
import { AEVUM_CHAIN, getActiveDeployment, type DeploymentConfig } from "../config/aevum";
import { CLEARWAY_REGISTRY_ABI, CLEARWAY_VAULT_ABI, TUSD8_ABI } from "./abi";
import { explainClearwayError, type DecodedGuardrailError } from "./format";

export interface VaultOverviewData {
  owner: Address;
  token: Address;
  payeeRegistry: Address;
  paused: boolean;
  balance: bigint;
  totalDeposited: bigint;
  totalPaidOut: bigint;
  activeSessionCount: bigint;
  totalSessionCount: bigint;
  receiptCount: bigint;
}

export interface SessionPolicyData {
  id: bigint;
  signer: Address;
  label: string;
  maxPerTx: bigint;
  epochBudget: bigint;
  epochDuration: bigint;
  epochStart: bigint;
  epochSpent: bigint;
  expiresAt: bigint;
  requireVerifiedPayee: boolean;
  strictAllowlist: boolean;
  active: boolean;
  totalSpent: bigint;
  txCount: number;
  allowlist: Address[];
}

export interface PaymentReceiptData {
  id: bigint;
  sessionId: bigint;
  signer: Address;
  payee: Address;
  amount: bigint;
  invoiceRef: string;
  memo: string;
  timestamp: bigint;
}

export interface PayeeRecordData {
  handle: string;
  wallet: Address;
  category: string;
  registrar: Address;
  verifiedAt: bigint;
  active: boolean;
}

export interface TreasurySnapshot {
  deployment: DeploymentConfig;
  blockNumber: bigint;
  overview: VaultOverviewData;
  sessions: SessionPolicyData[];
  receipts: PaymentReceiptData[];
  payees: PayeeRecordData[];
  fetchedAt: number;
}

export function getPublicClient(deployment = getActiveDeployment()) {
  return createPublicClient({
    chain: AEVUM_CHAIN,
    transport: http(deployment.rpcUrl, { timeout: 15_000 }),
  });
}

export async function fetchTreasurySnapshot(deployment = getActiveDeployment()): Promise<TreasurySnapshot> {
  const client = getPublicClient(deployment);

  const [blockNumber, overview, rawSessions, receipts, payees] = await Promise.all([
    client.getBlockNumber(),
    client.readContract({
      address: deployment.vault,
      abi: CLEARWAY_VAULT_ABI,
      functionName: "getVaultOverview",
    }),
    client.readContract({
      address: deployment.vault,
      abi: CLEARWAY_VAULT_ABI,
      functionName: "getSessions",
    }),
    client.readContract({
      address: deployment.vault,
      abi: CLEARWAY_VAULT_ABI,
      functionName: "getReceipts",
      args: [0n, 30n],
    }),
    client.readContract({
      address: deployment.registry,
      abi: CLEARWAY_REGISTRY_ABI,
      functionName: "getAllPayees",
    }),
  ]);

  const allowlists = await Promise.all(
    rawSessions.map(async (s) => {
      const [, list] = await client.readContract({
        address: deployment.vault,
        abi: CLEARWAY_VAULT_ABI,
        functionName: "getSession",
        args: [s.id],
      });
      return [...list];
    })
  );

  const sessions: SessionPolicyData[] = rawSessions.map((s, idx) => ({
    ...s,
    allowlist: allowlists[idx] || [],
  }));

  return {
    deployment,
    blockNumber,
    overview: { ...overview },
    sessions,
    receipts: receipts.map((r) => ({ ...r })),
    payees: payees.map((p) => ({ ...p })),
    fetchedAt: Date.now(),
  };
}

export interface SimulationOutcome {
  ok: boolean;
  receiptId?: bigint;
  error?: DecodedGuardrailError;
  rawMessage?: string;
}

export async function simulateAgentPaymentOnChain(params: {
  deployment?: DeploymentConfig;
  caller: Address;
  sessionId: bigint;
  payee: Address;
  amount: bigint;
  invoiceRef: string;
  memo: string;
}): Promise<SimulationOutcome> {
  const deployment = params.deployment || getActiveDeployment();
  const client = getPublicClient(deployment);

  try {
    const { result } = await client.simulateContract({
      address: deployment.vault,
      abi: CLEARWAY_VAULT_ABI,
      functionName: "executeAgentPayment",
      args: [params.sessionId, params.payee, params.amount, params.invoiceRef, params.memo],
      account: params.caller,
    });
    return { ok: true, receiptId: result };
  } catch (err) {
    if (err instanceof BaseError) {
      const revertErr = err.walk((e) => e instanceof ContractFunctionRevertedError);
      if (revertErr instanceof ContractFunctionRevertedError) {
        const errorName = revertErr.data?.errorName ?? "";
        const args = revertErr.data?.args;
        return {
          ok: false,
          error: explainClearwayError(errorName, args),
          rawMessage: revertErr.shortMessage,
        };
      }
      return {
        ok: false,
        error: explainClearwayError("", undefined),
        rawMessage: err.shortMessage,
      };
    }
    return {
      ok: false,
      error: explainClearwayError("", undefined),
      rawMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchWalletBalances(account: Address, deployment = getActiveDeployment()) {
  const client = getPublicClient(deployment);
  const [tqday, tusd8, allowance] = await Promise.all([
    client.getBalance({ address: account }),
    client.readContract({
      address: deployment.token,
      abi: TUSD8_ABI,
      functionName: "balanceOf",
      args: [account],
    }),
    client.readContract({
      address: deployment.token,
      abi: TUSD8_ABI,
      functionName: "allowance",
      args: [account, deployment.vault],
    }),
  ]);
  return { tqday, tusd8, allowance };
}

interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

export function getInjectedProvider(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  return eth ?? null;
}

export async function connectAevumWallet(): Promise<Address> {
  const provider = getInjectedProvider();
  if (!provider) {
    throw new Error("No EVM browser wallet detected. Install MetaMask or Rabby, or run the live eth_call simulator without a wallet.");
  }

  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as Address[];
  if (!accounts?.length) throw new Error("No account authorized in wallet.");

  const chainHex = "0xabe5"; // 44005
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chainHex }],
    });
  } catch (err: unknown) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainHex,
            chainName: AEVUM_CHAIN.name,
            nativeCurrency: AEVUM_CHAIN.nativeCurrency,
            rpcUrls: [AEVUM_CHAIN.rpcUrls.default.http[0]],
            blockExplorerUrls: [AEVUM_CHAIN.blockExplorers.default.url],
          },
        ],
      });
    } else {
      throw err;
    }
  }

  return accounts[0];
}

export async function getLegacyWalletClient(account: Address) {
  const provider = getInjectedProvider();
  if (!provider) throw new Error("Browser wallet not connected.");
  return createWalletClient({
    account,
    chain: AEVUM_CHAIN,
    transport: custom(provider),
  });
}

export async function getLegacyGasPrice(deployment = getActiveDeployment()): Promise<bigint> {
  try {
    const gp = await getPublicClient(deployment).getGasPrice();
    return gp > 0n ? gp : parseGwei("1");
  } catch {
    return parseGwei("1");
  }
}

export function randomBytes32(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return ("0x" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")) as Hex;
}
