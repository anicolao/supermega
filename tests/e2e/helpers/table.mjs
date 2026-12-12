import { expect as baseExpect } from "@playwright/test";
export const expect = baseExpect.configure({ timeout: 2000 });
export const tap = (p, s) => p.locator(s).tap();
export const ready = ".player-zone .ready-button";
export const undo = ".player-zone [data-game=undo]";
export const offers = ".offer-piece";
export const countdown = "[data-countdown]:visible";
export async function advance(p, ms = 3100) {
  await expect(p.locator(countdown)).toBeVisible();
  await p.clock.setFixedTime((await p.evaluate(() => Date.now())) + ms);
}
export async function create(p, mode, room) {
  await p.locator("[name=mode]").selectOption(mode);
  // Restrict deterministic entropy to the creation form. Leave Auth and event UUIDs alone.
  await p.evaluate((room) => {
    const random = crypto.getRandomValues.bind(crypto),
      uuid = crypto.randomUUID.bind(crypto);
    crypto.getRandomValues = (array) => {
      if (array instanceof Uint8Array && array.length === 8) {
        crypto.getRandomValues = random;
        crypto.randomUUID = () => {
          crypto.randomUUID = uuid;
          return "tablet-5";
        };
        return array.fill(room);
      }
      return random(array);
    };
  }, room);
  await tap(p, "#create-game button");
  await expect(p.locator(".invite-qr")).toBeVisible();
}
export async function keep(p) {
  for (let i = 0; i < 3; i++) await p.locator(offers).nth(i).tap();
  await expect(p.locator(".draft-ready")).toBeVisible();
}
export async function showCard(p, id) {
  const card = p.locator('.game-boxes [data-card-id="' + id + '"]');
  for (let i = 0; i < 6 && !(await card.count()); i++) {
    const first = await p
      .locator(".game-boxes [data-card-id]")
      .first()
      .getAttribute("data-card-id");
    await tap(
      p,
      Number(first.slice(4)) > Number(id.slice(4))
        ? '[aria-label="Previous cards"]'
        : '[aria-label="Next cards"]',
    );
  }
  await expect(card).toBeVisible();
  return card;
}
