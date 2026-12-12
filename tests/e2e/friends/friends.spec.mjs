import {
  advance,
  create,
  expect,
  keep,
  offers,
  ready,
  tap,
  undo,
  countdown,
} from "../helpers/table.mjs";
export const id = "friends",
  title = "Two friends share a draw",
  names = ["Alex", "Joy"],
  motion = true;
export const inventory = [
  "join",
  "private",
  "countdown",
  "zooming",
  "inspect",
  "spend",
  "simultaneous",
  "watch",
  "cancel",
  "spread",
  "scores",
];
// Sample the real Web Animations effects on both screens at the same fraction.
async function sample(page) {
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const a = animate.apply(this, args);
      if (
        this.matches(
          ".spread-flight,.flying-number,#inspection-art,.spent-lightning",
        )
      ) {
        a.pause();
        a.currentTime = Number(a.effect.getTiming().duration) * 0.4;
      } else a.finish();
      return a;
    };
  });
}
async function release(p) {
  await p.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "paused")
      .forEach((a) => a.finish()),
  );
}
export async function play({ pages, step, room }) {
  const [host, guest] = pages;
  const both = (fn) => Promise.all(pages.map(fn));
  await both(sample);
  await create(host, "web", room);
  await guest.goto(await host.locator(".invite input").inputValue());
  await guest.fill("#join-seat input", "Joy");
  await tap(guest, "#join-seat button");
  await step(
    "join",
    "Join the invitation as Joy",
    "Both players see both names. Only Alex may start.",
    async () => {
      await both((p) => expect(p.locator(".lobby-seat b")).toHaveText(names));
      await expect(host.locator(".start-game")).toBeEnabled();
      await expect(guest.locator(".start-game")).toHaveCount(0);
    },
  );
  await tap(host, ".start-game");
  await both((p) => expect(p.locator(offers)).toHaveCount(5));
  const seat = (p, n) => p.locator(".seat-tabs button").nth(n).tap();
  await seat(guest, 0);
  await step(
    "private",
    "Look at Alex’s seat before selection",
    "Joy sees a card back while Alex sees five private offers",
    async () => {
      await expect(guest.locator(".private-offer")).toBeVisible();
      await expect(guest.locator(offers)).toHaveCount(0);
      await expect(host.locator(offers)).toHaveCount(5);
    },
  );
  await seat(guest, 1);
  await both(keep);
  await advance(host, 1000);
  await step(
    "countdown",
    "Wait for the shared draw",
    "The creator counts down from three. Joy waits for Alex.",
    async () => {
      await expect(host.locator("[data-countdown-value]")).toHaveText("2");
      await expect(guest.locator("[data-auto-status]")).toHaveText(
        "Waiting for the table creator",
      );
    },
  );
  await advance(host, 2100);
  await both((p) => expect(p.locator(".flying-number")).toBeVisible());
  await both(release);
  await both((p) => expect(p.locator(".live-number")).toBeVisible());
  await tap(host, '.game-boxes [data-card-id="box-1"] .inspect-piece');
  await step(
    "zooming",
    "Enlarge Alex’s first card",
    "The first card is moving into the inspector and the draw timer has paused",
    async () => {
      await expect(
        host.locator("#inspector[data-zoom=opening] [data-card-id=box-1]"),
      ).toBeVisible();
      await expect(host.locator("[data-auto-status]")).toHaveText(
        "Draw paused for review",
      );
    },
  );
  await release(host);
  await step(
    "inspect",
    "Inspect the enlarged card",
    "The original card is open with its nine wells",
    () =>
      expect(
        host.locator(
          "#inspector[data-zoom=open] [data-card-id=box-1] .number-cell",
        ),
      ).toHaveCount(9),
  );
  await host
    .locator("#inspector .number-cell")
    .filter({ hasText: "9" })
    .first()
    .tap();
  await step(
    "spend",
    "Adjust the draw with lightning",
    "A single bolt travels into the enlarged card",
    () => expect(host.locator("#inspector .spent-lightning")).toBeVisible(),
  );
  await release(host);
  await tap(host, "#inspector [data-game=undo]");
  await tap(host, "#inspector [data-game=close-inspector]");
  await expect(host.locator("#inspector[data-zoom=closing]")).toBeVisible();
  await host.waitForFunction(() =>
    document
      .querySelector("#inspection-art")
      .getAnimations()
      .some((a) => a.playState === "paused"),
  );
  await release(host);
  await expect(host.locator("#inspector")).not.toBeVisible();
  const cell = (box) =>
    '.game-boxes [data-card="box-' + box + '"][data-cell="0"]';
  await Promise.all([tap(host, cell(1)), tap(guest, cell(7))]);
  await step(
    "simultaneous",
    "Mark a one on each screen",
    "Both independent choices are visible on their own cards",
    async () => {
      await both((p) =>
        expect(p.locator("[data-auto-status]")).toHaveText(
          "Waiting for players",
        ),
      );
      await expect(host.locator(cell(1))).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(guest.locator(cell(7))).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    },
  );
  await seat(guest, 0);
  await step(
    "watch",
    "Watch Alex play",
    "Joy sees Alex’s mark but cannot play that seat",
    async () => {
      await expect(guest.locator(cell(1) + ".is-marked")).toBeVisible();
      await expect(guest.locator(ready)).toHaveCount(0);
    },
  );
  await seat(guest, 1);
  await both((p) => tap(p, ready));
  await expect(host.locator(countdown)).toBeVisible();
  await tap(guest, undo);
  await step(
    "cancel",
    "Undo Ready from Joy’s tablet",
    "The countdown disappears and the current number remains",
    async () => {
      await expect(host.locator(countdown)).toHaveCount(0);
      await both((p) =>
        expect(p.locator(".seat-tabs strong")).toHaveText([
          "Alex · Ready",
          "Joy",
        ]),
      );
      await both((p) =>
        expect(p.locator(".live-number .number-orbit b")).toHaveText("1"),
      );
    },
  );
  await tap(guest, ready);
  await advance(host);
  await step(
    "spread",
    "Deal a four and move the one into the spread",
    "Both screens show the outgoing card and the new deal",
    () =>
      both(async (p) => {
        await expect(p.locator(".spread-flight .number-orbit b")).toHaveText(
          "1",
        );
        await expect(p.locator(".flying-number .number-orbit b")).toHaveText(
          "4",
        );
      }),
  );
  await both(release);
  await both((p) => tap(p, ".review-scores"));
  await step(
    "scores",
    "Review scores during play",
    "Both sheets are visible on both tablets",
    () =>
      both((p) =>
        expect(p.locator("#game-utility .score-name h3")).toHaveText(names),
      ),
  );
}
