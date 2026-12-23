// What the hosted relayer, the indexer and the RPC used to answer, in one place and in memory: sponsored
// calls, the gate, the drip, encrypted passports, activity queries and the JSON-RPC the app reads with.
import { erc2771ForwarderAbi, turnstileEventAbi, turnstileFactoryAbi } from "@turnstile/contracts/abi";
import { decodeEntryCode, isSlotAcceptable, recoverEntrySigner } from "@turnstile/identity/entry";
import { isPassportBlobShape, PASSPORT_MAX_SKEW_MS, passportSyncMessage } from "@turnstile/identity/passport";
import {
  type Abi,
  type Address,
  concat,
  decodeErrorResult,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  type Hex,
  isAddress,
  isHex,
  keccak256,
  numberToHex,
  parseTransaction,
  recoverTransactionAddress,
  type TransactionSerialized,
  toFunctionSelector,
  verifyMessage,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { AppConfig, EventInfo } from "../chain/config.ts";
import { DemoChain, type Receipt, type TxInput } from "./chain.ts";
import { DEMO_CHAIN_ID, DRIP_WEI, GAS_PRICE, GATE_KEY, RELAY_GAS, RELAYER } from "./constants.ts";
import { Ledger } from "./ledger.ts";
import { deployment, seed } from "./seed.ts";

export interface PassportRecord {
  /** `""` is a tombstone: cleared, but the watermark stays. */
  blob: string;
  issuedAt: number;
  updatedAt: number;
}

/** Where a visitor's own transactions and encrypted passport are kept between visits. */
export interface Journal {
  append(tx: TxInput): Promise<void>;
  passport(address: Address): Promise<PassportRecord | undefined>;
  savePassport(address: Address, record: PassportRecord): Promise<void>;
}

export interface ApiRequest {
  method: string;
  path: string;
  body?: unknown;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

/** A JSON-RPC error as viem expects one: numeric code, message, revert data when there is some. */
export class RpcError extends Error {
  readonly code: number;
  readonly data: Hex | undefined;

  constructor(code: number, message: string, data?: Hex) {
    super(message);
    this.name = "RpcError";
    this.code = code;
    this.data = data;
  }
}

const RELAYABLE = new Map<Hex, keyof typeof RELAY_GAS>([
  [toFunctionSelector("buy(uint256)"), "buy"],
  [toFunctionSelector("buyListing(uint256)"), "buyListing"],
  [toFunctionSelector("bindDoorKey(uint256,address)"), "bindDoorKey"],
  [toFunctionSelector("list(uint256,uint96)"), "list"],
  [toFunctionSelector("delist(uint256)"), "delist"],
]);
const EXECUTE_GAS = 600_000n;
const CHECK_IN_GAS = 300_000n;

const ok = (body: unknown): ApiResponse => ({ status: 200, body });
const refuse = (status: number, code: string, message: string): ApiResponse => ({
  status,
  body: { error: { code, message } },
});
/** Gate answers are flat (`{ ok, code, message }`), unlike the relay's `{ error }` envelope. */
const turnAway = (status: number, code: string, message: string, extra: object = {}): ApiResponse => ({
  status,
  body: { ok: false, code, message, ...extra },
});

/** The custom error's name, so the UI can say what the contract said. */
export function revertCode(data: Hex): { code: string; message: string } {
  for (const abi of [turnstileEventAbi, turnstileFactoryAbi, erc2771ForwarderAbi] as Abi[]) {
    try {
      const { errorName } = decodeErrorResult({ abi, data });
      return { code: errorName, message: `Contract reverted with ${errorName}` };
    } catch {
      // Not one of this ABI's errors.
    }
  }
  return { code: "CONTRACT_REVERTED", message: "Contract reverted" };
}

export class DemoBackend {
  private readonly chain: DemoChain;
  private readonly ledger = new Ledger(DEMO_CHAIN_ID);
  private readonly journal: Journal;
  private readonly now: () => number;
  private readonly gate = privateKeyToAccount(GATE_KEY).address;
  private readonly contracts = deployment();
  private events: { block: number; list: EventInfo[] } | null = null;

  private constructor(chain: DemoChain, journal: Journal, now: () => number) {
    this.chain = chain;
    this.journal = journal;
    this.now = now;
  }

  static async create(epoch: number, journal: Journal, now: () => number = Date.now): Promise<DemoBackend> {
    const backend = new DemoBackend(await DemoChain.create(DEMO_CHAIN_ID), journal, now);
    await seed(backend.chain, epoch, (receipt) => backend.ledger.apply(receipt));
    return backend;
  }

  /** Re-applies a transaction from the journal: an earlier visit's, or another tab's. */
  async replay(tx: TxInput): Promise<void> {
    this.ledger.apply(await this.chain.mine(tx));
  }

  // ------------------------------------------------------------------------------------------- the API

  async api({ method, path, body }: ApiRequest): Promise<ApiResponse> {
    const url = new URL(path, "http://demo.invalid");
    const route = `${method} ${url.pathname}`;
    if (route === "GET /api/config") return ok(await this.config());
    if (route === "GET /api/health")
      return ok({ ok: true, chainId: DEMO_CHAIN_ID, block: this.chain.blockNumber });
    if (route === "POST /api/relay") return this.relay(body);
    if (route === "POST /api/drip") return this.drip(body);
    if (route === "GET /api/gate/lookup") return this.lookup(url.searchParams.get("code"));
    if (route === "POST /api/gate/check-in") return this.checkIn((body as { code?: unknown })?.code);
    if (url.pathname.startsWith("/api/live/")) return this.live(url);
    const passport = /^\/api\/passport\/(0x[0-9a-fA-F]{40})$/.exec(url.pathname)?.[1];
    if (passport && method === "GET") return this.readPassport(getAddress(passport));
    if (passport && method === "PUT") return this.writePassport(getAddress(passport), body);
    return refuse(404, "NOT_FOUND", "No such route");
  }

  private async config(): Promise<AppConfig> {
    return {
      chainId: DEMO_CHAIN_ID,
      ...this.contracts,
      relayer: RELAYER,
      gate: this.gate,
      gateProtected: false,
      gas: RELAY_GAS,
      drip: { enabled: true, amountWei: DRIP_WEI.toString() },
      explorer: null,
      environmentLabel: null,
      events: await this.listEvents(),
    };
  }

  private live(url: URL): ApiResponse {
    const q = url.searchParams;
    const event = q.get("event") ?? "";
    switch (url.pathname) {
      case "/api/live/city":
        return ok(this.ledger.city());
      case "/api/live/pulse":
        return ok(this.ledger.pulse(Number(q.get("since") ?? 0)));
      case "/api/live/board":
        return ok(this.ledger.board(event));
      case "/api/live/passport":
        return ok(this.ledger.passport(q.get("address") ?? ""));
      case "/api/live/provenance":
        return ok(this.ledger.provenance(event, Number(q.get("tokenId"))));
      default:
        return refuse(404, "NOT_FOUND", "No such route");
    }
  }

  /** The registry: every event the factory has created, read from the factory. */
  private async listEvents(): Promise<EventInfo[]> {
    if (this.events?.block === this.chain.blockNumber) return this.events.list;
    const count = await this.read<bigint>(this.contracts.factory, turnstileFactoryAbi, "eventCount");
    const list: EventInfo[] = [];
    for (let id = 1n; id <= count; id++) {
      list.push(
        await this.loadEvent(
          await this.read<Address>(this.contracts.factory, turnstileFactoryAbi, "eventAt", [id]),
        ),
      );
    }
    this.events = { block: this.chain.blockNumber, list };
    return list;
  }

  private async loadEvent(address: Address): Promise<EventInfo> {
    const get = <T>(name: string, args?: readonly unknown[]) =>
      this.read<T>(address, turnstileEventAbi, name, args);
    const tierCount = Number(await get<bigint>("tierCount"));
    const tiers: EventInfo["tiers"] = [];
    for (let index = 0; index < tierCount; index++) {
      const tier = await get<{ name: string; price: bigint; firstSeat: number; seatCount: number }>(
        "tierAt",
        [BigInt(index)],
      );
      tiers.push({
        index,
        name: tier.name,
        priceWei: tier.price.toString(),
        firstSeat: tier.firstSeat,
        seatCount: tier.seatCount,
      });
    }
    return {
      address: getAddress(address),
      eventId: (await get<bigint>("eventId")).toString(),
      name: await get<string>("name"),
      symbol: await get<string>("symbol"),
      venue: await get<Hex>("venue"),
      organiser: getAddress(await get<Address>("organiser")),
      startsAt: Number(await get<bigint>("startsAt")),
      salesEndAt: Number(await get<bigint>("salesEndAt")),
      resaleCapBps: await get<number>("resaleCapBps"),
      resaleFeeBps: await get<number>("resaleFeeBps"),
      capacity: Number(await get<bigint>("capacity")),
      sold: Number(await get<bigint>("sold")),
      checkedIn: Number(await get<bigint>("checkedInCount")),
      tiers,
    };
  }

  private async findEvent(address: string): Promise<EventInfo | undefined> {
    return (await this.listEvents()).find((event) => event.address.toLowerCase() === address.toLowerCase());
  }

  /** Sponsored call: the fan signs an ERC-2771 request, the demo relayer pays and submits it. */
  private async relay(body: unknown): Promise<ApiResponse> {
    const request = (body as { request?: Record<string, unknown> } | undefined)?.request;
    const { from, to, value, gas, deadline, data, signature } = request ?? {};
    if (
      typeof from !== "string" ||
      !isAddress(from) ||
      typeof to !== "string" ||
      !isAddress(to) ||
      !isHex(data) ||
      !isHex(signature)
    )
      return refuse(400, "INVALID_REQUEST", "Malformed forward request");
    if (value !== "0") return refuse(400, "VALUE_NOT_ZERO", "Relayed value must be zero");
    const action = RELAYABLE.get(data.slice(0, 10) as Hex);
    if (!action) return refuse(400, "SELECTOR_NOT_ALLOWED", "Function is not relayable");
    if (!(Number(gas) <= RELAY_GAS[action])) return refuse(400, "GAS_TOO_HIGH", "Requested gas exceeds cap");
    if (!(await this.findEvent(to))) return refuse(400, "UNKNOWN_EVENT", "Target is not a Turnstile event");

    const args = [
      {
        from,
        to,
        value: 0n,
        gas: BigInt(Number(gas)),
        deadline: Number(deadline),
        data,
        signature,
      },
    ] as const;
    if (!(await this.read<boolean>(this.contracts.forwarder, erc2771ForwarderAbi, "verify", args)))
      return refuse(400, "BAD_FORWARD_REQUEST", "Forward request verification failed");
    // The forwarder swallows the event contract's own error, so ask the contract directly first.
    const trial = await this.chain.call(
      { from: this.contracts.forwarder, to, data: concat([data, from]) },
      this.seconds(),
    );
    if (!trial.success) return { status: 409, body: { error: revertCode(trial.data) } };

    const started = performance.now();
    const receipt = await this.commit({
      from: RELAYER,
      to: this.contracts.forwarder,
      value: 0n,
      gas: EXECUTE_GAS,
      data: encodeFunctionData({ abi: erc2771ForwarderAbi, functionName: "execute", args }),
      timestamp: this.seconds(),
    });
    return ok(this.landed(receipt, started));
  }

  private async drip(body: unknown): Promise<ApiResponse> {
    const to = (body as { to?: unknown } | undefined)?.to;
    if (typeof to !== "string" || !isAddress(to))
      return refuse(400, "INVALID_ADDRESS", "to must be an address");
    const receipt = await this.commit({
      from: RELAYER,
      to: getAddress(to),
      value: DRIP_WEI,
      gas: 21_000n,
      data: "0x",
      timestamp: this.seconds(),
    });
    return ok({ hash: receipt.hash, amountWei: DRIP_WEI.toString() });
  }

  // ------------------------------------------------------------------------------------------ the gate

  private async lookup(text: unknown): Promise<ApiResponse> {
    if (typeof text !== "string") return turnAway(400, "CODE_FORMAT_INVALID", "code must be a string");
    let code: ReturnType<typeof decodeEntryCode>;
    try {
      code = decodeEntryCode(text);
    } catch (error) {
      return turnAway(
        400,
        "CODE_FORMAT_INVALID",
        error instanceof Error ? error.message : "Invalid entry code",
      );
    }
    if (code.event.chainId !== DEMO_CHAIN_ID)
      return turnAway(400, "WRONG_CHAIN", "Entry code is for another chain");
    const event = await this.findEvent(code.event.eventAddress);
    if (!event) return turnAway(404, "UNKNOWN_EVENT", "Unknown event");
    const { tokenId, slot } = code.message;
    const tier = event.tiers.find(
      (t) => tokenId >= BigInt(t.firstSeat) && tokenId < BigInt(t.firstSeat + t.seatCount),
    );
    const [state] = await this.read<
      ReadonlyArray<{ holder: Address; doorKey: Address; checkedInAt: bigint }>
    >(event.address, turnstileEventAbi, "seatStates", [tokenId, 1n]);
    if (!tier || !state || state.holder === zeroAddress)
      return turnAway(404, "NO_TICKET", "Seat has no ticket");
    if (state.checkedInAt !== 0n)
      return turnAway(409, "ALREADY_CHECKED_IN", "Ticket is already checked in", {
        checkedInAt: state.checkedInAt.toString(),
      });
    if (state.doorKey === zeroAddress) return turnAway(409, "NO_DOOR_KEY", "Ticket has no door key");
    if (!isSlotAcceptable(slot, this.now())) return turnAway(409, "SLOT_EXPIRED", "Entry code has expired");
    const signer = await recoverEntrySigner(code.event, code.message, code.signature).catch(() => null);
    if (signer?.toLowerCase() !== state.doorKey.toLowerCase())
      return turnAway(409, "BAD_SIGNATURE", "Entry signature does not match door key");
    return ok({
      ok: true,
      tokenId: tokenId.toString(),
      eventAddress: event.address,
      eventName: event.name,
      holder: getAddress(state.holder),
      tier: { index: tier.index, name: tier.name },
      slot: slot.toString(),
      signature: code.signature,
    });
  }

  private async checkIn(text: unknown): Promise<ApiResponse> {
    const found = await this.lookup(text);
    if (found.status !== 200) return found;
    const seat = found.body as { eventAddress: Address; tokenId: string; slot: string; signature: Hex };
    const tx = {
      from: this.gate,
      to: seat.eventAddress,
      data: encodeFunctionData({
        abi: turnstileEventAbi,
        functionName: "checkIn",
        args: [BigInt(seat.tokenId), BigInt(seat.slot), seat.signature],
      }),
    };
    const trial = await this.chain.call(tx, this.seconds());
    if (!trial.success) {
      const { code, message } = revertCode(trial.data);
      return turnAway(409, code, message);
    }
    const started = performance.now();
    const receipt = await this.commit({
      ...tx,
      value: 0n,
      gas: CHECK_IN_GAS,
      timestamp: this.seconds(),
    });
    return ok({ ...seat, ...this.landed(receipt, started) });
  }

  // -------------------------------------------------------------------------------------- the passport

  private async readPassport(address: Address): Promise<ApiResponse> {
    const record = await this.journal.passport(address);
    if (!record?.blob) return refuse(404, "NOT_FOUND", "No passport stored for this account");
    return ok(record);
  }

  private async writePassport(address: Address, input: unknown): Promise<ApiResponse> {
    const { blob, issuedAt, signature } = (input ?? {}) as Record<string, unknown>;
    if (!isPassportBlobShape(blob)) return refuse(400, "BAD_BLOB", "blob must be a v1 passport blob");
    if (typeof issuedAt !== "number" || !Number.isSafeInteger(issuedAt))
      return refuse(400, "BAD_ISSUED_AT", "issuedAt must be a millisecond timestamp");
    if (Math.abs(issuedAt - this.now()) > PASSPORT_MAX_SKEW_MS)
      return refuse(400, "STALE", "issuedAt is more than 5 minutes from the store's clock");
    if (!isHex(signature)) return refuse(400, "BAD_SIGNATURE", "signature must be hex");
    const previous = await this.journal.passport(address);
    if (previous && issuedAt <= previous.issuedAt)
      return refuse(409, "REPLAYED", "a newer passport is already stored for this account");
    const message = passportSyncMessage(address, blob, issuedAt);
    if (!(await verifyMessage({ address, message, signature }).catch(() => false)))
      return refuse(401, "NOT_OWNER", "the signature is not from this account's key");
    const updatedAt = this.now();
    await this.journal.savePassport(address, { blob, issuedAt, updatedAt });
    return ok({ ok: true, updatedAt, cleared: blob === "" });
  }

  // ------------------------------------------------------------------------------------------ JSON-RPC

  async rpc(method: string, params: readonly unknown[] = []): Promise<unknown> {
    switch (method) {
      case "eth_chainId":
        return numberToHex(DEMO_CHAIN_ID);
      case "eth_blockNumber":
        return numberToHex(this.chain.blockNumber);
      case "eth_gasPrice":
        return numberToHex(GAS_PRICE);
      case "eth_maxPriorityFeePerGas":
        return "0x0";
      case "eth_getBalance":
        return numberToHex(await this.chain.balanceOf(params[0] as Address));
      case "eth_getTransactionCount":
        return numberToHex(await this.chain.nonceOf(params[0] as Address));
      case "eth_getCode":
        return this.chain.codeAt(params[0] as Address);
      case "eth_getBlockByNumber":
        return this.block();
      case "eth_call": {
        const result = await this.execute(params[0] as RpcCall);
        return result.data;
      }
      case "eth_estimateGas": {
        const result = await this.execute(params[0] as RpcCall);
        return numberToHex((result.gasUsed * 6n) / 5n);
      }
      case "eth_sendRawTransaction":
        return this.sendRaw(params[0] as TransactionSerialized);
      case "eth_getTransactionReceipt": {
        const receipt = this.chain.receipts.get(params[0] as Hex);
        return receipt ? rpcReceipt(receipt) : null;
      }
      default:
        throw new RpcError(-32601, `The demo chain does not answer ${method}`);
    }
  }

  private async execute(call: RpcCall) {
    if (!call.to) throw new RpcError(-32602, "to is required");
    const result = await this.chain.call(
      {
        to: call.to,
        data: call.data ?? call.input ?? "0x",
        ...(call.from ? { from: call.from } : {}),
        ...(call.value ? { value: BigInt(call.value) } : {}),
      },
      this.seconds(),
    );
    if (!result.success) throw new RpcError(3, "execution reverted", result.data);
    return result;
  }

  private async sendRaw(serializedTransaction: TransactionSerialized): Promise<Hex> {
    const tx = parseTransaction(serializedTransaction);
    const from = await recoverTransactionAddress({ serializedTransaction });
    const value = tx.value ?? 0n;
    const gas = tx.gas ?? 0n;
    if (tx.chainId !== DEMO_CHAIN_ID) throw new RpcError(-32000, "invalid chain id");
    if ((tx.nonce ?? 0) !== (await this.chain.nonceOf(from))) throw new RpcError(-32000, "nonce mismatch");
    if ((await this.chain.balanceOf(from)) < value + gas * GAS_PRICE)
      throw new RpcError(-32000, "insufficient funds for gas * price + value");
    const receipt = await this.commit({
      from,
      to: tx.to ?? null,
      value,
      gas,
      data: tx.data ?? "0x",
      timestamp: this.seconds(),
      hash: keccak256(serializedTransaction),
    });
    return receipt.hash;
  }

  private block() {
    return {
      number: numberToHex(this.chain.blockNumber),
      hash: numberToHex(this.chain.blockNumber, { size: 32 }),
      parentHash: numberToHex(Math.max(0, this.chain.blockNumber - 1), { size: 32 }),
      timestamp: numberToHex(this.chain.blockTime),
      baseFeePerGas: numberToHex(GAS_PRICE),
      gasLimit: "0x1c9c380",
      gasUsed: "0x0",
      transactions: [],
    };
  }

  // --------------------------------------------------------------------------------------------- shared

  private async commit(tx: TxInput): Promise<Receipt> {
    const receipt = await this.chain.mine(tx);
    this.ledger.apply(receipt);
    await this.journal.append({ ...tx, timestamp: receipt.timestamp });
    return receipt;
  }

  private landed(receipt: Receipt, started: number) {
    return {
      hash: receipt.hash,
      blockNumber: String(receipt.blockNumber),
      status: receipt.success ? "success" : "reverted",
      gasUsed: receipt.gasUsed.toString(),
      ms: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  private async read<T>(
    to: Address,
    abi: unknown,
    functionName: string,
    args?: readonly unknown[],
  ): Promise<T> {
    const spec = { abi: abi as Abi, functionName, ...(args ? { args } : {}) };
    const result = await this.chain.call({ to, data: encodeFunctionData(spec) }, this.seconds());
    if (!result.success) throw new RpcError(3, `${functionName} reverted`, result.data);
    return decodeFunctionResult({ ...spec, data: result.data }) as T;
  }

  private seconds(): number {
    return Math.floor(this.now() / 1000);
  }
}

interface RpcCall {
  from?: Address;
  to?: Address;
  data?: Hex;
  input?: Hex;
  value?: Hex;
}

function rpcReceipt(receipt: Receipt) {
  const blockHash = numberToHex(receipt.blockNumber, { size: 32 });
  const blockNumber = numberToHex(receipt.blockNumber);
  return {
    transactionHash: receipt.hash,
    transactionIndex: "0x0",
    blockHash,
    blockNumber,
    from: receipt.from,
    to: receipt.to,
    contractAddress: receipt.created,
    cumulativeGasUsed: numberToHex(receipt.gasUsed),
    gasUsed: numberToHex(receipt.gasUsed),
    effectiveGasPrice: numberToHex(GAS_PRICE),
    status: receipt.success ? "0x1" : "0x0",
    type: "0x2",
    logsBloom: `0x${"0".repeat(512)}`,
    logs: receipt.logs.map((log) => ({
      address: log.address,
      topics: log.topics,
      data: log.data,
      blockHash,
      blockNumber,
      logIndex: numberToHex(log.logIndex),
      transactionHash: receipt.hash,
      transactionIndex: "0x0",
      removed: false,
    })),
  };
}
