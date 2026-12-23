// Between visits the demo keeps two things in IndexedDB: the visitor's own transactions, replayed over the
// seed when the page opens, and encrypted passports. Without IndexedDB (some private windows) it runs from
// memory and forgets when the tab closes.
import type { Address } from "viem";
import type { Journal, PassportRecord } from "./backend.ts";
import type { TxInput } from "./chain.ts";
import { DEMO_CHAIN_ID, EPOCH_MAX_AGE_MS } from "./constants.ts";

/** Bump when the seed or the replay rules change: old journals would land on a different chain. */
const NAME = `turnstile-demo-${DEMO_CHAIN_ID}-v1`;

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export interface DemoStore extends Journal {
  /** When this browser's chain was seeded; a new one when there is none or the old one ran out. */
  epoch(now: number): Promise<number>;
  /** Journalled transactions from `index` on, oldest first. */
  since(index: number): Promise<TxInput[]>;
}

export async function openStore(): Promise<DemoStore> {
  try {
    const open = indexedDB.open(NAME, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("meta");
      open.result.createObjectStore("journal", { autoIncrement: true });
      open.result.createObjectStore("passports");
    };
    return new IdbStore(await done(open));
  } catch {
    return new MemoryStore();
  }
}

export class MemoryStore implements DemoStore {
  private started: number | null = null;
  private readonly journal: TxInput[] = [];
  private readonly passports = new Map<Address, PassportRecord>();

  async epoch(now: number) {
    this.started ??= now;
    return this.started;
  }
  async since(index: number) {
    return this.journal.slice(index);
  }
  async append(tx: TxInput) {
    this.journal.push(tx);
  }
  async passport(address: Address) {
    return this.passports.get(address);
  }
  async savePassport(address: Address, record: PassportRecord) {
    this.passports.set(address, record);
  }
}

class IdbStore implements DemoStore {
  private readonly db: IDBDatabase;

  constructor(db: IDBDatabase) {
    this.db = db;
  }

  async epoch(now: number): Promise<number> {
    const tx = this.db.transaction(["meta", "journal"], "readwrite");
    const saved = (await done(tx.objectStore("meta").get("epoch"))) as number | undefined;
    if (saved !== undefined && saved <= now && now - saved < EPOCH_MAX_AGE_MS) return saved;
    await done(tx.objectStore("journal").clear());
    await done(tx.objectStore("meta").put(now, "epoch"));
    return now;
  }

  async since(index: number): Promise<TxInput[]> {
    const journal = this.db.transaction("journal").objectStore("journal");
    if ((await done(journal.count())) <= index) return [];
    return ((await done(journal.getAll())) as TxInput[]).slice(index);
  }

  async append(tx: TxInput): Promise<void> {
    await done(this.db.transaction("journal", "readwrite").objectStore("journal").add(tx));
  }

  async passport(address: Address): Promise<PassportRecord | undefined> {
    return done(this.db.transaction("passports").objectStore("passports").get(address));
  }

  async savePassport(address: Address, record: PassportRecord): Promise<void> {
    await done(this.db.transaction("passports", "readwrite").objectStore("passports").put(record, address));
  }
}
