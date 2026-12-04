export type ScoreLayout = { capacity: number; columns: number; width: number };
/** Keep complete, readable sheets together; page groups only when space runs out. */
export function fitScoreSheets(width: number, height: number, count: number): ScoreLayout {
  const gap = 12, minimum = 240, maximum = 380, ratio = 5 / 7;
  const fit = (available: number) => {
    const columns = Math.max(1, Math.floor((width + gap) / (minimum + gap)));
    const rows = Math.max(1, Math.floor((available + gap) / (minimum / ratio + gap)));
    const capacity = Math.max(1, Math.min(count, columns * rows));
    let best: ScoreLayout = { capacity, columns: 1, width: 0 };
    for (let n = 1; n <= Math.min(columns, capacity); n++) {
      const r = Math.ceil(capacity / n);
      const size = Math.max(1, Math.floor(Math.min((width - gap * (n - 1)) / n, (available - gap * (r - 1)) / r * ratio, maximum)));
      if (size > best.width) best = { capacity, columns: n, width: size };
    }
    return best;
  };
  const full = fit(height);
  return full.capacity >= count ? full : fit(Math.max(1, height - 44));
}
