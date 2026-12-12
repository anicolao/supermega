# Super Mega Lucky Box

A browser implementation for one to six players on phones, tablets, laptops, and shared tabletop displays. The production game uses the approved layered imagegen artwork.

## Play locally

Use the pinned Nix environment (Node 24, Java 21, Bun and the release tools):

```sh
nix develop
```

Then run:

```sh
npm ci
npm run dev
```

Open http://localhost:5197/. Create a solo game, invite friends on their own screens, or create a shared tabletop. The server prints LAN addresses for other devices. Firebase anonymous authentication and Firestore use the provisioned `supermega-anicolao` project; no local database is involved.

- `/`: create a table or join by code.
- `/?table=CODE`: personal-screen game; seats belonging to your browser are interactive.
- `/tabletop/?table=CODE`: shared table with visible player areas and per-seat rotation on large displays; smaller screens switch between seats.
- `/gallery/`: approved component collection and its original interaction fixture.
- `/gallery/tabletop/`: original tabletop artwork study.
- `/review/`: [hosted walkthroughs](https://anicolao.github.io/supermega/review/) with tablet screenshots, paired player views and accessible DOM snapshots.

A shared-table creation seats the requested local players under the table browser's anonymous account. A friends table gives each browser its own seat. Friends tables can also use the tabletop presentation, with each participant making their own choices on their device. Share the full invitation link or QR code to stay on the same build and Firebase scope.

## Game Room

[Game Room integration](GAMEROOM_INTEGRATION.md) adds direct create/join invitations and the shelf cover using the existing shared catalog contract. GitHub Actions publishes reviewed builds to Pages. Once the canonical main build is live, `npm run catalog:gameroom -- --apply` switches the single existing shelf entry to Pages; without `--apply` the command is read-only.

## Game

Choose three of five starting cards. Everyone plays simultaneously over four rounds of nine draws. Tapping an open square automatically consumes a matching printed-number bonus when one is pending. Otherwise it uses the free drawn number, then a wild bonus, then the fewest lightning tokens needed with 9↔1 wrapping. An optional source tap can override that priority. Spent lightning flies from your resource area to the marked square, bounces, and fades; Undo refunds the cost and cancels any remaining flight. Completed rows and columns create pending bonuses; choose targets for fixed-number and wild bonuses. Lightning collects automatically; after all number choices finish, stars and moons collect one at a time into the status bar with gentle sounds. Unusable number bonuses also resolve automatically. Chains can resolve in either order. Choose Ready after your draw and bonuses. When everyone is ready, the table creator’s browser automatically reveals the next number after a visible three-second countdown. The creator can pause draws for review; undoing Ready cancels the countdown. The first draw and round scoring also advance automatically. A large illustrated countdown with quiet ticks precedes the draw, and the card lifts and flips from the deck. Reduced motion skips the bounce and card flight. Graphical Ready and Undo controls stay together directly below the last card you acted on, including in the enlarged inspector. The previous draw moves into a fixed place in the round spread. Scores opens everyone's sheets during play. At each round’s end, the scorecards open automatically and fill in boxes, stars, round points, and totals; final scoring also adds unfinished boxes and moons. It advances without a click, with optional pause/skip controls.

Completed cards score 15, 12, 10, and 8 by round. The game implements per-round 1/4/9 star scoring, unfinished-card points, multiplayer moon bonuses/penalties, solo moon scoring, and moon tiebreaks. Between rounds 1–3, keep one of three new cards. All five opening offers stay visible, arranged in two columns in portrait and three in landscape. During later selection, all three offers share the screen with a compact overview of your existing tray; tap an existing card to inspect it. Selection does not paginate. Used cards and rejected offers recycle when the deck runs out.

The playable catalog contains 60 layouts, including blank reward positions, with numeric component facts transcribed from BrettspielWelt's published implementation and its reward atlas. See [deck-source.json](src/game/deck-source.json) for provenance and the data checksum. No third-party artwork, sound, or implementation code was copied. The gallery's original six art fixtures remain separate from game data.

Play stays within the viewport. Readable cards use explicit pages when needed; scores, help, and history open in separate paged views in the logo menu. Smaller screens use the logo menu, then Player areas to switch seats.

Ordinary choices validate locally, persist into an ordered outbox, and apply immediately; subsequent taps do not wait for Firestore. Rejected choices roll back, while uncertain writes retain their IDs for explicit retry. The event log remains authoritative. Undo restores your own previous choice, including marks, pending/applied bonuses, lightning, moons, stars, and Ready. A new number or new-card deal closes the previous undo window because it reveals new information. The history itself remains append-only.

Gentle synthesized plucks accompany local choices, with separate cues for marks, bonuses, Ready, reveals, scoring, and undo. Sound starts after user interaction; mute is persistent. Remote events, acknowledgments, and reloads do not replay choice sounds.

## Firebase

[ARCHITECTURE.md](ARCHITECTURE.md) describes the event protocol, transaction/retry behavior, ownership, and trust boundary. Protocol 2 keeps legacy event histories replayable while making automatic awards part of the triggering number choice, so Undo reverses the entire action. Older clients must reload after a table upgrades. Anonymous Auth is configured in `firebase.json`; Firestore rules prohibit event edits/deletion and cross-seat command writes. `src/firebase-config.json` contains the public web-app configuration.

```sh
npx firebase-tools@15.35.0 deploy --only auth,firestore:rules --project supermega-anicolao
```

For isolated local development, start the Firebase emulators (requires Java), then opt the client into them:

```sh
npm run emulators
VITE_USE_FIREBASE_EMULATORS=true npm run dev
```

Dedicated ports are 9297 (Auth) and 8197 (Firestore); phones use the dev server's hostname for both. `VITE_EMULATOR_HOST` overrides that host. `VITE_PREVIEW_ID` isolates preview room histories.

## Checks and gameplay review

```sh
npm run check
npm test
npm run test:rules
npm run build
npm run preview
```

`npm test` runs engine unit tests, including complete four-round games for every player count. CI performs source checks, unit tests, dedicated emulator-backed security-rule tests, and a production build. The existing Game Room integration story also runs against isolated emulators and a nested deployment base. The [tablet suite and acceptance rules](e2e/README.md) cover production gameplay in Chromium and WebKit. PR checks compare two fresh runs byte for byte. Permanent screenshot baselines await review.

The viewer is implemented in the shared library and consumed via its pinned Git dependency. Open Walkthroughs in the game menu or the Review link on a PR. Screenshots open at actual size with an optional shrink-to-fit control. [Review instructions](e2e/README.md) include optional local reproduction. The existing `npm run review:gallery` script is an older artwork diagnostic, not game validation.

## Hosting and deployments

GitHub Pages serves the application; Firebase provides only Anonymous Auth and Firestore. No Firebase Hosting configuration or deployment command remains in this repository.

- Main: `https://anicolao.github.io/supermega/`.
- PR N: `https://anicolao.github.io/supermega/prN/`.

The verify-and-deploy workflow publishes exactly its successfully checked build artifact to the `gh-pages` branch, retaining other preview directories. Configure the repository's Pages source as `gh-pages` at `/`. Same-repository PRs publish previews automatically; pushes to main publish production. Fork PRs run checks without publishing. No Firebase deployment credential is needed by the publishing job. Catalog writes remain an explicit, targeted operator command rather than granting CI production catalog access.

`PUBLIC_BASE_PATH` sets the build directory, including artwork, fonts, gallery, viewer, links and QR invitations. `VITE_PREVIEW_ID` separates Firestore histories and remembered-table/pause state; builds record the full source SHA, base and scope in `build.json`. New invitations use `?table=CODE`, with a static `tabletop/` directory for shared views, so ordinary refreshes return HTTP 200 without server rewrites. A generated `404.html` retains compatibility with old `/table/CODE` and `/tabletop/CODE` routes on Pages.

To review a Pages-style build locally:

```sh
PUBLIC_BASE_PATH=/supermega/prtest/ VITE_PREVIEW_ID=prtest npm run build
npm run preview
```

Open `http://localhost:4197/supermega/prtest/`. A root deployment remains available with `PUBLIC_BASE_PATH=/`.

The previous Firebase-hosted site is left intact for existing invitations. Anonymous browser identities are origin-specific: moving from `web.app` to `github.io` creates a different local session and does not transfer existing seats. Finish existing games at their original URLs; use Pages for new games. Switching the shelf entry does not migrate or delete game histories.

Firestore explicitly uses XHR (`useFetchStreams: false`) with long-polling autodetection, matching Hanami's workaround for WebKit buffering Fetch Streams responses. The transport regression test inspects the actual SDK's applied settings; it does not claim WebKit gameplay e2e coverage.

The rules suite uses `demo-supermega-rules` and dedicated ports: Firestore 8397, WebSocket 8497, hub 4498, logging 4598. It rejects any other emulator host and never clears development or production data. It covers both event protocols, immutable events/receipts, atomic linkage, unauthenticated access rejection, forged actors, host-only actions, cross-seat writes, and ordered revision/controller constraints.

## Artwork and license

The same renderers and generated layers serve the gallery, game, and contextual inspector. Original generated PNGs live in `art/source/`; optimized runtime art lives in `public/assets/generated/`. Exact prompts and references are in `art/generation-manifest.json`; `npm run art:prepare` rebuilds delivery assets.

[ART_DIRECTION.md](ART_DIRECTION.md), [UX_DESIGN_PRINCIPLES.md](UX_DESIGN_PRINCIPLES.md), and [VISUAL_DESIGN.md](VISUAL_DESIGN.md) record the approved construction and interaction guidance. Artwork was approved before PR1. Hardware recognition checks remain separate from automated comparisons.

Licensed [GPL-3.0-only](LICENSE). Original game by Phil Walker-Harding, published by Gamewright. See [NOTICE](NOTICE).

[The iPad layout review](docs/review/ipad-layout.md) records representative WebKit captures and viewport measurements. Tablet play uses a compact top status strip; ordinary number-marking cards retain usable targets and explicit pages when needed.

Card enlargement uses a generated magnifier and a continuous tray-to-inspector flight, followed by a sheet fade. Ready and Return reverse that sequence. Reduced motion skips the movement. Controls use artwork or plain labels rather than emoji.

Global game controls live in the menu beneath the upper-left logo; there is no full-width game header. View switching, sound, help, scores, history, invitations and pacing are available there. Ready and Undo remain beside the active card.

On phones and short landscape screens, the entire tray fits without card paging. Tap any card (or its magnifier) to animate it into the shared interactive zoom view; Ready and Undo stay with the enlarged card. Larger screens retain direct number marking.

Player tabs show score so far, stars this round and total moons, including on phones. Pending bonus artwork stays with Ready/Undo; earned lines have a generated-art starburst and soft chime. Finished games show complete score sheets side by side when space permits. Very short layouts use a compact points table. [Feedback review and captures](docs/review/player-feedback.md).
