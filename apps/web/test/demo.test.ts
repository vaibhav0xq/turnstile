// The demo chain end to end, without a browser: the deployed contracts, the seeded nights and every path the
// UI takes through them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { erc2771ForwarderAbi, turnstileEventAbi, turnstileFactoryAbi } from "@turnstile/contracts/abi";
import { encodeEntryCode, entryTypedData } from "@turnstile/identity/entry";
import { passportSyncMessage } from "@turnstile/identity/passport";
import {
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeFunctionData,
  type Hex,
  parseEther,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { AppConfig, EventInfo } from "../src/chain/config.ts";
import type { ApiResponse } from "../src/demo/backend.ts";
import { DEMO_CHAIN_ID, EPOCH_MAX_AGE_MS } from "../src/demo/constants.ts";
import { DemoHost } from "../src/demo/host.ts";
import { MemoryStore } from "../src/demo/store.ts";
import type {
  CityPulseData,
  PassportHistoryData,
  PulseData,
  TicketProvenanceData,
} from "../src/live/queries.ts";

const T0 = 1_798_000_000_000;
const CLUB = "0x79a3e41Cbb8acd8c9A1A61a929bdBa302d3121B5";
const THEATRE = "0x9c4b7a654680b5a4d382b22bdAA10FB05DC23029";

function visit(store = new MemoryStore(), start = T0) {
  const clock = { now: start };
  const host = new DemoHost(store, () => clock.now);
  const api = async <T>(path: string, body?: unknown, method = body ? "POST" : "GET") => {
    const res = (await host.handle({ kind: "api", request: { method, path, body } })) as ApiResponse;
    return { status: res.status, body: res.body as T };
  };
  const chain = defineChain({
    id: DEMO_CHAIN_ID,
    name: "demo",
    nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
    rpcUrls: { default: { http: [] } },
  });
  const transport = custom({
    request: ({ method, params }: { method: string; params?: unknown }) =>
      host.handle({ kind: "rpc", method, params: (params ?? []) as unknown[] }),
  });
  const client = createPublicClient({ chain, transport, pollingInterval: 5 });
  const config = async () => (await api<AppConfig>("/api/config")).body;
  return { api, chain, transport, client, clock, config, store };
}

type Visit = ReturnType<typeof visit>;
const fan = () => privateKeyToAccount(generatePrivateKey());
type Fan = ReturnType<typeof fan>;

async function relay(v: Visit, who: Fan, to: Address, data: Hex, gas: number) {
  const { forwarder } = await v.config();
  const nonce = await v.client.readContract({
    address: forwarder,
    abi: erc2771ForwarderAbi,
    functionName: "nonces",
    args: [who.address],
  });
  const deadline = Math.floor(v.clock.now / 1000) + 600;
  const message = { from: who.address, to, value: 0n, gas: BigInt(gas), nonce, deadline, data };
  const signature = await who.signTypedData({
    domain: {
      name: "Turnstile Forwarder",
      version: "1",
      chainId: DEMO_CHAIN_ID,
      verifyingContract: forwarder,
    },
    types: {
      ForwardRequest: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "gas", type: "uint256" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint48" },
        { name: "data", type: "bytes" },
      ],
    },
    primaryType: "ForwardRequest",
    message,
  });
  return v.api<{ status?: string; hash?: Hex; error?: { code: string } }>("/api/relay", {
    request: {
      from: who.address,
      to,
      value: "0",
      gas: String(gas),
      nonce: nonce.toString(),
      deadline: String(deadline),
      data,
      signature,
    },
  });
}

const call = {
  buy: (seat: number) =>
    encodeFunctionData({ abi: turnstileEventAbi, functionName: "buy", args: [BigInt(seat)] }),
  bind: (seat: number, door: Address) =>
    encodeFunctionData({ abi: turnstileEventAbi, functionName: "bindDoorKey", args: [BigInt(seat), door] }),
  list: (seat: number, price: bigint) =>
    encodeFunctionData({ abi: turnstileEventAbi, functionName: "list", args: [BigInt(seat), price] }),
  buyListing: (seat: number) =>
    encodeFunctionData({ abi: turnstileEventAbi, functionName: "buyListing", args: [BigInt(seat)] }),
};

async function openSeat(v: Visit, event: EventInfo, tier = 0): Promise<number> {
  const { firstSeat, seatCount } = event.tiers[tier] ?? assert.fail("no tier");
  const states = await v.client.readContract({
    address: event.address,
    abi: turnstileEventAbi,
    functionName: "seatStates",
    args: [BigInt(firstSeat), BigInt(seatCount)],
  });
  return firstSeat + states.findIndex((s) => BigInt(s.holder) === 0n);
}

