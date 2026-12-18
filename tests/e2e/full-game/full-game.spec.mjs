import {
  advance,
  create,
  expect,
  keep,
  offers,
  ready,
  showCard,
  tap,
  undo,
  countdown,
} from "../helpers/table.mjs";
import game from "./game.json" with { type: "json" };
export const id = "full-game",
  title = "Play four rounds and score a solo game",
  names = ["Alex"];
export const inventory = [
  "create",
  ...game.flatMap(({ turns }, r) => [
    "offers-" + r,
    ...turns.flatMap(([, moves], i) => [
      ...(r + i === 0 ? ["wrap", "refund"] : []),
      ...moves.slice(1).map((_, j) => "bonus-" + [r, i, j].join("-")),
      "draw-" + [r, i].join("-"),
    ]),
    "score-" + r,
  ]),
  "finish",
];
export async function play({ pages: [p], step, room }) {
  await step("create", "Set up a solo game", "Alex can create a table", () =>
    expect(p.locator("#create-game button")).toBeEnabled(),
  );
  await create(p, "solo", room);
  await tap(p, ".start-game");
  for (const [r, { turns, offers: templates, total }] of game.entries()) {
    const round = r + 1;
    await step(
      "offers-" + r,
      "Choose cards for round " + round,
      "All offers match the deal and earlier cards remain visible",
      async () => {
        await expect(p.locator(offers + " .card-serial")).toHaveText(
          templates.map((n) => String(n).padStart(2, "0")),
        );
        await expect(p.locator(".round-history")).toHaveCount(0);
        if (r)
          await expect(
            p.locator(".draft-hand .game-card").first(),
          ).toBeVisible();
      },
    );
    if (!r) await keep(p);
    else await p.locator(offers).first().tap();
    for (const [i, [n, moves, bolts, moons, stars]] of turns.entries()) {
      const label = "Round " + round + ", draw " + (i + 1) + " of 9";
      await advance(p);
      await expect(p.locator(".draw-heading .eyebrow")).toHaveText(`Round ${round}`);
      await expect(p.locator(".draw-heading h1")).toHaveText(
        `${8 - i} ${i === 7 ? "Card" : "Cards"} Left`,
      );
      await expect(p.locator(".round-history .draw-shadow")).toHaveCount(8 - i);
      await expect(p.locator(".live-deck")).toHaveCount(i === 8 ? 0 : 1);
      await expect(p.locator(".live-number .number-orbit b")).toHaveText(
        String(n),
      );
      await expect(p.locator(".round-history .number-orbit b")).toHaveText(
        turns.slice(0, i).map((t) => String(t[0])),
      );
      await expect(p.locator(undo)).toBeDisabled();
      if (!r && !i) {
        const nine = p
          .locator('.game-boxes [data-card-id="box-1"] .number-cell')
          .filter({ hasText: "9" })
          .first();
        await nine.tap();
        await step(
          "wrap",
          "Use lightning to wrap 1 to 9",
          "One bolt is spent and the nine is crossed",
          async () => {
            await expect(nine).toHaveAttribute("aria-pressed", "true");
            await expect(
              p.locator('.seat-resources [aria-label="3 lightning"]'),
            ).toBeVisible();
          },
        );
        await tap(p, undo);
        await step(
          "refund",
          "Undo the adjustment",
          "The nine reopens and all four bolts return",
          async () => {
            await expect(nine).toHaveAttribute("aria-pressed", "false");
            await expect(
              p.locator('.seat-resources [aria-label="4 lightning"]'),
            ).toBeVisible();
          },
        );
      }
      for (const [j, [serial, cell, pending]] of moves.entries()) {
        const card = await showCard(p, "box-" + serial);
        const well = card.locator('[data-cell="' + cell + '"]');
        // Firestore acknowledgments can replace the tray between locator calls.
        // Find and measure the live buttons together in the same browser task.
        await expect
          .poll(() =>
            card.locator("button.number-cell").evaluateAll((buttons) => {
              if (buttons.length !== 9) return 0;
              return Math.min(
                ...buttons.map((button) => {
                  const { width, height } = button.getBoundingClientRect();
                  return Math.min(width, height);
                }),
              );
            }),
          )
          .toBeGreaterThanOrEqual(44);
        await well.tap();
        await expect(well).toHaveAttribute("aria-pressed", "true");
        if (pending)
          await step(
            "bonus-" + [r, i, j].join("-"),
            label + " · resolve rewards",
            "Ready is blocked with " + pending + " outstanding choices",
            async () => {
              await expect(p.locator(".ready-pending-item")).toHaveCount(
                pending,
              );
              await expect(p.locator(ready)).toBeDisabled();
            },
          );
      }
      await step(
        "draw-" + [r, i].join("-"),
        label + " · " + n + (moves.length ? " marked" : " has no match"),
        "The spread matches every earlier draw. Ready is available with " +
          bolts +
          " bolts, " +
          moons +
          " moons and " +
          stars +
          " stars",
        async () => {
          await expect(p.locator(ready)).toBeEnabled();
          await expect(
            p.locator(".seat-resources > b:not(.tabletop-score)"),
          ).toHaveText([bolts, moons, stars].map(String));
          await expect(p.locator(".seat-tabs .tab-totals span:has(.symbol-bolt)")).toHaveText(String(bolts));
        },
      );
      await tap(p, ready);
      await expect(p.locator(countdown)).toBeVisible();
    }
    await advance(p);
    const dialog = p.locator(".table-scoring[open]");
    for (const stage of [
      "Completed boxes",
      "Stars",
      ...(round === 4 ? ["Unfinished boxes", "Moons"] : []),
      "Total scores",
    ]) {
      await expect(dialog.locator("[role=status]")).toHaveText(stage);
    }
    await expect(dialog.locator(".round-totals b")).toHaveText(String(total));
    await dialog.locator("[data-score-control=pause]").tap();
    await step(
      "score-" + r,
      "Compare the round " + round + " result",
      "Score sheet and total agree at " + total + " points",
      async () => {
        await expect(dialog.locator(".mega-total strong")).toHaveText(
          String(total),
        );
        await expect(dialog.locator("[data-score-control=pause]")).toHaveText(
          "Resume",
        );
      },
    );
    await dialog.locator("[data-score-control=skip]").tap();
  }
  await step(
    "finish",
    "Review the final score",
    "Alex finishes with 41 points and can start again",
    async () => {
      await expect(p.locator(".results .mega-total strong")).toHaveText("41");
      await expect(p.locator("[data-game=rematch]")).toBeVisible();
    },
  );
}
