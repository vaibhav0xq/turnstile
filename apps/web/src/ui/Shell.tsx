import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { useTour } from "../app/tour";
import { type AppConfig, chainName, explorerTx } from "../chain/config";
import { useIdentity } from "../identity/store";
import { environmentLabel } from "../lib/environment";
import { formatMs, shortAddress } from "../lib/format";
import { useTelemetry } from "../lib/telemetry";
import { useDirector } from "../scene/director";
import { useFlight } from "../scene/flight";
import { Dot, Kicker } from "./primitives";

export function Curtain() {
  const curtain = useDirector((s) => s.curtain);
  const flash = useDirector((s) => s.flash);
  return (
    <>
      <div className="curtain" style={{ opacity: curtain ? 1 : 0 }} aria-hidden />
      {/* The flash rises fast at the bottom of the dive and lifts slowly off the descending room. */}
      <div
        className="flash"
        style={{ opacity: flash ? 1 : 0, transitionDuration: flash ? "240ms" : "720ms" }}
        aria-hidden
      />
    </>
  );
}

/** Boot veil: "Lighting the city…" until the world has drawn its first frame, then a 700 ms lift. */
export function Veil() {
  const ready = useDirector((s) => s.ready);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setGone(true), 750);
    return () => clearTimeout(id);
  }, [ready]);
  if (gone) return null;
  return (
    <div className="veil" style={{ opacity: ready ? 0 : 1 }} aria-hidden={ready} role="status">
      <div>
        <div className="mono text-xs text-muted">Lighting the city…</div>
        <div className="veil-bar mt-2" />
      </div>
    </div>
  );
}

export function TopBar({ config, onSignIn }: { config: AppConfig | undefined; onSignIn: () => void }) {
  const fan = useIdentity((s) => s.fan);
  const knownAddress = useIdentity((s) => s.knownAddress);
  const busy = useIdentity((s) => s.busy);
  const devSeed = useIdentity((s) => s.devSeed);
  const live = fan && fan.expiresAt > Date.now();
  const location = useLocation();
  const landing = location.pathname === "/";
  const city = location.pathname === "/city";
  const scrolled = useFlight((s) => s.scrolled);
  const envLabel = environmentLabel(config?.environmentLabel, window.location.hostname);
  // A rehearsal origin says so in the tab as well as the header — the staging URL is not the product's home.
  useEffect(() => {
    const base = "Turnstile: one passkey, every door";
    document.title = envLabel ? `[${envLabel}] ${base}` : base;
  }, [envLabel]);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 p-3 sm:p-6">
      {/* The wordmark steps out one level: the city goes to the front door, everything else to the city. */}
      <Link
        to={city ? "/" : "/city"}
        className="pointer-events-auto flex min-w-0 items-center gap-2 sm:gap-3"
        aria-label={city ? "Turnstile: about" : "Turnstile: the city"}
      >
        <span
          className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-ink-2/70"
          title={envLabel ? `${envLabel}: internal rehearsal origin, not the final host` : undefined}
        >
          <svg width="18" height="18" viewBox="0 0 64 64" aria-hidden>
            <mask id="turnstile-mark-hub">
              <rect width="64" height="64" fill="#fff" />
              <circle cx="32" cy="32" r="3.88" fill="#000" />
            </mask>
            <circle cx="32" cy="32" r="21.38" fill="none" stroke="#aeaba1" strokeWidth="2.72" />
            <g stroke="#f4a527" strokeWidth="3.94" strokeLinecap="round" mask="url(#turnstile-mark-hub)">
              <path d="M32 32v-16.75" />
              <path d="M32 32 17.49 40.38" />
              <path d="M32 32 46.51 40.38" />
            </g>
            <circle cx="32" cy="32" r="1.61" fill="#4bbeda" />
          </svg>
          {envLabel ? (
            // the phone's version of the environment chip: a dot on the mark, the label in its tooltip
            <span
              className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-amber ring-2 ring-ink sm:hidden"
              aria-hidden
            />
          ) : null}
        </span>
        <span className="flex flex-col leading-tight">
          <span className="display text-xl">Turnstile</span>
          <span className="mono hidden text-[10px] uppercase tracking-[0.2em] text-muted sm:block">
            {config ? chainName(config.chainId) : "connecting"}
          </span>
        </span>
        {envLabel ? (
          <span className="hidden sm:contents">
            <span
              className="chip mono shrink-0 border-amber/60 bg-amber/10 text-[10px] uppercase tracking-[0.2em] text-amber"
              title="Internal rehearsal origin. Passkeys made here stay here."
              data-testid="environment-label"
            >
              {envLabel}
            </span>
          </span>
        ) : null}
      </Link>

      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        {landing ? (
          // the front door's way in, once the hero has scrolled away (a phone has its own pill)
          <span className={`hidden sm:contents ${scrolled ? "" : "sm:hidden"}`}>
            <Link
              to="/city"
              className={`chip mono border-amber/50 text-amber transition-opacity duration-300 hover:bg-ink-2 ${scrolled ? "opacity-100" : "pointer-events-none opacity-0"}`}
              tabIndex={scrolled ? 0 : -1}
              aria-hidden={!scrolled}
            >
              Enter the city →
            </Link>
          </span>
        ) : null}
        {!landing && !city ? (
          // `.chip` is unlayered CSS, so display utilities sit on wrappers: the word on a laptop, an arrow on a phone
          <>
            <span className="hidden sm:contents">
              <Link to="/city" className="chip mono hover:bg-ink-2">
                ← City
              </Link>
            </span>
            <span className="contents sm:hidden">
              <Link to="/city" className="chip mono hover:bg-ink-2" aria-label="Back to the city">
                ←
              </Link>
            </span>
          </>
        ) : null}
        <Link to="/me" className="chip mono hover:bg-ink-2" aria-label="Passport">
          {live ? (
            <>
              <Dot tone="cyan" />
              {shortAddress(fan.address)}
              {devSeed ? <span className="text-muted">demo key</span> : null}
            </>
          ) : knownAddress ? (
            <>
              <Dot tone="muted" />
              {shortAddress(knownAddress)}
            </>
          ) : (
            <>
              <Dot tone="muted" />
              Passport
            </>
          )}
        </Link>
        {!live ? (
          // a phone signs in from the passport or at checkout; the header stays two chips wide
          <span className="hidden sm:contents">
            <button
              type="button"
              className="chip mono hover:bg-ink-2"
              onClick={onSignIn}
              disabled={busy !== null}
            >
              {busy ? "…" : knownAddress ? "Sign in" : "New passkey"}
            </button>
          </span>
        ) : null}
      </div>
    </header>
  );
}

