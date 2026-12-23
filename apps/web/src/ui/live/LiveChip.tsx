import { useBlockNumber } from "../../live/hooks";
import { Dot } from "../primitives";

/** Says where the numbers beside it come from: the demo chain, and how far it has got. */
export function LiveChip({ className = "" }: { className?: string }) {
  const block = useBlockNumber();
  return (
    <span
      className={`chip mono shrink-0 whitespace-nowrap ${className}`}
      title="Read from contract events on the demo chain running in this browser"
      data-testid="live-chip"
    >
      <Dot tone={block === null ? "muted" : "green"} /> Demo chain{block === null ? "" : ` · #${block}`}
    </span>
  );
}

export function LiveFail({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-red" data-testid="live-fail">
      <span>{error.message}.</span>
      <button type="button" className="chip mono hover:bg-ink-2" onClick={retry}>
        Retry
      </button>
    </div>
  );
}
