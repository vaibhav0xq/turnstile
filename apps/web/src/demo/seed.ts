// Genesis: the contracts exactly as deployed on Monad testnet, the four nights that were on the bill, and an
// opening crowd so the rooms are not empty. The crowd is made up and the UI says so; its transactions are
// not: each seat, door key, resale and check-in below runs through the contracts like a visitor's would.
import { turnstileEventAbi, turnstileFactoryAbi } from "@turnstile/contracts/abi";
import { CREATIONS, DEPLOYER } from "@turnstile/contracts/bytecode";
import { entryTypedData } from "@turnstile/identity/entry";
import {
  type Address,
  decodeAbiParameters,
  encodeFunctionData,
  getAddress,
  type Hex,
  keccak256,
  parseEther,
  slice,
  stringToBytes,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { VENUE_IDS } from "../venues/venue-ids.ts";
import type { DemoChain, Receipt, TxInput } from "./chain.ts";
import { DEMO_CHAIN_ID, GATE_KEY, RELAYER } from "./constants.ts";

const DAY = 86_400;
const HOUR = 3_600;

export interface DemoDeployment {
  factory: Address;
  forwarder: Address;
  implementation: Address;
}

export function deployment(): DemoDeployment {
  const at = (name: string) => {
    const found = CREATIONS.find((creation) => creation.name === name);
    if (!found) throw new Error(`No ${name} in the exported bytecode`);
    return found.address as Address;
  };
  return { factory: at("factory"), forwarder: at("forwarder"), implementation: at("implementation") };
}

interface NightPlan {
  name: string;
  symbol: string;
  venue: Hex;
  /** Days from the epoch until doors, and the local hour they open. */
  inDays: number;
  doorsAt: number;
  resaleCapBps: number;
  resaleFeeBps: number;
  salesEndBefore: number;
  tiers: Array<{ name: string; price: bigint; firstSeat: number; seatCount: number; crowd: number }>;
  inside: number;
  handovers: number;
  listed: number;
}

const NIGHTS: NightPlan[] = [
  {
    name: "Neon Night at Metropolis",
    symbol: "NEON",
    venue: VENUE_IDS.club,
    inDays: 21,
    doorsAt: 22,
    resaleCapBps: 11_000,
    resaleFeeBps: 500,
    salesEndBefore: 0,
    tiers: [
      { name: "General Admission", price: 0n, firstSeat: 1, seatCount: 300, crowd: 38 },
      { name: "Booth", price: parseEther("0.05"), firstSeat: 1001, seatCount: 12, crowd: 4 },
    ],
    inside: 9,
    handovers: 3,
    listed: 2,
  },
  {
    name: "The Metropolis Players: Act III",
    symbol: "ACT3",
    venue: VENUE_IDS.theatre,
    inDays: 22,
    doorsAt: 19,
    resaleCapBps: 10_000,
    resaleFeeBps: 1_000,
    salesEndBefore: 30 * 60,
    tiers: [
      { name: "Stalls", price: parseEther("0.02"), firstSeat: 1, seatCount: 120, crowd: 18 },
      { name: "Circle", price: parseEther("0.012"), firstSeat: 201, seatCount: 80, crowd: 9 },
      { name: "Balcony", price: parseEther("0.006"), firstSeat: 401, seatCount: 60, crowd: 7 },
    ],
    inside: 0,
    handovers: 2,
    listed: 3,
  },
  {
    name: "Late Set at the Depot",
    symbol: "LSATD",
    venue: VENUE_IDS.club,
    inDays: 17,
    doorsAt: 23,
    resaleCapBps: 11_000,
    resaleFeeBps: 500,
    salesEndBefore: 0,
    tiers: [{ name: "General Admission", price: 0n, firstSeat: 1, seatCount: 200, crowd: 16 }],
    inside: 0,
    handovers: 1,
    listed: 0,
  },
  {
    name: "Afterhours at the Signal House",
    symbol: "AATSH",
    venue: VENUE_IDS.club,
    inDays: 24,
    doorsAt: 22,
    resaleCapBps: 11_000,
    resaleFeeBps: 500,
    salesEndBefore: 0,
    tiers: [{ name: "General Admission", price: 0n, firstSeat: 1, seatCount: 200, crowd: 22 }],
    inside: 5,
    handovers: 2,
    listed: 1,
  },
];

/** Small deterministic generator: the same epoch always seeds the same chain, whatever tab replays it. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Attendees are bare addresses; nobody holds a key to them. */
const fanAddress = (n: number): Address =>
  getAddress(slice(keccak256(stringToBytes(`turnstile-demo-fan:${n}`)), 12));
const doorAccount = (n: number) => privateKeyToAccount(keccak256(stringToBytes(`turnstile-demo-door:${n}`)));

export async function seed(
  chain: DemoChain,
  epochMs: number,
  onReceipt: (receipt: Receipt) => void,
): Promise<void> {
  const epoch = Math.floor(epochMs / 1000);
  const gate = privateKeyToAccount(GATE_KEY).address;
  const random = generator(7);
  const { factory } = deployment();

  const send = async (tx: Omit<TxInput, "gas" | "value"> & Partial<Pick<TxInput, "gas" | "value">>) => {
    const receipt = await chain.mine({ gas: 5_000_000n, value: 0n, ...tx });
    if (!receipt.success)
      throw new Error(`Demo seed reverted: ${tx.data.slice(0, 10)} ${receipt.revertData}`);
    onReceipt(receipt);
    return receipt;
  };

  for (const account of [DEPLOYER, gate, RELAYER]) await chain.fund(account, parseEther("100000"));

  const deployedAt = epoch - 10 * DAY;
  for (const creation of CREATIONS) {
    const { created } = await send({
      from: DEPLOYER,
      to: null,
      data: creation.initCode,
      gas: 20_000_000n,
      timestamp: deployedAt,
    });
    if (created !== creation.address) throw new Error(`${creation.name} landed at ${created}`);
  }

  const queue: Array<{ at: number; run: () => Promise<unknown> }> = [];
  let fans = 0;
  for (const [index, night] of NIGHTS.entries()) {
    // Doors in the evening wherever the visitor is.
    const doors = new Date(epochMs);
    doors.setDate(doors.getDate() + night.inDays);
    doors.setHours(night.doorsAt, 0, 0, 0);
    const startsAt = doors.getTime() / 1000;
    const eventId = BigInt(index + 1);
    await send({
      from: DEPLOYER,
      to: factory,
      timestamp: deployedAt + (index + 1) * HOUR,
      data: encodeFunctionData({
        abi: turnstileFactoryAbi,
        functionName: "createEvent",
        args: [
          {
            name: night.name,
            symbol: night.symbol,
            venue: night.venue,
            startsAt: BigInt(startsAt),
            salesEndAt: BigInt(startsAt - night.salesEndBefore),
            resaleCapBps: night.resaleCapBps,
            resaleFeeBps: night.resaleFeeBps,
            baseURI: `https://turnstile.work/api/events/${eventId}/tickets/`,
          },
          night.tiers.map(({ name, price, firstSeat, seatCount }) => ({ name, price, firstSeat, seatCount })),
          [gate],
        ],
      }),
    });
    const lookup = await chain.call(
      {
        to: factory,
        data: encodeFunctionData({ abi: turnstileFactoryAbi, functionName: "eventAt", args: [eventId] }),
      },
      epoch,
    );
    const [address] = decodeAbiParameters([{ type: "address" }], lookup.data);

    let inside = night.inside;
    let handovers = night.handovers;
    let listed = night.listed;
    for (const tier of night.tiers) {
      const taken = new Set<number>();
      while (taken.size < tier.crowd) taken.add(tier.firstSeat + Math.floor(random() * tier.seatCount));
      for (const seat of taken) {
        const fan = ++fans;
        const holder = fanAddress(fan);
        await chain.fund(holder, parseEther("1"));
        // Most of the crowd came over the last few days, the rest within the last hour.
        const recent = random() < 0.22;
        const boughtAt = recent
          ? epoch - 150 - Math.floor(random() * 3_000)
          : epoch - 2 * HOUR - Math.floor(random() ** 1.6 * 6 * DAY);
        const step = recent ? 25 : 60 + Math.floor(random() * 240);
        const act = (at: number, from: Address, data: Hex, value = 0n) =>
          queue.push({ at, run: () => send({ from, to: address, data, value, timestamp: at }) });
        const bind = (at: number, from: Address, key: number) =>
          act(
            at,
            from,
            encodeFunctionData({
              abi: turnstileEventAbi,
              functionName: "bindDoorKey",
              args: [BigInt(seat), doorAccount(key).address],
            }),
          );

        act(
          boughtAt,
          holder,
          encodeFunctionData({ abi: turnstileEventAbi, functionName: "buy", args: [BigInt(seat)] }),
          tier.price,
        );
        const roll = random();
        if (handovers > 0 && roll < 0.3) {
          handovers--;
          const buyer = ++fans;
          await chain.fund(fanAddress(buyer), parseEther("1"));
          act(
            boughtAt + step,
            holder,
            encodeFunctionData({
              abi: turnstileEventAbi,
              functionName: "list",
              args: [BigInt(seat), tier.price],
            }),
          );
          act(
            boughtAt + step * 2,
            fanAddress(buyer),
            encodeFunctionData({ abi: turnstileEventAbi, functionName: "buyListing", args: [BigInt(seat)] }),
            tier.price,
          );
          bind(boughtAt + step * 2 + 20, fanAddress(buyer), buyer);
        } else if (listed > 0 && roll < 0.55) {
          listed--;
          act(
            boughtAt + step,
            holder,
            encodeFunctionData({
              abi: turnstileEventAbi,
              functionName: "list",
              args: [BigInt(seat), tier.price],
            }),
          );
        } else if (inside > 0) {
          inside--;
          bind(boughtAt + 15, holder, fan);
          const at = boughtAt + step;
          queue.push({
            at,
            run: async () => {
              // The previous transaction may have pushed the block clock past `at`; sign for the real slot.
              const timestamp = Math.max(at, chain.blockTime);
              const slot = BigInt(Math.floor(timestamp / 30));
              const signature = await doorAccount(fan).signTypedData(
                entryTypedData(
                  { chainId: DEMO_CHAIN_ID, eventAddress: address },
                  { eventId, tokenId: BigInt(seat), slot },
                ),
              );
              await send({
                from: gate,
                to: address,
                timestamp,
                data: encodeFunctionData({
                  abi: turnstileEventAbi,
                  functionName: "checkIn",
                  args: [BigInt(seat), slot, signature],
                }),
              });
            },
          });
        } else if (roll > 0.35) {
          bind(boughtAt + 15, holder, fan);
        }
      }
    }
  }
  // Stable sort: actions of one seat are pushed in order and never share a second out of order.
  queue.sort((a, b) => a.at - b.at);
  for (const item of queue) await item.run();
}
