import { test } from "node:test";
import assert from "node:assert/strict";
import { fitScoreSheets } from "../../src/game/score-layout.ts";
test("score sheets compare together when readable sheets fit, including six players", () => {
  for (const [width, height, count] of [[960, 680, 3], [1400, 750, 6], [720, 740, 4], [1550, 650, 6]]) {
    const layout = fitScoreSheets(width, height, count);
    assert.equal(layout.capacity, count);
    assert.ok(layout.columns > 1);
    assert.ok(layout.width >= 240);
  }
});
test("small screens group whole score sheets without scrolling or clipping", () => {
  for (const [width, height, count] of [[370, 600, 6], [300, 330, 3], [1000, 530, 6], [540, 250, 6]]) {
    const layout = fitScoreSheets(width, height, count);
    const rows = Math.ceil(layout.capacity / layout.columns);
    assert.ok(layout.columns * layout.width + (layout.columns - 1) * 12 <= width);
    assert.ok(rows * layout.width * 1.4 + (rows - 1) * 12 + (layout.capacity < count ? 44 : 0) <= height + 1);
    assert.ok(layout.capacity >= 1);
  }
});
