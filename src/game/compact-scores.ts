import { escape } from "../components/pieces.ts";
import type { ScoreData } from "../components/types.ts";
import { roundPoints } from "./engine.ts";

/** A complete points breakdown for screens too short for legible score sheets. */
export function compactScores(
  entries: { data: ScoreData; displayed: number }[],
  final: boolean,
) {
  return `<table class="compact-scores"><thead><tr><th>Player</th>
    <th>R1</th><th>R2</th><th>R3</th><th>R4</th>
    ${final ? "<th>Marks</th><th>Moons</th>" : ""}<th>Total</th></tr></thead>
    <tbody>${entries
      .map(
        ({ data, displayed }) => `<tr><th scope="row">${escape(data.name)}</th>
      ${data.completed.map((_, i) => `<td data-score-round="${i + 1}">${roundPoints(data, i)}</td>`).join("")}
      ${final ? `<td>${data.incomplete}</td><td>${data.moons}</td>` : ""}
      <td class="compact-total">${displayed}</td></tr>`,
      )
      .join("")}</tbody></table>`;
}
