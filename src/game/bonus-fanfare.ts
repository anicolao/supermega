import { basePath } from "../paths.ts";
import { reward } from "../components/symbols.ts";
import { bonusStates, type State } from "./engine.ts";
import { cardById } from "./catalog.ts";
import { playSound } from "./sound.ts";
/** Celebrate newly earned lines once, independently of automatic collection flights. */
export class BonusFanfare {
  private active = new Set<() => void>();
  constructor(private surface: () => HTMLElement) {}
  cancel() { for (const stop of [...this.active]) stop(); }
  capture(before: State, after: State, uid: string) {
    let sounded = false, offset = 0;
    for (const player of after.players) {
      const old = before.players.find(p => p.id === player.id);
      if (!old) continue;
      for (const box of player.cards) {
        const prior = old.cards.find(c => c.id === box.id);
        if (!prior) continue;
        const previous = bonusStates(prior);
        bonusStates(box).forEach((state, bonus) => {
          if (state === "unearned" || previous[bonus] !== "unearned") return;
          const root = this.surface();
          const source = root.querySelector<HTMLElement>(`[data-card="${box.id}"][data-bonus="${bonus}"]`);
          if (!source) return;
          if (!sounded && player.controller === uid) { playSound("celebrate"); sounded = true; }
          if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          const rect = source.getBoundingClientRect();
          const layer = document.createElement("div");
          layer.className = "bonus-fanfare";
          layer.setAttribute("aria-hidden", "true");
          layer.style.left = `${Math.max(70, Math.min(innerWidth - 70, rect.x + rect.width / 2))}px`;
          layer.style.top = `${Math.max(70, Math.min(innerHeight - 70, rect.y + rect.height / 2))}px`;
          layer.innerHTML = `<img class="bonus-halo" src="${basePath}assets/generated/well.webp" alt=""><strong>BONUS!</strong>${reward(cardById(box.template).rewards[bonus])}${Array.from({length: 8}, () => `<img class="bonus-spark" src="${basePath}assets/generated/star.webp" alt="">`).join("")}`;
          root.append(layer);
          const animations = [layer.animate([
            {transform: "translate(-50%,-50%) scale(.3) rotate(-12deg)", opacity: 0},
            {transform: "translate(-50%,-50%) scale(1.2) rotate(5deg)", opacity: 1, offset: .22},
            {transform: "translate(-50%,-50%) scale(1) rotate(-2deg)", opacity: 1, offset: .65},
            {transform: "translate(-50%,-65%) scale(.8)", opacity: 0},
          ], {duration: 1100, delay: offset, fill: "both", easing: "ease-out"})];
          layer.querySelectorAll<HTMLElement>(".bonus-spark").forEach((spark, i) => {
            const angle = i * Math.PI / 4, x = Math.cos(angle) * 100, y = Math.sin(angle) * 90;
            animations.push(spark.animate([
              {transform: "translate(0,0) scale(.1)", opacity: 0},
              {transform: `translate(${x * .7}px,${y * .7}px) scale(1) rotate(${i * 30}deg)`, opacity: 1, offset: .4},
              {transform: `translate(${x}px,${y}px) scale(.2) rotate(${i * 60}deg)`, opacity: 0},
            ], {duration: 1050, delay: offset, fill: "both", easing: "ease-out"}));
          });
          const stop = () => { animations.forEach(a => a.cancel()); layer.remove(); this.active.delete(stop); };
          this.active.add(stop);
          void Promise.allSettled(animations.map(a => a.finished)).then(stop);
          offset += 100;
        });
      }
    }
  }
}
