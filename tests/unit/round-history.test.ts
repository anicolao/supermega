import { test } from "node:test";
import assert from "node:assert/strict";
import { initial } from "../../src/game/engine.ts";
import { previousDraws } from "../../src/game/round-history.ts";

test("the spread preserves duplicate draws and never exposes the current or future cards", () => {
  const state = {
    ...initial(),
    round: 2,
    numberDeck: [5, 5, 1, 6, 4, 2, 7, 3, 9],
  };
  for (let turn = 0; turn <= 9; turn++) {
    const spread = previousDraws({ ...state, turn });
    assert.deepEqual(
      spread.map((card) => card.value),
      state.numberDeck.slice(0, Math.max(0, turn - 1)),
    );
    assert.deepEqual(
      spread.map((card) => card.id),
      spread.map((_, i) => `draw-2-${i + 1}`),
    );
  }
});
