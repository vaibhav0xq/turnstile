// The history behind the Live surfaces (pulse, door boards, seat provenance, attendance record). The hosted
// version kept these rows in an Envio indexer; the demo folds the same contract events into the same shapes
// as each block is mined. See packages/indexer/src/handlers/turnstile.ts for the original handlers.
import { turnstileEventAbi, turnstileFactoryAbi } from "@turnstile/contracts/abi";
import { type Address, type Hex, parseEventLogs } from "viem";
import type { ActivityKind, ActivityRow, MinuteRow } from "../live/model.ts";
import type {
  CityPulseData,
  EventRow,
  FanRow,
  HandoverRow,
  OrganiserBoardData,
  PassportHistoryData,
  PulseData,
  PulseEventRow,
  StatsRow,
  TicketProvenanceData,
} from "../live/queries.ts";
import type { Receipt } from "./chain.ts";

interface Night extends EventRow {
  startsAt: number;
  createdAt: number;
}

interface Seat {
  tier: number;
  holder: string;
  listed: boolean;
}

interface Activity extends ActivityRow {
  eventAddress: string;
  tokenId: string;
}

interface Totals {
  primary: bigint;
  resale: bigint;
  fees: bigint;
}

const abi = [...turnstileEventAbi, ...turnstileFactoryAbi] as const;
const lower = (address: Address | string) => address.toLowerCase();
const totals = (): Totals => ({ primary: 0n, resale: 0n, fees: 0n });

export class Ledger {
  private readonly chainId: number;
  private readonly nights = new Map<string, Night>();
  private readonly money = new Map<string, Totals>();
  private readonly seats = new Map<string, Seat>();
  private readonly fans = new Map<string, FanRow>();
  /** Oldest first; reads walk it backwards. */
  private readonly activity: Activity[] = [];
  private readonly handovers: HandoverRow[] = [];
  private readonly minutes = new Map<string, MinuteRow & { eventAddress: string; minute: number }>();
  private readonly all = totals();
  private lastActivityAt = 0;
  private lastBlock = 0;

  constructor(chainId: number) {
    this.chainId = chainId;
  }

  apply(receipt: Receipt): void {
    if (!receipt.success) return;
    const at = receipt.timestamp;
    const logs = parseEventLogs({
      abi,
      logs: receipt.logs.map((log) => ({
        ...log,
        blockHash: receipt.hash,
        blockNumber: BigInt(receipt.blockNumber),
        transactionHash: receipt.hash,
        transactionIndex: 0,
        removed: false,
        topics: log.topics as [Hex, ...Hex[]],
      })),
    });
    for (const log of logs) {
      const source = lower(log.address);
      if (log.eventName === "EventCreated") {
        const address = lower(log.args.eventAddress);
        this.nights.set(address, {
          id: `${this.chainId}-${address}`,
          chainId: this.chainId,
          address,
          name: log.args.name,
          startsAt: Number(log.args.startsAt),
          createdAt: at,
          sold: 0,
          comps: 0,
          checkedIn: 0,
          listed: 0,
          resales: 0,
          primaryVolume: "0",
          resaleVolume: "0",
          resaleFees: "0",
        });
        this.money.set(address, totals());
        this.touch(receipt);
        continue;
      }
      const night = this.nights.get(source);
      const money = this.money.get(source);
      if (!night || !money) continue;
      const note = (
        kind: ActivityKind,
        tokenId: bigint,
        actor: string,
        counterparty: string | null,
        amount: bigint,
      ) => {
        this.activity.push({
          id: `${this.chainId}-${receipt.blockNumber}-${log.logIndex}`,
          kind,
          actor: lower(actor),
          counterparty: counterparty === null ? null : lower(counterparty),
          amount: amount.toString(),
          timestamp: at,
          txHash: receipt.hash,
          event: { name: night.name, address: source },
          ticket: { tokenId: tokenId.toString(), tier: this.seats.get(`${source}-${tokenId}`)?.tier ?? 0 },
          eventAddress: source,
          tokenId: tokenId.toString(),
        });
        this.touch(receipt);
      };
      switch (log.eventName) {
        case "TicketMinted": {
          const { tokenId, to, tier, faceValue, comp } = log.args;
          const paid = comp ? 0n : faceValue;
          this.seats.set(`${source}-${tokenId}`, { tier: Number(tier), holder: lower(to), listed: false });
          night.sold += 1;
          if (comp) night.comps += 1;
          money.primary += paid;
          this.all.primary += paid;
          const fan = this.fan(to, at);
          fan.tickets += 1;
          fan.bought += 1;
          this.minute(source, at).mints += 1;
          note("MINT", tokenId, to, null, paid);
          break;
        }
        case "DoorKeyBound":
          note("BIND", log.args.tokenId, log.args.by, log.args.doorKey, 0n);
          break;
        case "Listed": {
          const seat = this.seats.get(`${source}-${log.args.tokenId}`);
          if (seat && !seat.listed) {
            seat.listed = true;
            night.listed += 1;
          }
          note("LIST", log.args.tokenId, log.args.seller, null, log.args.price);
          break;
        }
        case "Delisted": {
          const seat = this.seats.get(`${source}-${log.args.tokenId}`);
          if (!seat?.listed) break;
          seat.listed = false;
          night.listed -= 1;
          note("DELIST", log.args.tokenId, seat.holder, null, 0n);
          break;
        }
        case "ListingFilled": {
          const { tokenId, seller, buyer, price, fee } = log.args;
          const seat = this.seats.get(`${source}-${tokenId}`);
          if (!seat) break;
          if (seat.listed) night.listed -= 1;
          seat.listed = false;
          seat.holder = lower(buyer);
          night.resales += 1;
          money.resale += price;
          money.fees += fee;
          this.all.resale += price;
          this.all.fees += fee;
          this.fan(seller, at).tickets -= 1;
          const fan = this.fan(buyer, at);
          fan.tickets += 1;
          fan.bought += 1;
          this.minute(source, at).resales += 1;
          this.handovers.push({
            id: `${this.chainId}-${receipt.blockNumber}-${log.logIndex}`,
            seller: lower(seller),
            buyer: lower(buyer),
            price: price.toString(),
            fee: fee.toString(),
            timestamp: at,
            txHash: receipt.hash,
            event: { name: night.name, address: source },
            ticket: { tokenId: tokenId.toString(), tier: seat.tier },
          });
          note("RESALE", tokenId, seller, buyer, price);
          break;
        }
        case "CheckedIn": {
          const { tokenId, holder, gate } = log.args;
          night.checkedIn += 1;
          this.fan(holder, at).checkIns += 1;
          this.minute(source, at).checkIns += 1;
          note("CHECKIN", tokenId, holder, gate, 0n);
          break;
        }
        default:
          break;
      }
      night.primaryVolume = money.primary.toString();
      night.resaleVolume = money.resale.toString();
      night.resaleFees = money.fees.toString();
    }
  }

