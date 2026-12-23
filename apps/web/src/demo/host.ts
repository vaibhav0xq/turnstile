// Serialises everything that touches the chain, and keeps tabs of one browser on the same chain: a Web Lock
// orders their writes, the shared journal carries them across.
import { type ApiRequest, DemoBackend } from "./backend.ts";
import type { TxInput } from "./chain.ts";
import type { DemoStore } from "./store.ts";

export type DemoRequest =
  | { kind: "api"; request: ApiRequest }
  | { kind: "rpc"; method: string; params: readonly unknown[] };

const LOCK = "turnstile-demo";

export class DemoHost {
  private readonly store: DemoStore;
  private readonly now: () => number;
  private backend: DemoBackend | null = null;
  private epoch = 0;
  private applied = 0;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(store: DemoStore, now: () => number = Date.now) {
    this.store = store;
    this.now = now;
  }

  /** One request at a time: the EVM keeps its call state on the instance. */
  handle(request: DemoRequest): Promise<unknown> {
    const run = this.tail.then(() => this.exclusive(() => this.answer(request)));
    this.tail = run.catch(() => undefined);
    return run;
  }

  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const locks = globalThis.navigator?.locks;
    return locks ? (locks.request(LOCK, task) as Promise<T>) : task();
  }

  private async answer(request: DemoRequest): Promise<unknown> {
    const backend = await this.synced();
    return request.kind === "api"
      ? backend.api(request.request)
      : backend.rpc(request.method, request.params);
  }

  /** The chain, seeded on first use and caught up with whatever other tabs journalled since the last request. */
  private async synced(): Promise<DemoBackend> {
    const epoch = await this.store.epoch(this.now());
    if (!this.backend || epoch !== this.epoch) {
      this.epoch = epoch;
      this.applied = 0;
      this.backend = await DemoBackend.create(
        epoch,
        {
          append: async (tx: TxInput) => {
            this.applied += 1;
            await this.store.append(tx);
          },
          passport: (address) => this.store.passport(address),
          savePassport: (address, record) => this.store.savePassport(address, record),
        },
        this.now,
      );
    }
    for (const tx of await this.store.since(this.applied)) {
      await this.backend.replay(tx);
      this.applied += 1;
    }
    return this.backend;
  }
}
