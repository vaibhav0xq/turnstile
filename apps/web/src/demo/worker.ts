// The demo chain runs off the main thread: seeding and signature recovery never cost the city a frame.
import { RpcError } from "./backend.ts";
import { DemoHost, type DemoRequest } from "./host.ts";
import { openStore } from "./store.ts";

export type WorkerRequest = { id: number; request: DemoRequest };
export type WorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: { message: string; code?: number; data?: string | undefined } };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};
const host = openStore().then((store) => new DemoHost(store));

scope.onmessage = async ({ data: { id, request } }) => {
  try {
    scope.postMessage({ id, ok: true, result: await (await host).handle(request) });
  } catch (error) {
    scope.postMessage({
      id,
      ok: false,
      error:
        error instanceof RpcError
          ? { message: error.message, code: error.code, data: error.data }
          : { message: error instanceof Error ? error.message : String(error) },
    });
  }
};
