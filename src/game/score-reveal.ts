import { compactScores } from "./compact-scores.ts";
import { fitScoreSheets } from "./score-layout.ts";
import { escape, scorecard } from "../components/pieces.ts";
import { roundPoints, score, total, type State } from "./engine.ts";
import { playSound } from "./sound.ts";
export class ScoreReveal {
  private dialog = document.createElement("dialog");
  private generation = 0;
  private paused = false;
  private page = 0;
  private refresh?: () => void;
  constructor() {
    this.dialog.className = "round-score-dialog table-scoring";
    this.dialog.setAttribute("aria-labelledby", "round-score-title");
    document.body.append(this.dialog);
    this.dialog.addEventListener("click", (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>(
        "[data-score-control]",
      );
      if (button?.dataset.scoreControl === "page") {
        this.page += Number(button.dataset.delta);
        this.refresh?.();
      }
      if (button?.dataset.scoreControl === "pause") {
        this.paused = !this.paused;
        button.textContent = this.paused ? "Resume " : "Pause ";
      }
      if (button?.dataset.scoreControl === "skip") this.cancel();
    });
    this.dialog.addEventListener("cancel", () => this.cancel());
    window.addEventListener("resize", () => {
      if (this.active) this.refresh?.();
    });
  }
  get active() {
    return this.dialog.open;
  }
  cancel() {
    this.generation++;
    this.refresh = undefined;
    this.dialog.close();
  }
  private async wait(ms: number, generation: number) {
    let remaining = ms,
      last = performance.now();
    while (remaining > 0 && generation === this.generation) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const now = performance.now();
      if (!this.paused && !document.hidden) remaining -= now - last;
      last = now;
    }
  }
  async show(before: State, after: State) {
    this.cancel();
    const generation = this.generation;
    this.paused = false;
    this.page = 0;
    const round = before.round,
      index = round - 1;
    const players = after.players.map((player) => {
      const final = score(after, player);
      const data = structuredClone(final);
      data.completed[index] =
        data.stars[index] =
        data.incomplete =
        data.moons =
          0;
      const end = total(after, player);
      const start =
        end - roundPoints(final, index) - final.incomplete - final.moons;
      return { player, final, data, start, end, displayed: start };
    });
    const finished = after.phase === "finished";
    this.dialog.classList.toggle("final-score", finished);
    this.dialog.innerHTML = `<div class="round-score-heading"><h2 id="round-score-title">Round ${round} results</h2><span role="status"></span></div>
      <div class="round-totals" style="--players:${players.length}"></div>
      <div class="round-comparison"></div>
      <div class="round-score-controls"><button data-score-control="pause">Pause</button><button data-score-control="skip">Skip animation</button></div>`;
    this.dialog.showModal();
    const surface =
      this.dialog.querySelector<HTMLElement>(".round-comparison")!;
    const summary = this.dialog.querySelector<HTMLElement>(".round-totals")!;
    const caption = this.dialog.querySelector<HTMLElement>('[role="status"]')!;
    let offset = 0;
    const refreshTotals = () => {
      summary.querySelectorAll("b").forEach((node, i) => {
        node.textContent = String(players[i].displayed);
      });
      surface
        .querySelectorAll(".mega-total strong, .compact-total")
        .forEach((node, i) => {
          node.textContent = String(players[offset + i].displayed);
        });
    };
    const render = () => {
      if (generation !== this.generation) return;
      summary.innerHTML = players
        .map(
          ({ player, displayed }) =>
            `<span><strong>${escape(player.name)}</strong> <b>${displayed}</b> pts</span>`,
        )
        .join("");
      // Measure with the summary in flow even when the last render used a table.
      summary.hidden = false;
      const layout = fitScoreSheets(
        surface.clientWidth,
        surface.clientHeight,
        players.length,
      );
      if (layout.width < 200) {
        summary.hidden = true;
        offset = 0;
        surface.innerHTML = compactScores(players, finished);
      } else {
        const pages = Math.ceil(players.length / layout.capacity);
        this.page = Math.min(pages - 1, Math.max(0, this.page));
        offset = this.page * layout.capacity;
        const visible = players.slice(offset, offset + layout.capacity);
        surface.innerHTML = `<div class="score-sheets-grid" style="--sheet-width:${layout.width}px;--sheet-columns:${layout.columns}">${visible
          .map(
            ({ data }) => `<div class="score-sheet">${scorecard(data)}</div>`,
          )
          .join("")}</div>
        ${pages > 1 ? `<nav class="score-sheet-pages"><button data-score-control="page" data-delta="-1" ${this.page ? "" : "disabled"}>Previous</button>${this.page + 1} / ${pages}<button data-score-control="page" data-delta="1" ${this.page + 1 === pages ? "disabled" : ""}>Next</button></nav>` : ""}`;
      }
      refreshTotals();
      surface
        .querySelectorAll(`[data-score-round="${round}"]`)
        .forEach((row) => row.classList.add("filling-round"));
    };
    this.refresh = render;
    render();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stage = async (
      label: string,
      update: (entry: (typeof players)[number]) => void,
    ) => {
      if (generation !== this.generation) return;
      caption.textContent = label;
      players.forEach(update);
      render();
      playSound("award");
      await this.wait(750, generation);
    };
    await this.wait(300, generation);
    for (const field of ["completed", "stars"] as const) {
      const maximum = Math.max(
        ...players.map(({ final }) => final[field][index]),
      );
      const ticks = reduced ? 1 : Math.max(1, maximum);
      caption.textContent = field === "completed" ? "Completed boxes" : "Stars";
      surface.dataset.fill = field;
      for (let tick = 1; tick <= ticks; tick++) {
        if (generation !== this.generation) return;
        for (const { data, final } of players) {
          data[field][index] = Math.min(
            final[field][index],
            reduced ? maximum : tick,
          );
        }
        render();
        if (maximum) playSound("award");
        await this.wait(ticks === 1 ? 650 : 380, generation);
      }
    }
    surface.dataset.fill = "points";
    if (after.phase === "finished") {
      await stage(
        "Unfinished boxes",
        ({ data, final }) => (data.incomplete = final.incomplete),
      );
      await stage("Moons", ({ data, final }) => (data.moons = final.moons));
    }
    if (generation !== this.generation) return;
    caption.textContent = "Total scores";
    render();
    playSound("score");
    const steps = reduced ? 1 : 12;
    for (let step = 1; step <= steps; step++) {
      if (generation !== this.generation) return;
      players.forEach(
        (entry) =>
          (entry.displayed = Math.round(
            entry.start + ((entry.end - entry.start) * step) / steps,
          )),
      );
      refreshTotals();
      await this.wait(45, generation);
    }
    await this.wait(2400, generation);
    if (generation === this.generation) this.cancel();
  }
}