async function entryCode(v: Visit, door: Fan, event: EventInfo, seat: number) {
  const ref = { chainId: DEMO_CHAIN_ID, eventAddress: event.address };
  const message = {
    eventId: BigInt(event.eventId),
    tokenId: BigInt(seat),
    slot: BigInt(Math.floor(v.clock.now / 30_000)),
  };
  const signature = await door.signTypedData(entryTypedData(ref, message));
  return encodeEntryCode({ event: ref, message, signature }, "base45");
}

const night = (config: AppConfig, address: string) =>
  config.events.find((e) => e.address === address) ?? assert.fail(`${address} is not on the bill`);

test("the registry lists the four nights, at their Monad testnet addresses, all still ahead", async () => {
  const config = await visit().config();
  assert.deepEqual(
    config.events.map((e) => e.name),
    [
      "Neon Night at Metropolis",
      "The Metropolis Players: Act III",
      "Late Set at the Depot",
      "Afterhours at the Signal House",
    ],
  );
  assert.equal(config.events[0]?.address, CLUB);
  assert.equal(config.events[1]?.address, THEATRE);
  for (const event of config.events) {
    assert.ok(event.salesEndAt * 1000 > T0 + EPOCH_MAX_AGE_MS, "on sale for as long as the epoch lasts");
    assert.ok(event.sold > 0 && event.sold < event.capacity);
  }
});

test("a free seat: sponsored buy, door key, one check-in, then the code is spent", async () => {
  const v = visit();
  const club = night(await v.config(), CLUB);
  const [me, door] = [fan(), fan()];
  const seat = await openSeat(v, club);

  assert.equal((await relay(v, me, club.address, call.buy(seat), 200_000)).body.status, "success");
  const taken = await relay(v, fan(), club.address, call.buy(seat), 200_000);
  assert.deepEqual([taken.status, taken.body.error?.code], [409, "SeatTaken"]);

  const code = await entryCode(v, door, club, seat);
  assert.equal((await v.api<{ code: string }>("/api/gate/check-in", { code })).body.code, "NO_DOOR_KEY");
  await relay(v, me, club.address, call.bind(seat, door.address), 110_000);
  const forged = await entryCode(v, fan(), club, seat);
  assert.equal(
    (await v.api<{ code: string }>("/api/gate/check-in", { code: forged })).body.code,
    "BAD_SIGNATURE",
  );
  assert.equal((await v.api<{ ok: boolean }>("/api/gate/check-in", { code })).body.ok, true);
  assert.equal(
    (await v.api<{ code: string }>("/api/gate/check-in", { code })).body.code,
    "ALREADY_CHECKED_IN",
  );
  assert.equal(night(await v.config(), CLUB).checkedIn, club.checkedIn + 1);

  const history = (await v.api<PassportHistoryData>(`/api/live/passport?address=${me.address}`)).body;
  assert.deepEqual(
    history.Activity.map((a) => a.kind),
    ["CHECKIN", "BIND", "MINT"],
  );
  assert.equal(history.Fan[0]?.checkIns, 1);
});

test("an entry code goes stale after a minute", async () => {
  const v = visit();
  const club = night(await v.config(), CLUB);
  const [me, door] = [fan(), fan()];
  const seat = await openSeat(v, club);
  await relay(v, me, club.address, call.buy(seat), 200_000);
  await relay(v, me, club.address, call.bind(seat, door.address), 110_000);
  const code = await entryCode(v, door, club, seat);
  v.clock.now += 65_000;
  assert.equal((await v.api<{ code: string }>("/api/gate/check-in", { code })).body.code, "SLOT_EXPIRED");
});

test("a paid seat costs its price, resells at the cap and not above it, and clears the door key", async () => {
  const v = visit();
  const theatre = night(await v.config(), THEATRE);
  const [seller, buyer] = [fan(), fan()];
  const seat = await openSeat(v, theatre);
  const price = parseEther("0.02");
  const wallet = (account: Fan) => createWalletClient({ account, chain: v.chain, transport: v.transport });
  const pay = (account: Fan, functionName: "buy" | "buyListing") =>
    wallet(account).writeContract({
      address: THEATRE,
      abi: turnstileEventAbi,
      functionName,
      args: [BigInt(seat)],
      value: price,
      gas: 240_000n,
    });

  await assert.rejects(pay(seller, "buy"), /insufficient funds/i);
  for (const { address } of [seller, buyer]) await v.api("/api/drip", { to: address });
  const bought = await v.client.waitForTransactionReceipt({ hash: await pay(seller, "buy") });
  assert.equal(bought.status, "success");
  const fee = bought.gasUsed * bought.effectiveGasPrice;
  assert.equal(await v.client.getBalance({ address: seller.address }), parseEther("1") - price - fee);
  await relay(v, seller, theatre.address, call.bind(seat, fan().address), 110_000);

  const greedy = await relay(v, seller, theatre.address, call.list(seat, price + 1n), 90_000);
  assert.equal(greedy.body.error?.code, "PriceAboveCap");
  await relay(v, seller, theatre.address, call.list(seat, price), 90_000);
  await v.client.waitForTransactionReceipt({ hash: await pay(buyer, "buyListing") });
  const [state] = await v.client.readContract({
    address: THEATRE,
    abi: turnstileEventAbi,
    functionName: "seatStates",
    args: [BigInt(seat), 1n],
  });
  assert.equal(state?.holder, buyer.address);
  assert.equal(BigInt(state?.doorKey ?? 1), 0n);
  const { Activity } = (
    await v.api<TicketProvenanceData>(`/api/live/provenance?event=${THEATRE}&tokenId=${seat}`)
  ).body;
  assert.deepEqual(
    Activity.map((a) => a.kind),
    ["MINT", "BIND", "LIST", "RESALE"],
  );
});

