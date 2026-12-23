// The rows behind the Live surfaces. The shapes come from the Envio indexer the hosted version ran on
// (packages/indexer/schema.graphql); demo/ledger.ts fills them from the contract events on the demo chain.

import type { ActivityRow, MinuteRow } from "./model";

export interface EventRow {
  id: string;
  chainId: number;
  address: string;
  name: string;
  sold: number;
  comps: number;
  checkedIn: number;
  listed: number;
  resales: number;
  primaryVolume: string | number;
  resaleVolume: string | number;
  resaleFees: string | number;
}

export interface FanRow {
  id: string;
  chainId: number;
  address: string;
  tickets: number;
  bought: number;
  checkIns: number;
  firstSeenAt: string | number;
  lastSeenAt: string | number;
}

export interface StatsRow {
  events: number;
  sold: number;
  comps: number;
  checkedIn: number;
  resales: number;
  fans: number;
  primaryVolume: string | number;
  resaleVolume: string | number;
  resaleFees: string | number;
  lastActivityAt: string | number;
  lastBlock: string | number;
}

export interface OrganiserBoardData {
  Event: EventRow[];
  Activity: ActivityRow[];
  EventMinute: MinuteRow[];
}

export interface PassportHistoryData {
  Fan: FanRow[];
  Activity: ActivityRow[];
}

export interface CityPulseData {
  Stats: StatsRow[];
  Activity: ActivityRow[];
}

export interface HandoverRow {
  id: string;
  seller: string;
  buyer: string;
  price: string | number;
  fee: string | number;
  timestamp: string | number;
  txHash: string;
  event: { name: string; address: string };
  ticket: { tokenId: string | number; tier: number };
}

export interface PulseEventRow extends EventRow {
  startsAt: string | number;
  createdAt: string | number;
}

export interface PulseData {
  Stats: StatsRow[];
  Event: PulseEventRow[];
  feed: ActivityRow[];
  doors: ActivityRow[];
  Handover: HandoverRow[];
  EventMinute: MinuteRow[];
}

export interface TicketProvenanceData {
  Activity: ActivityRow[];
}
