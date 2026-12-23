// The demo chain's fixed facts. It is not Monad testnet and says so with its own chain id, which also keeps
// anything signed here (forward requests, entry codes, transactions) worthless on a real network.
import type { Address, Hex } from "viem";

export const DEMO_CHAIN_ID = 1_014_300;
/** Where the same contracts live for real: Monad testnet, verified on MonadVision. */
export const MONAD_EXPLORER = "https://testnet.monadvision.com";

export const GAS_PRICE = 50_000_000_000n;
export const DRIP_WEI = 10n ** 18n;

/**
 * Public keys to nothing: these sign only on the demo chain, inside the visitor's own browser. The gate key
 * holds GATE_ROLE on demo events; the relayer pays demo gas.
 */
export const GATE_KEY: Hex = "0x7475726e7374696c652d64656d6f2d676174652d6b65792d6e6f2d76616c7565";
export const RELAYER: Address = "0x00000000000000000000000000000000de300001";

/** Gas a sponsored call may ask for, per action; the same allow-list the hosted relayer enforced. */
export const RELAY_GAS = {
  buy: 200_000,
  buyListing: 200_000,
  bindDoorKey: 110_000,
  list: 90_000,
  delist: 40_000,
} as const;

/** After this long the demo starts over, so its nights are always ahead of whoever opens it. */
export const EPOCH_MAX_AGE_MS = 14 * 86_400_000;
