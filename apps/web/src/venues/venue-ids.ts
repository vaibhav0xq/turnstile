import { keccak256, stringToBytes } from "viem";

/** On-chain `venue` ids of the two authored houses. */
export const VENUE_IDS = {
  club: keccak256(stringToBytes("venue:metropolis-club:v1")),
  theatre: keccak256(stringToBytes("venue:metropolis-theatre:v1")),
} as const;