/** Taps · seconds to the first confirmed ticket. Sits top-centre, small, always honest. */
export function Readout({ config }: { config: AppConfig | undefined }) {
  const taps = useTelemetry((s) => s.taps);
  const landedAt = useTelemetry((s) => s.landedAt);
  const firstConfirmedAt = useTelemetry((s) => s.firstConfirmedAt);
  const firstConfirmedTaps = useTelemetry((s) => s.firstConfirmedTaps);
  const lastCeremonyMs = useIdentity((s) => s.lastCeremonyMs);
  // The finale types the check-in's transaction hash: the chain truth the lit seat stands on.
  const admitHash = useTour((s) => (s.step === "lit" ? s.receipt.admitHash : null));
  const [, tick] = useState(0);
  useEffect(() => {
    if (firstConfirmedAt !== null) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [firstConfirmedAt]);
  const elapsed = (firstConfirmedAt ?? performance.now()) - landedAt;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-5 z-30 hidden justify-center gap-1 lg:flex">
      <div className="chip mono">
        <span className={firstConfirmedAt ? "text-green" : "text-muted"}>
          {firstConfirmedAt ? "ticket" : "landing"} · {firstConfirmedTaps ?? taps} taps · {formatMs(elapsed)}
        </span>
      </div>
      {lastCeremonyMs !== null && lastCeremonyMs > 0 ? (
        <div className="chip mono text-muted">passkey {formatMs(lastCeremonyMs)}</div>
      ) : null}
      {config && !admitHash ? (
        <div className="chip mono text-muted">{config.relayer ? "gas sponsored" : ""}</div>
      ) : null}
      {admitHash ? (
        <div className="chip mono text-muted" data-testid="readout-admit">
          <span className="text-green">admit</span>&nbsp;
          <Typed text={admitHash} href={config ? explorerTx(config, admitHash) : null} />
        </div>
      ) : null}
    </div>
  );
}

/** Types a string out one character at a time, 18 ms each, with a caret until it is complete. */
function Typed({ text, href }: { text: string; href: string | null }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(text.length);
      return;
    }
    const id = setInterval(() => {
      setN((k) => {
        if (k + 1 >= text.length) clearInterval(id);
        return Math.min(text.length, k + 1);
      });
    }, 18);
    return () => clearInterval(id);
  }, [text]);
  const shown = text.slice(0, n);
  const done = n >= text.length;
  const body = (
    <>
      {shown}
      {done ? null : <span className="text-amber">▍</span>}
    </>
  );
  return href && done ? (
    <a href={href} target="_blank" rel="noreferrer" className="pointer-events-auto hover:text-paper">
      {body}
    </a>
  ) : (
    <span>{body}</span>
  );
}

export function ErrorToast() {
  const error = useIdentity((s) => s.error);
  const clear = useIdentity((s) => s.clearError);
  const demoKey = useIdentity((s) => s.continueWithDemoKey);
  if (!error) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4 sm:justify-end sm:px-6">
      <div className="glass fade-up pointer-events-auto flex max-w-md items-start gap-3 rounded-2xl px-4 py-3">
        <Dot tone="red" />
        <div className="flex-1">
          <div className="text-sm">{error.title}</div>
          <div className="text-xs text-muted">{error.hint}</div>
          <Kicker className="mt-1">{error.code}</Kicker>
          {/* Not every browser can derive keys from a passkey; the showcase should not end there. */}
          <button
            type="button"
            className="chip mono mt-2 hover:bg-ink-2"
            onClick={() => void demoKey()}
            data-testid="demo-key"
          >
            Continue with demo key
          </button>
        </div>
        <button type="button" className="text-muted hover:text-paper" onClick={clear} aria-label="Dismiss">
          ×
        </button>
      </div>
    </div>
  );
}

export function ConnectionNotice({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <div className="fixed inset-x-0 top-20 z-40 flex justify-center px-4">
      <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3 text-sm">
        <Dot tone="red" />
        Demo chain could not start in this browser. Reload to try again.
      </div>
    </div>
  );
}
