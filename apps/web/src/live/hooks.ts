import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type {
  CityPulseData,
  OrganiserBoardData,
  PassportHistoryData,
  PulseData,
  TicketProvenanceData,
} from "./queries";

/** Live rows come from memory, so the feeds can keep up with the visitor's own clicks. */
export const LIVE_POLL_MS = 2_500;

function useLive<T>(path: string, params: Record<string, string>, enabled = true) {
  const query = new URLSearchParams(params).toString();
  return useQuery<T, Error>({
    queryKey: ["live", path, query],
    queryFn: () => api<T>(`/api/live/${path}?${query}`),
    enabled,
    refetchInterval: LIVE_POLL_MS,
    staleTime: LIVE_POLL_MS / 2,
    retry: 1,
  });
}

export function useOrganiserBoard(eventAddress: string) {
  return useLive<OrganiserBoardData>("board", { event: eventAddress });
}

export function usePassportHistory(fanAddress: string) {
  return useLive<PassportHistoryData>("passport", { address: fanAddress });
}

export function useCityPulse() {
  return useLive<CityPulseData>("city", {});
}

/** The pulse page shows this many one-minute buckets. */
export const PULSE_MINUTES = 60;

/**
 * The public pulse page's rows. `since` steps every 30 minutes rather than every minute so the query key, and
 * with it the cached rows, survive between polls; the window is filled client-side from the rows.
 */
export function usePulse() {
  const now = useNow(60_000);
  const since = Math.floor(now / 1_800_000) * 1_800 - PULSE_MINUTES * 60;
  return useLive<PulseData>("pulse", { since: String(since) });
}

export function useTicketProvenance(eventAddress: string, tokenId: number) {
  return useLive<TicketProvenanceData>(
    "provenance",
    { event: eventAddress, tokenId: String(tokenId) },
    Number.isInteger(tokenId) && tokenId > 0,
  );
}

/** Height of the demo chain, for the live chip. */
export function useBlockNumber() {
  return useLiveHealth().data?.block ?? null;
}

function useLiveHealth() {
  return useQuery<{ block: number }, Error>({
    queryKey: ["live", "health"],
    queryFn: () => api<{ block: number }>("/api/health"),
    refetchInterval: LIVE_POLL_MS,
    staleTime: LIVE_POLL_MS / 2,
  });
}

/** A clock that ticks every `stepMs`, so "N min ago" and minute buckets stay honest between polls. */
export function useNow(stepMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(id);
  }, [stepMs]);
  return now;
}
