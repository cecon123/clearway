import { defineChain, type Address } from "viem";

export const AEVUM_RPC_URL = "https://rpc-test.qday.info";
export const AEVUM_EXPLORER_URL = "https://explorer-test.qday.info";
export const TUSD8_ADDRESS: Address = "0x456569838f1d43009A91ebA4263147Afd7233483";
export const TUSD8_DECIMALS = 6;

export const TUSD8_EIP712_DOMAIN = {
  name: "tUSD8",
  version: "2",
  chainId: 44005,
  verifyingContract: TUSD8_ADDRESS,
} as const;

export const AEVUM_CHAIN = defineChain({
  id: 44005,
  name: "QDay Aevum Testnet",
  nativeCurrency: {
    name: "Test QDAY",
    symbol: "tQDAY",
    decimals: 18,
  },
  rpcUrls: {
    default: { http: [AEVUM_RPC_URL] },
  },
  blockExplorers: {
    default: { name: "Aevum Explorer", url: AEVUM_EXPLORER_URL },
  },
  testnet: true,
});

export interface DeploymentConfig {
  chainId: number;
  rpcUrl: string;
  explorerUrl: string;
  token: Address;
  registry: Address;
  vault: Address;
  deployer: Address;
  deployedBlock: number;
  seedTxs: {
    label: string;
    hash: string;
  }[];
}

// Canonical Aevum (44005) deployment — updated immediately after live broadcast.
export const DEFAULT_DEPLOYMENT: DeploymentConfig = {
  chainId: 44005,
  rpcUrl: AEVUM_RPC_URL,
  explorerUrl: AEVUM_EXPLORER_URL,
  token: TUSD8_ADDRESS,
  registry: "0x0000000000000000000000000000000000000000",
  vault: "0x0000000000000000000000000000000000000000",
  deployer: "0xb08C496C6b3A83E32DA9f093551ea2F722F5233D",
  deployedBlock: 0,
  seedTxs: [],
};

export function getActiveDeployment(): DeploymentConfig {
  if (typeof window === "undefined") return DEFAULT_DEPLOYMENT;
  const params = new URLSearchParams(window.location.search);
  const rpc = params.get("rpc");
  const vault = params.get("vault") as Address | null;
  const registry = params.get("registry") as Address | null;
  const token = params.get("token") as Address | null;

  return {
    ...DEFAULT_DEPLOYMENT,
    rpcUrl: rpc || DEFAULT_DEPLOYMENT.rpcUrl,
    vault: vault && vault.startsWith("0x") ? vault : DEFAULT_DEPLOYMENT.vault,
    registry: registry && registry.startsWith("0x") ? registry : DEFAULT_DEPLOYMENT.registry,
    token: token && token.startsWith("0x") ? token : DEFAULT_DEPLOYMENT.token,
  };
}

export function explorerAddressUrl(addr: string, base = AEVUM_EXPLORER_URL): string {
  return `${base}/address/${addr}`;
}

export function explorerTxUrl(hash: string, base = AEVUM_EXPLORER_URL): string {
  return `${base}/tx/${hash}`;
}
