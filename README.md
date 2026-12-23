<p align="center">
  <img src="docs/assets/landing.jpg" alt="Turnstile landing page: a lit marquee over a row of turnstiles with the line One passkey. Every door in the city." width="100%">
</p>

<h1 align="center">Turnstile</h1>

<p align="center">
  Identity-bound tickets and access on Monad. One passkey buys the seat, opens the door and holds a private
  passport. There is no wallet app, no seed phrase and no screenshot that can be resold.
</p>

<p align="center">
  <a href="https://github.com/vaibhav0xq/turnstile/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/vaibhav0xq/turnstile/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>
<p align="center">
  <img alt="TypeScript 7" src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white">
  <img alt="Solidity 0.8.28" src="https://img.shields.io/badge/Solidity-0.8.28-363636?logo=solidity&logoColor=white">
  <img alt="Node.js 24" src="https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white">
  <img alt="pnpm 10" src="https://img.shields.io/badge/pnpm-10-F69220?logo=pnpm&logoColor=white">
  <img alt="Biome 2" src="https://img.shields.io/badge/Biome-2-60A5FA?logo=biome&logoColor=white">
  <img alt="GitHub Actions CI" src="https://img.shields.io/badge/GitHub_Actions-CI-2088FF?logo=githubactions&logoColor=white">
</p>
<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB">
  <img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white">
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white">
  <img alt="three.js r186" src="https://img.shields.io/badge/three.js-r186-000000?logo=threedotjs&logoColor=white">
  <img alt="React Three Fiber 9" src="https://img.shields.io/badge/React_Three_Fiber-9-000000">
</p>
<p align="center">
  <img alt="Zustand 5" src="https://img.shields.io/badge/Zustand-5-443E38">
  <img alt="TanStack Query 5" src="https://img.shields.io/badge/TanStack_Query-5-FF4154?logo=reactquery&logoColor=white">
  <img alt="React Router 8" src="https://img.shields.io/badge/React_Router-8-CA4245?logo=reactrouter&logoColor=white">
  <img alt="Hono 4" src="https://img.shields.io/badge/Hono-4-E36002?logo=hono&logoColor=white">
  <img alt="Postgres passport store" src="https://img.shields.io/badge/Postgres-passport_store-4169E1?logo=postgresql&logoColor=white">
</p>
<p align="center">
  <img alt="Monad testnet 10143" src="https://img.shields.io/badge/Monad-testnet_10143-836EF9">
  <img alt="Foundry 1.8" src="https://img.shields.io/badge/Foundry-1.8-1F1F1F">
  <img alt="OpenZeppelin 5.6" src="https://img.shields.io/badge/OpenZeppelin-5.6-4E5EE4?logo=openzeppelin&logoColor=white">
  <img alt="viem 2" src="https://img.shields.io/badge/viem-2-1B1B1F">
  <img alt="Alchemy RPC" src="https://img.shields.io/badge/Alchemy-RPC-0C0C0E?logo=alchemy&logoColor=white">
</p>
<p align="center">
  <img alt="Mera SDK 0.2" src="https://img.shields.io/badge/Mera_SDK-0.2-111111">
  <img alt="WebAuthn PRF" src="https://img.shields.io/badge/WebAuthn-PRF-3423A6?logo=webauthn&logoColor=white">
  <img alt="Envio HyperIndex 3" src="https://img.shields.io/badge/Envio-HyperIndex_3-FF7A00">
</p>

