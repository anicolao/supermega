import type { State } from "./engine.ts";

export function drawId(round: number, turn: number) {
  return `draw-${round}-${turn}`;
}

/** The latest draw stays beside the deck. Duplicate values have distinct positions. */
export function previousDraws(state: State) {
  return state.numberDeck
    .slice(0, Math.max(0, state.turn - 1))
    .map((value, index) => ({
      id: drawId(state.round, index + 1),
      value,
    }));
}
