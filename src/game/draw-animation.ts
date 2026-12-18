import { cardBack, numberCard } from "../components/pieces.ts";

let cancelFlight: (() => void) | undefined;

// Use the center of the rotated bounds, but the actual face dimensions.
export function cardPosition(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  const width = element.offsetWidth, height = element.offsetHeight;
  return new DOMRect(rect.x + (rect.width - width) / 2, rect.y + (rect.height - height) / 2, width, height);
}

/** Move and flip the same layered card assembly from its deck to its draw well. */
export function animateDraw(
  from: DOMRect,
  target: HTMLElement,
  value: number,
) {
  cancelFlight?.();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const to = cardPosition(target);
  const dx = from.x - to.x + (from.width - to.width) / 2;
  const dy = from.y - to.y + (from.height - to.height) / 2;
  const card = document.createElement("div");
  card.className = "flying-number";
  card.setAttribute("aria-hidden", "true");
  card.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;height:${to.height}px`;
  card.innerHTML = `<div class="flight-face flight-front">${numberCard(value)}</div><div class="flight-face flight-back">${cardBack("number")}</div>`;
  document.body.append(card);
  document.body.classList.add("is-drawing");
  const flight = card.animate(
    [
      {
        transform: `translate(${dx}px,${dy}px) scale(${from.width / to.width}) rotateY(-180deg) rotateZ(9deg)`,
      },
      {
        transform: `translate(${dx * 0.35}px,${Math.min(-25, dy * 0.4)}px) scale(1.1) rotateY(-85deg) rotateZ(-3deg)`,
        offset: 0.46,
      },
      {
        transform: "translate(0,0) scale(1.04) rotateY(0deg) rotateZ(7deg)",
        offset: 0.84,
      },
      { transform: "translate(0,0) scale(1) rotateY(0deg) rotateZ(5deg)" },
    ],
    { duration: 680, easing: "cubic-bezier(.22,.7,.2,1)", fill: "forwards" },
  );
  const clear = () => {
    card.remove();
    document.body.classList.remove("is-drawing");
  };
  const cancel = () => {
    flight.cancel();
    clear();
  };
  cancelFlight = cancel;
  void flight.finished
    .catch(() => {})
    .finally(() => {
      if (cancelFlight === cancel) {
        clear();
        cancelFlight = undefined;
      }
    });
}

let stopSpread: (() => void) | undefined;

/** Keep a moving card outside the app subtree while live updates replace its tray. */
export function moveToSpread(card: HTMLElement, from: DOMRect, id: string) {
  stopSpread?.();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const target = document.querySelector<HTMLElement>(`[data-draw="${id}"]`);
  if (!target) return;
  const to = target.getBoundingClientRect();
  card.className = "spread-flight";
  card.setAttribute("aria-hidden", "true");
  card.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px`;
  document.body.append(card);
  document.body.classList.add("is-spreading");
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  const flight = card.animate(
    [
      {
        transform: `translate(${x}px,${y}px) rotate(5deg) scale(${from.width / to.width})`,
      },
      {
        transform: `translate(${x * 0.45}px,${y * 0.45 - 12}px) rotate(-6deg) scale(${1 + (from.width / to.width - 1) * 0.55})`,
      },
      { transform: "none" },
    ],
    { duration: 520, easing: "cubic-bezier(.3,.05,.2,1)" },
  );
  const clear = () => {
    card.remove();
    if (stopSpread === stop) {
      document.body.classList.remove("is-spreading");
      stopSpread = undefined;
    }
  };
  const stop = () => {
    flight.cancel();
    clear();
  };
  stopSpread = stop;
  void flight.finished.then(clear, clear);
}
