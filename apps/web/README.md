# apps/web

The fan-facing app and the door, in one Vite SPA: a cinematic 3D city → venue → seat flow on React Three
Fiber, with the passkey ceremonies from `@turnstile/identity`. It is a static site: the chain, the sponsored
calls and the history run in the page (see [The demo chain](#the-demo-chain)).

```
/                 the city: one beacon per event
/e/:address       the room: pick a seat, one passkey prompt, seat minted + door key bound
/t/:address/:id   the ticket: rotating 30 s entry code (QR + text), "view from your seat", sell / pass on
/gate/:address    the door: camera scanner (or paste a code) → code verified → checkIn on-chain
/me               the passport: session, tickets across events, the private vault, "forget this device"
/organise         the organiser: publish an event from your passkey, see sold / inside, copy the door link
/pulse            the pulse: totals, throughput, feed, door feed and handovers
```

No wallet, no app: the account, the per-event door key and the vault key are all derived from the passkey's
PRF output (`packages/identity/SPEC.md`). Free tiers are relayed through the ERC-2771 forwarder; paid seats
are paid from the passkey account itself (a demo drip tops it up when it runs short).

Publishing an event is the one action that costs the user gas: `TurnstileFactory.createEvent` takes
`msg.sender` as the organiser, so the passkey account signs it directly (topped up by the demo drip when
needed). The form maps tiers onto the venue templates in order (club: floor, booths, gallery; theatre:
stalls, circle, balcony), numbers seats 1…, 1001…, 2001… per tier, grants the deployment's gate key
`GATE_ROLE` so `/gate/<event>` works from the first minute, and points `baseURI` at the relayer's metadata
(`/api/events/<eventId>/tickets/`, served in the hosted version only). The call is simulated first, so a bad
configuration comes back by name (`InvalidConfig`, `InvalidTiers`) instead of as a failed transaction.

The city shows tonight, not an archive: a night leaves the bill, the beacons and the tour's pick six hours
after doors (`src/app/nights.ts`; sales close at doors on chain, so nothing is left to take). Direct links
to an older room still open it.

The private vault on `/me` is the third key in use. *Open vault* is one more passkey prompt; it re-derives
the AES-256-GCM passport key (`packages/identity/SPEC.md` §2.3), fetches the blob stored for
this account (`GET /api/passport/:address`) and decrypts it in memory: a name the passport calls you and a
private line under each ticket. *Save passport* encrypts the new plaintext, signs
`turnstile/passport-sync/v1 · address · keccak256(blob) · issuedAt` with the account key and `PUT`s it back
(SPEC §4.6). The store checks the signature and the watermark and keeps ciphertext it cannot open. Here that
store is this browser's IndexedDB, so *Forget this device* and signing in again brings the notes back in the
same browser. `/me` also shows every seat bound to the passkey across events, with a dot per state (green
inside, cyan bound, amber not yet bound).

One device is enough to walk the whole loop: the ticket's *Walk up to the door →* opens
`/gate/<event>#code=<current code>`. The door view reads the code once, drops it from the URL, looks it up
straight away and leaves the camera off until asked. The operator (or the judge) taps *Admit*; the door
verifies and checks in exactly as it would for a scanned QR. *Copy code* is there for a second tab.

Resale is capped by the organiser (`resaleCapBps` of face) and closes at doors. From the ticket a holder
lists at or under the cap or delists (both relayed); a listed seat shows on the map as *Resale · price* with
*Buy resale* (paid from the buyer's account, seller and organiser paid in the same transaction), or as
*Passed on · Free* with *Take this seat* when the ask is 0. That path is sponsored end to end, so a friend
with no MON can take a free ticket. Either way the sale clears the seller's door key; the new holder binds
their own and the seller's codes stop verifying.

## The demo chain

`src/demo/` replaces every service the hosted version needed. A Web Worker runs ethereumjs' EVM with the
bytecode deployed on Monad testnet (`@turnstile/contracts/bytecode`), at the same addresses.

- `chain.ts`: one block per transaction, receipts, `eth_call`. `backend.ts`: `/api/*` and the JSON-RPC viem uses.
- `seed.ts`: genesis, the four nights and a made-up crowd whose transactions are real contract calls.
- `ledger.ts`: activity rows folded from contract events, the job `packages/indexer` did.
- `store.ts`, `host.ts`: the visitor's transactions in IndexedDB, replayed on the next visit and shared
  between tabs. After 14 days the demo starts over.

The chain id is its own (`1014300`), so signatures made here mean nothing on Monad.

## Run

```bash
pnpm build:identity
pnpm dev:web                                # http://127.0.0.1:5173
```

Set `VITE_RP_ID` when the origin's hostname is not the relying party you want passkeys bound to (defaults to
`window.location.hostname`). Behind a proxied preview (a tunnel, a cloud IDE) the dev server is reached under
another host name: set `VITE_ALLOWED_HOSTS=all` (or a comma-separated list of host names) to let those
requests through.

In development a **dev identity** (`/me` → dev identity, or `?dev=<seed>`) replaces the WebAuthn prompt with
a deterministic PRF so the whole flow can run in a headless browser. Production offers the same thing as
**Continue with demo key** when a passkey prompt fails, with a random seed per browser.

## Headless screenshots

```bash
pnpm --filter @turnstile/web dev
node scripts/shoot.mjs /e/<event>?dev=fan-1 --base http://127.0.0.1:5173 --width 1280 --height 800
```

`scripts/shoot.mjs` takes any number of routes and writes `shots/<route>.png` (gitignored). Options:
`--base` (default `http://127.0.0.1:5173`, the dev server),
`--wait` ms, `--name`, `--eval "<js>"` runs in the page after
`--eval-delay` ms (default 2500), `--print "<js expression>"` logs a JSON result. On the dev server the page
exposes `window.__world` (the R3F root state), `window.__director` (scene store) and `window.__identity`
(identity store), so a shot can drive the app: `--eval "window.__director.getState().selectSeat(48)"` or
`--eval "window.__identity.getState().ensureFan()"`. Under SwiftShader a full-page shot takes 15–30 s.

`scripts/judge-run.mjs` (also `pnpm --filter @turnstile/web run judge`) plays judge mode end to end and
times it from the tour bar's own `data-step` / `data-waiting` / `data-elapsed` hooks, so it works against any
build, including a deployed origin: `--base <origin>` (or `BASE_URL`), `--seed x` for the dev identity on dev
builds (autopilot presses everything), no seed for the real path (a CDP virtual platform authenticator answers
both passkey prompts and the script "taps" the two controls the autopilot leaves to a human). One frame per
step lands in `shots/judge-<n>-<step>.png` plus `judge-final.png` after the hero shot; exit code 1 on timeout.
`scripts/browser.mjs` holds the shared launcher (`launch`, `watch`, `addVirtualPasskey`) both scripts use.

## Tests

`test/demo.test.ts` walks every path through the demo chain: free and paid seats, door keys, check-in, stale
and forged codes, capped resale, publishing, a second tab and a return visit.

`pnpm --filter @turnstile/web test` runs `test/**/*.test.ts` with the Node test runner (no bundler): venue
layouts are pure functions of the on-chain venue id + tier ranges, so the suite pins that every seat gets one
position, nothing overlaps, and identical inputs give identical geometry on every device.

## Structure

```
src/scene       Canvas, City (point-cloud downtown + beacons), Venue (stage, rig, LED wall / proscenium),
                Seats (instanced, one draw call per section), CameraRig, director store (chapters, cuts)
src/venues      deterministic layouts from the on-chain venue id (club: GA arcs + booths; theatre: stalls,
                circle, balcony); seat ids ↔ positions ↔ labels
src/identity    zustand wrapper over @turnstile/identity: sessions, door keys, dev identity
src/demo        the in-browser chain and everything that answers for the old servers
src/chain       event config, viem clients, seatStates polling
src/relayer     ForwardRequest signing + /api/relay, direct paid buys, gate lookup / check-in, drip
src/app         routes + the checkout flow (passkey → buy → bind, resumable)
src/ui          panels: checkout, ticket (rotating code), gate scanner, shell
```

`pnpm --filter @turnstile/web typecheck | test | build`; `pnpm verify` at the root runs them all.

Rendering notes: the seat card is a DOM element in the overlay, moved to the projected seat position every
frame by `scene/anchor.ts` (no HTML inside the canvas container, no per-frame React work). The city is one
point cloud (window lights) plus instanced blocks, and the venue draws one instanced mesh per section; both
scenes rely on `postprocessing` (bloom, SMAA, vignette) with the tone mapping left to three.

Quality tiers: `high` / `low` / `min`, chosen from the device at load (phones start at `min`: no post stack,
MSAA instead of SMAA, DPR ≤ 1.25, no haze, sparkles or volumetric cones) and only ever stepped down by the
frame-time monitor. Every cut links its shader programs behind the flash or the curtain
(`scene/CompileGate.tsx`) before a frame is drawn, so a slow driver stalls under the overlay rather than on
screen. `?tier=min|low|high` pins a tier; `?perf=1` overlays frame time, draw calls and compile time.
