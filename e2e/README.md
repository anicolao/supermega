# Gameplay acceptance and visual review

The first review covers large tablets. Run **both** [stories](../tests/e2e/) with touch at 1194 × 834 and 834 × 1194 CSS pixels, in Chromium and WebKit. These are browser viewports at device scale 1. Physical iPad Safari checks remain outstanding.

## Review the candidates

Open **Review** in the pull request's preview links or **Walkthroughs** in the game's menu. The [main viewer](https://anicolao.github.io/supermega/review/) follows the deployed main revision. Choose a story and profile, then use the arrow keys or step slider. The address bar links to the current step. Both player views, assertions and accessible DOM snapshots are available in the browser.

Screenshots start at their original dimensions, one CSS pixel per image pixel. **Shrink to fit** appears when the views need more width or height. **Actual size** returns to the original dimensions. Neither mode enlarges a screenshot. CI checks this behavior in both browsers.

| Story | What to look for |
| --- | --- |
| [Full game](../tests/e2e/full-game/full-game.spec.mjs) | 55 steps with reduced motion. Compare five offers, spend and undo a 1-to-9 lightning adjustment, play every draw, check repeated numbers in order and the spread resetting, follow pending rewards, compare the current hand with three new offers and check four scores. Round 3 draw 2 chains three pending choices. Round 4 ends at 41 points. |
| [Friends](../tests/e2e/friends/friends.spec.mjs) | 11 paired steps with motion enabled. Alex creates a table and Joy follows the invitation in a separate browser context. Compare private offers, the host countdown, zoom, lightning, concurrent marks, observing another seat, undoing Ready, the next draw moving the previous card into the spread and mid-game scores. |

The solo [move list](../tests/e2e/full-game/game.json) fixes expected values outside the running game. Each turn records the draw, taps, remaining bolts, accumulated moons and current-round stars. Each tap identifies the dealt box instance number, zero-based cell and pending choice count. The runner touches the production controls. It never seeds a completed table or injects marks into the DOM.

## Reproduce locally

Use the repository toolchain (Node 24.18.1 and Java 21), Python 3 for the viewer and a clean checkout of the revision under review.

```sh
npm ci
npx playwright install chromium webkit
npm run tablet:capture
npm run tablet:compare
npm run tablet:review
```

Capture replaces the disposable `.firebase/tablet-review/` directory. Compare performs a separate build and fresh playthrough with fresh Auth and Firestore emulators. Each capture or comparison owns its emulator process, using [dedicated ports](../firebase.tablet.json) and the demo project. The production UI runs on loopback port 6197. Do not run these commands concurrently. Local reproduction is optional. CI publishes the checked candidates with the game on Pages.

**Passing comparison establishes repeatability only.** The second run checks candidate files, ordered steps, required cases, view identities, PNG bytes and environment metadata. Chromium and the motion story in WebKit must paint two consecutive byte-identical frames before the single reference comparison. A mismatch fails the run and produces expected, actual and difference images for inspection. The viewer keeps the candidate label even after two identical runs. A consistently wrong screen can reproduce exactly.

## Rules for all stories

1. Use the production game and Playwright. Each scenario has its own directory and specification. Put reusable checks in helpers and reusable viewer or baseline infrastructure in the shared library. Gameplay e2e is the primary acceptance check. Retain unit, security rule, gallery and launch checks for their separate purposes.
2. Use the shared step inventory. One step supplies its semantic ID, description and assertions, runs the checks and records every relevant view. Generate numbering, paths, manifests and documentation from those steps. Fail on omitted, duplicate, reordered or unexpected steps, exclusions without review, or missing profiles. Never give a capture a passing verification label by default.
3. Pin deals, room codes, visual randomness, locale, clock, fonts, browser versions and viewport settings. Keep independent authentication and command identities. Use default browser launch settings. Add `--disable-gpu` or `--font-render-hinting=none` only if controlled repeated runs demonstrate that the specific flag is necessary. Record the evidence and review the changed environment separately.
4. Wait on observable conditions for at most 2,000 ms each. After the UI passes, the screenshot operation has a separate 10-second limit for pixel readback and PNG encoding on hosted runners. No arbitrary sleeps or `waitForTimeout`. Move the controlled clock through the countdown. Sample selected real Web Animations at 40% of their duration, then release them. Exercise reduced motion separately. Keep checks for the intermediate states as well as the outcome.
5. Require zero differing pixels and zero color tolerance, including antialiasing. Use the shared library's stricter byte-exact PNG check. No masks, ignored regions, automatic updates or retrying a failed comparison into a pass. Each engine and environment has its own evidence.
6. Assess usability separately at normal scale. Check clipping, scrolling, well and control bounds, overlap, focus, contrast, object identity and stability as rewards appear. A phone overview targets a whole card. Direct marking and enlarged wells need 44 × 44 CSS pixel targets. Record outstanding human recognition and hardware checks explicitly.
7. Keep capture, human approval, publication and independent verification separate. Bind approval to the exact source revision, environment digest, parent manifest and ordered image hashes. This first pass starts with an empty parent inventory. After approval use the shared candidate checks and external baseline store, keep manifests in the game repository, and require CI verification against the reviewed baseline. Never promote the latest capture just because its rerun passed.

## Remaining acceptance work

Review the scenarios before expanding. The intended matrix runs complete walkthroughs in Chromium at each size, plus WebKit for phones and tablets.

| Form factor | CSS viewports |
| --- | --- |
| Phones | 320 × 568, 568 × 320, 390 × 844, 844 × 390 |
| Tablets | 768 × 1024, 1024 × 768, 1024 × 650, 1194 × 734, 1194 × 834, 834 × 1194 |
| Laptop and desktop | 1366 × 768, 1920 × 1080 |
| Shared tabletop | 1920 × 1080, 3840 × 2160 with rotated seats |

Extend coverage to refresh and reconnect, duplicate-command retries, rejected writes, more player counts, ties and shared round scoring, compact score review, keyboard use, rotation, bonus and scoring animation frames, and reward layout stability. Review physical phone, iPad and tabletop readability separately. The [iPad](../docs/review/ipad-layout.md) and [feedback](../docs/review/player-feedback.md) captures are historical observations. They have no baseline authority.