test("contract errors reach viem by name", async () => {
  const v = visit();
  await assert.rejects(
    v.client.readContract({
      address: CLUB,
      abi: turnstileEventAbi,
      functionName: "tierOf",
      args: [999_999n],
    }),
    (error) => {
      const revert =
        error instanceof BaseError && error.walk((e) => e instanceof ContractFunctionRevertedError);
      return revert instanceof ContractFunctionRevertedError && revert.data?.errorName === "UnknownSeat";
    },
  );
});

test("a published night joins the registry", async () => {
  const v = visit();
  const { factory, gate } = await v.config();
  const host = fan();
  await v.api("/api/drip", { to: host.address });
  const startsAt = BigInt(T0 / 1000 + 86_400);
  const args = [
    {
      name: "Mine",
      symbol: "MINE",
      venue: `0x${"11".repeat(32)}` as Hex,
      startsAt,
      salesEndAt: 0n,
      resaleCapBps: 11_000,
      resaleFeeBps: 500,
      baseURI: "",
    },
    [{ name: "GA", price: 0n, firstSeat: 1, seatCount: 200 }],
    [gate],
  ] as const;
  const spec = { address: factory, abi: turnstileFactoryAbi, functionName: "createEvent", args } as const;
  const gas = await v.client.estimateContractGas({ account: host.address, ...spec });
  const wallet = createWalletClient({ account: host, chain: v.chain, transport: v.transport });
  const receipt = await v.client.waitForTransactionReceipt({
    hash: await wallet.writeContract({ ...spec, gas }),
  });
  assert.equal(receipt.status, "success", "the estimate is enough gas");
  const { events } = await v.config();
  assert.deepEqual([events.length, events.at(-1)?.name, events.at(-1)?.organiser], [5, "Mine", host.address]);
});

test("a second visit, and a second tab, see what the first one did", async () => {
  const first = visit();
  const club = night(await first.config(), CLUB);
  const other = visit(first.store);
  assert.equal(night(await other.config(), CLUB).sold, club.sold);
  await relay(first, fan(), club.address, call.buy(await openSeat(first, club)), 200_000);
  assert.equal(night(await other.config(), CLUB).sold, club.sold + 1, "the open tab catches up");
  const later = visit(first.store, T0 + 3 * 86_400_000);
  assert.equal(night(await later.config(), CLUB).sold, club.sold + 1, "the next visit replays it");
  const pulse = async (v: Visit) => (await v.api<CityPulseData>("/api/live/city")).body.Stats;
  assert.deepEqual(await pulse(later), await pulse(first));
});

test("the pulse has a last hour to show on a first visit", async () => {
  const v = visit();
  const since = Math.floor(T0 / 1000) - 3_600;
  const pulse = (await v.api<PulseData>(`/api/live/pulse?since=${since}`)).body;
  assert.equal(pulse.Event.length, 4);
  assert.ok(pulse.EventMinute.length > 5 && pulse.doors.length > 0 && pulse.Handover.length > 0);
  assert.ok(pulse.feed.every((row) => Number(row.timestamp) <= T0 / 1000));
});

test("only the account's own key can write its passport, and never an older one", async () => {
  const v = visit();
  const [me, thief] = [fan(), fan()];
  const path = `/api/passport/${me.address}`;
  assert.equal((await v.api(path)).status, 404);
  const put = async (who: Fan, issuedAt: number) => {
    const signature = await who.signMessage({ message: passportSyncMessage(me.address, "", issuedAt) });
    return (await v.api(path, { blob: "", issuedAt, signature }, "PUT")).status;
  };
  assert.equal(await put(thief, T0), 401);
  assert.equal(await put(me, T0), 200);
  assert.equal(await put(me, T0 - 1), 409);
});
