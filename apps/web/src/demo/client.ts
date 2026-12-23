// The page's end of the demo chain. The worker starts with the first request and lives as long as the tab.
import type { ApiRequest, ApiResponse } from "./backend.ts";
import type { DemoRequest } from "./host.ts";
import type { WorkerRequest, WorkerResponse } from "./worker.ts";

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

const pending = new Map<number, Pending>();
let worker: Worker | null = null;
let next = 0;

function start(): Worker {
  const created = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "demo-chain" });
  created.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
    const waiting = pending.get(data.id);
    pending.delete(data.id);
    if (!waiting) return;
    if (data.ok) waiting.resolve(data.result);
    else waiting.reject(Object.assign(new Error(data.error.message), data.error));
  };
  // The script never loaded or died: fail what is waiting and let the next request try a fresh one.
  created.onerror = () => {
    created.terminate();
    if (worker === created) worker = null;
    for (const { reject } of pending.values()) reject(new Error("The demo chain could not start"));
    pending.clear();
  };
  return created;
}

function send(request: DemoRequest): Promise<unknown> {
  worker ??= start();
  const id = next++;
  const message: WorkerRequest = { id, request };
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker?.postMessage(message);
  });
}

export const demoApi = (request: ApiRequest) => send({ kind: "api", request }) as Promise<ApiResponse>;

/** EIP-1193 `request`, for viem's `custom` transport. */
export const demoProvider = {
  request: ({ method, params }: { method: string; params?: unknown }) =>
    send({ kind: "rpc", method, params: (params ?? []) as readonly unknown[] }),
};