  board(address: string): OrganiserBoardData {
    const night = this.nights.get(lower(address));
    return {
      Event: night ? [night] : [],
      Activity: this.newest((row) => row.eventAddress === lower(address), 20),
      EventMinute: [...this.minutes.values()].filter((row) => row.eventAddress === lower(address)),
    };
  }

  passport(address: string): PassportHistoryData {
    const who = lower(address);
    const fan = this.fans.get(who);
    return {
      Fan: fan ? [fan] : [],
      Activity: this.newest(
        (row) => row.actor === who || (row.kind === "RESALE" && row.counterparty === who),
        60,
      ),
    };
  }

  city(): CityPulseData {
    return { Stats: this.stats(), Activity: this.newest(() => true, 6) };
  }

  pulse(since: number): PulseData {
    const nights: PulseEventRow[] = [...this.nights.values()].reverse().slice(0, 12);
    return {
      Stats: this.stats(),
      Event: nights,
      feed: this.newest(() => true, 30),
      doors: this.newest((row) => row.kind === "CHECKIN", 8),
      Handover: [...this.handovers].reverse().slice(0, 6),
      EventMinute: [...this.minutes.values()].filter((row) => row.minute >= since),
    };
  }

  provenance(address: string, tokenId: number): TicketProvenanceData {
    const event = lower(address);
    const id = String(tokenId);
    return { Activity: this.activity.filter((row) => row.eventAddress === event && row.tokenId === id) };
  }

  private newest(match: (row: Activity) => boolean, limit: number): ActivityRow[] {
    const out: ActivityRow[] = [];
    for (let i = this.activity.length - 1; i >= 0 && out.length < limit; i--) {
      const row = this.activity[i];
      if (row && match(row)) out.push(row);
    }
    return out;
  }

  private stats(): StatsRow[] {
    if (this.nights.size === 0) return [];
    const sum = (key: "sold" | "comps" | "checkedIn" | "resales") =>
      [...this.nights.values()].reduce((total, night) => total + night[key], 0);
    return [
      {
        events: this.nights.size,
        sold: sum("sold"),
        comps: sum("comps"),
        checkedIn: sum("checkedIn"),
        resales: sum("resales"),
        fans: this.fans.size,
        primaryVolume: this.all.primary.toString(),
        resaleVolume: this.all.resale.toString(),
        resaleFees: this.all.fees.toString(),
        lastActivityAt: this.lastActivityAt,
        lastBlock: this.lastBlock,
      },
    ];
  }

  private touch(receipt: Receipt): void {
    this.lastActivityAt = receipt.timestamp;
    this.lastBlock = receipt.blockNumber;
  }

  private fan(address: string, at: number): FanRow {
    const key = lower(address);
    let fan = this.fans.get(key);
    if (!fan) {
      fan = {
        id: `${this.chainId}-${key}`,
        chainId: this.chainId,
        address: key,
        tickets: 0,
        bought: 0,
        checkIns: 0,
        firstSeenAt: at,
        lastSeenAt: at,
      };
      this.fans.set(key, fan);
    }
    fan.lastSeenAt = at;
    return fan;
  }

  private minute(event: string, at: number): MinuteRow {
    const minute = Math.floor(at / 60) * 60;
    const key = `${event}-${minute}`;
    let row = this.minutes.get(key);
    if (!row) {
      row = { eventAddress: event, minute, mints: 0, checkIns: 0, resales: 0 };
      this.minutes.set(key, row);
    }
    return row;
  }
}