- **Live app:** <https://turnstile.work>
- **Hackathon:** Monad Metropolis, Track 03: Social, Attention & Culture
- **Contracts:** Monad testnet, chain ID `10143`
- **Live app runs on:** one static Vercel site. Same contracts run inside your browser, no server needed
- **Demo video:** [turnstile-demo.mp4](https://github.com/vaibhav0xq/turnstile/releases/download/demo-2026-09-18/turnstile-demo.mp4) (1 min 44 s, 1080p). Captured from the live deployment on 18 September 2026. The storyboard is in [`docs/demo-video-storyboard.md`](docs/demo-video-storyboard.md).

## Contents

- [Status](#status)
- [Overview](#overview)
- [Try it](#try-it)
- [Screens](#screens)
- [How it works](#how-it-works)
- [Design](#design)
- [Monad Metropolis](#monad-metropolis)
- [Repository map](#repository-map)
- [Security and operations](#security-and-operations)
- [Deployments](#deployments)
- [Run it locally](#run-it-locally)
- [Documentation](#documentation)
- [Media and Project Links](#media-and-project-links)
- [AI Assistance Disclosure](#ai-assistance-disclosure)
- [Author](#author)
- [License](#license)

## Status

The hackathon is over and Turnstile is now a standalone showcase at <https://turnstile.work>.

During Monad Metropolis it ran on Monad testnet with a Node relayer on Railway, Postgres, a hosted Envio
indexer and Alchemy RPC. Those services are switched off. Contracts are still deployed and verified on Monad
testnet, see [Deployments](#deployments).

The live site needs none of that. The exact bytecode deployed on Monad testnet runs on an in-browser EVM
(`apps/web/src/demo`), at the same addresses. Buying, binding a door key, resale and check-in are real
contract calls on that chain.

- Four nights and an opening crowd are seeded. The crowd is made up, the app says so.
- What you do is saved in your browser and replayed on your next visit. Another device starts fresh.
- The demo starts over after 14 days, so its nights are always ahead.
- MON on the demo chain is worth nothing. Chain ID is `1014300`, so nothing signed there is valid on Monad.

Nothing in this repository has been audited or prepared for mainnet.

## Overview

Turnstile is a ticketing and door-access product where the ticket is bound to the person who bought it.
A passkey creates the account, buys the seat, derives a separate door key for the event and encrypts a
private passport, all from the same biometric and without a wallet app. Tickets are ERC-721 seats in a
per-event contract. The entry code on the ticket is signed by the door key, rotates every 30
seconds and is consumed on-chain once at the door. Resale is allowed at or under a cap the organiser sets
and a sale clears the seller's door key, so a screenshot or a forwarded code admits nobody.

## Try it

You need a passkey provider that supports the WebAuthn PRF extension. Without one, pick **Continue with demo
key** when the prompt fails and the rest of the path is the same.

- Verified: Android Chrome with Google Password Manager and a Windows laptop using that phone over the
  hybrid QR flow.
- Unverified, listed in [`docs/device-matrix.md`](docs/device-matrix.md): Safari with iCloud Keychain and
  Windows Hello on Windows 11 25H2. Both support PRF by their own documentation.
- Not supported: a Chrome profile that is not signed in and Bitwarden. Neither offers PRF and the app says
  so instead of failing quietly.

The path takes about a minute and two passkey prompts, three on authenticators that cannot evaluate PRF
while creating the passkey.

1. Open <https://turnstile.work> and enter the city. Pick a night from the list or tap a beacon.
2. Pick a seat. General Admission seats are free and gas is sponsored.
3. Approve the passkey prompt. It creates your account and opens a 15-minute session. The seat is
   minted to your account and the checkout shows its transaction hash and block.
4. Open the door from the ticket. One more prompt binds a door key that only works for this event. The
   ticket now shows an entry code that rotates every 30 seconds.
5. Tap **Walk up to the door**. The demo door reads the code, verifies it and submits
   `checkIn`. The seat lights up in the room and the city pulse records the entry.
6. Optional: pass the seat on from the ticket, write a private note in the passport or publish your own
   night from **Host your own night**.

Paid tiers are settled from the passkey account's own balance, topped up with demo MON when it runs short.
Passkeys are scoped to `turnstile.work`, so a synced passkey brings the same account back on any device.
Demo seats and notes stay in the browser that made them.

Sessions are short on purpose. The account session lasts 15 minutes and the door key session an hour.
When one runs out the ticket says so and offers the next step: a stale code is re-signed without a prompt,
an expired door key is derived again with one prompt and an expired account session asks you to sign
again. **Forget this device** on the passport page clears what the browser stored. The passkey stays with
your passkey provider and signing in again on this browser restores the same account, seats and vault.

## Screens

Taken from the Monad testnet version during the hackathon.

| The city | The room |
| --- | --- |
| ![City view: night list with the city pulse card and the Envio freshness chip](docs/assets/city.jpg) | ![Venue: the seat map of Neon Night at Metropolis with the stage and booths](docs/assets/venue.jpg) |
| Every event is a lit building. The pulse card and the freshness chip read from Envio. | Seats are picked in 3D. Tiers are derived from the rows. |

| The ticket | After check-in |
| --- | --- |
| ![Ticket: rotating entry code, door link and seat history](docs/assets/ticket.jpg) | ![Room after check-in: the admitted seat lit green under a spotlight](docs/assets/lit.jpg) |
| The entry code rotates every 30 seconds. Seat history comes from the indexer. | The seat is lit and the entry is on-chain. |

## How it works

This is the hosted design from the hackathon. The showcase keeps every step and answers the relayer, indexer
and RPC calls inside the page.

```
passkey ──PRF──┬── account namespace ──▶ secp256k1 account (15-minute session)   buys, lists, receives splits
               ├── presence namespace ─▶ per-event door key (never funded)        signs rotating EIP-712 entry codes
               └── vault namespace ────▶ AES-256-GCM passport key                 encrypts the private passport
```

1. **Buy.** One prompt opens a 15-minute session. The relayer sponsors free seats and holder actions.
   Paid seats are sent from the passkey account and pay their price plus gas.
2. **Enter.** A fresh biometric at the door derives the event's door key. The code rotates every 30
   seconds and `checkIn` consumes it once, on-chain.
3. **Passport.** A name and a line about each night, encrypted in the browser and parked with the relayer
   as ciphertext. Writes are signed by the account key. Sign in on another device and it is all there.

## Design

- **One passkey, three keys.** The passkey's PRF output is split into an account namespace (a secp256k1
  account that buys, lists and receives splits), a presence namespace (a per-event door key that is never
  funded and can only sign entry codes for that event) and a vault namespace (an AES-256-GCM key for the
  passport). The derivation and wire formats are frozen in `packages/identity/SPEC.md` and pinned by
  vectors that every other package checks.
- **Tickets that follow the person.** Entry codes are EIP-712 signatures from the door key over the event,
  seat and 30-second time slot. `checkIn` verifies the bound key and consumes the code once. A resale
  clears the door key on-chain, so the old holder's codes stop working the moment the seat changes hands.
- **No wallet app and no gas on the sponsored path.** Calls go through an ERC-2771 forwarder. The relayer
  sponsors free seats and holder actions such as binding, listing and taking a free listing. Paid seats are
  sent from the passkey account itself and pay their price plus gas.
- **A live layer.** In the hosted version the public pulse page (`/pulse`), the organiser board,
  the city pulse card, passport attendance history and seat provenance were read from the hosted Envio
  indexer (`packages/indexer`). The showcase builds the same rows from contract events in the page.
- **A private passport.** Notes about each night are encrypted client-side with the vault key and stored
  at the relayer as ciphertext it cannot read. The key exists only in memory and is re-derived from the
  passkey on any device.

## Monad Metropolis

Built solo during the Metropolis build window (1 September to 13 October 2026). Track and bounties as
selected on the hackathon platform:

- **Track 03: Social, Attention & Culture.** A ticket and door product for communities, where the seat, the
  entry and the passport belong to one person.
- **Best Mera-Powered UX on Monad** (Monad Foundation). Mera passkeys are the entire account layer. There is
  no seed phrase, no extension and no custody backend. One prompt opens a 15-minute session that signs
  the rest without asking again. The door key is the one deliberate extra prompt.
- **Mera: One Passkey, Many Keys** (Monad Foundation). Mera's PRF-derived material feeds three separate
  namespaces: the account, the per-event door key and the passport vault key.
- **Best Use of Envio** (Envio). The hosted HyperIndex indexer in `packages/indexer` powers the public
  pulse page, the organiser board, the city pulse card, passport attendance history, ticket provenance and
  the freshness chips. Nothing in the live layer is read over RPC.
- **Best Projects using Alchemy** (Alchemy). Alchemy is the primary Monad testnet RPC for the relayer and
  the browser, with the public RPC as read fallback. Transactions stay pinned to the primary.

## Repository map

```
apps/web/src/demo      the in-browser chain: EVM, seeded nights, sponsored calls, gate, history
apps/web               city, venue, seat, ticket, door, resale and organiser views (React 19, React Three Fiber, Vite)
apps/relayer           sponsored ERC-2771 calls, gate verifier and checkIn, testnet drip, passport store (Hono)
apps/gate              the door scanner, served by apps/web at /gate/:address
packages/identity      passkey ceremonies, key derivation, EIP-712 Entry and BindDoorKey, vault and passport sync
packages/contracts     TurnstileFactory and TurnstileEvent (Foundry), live on Monad testnet
packages/indexer       Envio HyperIndex: events, seats, fans, door feed, stats
spike/                 the Mera spike: 17 derivation vectors and the device pages (frozen evidence)
docs/                  runbooks, device matrix, storyboard, spike report, build log
research/              hackathon report, build plan, notes and the saved official sources
```

## Security and operations

How the hosted version was run. None of it is deployed today.

- The relayer limits its own spend: a reserve floor per wallet pauses sponsorship before the relayer or
  gate wallet is drained, rolling hourly and daily budgets apply per action class (relay, drip, check-in)
  and each address has a daily quota.
- Sends go through a bounded per-wallet queue that keeps transactions sequential, so nonces cannot race.
  The relayer runs as a single machine (`max machines = 1`) so reservations are exact.
- Per-IP limits are keyed on the proxy-written `X-Forwarded-For` hop, never on anything the client sends.
  `/api/ip` shows what the limiter sees for you and `/api/health` shows balances against the floors,
  budget use, queue depth and the RPC provider.
- Passkeys are scoped to one host. `www` and any alias redirect to the apex before anything is served.
- The door key never holds funds. The passport is stored as ciphertext. The demo door is open so anyone
  can complete the path; production doors require an operator token.
- Testnet only. See [`SECURITY.md`](SECURITY.md) for how to report a problem.

## Deployments

| Chain | Forwarder | Factory | Implementation | Events |
| --- | --- | --- | --- | --- |
| Monad testnet (10143) | [`0xf6b8…3F34`](https://testnet.monadvision.com/address/0xf6b8b8E2cF881b01fFbeb3e97004591201333F34) | [`0x5C6e…42B2`](https://testnet.monadvision.com/address/0x5C6e597E96cBDf408537611554E2a53Da75042B2) | [`0x7e17…Fa3f`](https://testnet.monadvision.com/address/0x7e17B9EE54e2F2058950181B09794590b87DFa3f) | club [`0x79a3…21B5`](https://testnet.monadvision.com/address/0x79a3e41Cbb8acd8c9A1A61a929bdBa302d3121B5), theatre [`0x9c4b…3029`](https://testnet.monadvision.com/address/0x9c4b7a654680b5a4d382b22bdAA10FB05DC23029) |

Deployed 14 September 2026 from block 62 312 597. All three contracts are verified on MonadVision.
`packages/contracts/deployments/10143.json` is the source of truth for the relayer and the indexer. The runbook and gas figures are in [`docs/deploy-monad-testnet.md`](docs/deploy-monad-testnet.md).

## Run it locally

Requires Node 24 or newer and pnpm 10 (`corepack enable`), plus Foundry 1.8 or newer for `packages/contracts`.

```
pnpm install
pnpm build:identity
pnpm dev:web                        # http://127.0.0.1:5173, nothing else to start
pnpm check                          # biome, tsc, node tests, identity vector check
```

Contracts have their own checks: `cd packages/contracts && forge soldeer install && forge test`.
`packages/contracts/bytecode/index.ts` is what the showcase deploys in the page. It is generated from the
Monad testnet broadcast by `node scripts/export-bytecode.mjs`.

`pnpm verify` is the commit gate: frozen-lockfile install, `pnpm check`, a full build and the contracts'
own check (`forge fmt --check`, `forge lint`, build, tests and the gas snapshot). Every commit on `main`
comes from a tree that passed it and CI re-runs the same steps.

The relayer and indexer keep their code and tests in `apps/relayer` and `packages/indexer`. Their READMEs
cover running them against a local anvil chain.

A headless guided run (`pnpm --filter @turnstile/web run judge -- --base <origin>`) drives Chromium through
the two-minute path with a virtual passkey and prints per-step timings. It is developer tooling and is not
linked from the product.

## Documentation

Runbooks below describe the hosted hackathon version.

- [`docs/build-log.md`](docs/build-log.md): dated build log from the identity spike to the live domain.
- [`docs/deploy-monad-testnet.md`](docs/deploy-monad-testnet.md): testnet deployment runbook.
- [`docs/envio-hosted-handoff.md`](docs/envio-hosted-handoff.md): the hosted indexer and the queries that prove it.
- [`docs/device-matrix.md`](docs/device-matrix.md): real-device passkey results.
- [`docs/mera-spike-report.md`](docs/mera-spike-report.md): Mera API findings and the derivation vectors.
- [`packages/identity/SPEC.md`](packages/identity/SPEC.md): key derivation, wire formats and the prompt budget.
- [`SECURITY.md`](SECURITY.md): supported branch, scope and how to report a problem.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): setup, the commit gate and conventions.

## Media and Project Links

- [Turnstile project account on X](https://x.com/Turnstilework)
- [Product promotion post on X](https://x.com/Turnstilework/status/2110182149274128428)
- [Pitch video on YouTube](https://youtu.be/DnPXNduCK4A)
- [Envio bounty video on YouTube](https://youtu.be/ZQsVRmJOuFE)
- [Alchemy bounty video on YouTube](https://youtu.be/nZ5X8l7xnsU)
- [Mera One Passkey Many Keys video on YouTube](https://youtu.be/QBSAL81CiLw)
- [Mera UX video on YouTube](https://youtu.be/OqeQhc2Jk20)
- [Technical demo on YouTube](https://youtu.be/-3w3MaVMfJI)

## AI Assistance Disclosure

AI coding assistants were used during development for implementation suggestions, debugging, refactoring, test support and documentation. The project architecture, product decisions, integration, deployment and final verification were directed and reviewed by Vaibhav. AI-generated output was edited, integrated and tested by the author.

## Author

Built solo by [Vaibhav Gangani](https://vaibhav0xq.com) for Monad Metropolis. Questions and feedback are welcome on [X](https://x.com/vaibhav_0xq).

## License

MIT License. See [LICENSE](LICENSE) for the full text.
