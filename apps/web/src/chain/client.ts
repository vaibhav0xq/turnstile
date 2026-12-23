import { type Chain, createPublicClient, custom, defineChain, type PublicClient } from "viem";
import { demoProvider } from "../demo/client.ts";
import { DEMO_CHAIN_ID } from "../demo/constants.ts";

export const demoChain: Chain = defineChain({
  id: DEMO_CHAIN_ID,
  name: "Turnstile demo chain",
  nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
  rpcUrls: { default: { http: [] } },
  testnet: true,
});

/** Reads and signed transactions both go to the chain in this browser; nothing leaves the page. */
export const demoTransport = custom(demoProvider);

// Blocks land as soon as there is a transaction, so receipts are polled quickly.
export const publicClient: PublicClient = createPublicClient({
  chain: demoChain,
  transport: demoTransport,
  pollingInterval: 100,
});
