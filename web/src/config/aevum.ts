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

// Canonical Aevum (44005) deployment — live verified on Blockscout.
export const DEFAULT_DEPLOYMENT: DeploymentConfig = {
  chainId: 44005,
  rpcUrl: AEVUM_RPC_URL,
  explorerUrl: AEVUM_EXPLORER_URL,
  token: TUSD8_ADDRESS,
  registry: "0xdBd279345413AC0A60892f18D66D032cECeC4fA2",
  vault: "0xF8D80C2E60e4B9E15eeD918a4330aEa36577c2dE",
  deployer: "0xb08C496C6b3A83E32DA9f093551ea2F722F5233D",
  deployedBlock: 4653194,
  seedTxs: [
    {
      label: "Deploy ClearwayVault",
      hash: "0xc90b0ca5ea1b507ee80117176304444613a9ecc25e0a13d71081061a2fc38542",
    },
    {
      label: "Deploy PayeeRegistry",
      hash: "0xcd91580c313d3dd2c821fb53f709a25048d7390ec0c05fa83ed8c45f234391a7",
    },
    {
      label: "Deposit 3.50 tUSD8",
      hash: "0x428e25eb1adbdf39f23727994798cf93818002b5accf064d42f5cdf413a664ee",
    },
    {
      label: "Settle INV-CW-1001",
      hash: "0x9112c69ffd0bc7177402a4b3b64c19a38194846c6729b940ffa7e03b182d7e3a",
    },
    {
      label: "Settle INV-CW-1002",
      hash: "0x20deaa8bbaba22122ed8504e9fedab2b9a84d7aaf52833d8dcf6f77c7c2fa488",
    },
    {
      label: "Settle INV-CW-1003",
      hash: "0x4d7a3c7539ce2a65b7b8bd81668deff8abf88240b131b69173925a0039da04a9",
    },
  ],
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
