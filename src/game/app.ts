import { compactScores } from "./compact-scores.ts";
import { immediateChoice } from "./outbox.ts";
import { BonusFanfare } from "./bonus-fanfare.ts";
import { fitScoreSheets, type ScoreLayout } from "./score-layout.ts";
import { fitCards } from "./card-layout.ts";
import { basePath, routePath, tablePath } from "../paths.ts";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/lilita-one/400.css";
import "../style.css";
import "../generated-art.css";
import "./game.css";
import {
  luckyCard,
  numberCard,
  cardBack,
  token,
  scorecard,
  escape,
} from "../components/pieces.ts";
import { symbol, reward, rewardLabel } from "../components/symbols.ts";
import { CardInspector } from "../components/inspector.ts";
import { cardById } from "./catalog.ts";
import {
  automaticBonuses,
  pendingBonuses,
  targets,
  currentNumber,
  commandForTarget,
  canFinish,
  canAdvance,
  score,
  liveTotal,
  total,
  type Box,
  type Player,
  type State,
  type Command,
  type GameEvent,
} from "./engine.ts";
import type { repository as repositoryType } from "./repository.ts";
import {
  unlockSound,
  playSound,
  toggleSound,
  soundEnabled,
  type SoundKind,
} from "./sound.ts";
import QRCode from "qrcode";
import {
  readLaunch,
  readReturnTo,
  launchCommand,
  validTableCode,
  type GameRoomLaunch,
} from "./launcher.ts";
import { RewardPresentation } from "./reward-presentation.ts";
import { ScoreReveal } from "./score-reveal.ts";
import { drawId, previousDraws } from "./round-history.ts";
import { animateDraw, cardPosition, moveToSpread } from "./draw-animation.ts";
import { animateLightning, cancelLightning } from "./lightning-animation.ts";
const app = document.querySelector<HTMLDivElement>("#app")!;
const awards = new RewardPresentation(
  () => render(),
  () => (dialog.open ? dialog : document.body),
);
const scoring = new ScoreReveal();
const fanfare = new BonusFanfare(() => dialog.open ? dialog : document.body);
const scoreLayouts = new Map<string, ScoreLayout>();
const scorePages = new Map<string, number>();
let lastTickKey = "";
let gameRoomLaunch: GameRoomLaunch | null = null,
  launchRevision = -1,
  launchPending = false;
const legacyReturnTo = readReturnTo(location.search);
const previewScope = import.meta.env.VITE_PREVIEW_ID || "main";
const lastRoomKey = `supermega:last-room:${previewScope}`;
let state: State | undefined,
  events: GameEvent[] = [],
  uid = "",
  room = "",
  repo: ReturnType<typeof repositoryType> | undefined,
  busy = false,
  submitting = 0,
  creating = false,
  message = "",
  feedbackPlayer = "",
  qr = "",
  selectedPlayer = "",
  inspectedPlayer = "";
const rotations = new Set<string>();
const lastCards = new Map<string, string>();
const selections = new Map<string, string[]>(),
  cardPages = new Map<string, number>(),
  cardLayouts = new Map<
    string,
    { capacity: number; columns: number; size: number }
  >();
let cardLayoutFrame = 0;
let tableMenuOpen = false;
let frontTab = "create",
  panelPage = 0,
  panel = "";
let autoPaused = false,
  autoDeadline = 0,
  autoRevision = -1,
  autoFailed = false;
let layoutObserver: ResizeObserver | undefined;
let activeBonus:
  { playerId: string; cardId: string; bonus: number } | undefined;
const entry = {
  name: localStorage.getItem("supermega:name") || "Alex",
  mode: routePath().startsWith("/tabletop") ? "tabletop" : "solo",
  capacity: 4,
  code: "",
};
const dialog = document.createElement("dialog");
dialog.id = "inspector";
dialog.setAttribute("aria-labelledby", "inspection-title");
dialog.innerHTML =
  '<div class="inspector-top"><div><p class="eyebrow">YOUR BOX, UP CLOSE</p><h2 id="inspection-title"></h2></div><button class="outlined-button" data-game="close-inspector" data-action="close">Return to table</button></div><div id="inspection-art"></div><div id="inspection-feedback" class="inspection-feedback" role="status" aria-live="polite"></div><p class="inspection-note">Marks and bonuses stay connected to your table.</p>';
document.body.append(dialog);
dialog.addEventListener("close", () => { cancelLightning(); fanfare.cancel(); });
function findBox(id: string) {
  for (const p of state?.players ?? []) {
    const box = [...p.cards, ...p.offers].find((c) => c.id === id);
    if (box) return { p, box };
  }
  throw Error("This card is no longer on the table.");
}
const art = (box: Box) => ({ ...cardById(box.template), id: box.id });
function cardView(box: Box, p: Player) {
  return {
    marked: box.marks,
    bonuses: awards.bonuses(p, box),
    automaticRewards: true,
    interactive:
      p.controller === uid &&
      state?.phase === "playing" &&
      !p.ready &&
      !busy &&
      !repo?.needsRetry() &&
      !awards.hasPlayer(p.id),
    inspectable: true,
    canUndo: false,
  };
}
const inspector = new CardInspector(
  dialog,
  (id) => art(findBox(id).box),
  (id) => {
    const { p, box } = findBox(id);
    return cardView(box, p);
  },
);
function feedback() {
  const p = state?.players.find((p) => p.id === inspectedPlayer);
  return `<span>${escape(message || "Tap a square to use a matching bonus or your draw.")}</span>${p && p.controller === uid && (state?.phase === "playing" || state?.undo[p.id]?.length) ? `<div class="card-action-dock inspection-actions">${trayActions(p)}</div>` : ""}`;
}
function tableMenu() {
  const active = state && state.phase !== "empty";
  return `<div class="table-menu"><button class="table-menu-toggle wordmark" data-game="table-menu" aria-label="Game menu" aria-expanded="${tableMenuOpen}" aria-controls="table-controls"><span class="brand-box">${symbol("box")}</span><span>SUPER MEGA<br><b>LUCKY BOX</b><small>Menu</small></span></button><nav id="table-controls" class="table-controls" aria-label="Game controls"${tableMenuOpen ? "" : " hidden"}>
    <a href="${basePath}">New table</a>
    ${room ? `<a href="${tablePath(room, !routePath().startsWith("/tabletop/"))}">${routePath().startsWith("/tabletop/") ? "Personal view" : "Tabletop view"}</a>` : ""}
    <button data-game="sound" aria-pressed="${soundEnabled()}">${soundEnabled() ? "Mute sound" : "Enable sound"}</button>
    ${active && state!.owner === uid && !["lobby", "finished"].includes(state!.phase) ? `<button data-game="auto-pause" aria-pressed="${autoPaused}">${autoPaused || autoFailed ? "Resume draws" : "Pause draws"}</button>` : ""}
    <button data-game="panel" data-panel="help">How to play</button>
    ${active ? '<button data-game="panel" data-panel="seats">Player areas</button><button data-game="panel" data-panel="scores">Scorecards</button><button data-game="panel" data-panel="log">Choices at this table</button><button data-game="copy">Copy invitation link</button>' : ""}
    ${legacyReturnTo ? `<a href="${escape(legacyReturnTo)}" rel="noopener">Back to Game Room</a>` : ""}
    <a href="${basePath}gallery/">Component gallery</a><a href="${basePath}review/">Walkthroughs</a>
  </nav></div>`;
}
function front() {
  const previous = localStorage.getItem(lastRoomKey);
  return `${tableMenu()}<main class="game-front"><section><p class="eyebrow">A LITTLE LUCK. A LOVELY CHAIN REACTION.</p><h1>Let’s make<br>some <em>MEGA</em> luck.</h1><nav class="front-tabs"><button data-game="front-tab" data-tab="create" aria-pressed="${frontTab === "create"}">New table</button><button data-game="front-tab" data-tab="join" aria-pressed="${frontTab === "join"}">Join friends</button></nav><form id="${frontTab === "create" ? "create-game" : "join-game"}"><label>Your name<input name="name" maxlength="24" value="${escape(entry.name)}" required autocomplete="nickname"></label>${frontTab === "create" ? `<div class="front-options"><label>Play style<select name="mode"><option value="solo" ${entry.mode === "solo" ? "selected" : ""}>Just me</option><option value="web" ${entry.mode === "web" ? "selected" : ""}>Friends on their own screens</option><option value="tabletop" ${entry.mode === "tabletop" ? "selected" : ""}>Around one tabletop</option></select></label><label>Seats<select name="capacity" ${entry.mode === "solo" ? "disabled" : ""}>${[1, 2, 3, 4, 5, 6].map((n) => `<option ${n === (entry.mode === "solo" ? 1 : entry.capacity) ? "selected" : ""}>${n}</option>`).join("")}</select></label></div><button class="primary-link" ${busy ? "disabled" : ""}>${busy ? "Connecting…" : "Create a table "}</button>` : `<label class="code-label">Table code<input name="code" placeholder="Eight-character code" value="${escape(entry.code)}" maxlength="8" autocapitalize="characters" required></label><button class="primary-link" ${busy ? "disabled" : ""}>Join table</button>`}</form>${previous ? `<a class="text-link return-table" href="${tablePath(previous)}">Return to your last table</a>` : ""}<button class="text-button front-help" data-game="panel" data-panel="help">How to play</button></section><aside class="front-pieces" aria-label="Lucky Box game pieces"><div class="front-back">${cardBack("lucky")}</div><div class="front-card">${luckyCard({ ...cardById(1), id: "welcome-box" }, { marked: [0, 1, 3, 6] })}</div><div class="front-number">${numberCard(7)}</div><div class="front-token">${token("bolt")}</div></aside></main>`;
}
function lobby() {
  const host = state!.owner === uid,
    owned = state!.players.some((p) => p.controller === uid);
  return `<section class="game-lobby"><div><p class="eyebrow">YOUR GATHERING</p><h1>Table <span>${room}</span></h1><p>One shared draw. Everybody plays.</p><div class="invite"><input readonly aria-label="Invitation link" value="${location.origin}${tablePath(room)}"><button class="outlined-button" data-game="copy">Copy link</button></div>${qr ? `<img class="invite-qr" src="${qr}" alt="Scan to join table ${room}">` : ""}<p class="quiet-copy">Scan or share this link to join on a phone, tablet, or laptop.</p></div><div class="lobby-seats"><h2>${state!.players.length} / ${state!.capacity} seats</h2>${state!.players.map((p) => `<div class="lobby-seat"><i style="background:${cardById(p.seat + 1).color}"></i><b>${escape(p.name)}</b><span>${p.controller === uid ? "Your seat" : "Connected"}</span></div>`).join("")}${!owned && state!.players.length < state!.capacity ? `<form id="join-seat"><label>Your name<input name="name" value="${escape(entry.name)}" maxlength="24" required></label><button class="primary-link" ${busy ? "disabled" : ""}>Take a seat</button></form>` : ""}${host ? `<button class="primary-link start-game" data-game="start" ${busy || creating ? "disabled" : ""}>Start game</button>` : '<p class="quiet-copy">The table creator will start when everyone is here.</p>'}</div></section>`;
}
function controls(p: Player) {
  const active = activeBonus?.playerId === p.id ? activeBonus : undefined;
  return `<div class="player-controls"><div class="choice-guidance" role="status" aria-live="polite">${awards.message(p.id) ? escape(awards.message(p.id)) : active ? `${rewardLabel(cardById(findBox(active.cardId).box.template).rewards[active.bonus])}: tap a square. <button class="text-button" data-game="cancel-bonus">Cancel</button>` : feedbackPlayer === p.id && message ? escape(message) : p.ready ? "Ready! You can still undo before the draw." : pendingBonuses(p).length ? "Tap a matching square to use a bonus." : p.usedDraw ? (phoneTray() ? "Zoom a card to undo or get ready." : "Number marked. Commit when you’re ready.") : phoneTray() ? "Tap a card to zoom and play." : "Tap a number. Lightning spends automatically."}</div></div>`;
}
function pendingRewards(p: Player) {
  return p.cards.flatMap(box => awards.bonuses(p, box).flatMap((status, bonus) =>
    status === "pending" ? [{cardId: box.id, bonus, reward: cardById(box.template).rewards[bonus]}] : []));
}
// Reserve the reward line even on turns with no pending choices.
const trayDockHeight = 84;
function trayActions(p: Player) {
  if (p.controller !== uid) return "";
  const pending = pendingRewards(p);
  return `<div class="tray-action-group">${pending.length ? `<div class="ready-pending" role="status"><span>${awards.hasPlayer(p.id) ? "Collecting bonuses" : "Pending bonuses"}</span><div>${pending.slice(0, pending.length > 4 ? 3 : 4).map(b => `<span class="ready-pending-item" role="img" aria-label="${rewardLabel(b.reward)}, pending, Box ${art(findBox(b.cardId).box).serial}">${reward(b.reward, "pending")}</span>`).join("")}${pending.length > 4 ? `<b aria-label="${pending.length - 3} more bonuses">+${pending.length - 3}</b>` : ""}</div></div>` : ""}<div class="ready-controls" aria-label="${escape(p.name)}’s tray actions"><button class="game-action" data-game="undo" data-player="${p.id}" ${!state!.undo[p.id]?.length || busy || repo?.needsRetry() ? "disabled" : ""}>Undo</button>${state!.phase === "playing" ? `<button class="game-action ready-button" data-game="finish" data-player="${p.id}" ${!canFinish(state!, p) || busy || repo?.needsRetry() || awards.hasPlayer(p.id) ? "disabled" : ""} ${pending.length ? 'aria-label="Ready, waiting for bonuses"' : ""}>Ready</button>` : ""}</div></div>`;
}
function playerTab(p: Player) {
  const display = awards.displayed(p);
  const points = liveTotal(state!, display);
  return `<button data-game="seat" data-player="${p.id}" aria-pressed="${p.id === selectedPlayer}"><strong>${escape(p.name)}${p.ready ? " · Ready" : ""}</strong><span class="tab-totals"><span aria-label="Score so far: ${points}">${points} pts</span><span aria-label="Stars this round: ${display.stars[state!.round - 1]}">${symbol("star")}${display.stars[state!.round - 1]}</span><span aria-label="Moons total: ${display.moons}">${symbol("moon")}${display.moons}</span><span aria-label="Lightning bolts: ${display.bolts}">${symbol("bolt")}${display.bolts}</span></span></button>`;
}
function scoreSheets(key: string) {
  const players = [...state!.players].sort((a,b) => total(state!, b) - total(state!, a) || b.moons - a.moons);
  const layout = scoreLayouts.get(key) ?? {capacity: 1, columns: 1, width: 240};
  if (layout.width < 200) {
    const entries = players.map(p => ({data: score(state!, p), displayed: total(state!, p)}));
    return `<section class="score-sheets" data-score-layout="${key}" data-score-count="${players.length}">${compactScores(entries, state!.phase === "finished")}</section>`;
  }
  const pages = Math.max(1, Math.ceil(players.length / layout.capacity));
  const page = Math.min(scorePages.get(key) ?? 0, pages - 1);
  scorePages.set(key, page);
  return `<section class="score-sheets" data-score-layout="${key}" data-score-count="${players.length}" aria-label="Player score sheets"><div class="score-sheets-grid" style="--sheet-width:${layout.width}px;--sheet-columns:${layout.columns}">${players.slice(page * layout.capacity, (page + 1) * layout.capacity).map(p => `<div class="score-sheet">${scorecard(score(state!, p))}</div>`).join("")}</div>${pages > 1 ? `<nav class="score-sheet-pages" aria-label="Score sheet groups"><button data-game="score-page" data-layout="${key}" data-page="${page - 1}" ${page === 0 ? "disabled" : ""}>Previous</button><span>${page + 1} / ${pages}</span><button data-game="score-page" data-layout="${key}" data-page="${page + 1}" ${page === pages - 1 ? "disabled" : ""}>Next</button></nav>` : ""}</section>`;
}
function phoneTray() {
  return matchMedia("(max-width: 650px), (max-height: 599px)").matches;
}
function boxes(p: Player, offered: boolean, comparison = false) {
  const overview = !offered && !comparison && phoneTray();
  const layoutKey = comparison
    ? `${p.id}:${offered ? "offers" : "hand"}`
    : p.id;
  const cards = offered ? p.offers : p.cards;
  const layout = cardLayouts.get(layoutKey) ?? {
    capacity: 1,
    columns: 1,
    size: 260,
  };
  const capacity = overview ? Math.max(1, cards.length) : layout.capacity;
  const pages = Math.max(1, Math.ceil(cards.length / capacity));
  const preferredPage = Math.max(
    0,
    Math.floor(
      cards.findIndex((box) => box.id === lastCards.get(p.id)) /
        capacity,
    ),
  );
  const page = Math.min(cardPages.get(layoutKey) ?? preferredPage, pages - 1);
  cardPages.set(layoutKey, page);
  const visible = cards.slice(
    page * capacity,
    (page + 1) * capacity,
  );
  const last =
    activeBonus?.playerId === p.id ? activeBonus.cardId : lastCards.get(p.id);
  const active = cards.find((box) => box.id === last)?.id ?? cards[0]?.id;
  const anchor = visible.some((box) => box.id === active)
    ? active
    : visible[0]?.id;
  const selected = selections.get(p.id) ?? [];
  const pager = `<nav class="card-pages tray-pages" aria-label="${escape(p.name)}’s cards">${pages > 1 ? `<button data-game="card-page" data-player="${layoutKey}" data-page="${page - 1}" aria-label="Previous cards" ${page === 0 ? "disabled" : ""}>Prev</button><span>${page + 1}/${pages}</span><button data-game="card-page" data-player="${layoutKey}" data-page="${page + 1}" aria-label="Next cards" ${page === pages - 1 ? "disabled" : ""}>Next</button>` : ""}${anchor !== active ? `<button data-game="card-page" data-player="${layoutKey}" data-page="${Math.floor(cards.findIndex((box) => box.id === active) / layout.capacity)}" aria-label="Return to active card">Back</button>` : ""}</nav>`;
  return `<div class="card-surface" data-layout-player="${layoutKey}" data-card-count="${cards.length}" data-action-space="${offered || comparison || overview ? 0 : trayDockHeight}" data-fit-all="${offered || comparison || overview}" data-phone-overview="${overview}" data-offers="${offered}" data-comparison="${comparison}"><div class="game-boxes ${offered ? "offers" : ""}" style="--card-size:${layout.size}px;--card-columns:${layout.columns}">${visible.map((box) => (offered ? `<button class="offer-piece ${selected.includes(box.id) ? "chosen" : ""}" data-game="choose-card" data-player="${p.id}" data-card="${box.id}" aria-label="${selected.includes(box.id) ? "Deselect" : "Select"} Lucky Box ${art(box).serial}" aria-pressed="${selected.includes(box.id)}" ${busy || repo?.needsRetry() ? "disabled" : ""}>${luckyCard(art(box))}${selected.includes(box.id) ? '<span class="offer-check" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M6 17l7 7L27 8" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' : ""}</button>` : comparison || overview ? `<button class="game-card tray-overview-card" data-action="inspect" data-card="${box.id}" aria-label="Enlarge Lucky Box ${art(box).serial} in ${p.controller === uid ? "your" : escape(p.name) + "’s"} tray">${luckyCard(art(box), { ...cardView(box, p), interactive: false, inspectable: false, canUndo: false })}${overview ? `<img class="tray-zoom-cue" src="${basePath}assets/generated/zoom.webp" alt="">` : ""}</button>` : `<div class="game-card" data-action-card="${box.id}">${luckyCard(art(box), cardView(box, p))}<div class="card-action-dock" style="--action-space:${trayDockHeight}px">${box.id === anchor ? `${pager}${box.id === active ? trayActions(p) : ""}` : ""}</div></div>`)).join("")}</div></div>`;
}
function draftCards(p: Player, own: boolean) {
  const comparing = p.cards.length > 0;
  const offers = own
    ? boxes(p, true, comparing)
    : `<div class="private-offer">${cardBack("lucky")}</div>`;
  if (!comparing) return offers;
  return `<div class="draft-comparison">
    <section class="draft-hand"><h3>${own ? "Your tray" : "Current tray"} · ${p.cards.length}</h3>${boxes(p, false, true)}</section>
    <section class="draft-new"><h3>New cards</h3>${offers}</section>
  </div>`;
}

function playerArea(p: Player) {
  const own = p.controller === uid,
    offered = state!.phase === "draft" && !!p.offers.length;
  const selected = selections.get(p.id) ?? [];
  const display = awards.displayed(p);
  return `<section class="player-zone ${rotations.has(p.id) ? "rotated-seat" : ""}" style="--seat-color:${cardById(p.seat + 1).color}" data-seat="${p.seat}" data-player-zone="${p.id}" data-collecting="${awards.hasPlayer(p.id)}" aria-busy="${awards.hasPlayer(p.id)}" data-piece-region><div class="seat-heading"><h2><i></i>${escape(p.name)}</h2>${routePath().startsWith("/tabletop/") ? `<button class="rotate-seat text-button" data-game="rotate" data-player="${p.id}" aria-label="Rotate ${escape(p.name)}’s seat">Rotate</button>` : ""}<div class="seat-resources"><b class="tabletop-score">${liveTotal(state!, display)} pts</b>${token("bolt")}<b aria-label="${display.bolts} lightning">${display.bolts}</b>${token("moon")}<b>${display.moons}</b>${symbol("star")}<b>${display.stars[state!.round - 1]}</b></div></div>${offered ? `<div class="seat-instruction">${own ? (state!.round === 1 ? `Choose 3 · ${selected.length} selected` : "Choose one new card") : "Choosing their cards…"}</div>${draftCards(p, own)}` : `${state!.phase === "playing" && own ? controls(p) : `<div class="draft-ready">${state!.phase === "draft" ? `Cards kept. The next draw is on its way.` : "Watching this seat"}</div>`}${boxes(p, false)}`}</section>`;
}
function describe(e: GameEvent) {
  const c = e.command,
    p =
      "playerId" in c
        ? state!.players.find((p) => p.id === c.playerId)
        : state!.players.find((p) => p.controller === e.actor),
    name = p?.name || "Table";
  if (c.type === "create") return "Table created";
  if (c.type === "join") return `${c.name} joined`;
  if (c.type === "choose") return `${name} kept ${c.cards.length} cards`;
  if (c.type === "mark")
    return `${name} marked a number${c.delta ? ` using ${Math.abs(c.delta)} lightning` : ""}`;
  if (c.type === "bonus") return `${name} applied a bonus`;
  if (c.type === "undo") return `${name} undid a choice`;
  if (c.type === "finish") return `${name} is ready`;
  return (
    (
      {
        start: "Starting cards dealt",
        reveal: "A new number was revealed",
        "next-round": "Round scored",
        rematch: "A new gathering",
      } as Record<string, string>
    )[c.type] || c.type
  );
}
function playing() {
  const table =
    routePath().startsWith("/tabletop/") &&
    innerWidth >= 1400 &&
    innerHeight >= 800;
  const owned = state!.players.filter((p) => p.controller === uid);
  if (!state!.players.some((p) => p.id === selectedPlayer))
    selectedPlayer = owned[0]?.id ?? state!.players[0]?.id;
  const focused = state!.players.find((p) => p.id === selectedPlayer)!;
  const left = 9 - state!.turn;
  const remaining = `${left} ${left === 1 ? "Card" : "Cards"} Left`;
  const history = state!.turn ? `<ol class="round-history" aria-label="Previous draws this round">${previousDraws(state!).map(({id,value}) =>
    `<li data-draw="${id}">${numberCard(value, {id})}</li>`
  ).join("")}${'<li class="draw-shadow" aria-hidden="true"></li>'.repeat(left)}</ol>` : "";
  const short = innerHeight < 600 && innerWidth > 450;
  const number = state!.turn ? currentNumber(state!) : undefined;
  return `<div class="play-screen${history ? " with-history" : ""}"><section class="game-status"><div class="draw-heading"><p class="eyebrow">Round ${state!.round}${state!.phase === "playing" ? "" : ` - ${remaining}`}</p><h1>${state!.phase === "draft" ? "Pick your luck." : state!.phase === "finished" ? "Mega finish!" : remaining}</h1></div><div class="common-draw">${left ? `<div class="live-deck" data-left="${left}">${cardBack("number")}</div>` : ""}${number ? `<div class="live-number">${numberCard(number, {id: drawId(state!.round, state!.turn)})}</div>` : ""}<div class="countdown-burst" data-countdown hidden aria-hidden="true"><img class="countdown-well" src="${basePath}assets/generated/well.webp" alt=""><strong data-countdown-value>3</strong><span class="countdown-caption" data-countdown-caption>Next draw</span><i class="countdown-star first">${symbol("star")}</i><i class="countdown-star second">${symbol("star")}</i></div></div><div class="draw-control">${
    state!.phase !== "finished"
      ? `<span data-auto-status></span><button class="review-scores" data-game="panel" data-panel="scores">Scores</button>`
      : `<p>${state!.players
          .filter((p) => state!.winners.includes(p.id))
          .map((p) => escape(p.name))
          .join(
            " & ",
          )} wins!</p>${state!.owner === uid ? '<button class="primary-link" data-game="rematch">Play again</button>' : ""}`
  }</div>${!short ? history : ""}</section><div class="play-workspace">${short ? history : ""}${!table && state!.phase !== "finished" ? `<nav class="seat-tabs" aria-label="Player areas" style="--seat-columns:${innerWidth < 1000 ? Math.min(3, state!.players.length) : state!.players.length}">${state!.players.map(playerTab).join("")}</nav>` : ""}${
    state!.phase === "finished"
      ? `<div class="results">${scoreSheets("results")}</div>`
      : `<div class="player-table ${table ? "tabletop-game" : ""}" data-seat-count="${state!.players.length}">${(table ? state!.players : [focused]).map(playerArea).join("")}</div>`
  }</div></div>`;
}
const utility = document.createElement("dialog");
utility.id = "game-utility";
utility.setAttribute("aria-labelledby", "utility-title");
document.body.append(utility);
function renderPanel() {
  const pages =
    panel === "help"
      ? 4
      : panel === "log"
        ? Math.max(1, Math.ceil(events.length / 5))
        : 1;
  panelPage = Math.max(0, Math.min(panelPage, pages - 1));
  const helpPages = [
    [
      "Your Lucky Boxes",
      "Keep 3 of your first 5 cards. Everyone plays the same drawn number. Tap any open square: matching bonuses apply automatically, and any needed lightning adjustment wraps 9 to 1. Each lightning changes the number by one. Undo restores the mark and its cost.",
    ],
    [
      "Chain reactions",
      "Complete a row or column to earn a bonus. Tap a matching square to consume a printed number automatically. A wild bonus marks any open square. Taps use a matching printed bonus first, then the free drawn number, then a wild, then lightning. You can still tap a bonus first to choose its source explicitly. Lightning collects automatically. Once number choices finish, moons and stars fly into your status bar. Resolve number bonuses, then choose Ready.",
    ],
    [
      "Your pace",
      "After everyone keeps their cards or chooses Ready, the next draw happens automatically after a 3-second countdown. The table creator can pause draws to review or undo. Revealing a new number closes the previous undo window. After 9 draws, the round scores automatically; keep one new card between rounds.",
    ],
    [
      "Scoring",
      "Completed cards score 15 / 12 / 10 / 8 by round. Each round’s 1 / 2 / 3 stars score 1 / 4 / 9. Every 2 marks on unfinished cards score 1 point. Most moons: +6, fewest: −6 (no penalty for 2 players). Solo moons: −6 / −2 / 0 / 1 / 3 / 6 / 10 for 0 / 1 / 2 / 3 / 4 / 5 / 6+. Moons break tied scores.",
    ],
  ];
  const content =
    panel === "help"
      ? `<h3>${helpPages[panelPage][0]}</h3><p>${helpPages[panelPage][1]}</p>`
      : panel === "scores"
        ? scoreSheets("utility")
        : panel === "seats"
          ? `<div class="utility-menu">${state!.players.map(playerTab).join("")}</div>`
          : panel === "log"
            ? `<ol class="event-log" start="${panelPage * 5 + 1}">${events
                .slice(panelPage * 5, panelPage * 5 + 5)
                .map((e) => `<li>${escape(describe(e))}</li>`)
                .join("")}</ol>`
            : `<div class="utility-menu"><button data-game="panel" data-panel="help">How to play</button>${state && state.phase !== "empty" ? `<button data-game="panel" data-panel="seats">Player areas</button><button data-game="panel" data-panel="scores">Scorecards</button><button data-game="panel" data-panel="log">Choices at this table</button><button data-game="copy">Copy invitation link</button>` : ""}${legacyReturnTo ? `<a href="${escape(legacyReturnTo)}" rel="noopener">Back to Game Room </a>` : ""}<a href="${basePath}gallery/">Component gallery</a><a href="${basePath}review/">Walkthroughs</a></div>`;
  utility.classList.toggle("score-gallery-dialog", panel === "scores");
  utility.innerHTML = `<div class="utility-heading"><h2 id="utility-title">${panel === "help" ? "How to play" : panel === "scores" ? "Scorecards" : panel === "log" ? "Choices at this table" : panel === "seats" ? "Player areas" : "At the table"}</h2><button class="outlined-button" data-game="close-panel">Close x</button></div><div class="utility-content ${panel === "scores" ? "score-gallery-content" : ""}">${content}</div>${pages > 1 ? `<nav class="utility-pages"><button data-game="panel-page" data-delta="-1" ${panelPage === 0 ? "disabled" : ""}>Previous</button><span>${panelPage + 1} / ${pages}</span><button data-game="panel-page" data-delta="1" ${panelPage === pages - 1 ? "disabled" : ""}>Next</button></nav>` : ""}`;
  observeCards();
}
function observeCards() {
  layoutObserver?.disconnect();
  layoutObserver = new ResizeObserver((entries) => {
    let changed = false;
    for (const entry of entries) {
      const element = entry.target as HTMLElement,
        count = Number(element.dataset.cardCount),
        { width, height } = entry.contentRect;
      if (element.dataset.scoreLayout) {
        const key = element.dataset.scoreLayout;
        const best = fitScoreSheets(width, height, Number(element.dataset.scoreCount));
        if (JSON.stringify(scoreLayouts.get(key)) !== JSON.stringify(best)) {
          scoreLayouts.set(key, best);
          changed = true;
        }
        continue;
      }
      const actionSpace = Number(element.dataset.actionSpace ?? 0);
      const all = element.dataset.fitAll === "true";
      const best = fitCards({
        width, height, count, all, actionSpace,
        page: cardPages.get(element.dataset.layoutPlayer!) ?? 0,
        preferredColumns: element.dataset.offers === "true" && count === 5
          ? (innerWidth <= innerHeight ? 2 : 3) : undefined,
        maximum: element.dataset.comparison === "true" && element.dataset.offers !== "true" ? 150 : 320,
      });
      const id = element.dataset.layoutPlayer!,
        previous = cardLayouts.get(id);
      if (
        !previous ||
        previous.capacity !== best.capacity ||
        previous.columns !== best.columns ||
        Math.abs(previous.size - best.size) > 1
      ) {
        cardLayouts.set(id, best);
        changed = true;
      }
    }
    if (changed && !cardLayoutFrame)
      cardLayoutFrame = requestAnimationFrame(() => {
        cardLayoutFrame = 0;
        render();
      });
  });
  document
    .querySelectorAll(".card-surface, .score-sheets")
    .forEach((element) => layoutObserver!.observe(element));
}
function updateAuto() {
  const eligible = !!state && canAdvance(state) && !autoFailed;
  if (
    !eligible ||
    repo?.hasPending() ||
    autoPaused ||
    tableMenuOpen ||
    busy ||
    utility.open ||
    inspector.isOpen ||
    awards.active ||
    scoring.active ||
    document.hidden
  )
    autoDeadline = 0;
  else if (!autoDeadline || autoRevision !== state!.revision) {
    autoRevision = state!.revision;
    autoDeadline = Date.now() + 3000;
  }
  const label = app.querySelector<HTMLElement>("[data-auto-status]");
  if (label) {
    const status = autoFailed
      ? "Draw paused. Resume to retry."
      : autoPaused || tableMenuOpen || utility.open || inspector.isOpen
        ? "Draw paused for review"
        : repo?.needsRetry()
          ? "Choices waiting to retry"
          : repo?.hasPending()
            ? "Saving choices"
        : eligible && state!.owner !== uid
          ? "Waiting for the table creator"
          : eligible
            ? `${state!.phase === "playing" && state!.turn === 9 ? "Scoring" : "Next draw"} in ${Math.max(1, Math.ceil((autoDeadline - Date.now()) / 1000))}…`
            : "Waiting for players";
    // The timer ticks ten times a second. Leave unchanged glyphs in place.
    if (label.textContent !== status) label.textContent = status;
  }
  const burst = app.querySelector<HTMLElement>("[data-countdown]");
  const counting = eligible && !!autoDeadline && state!.owner === uid;
  if (burst) {
    burst.hidden = !counting;
    if (counting) {
      const value = burst.querySelector<HTMLElement>("[data-countdown-value]")!;
      const tick = String(
        Math.max(1, Math.ceil((autoDeadline - Date.now()) / 1000)),
      );
      const tickKey = `${room}:${autoDeadline}:${tick}`;
      if (tickKey !== lastTickKey) {
        lastTickKey = tickKey;
        playSound("tick");
      }
      if (value.dataset.tick !== tick) {
        value.dataset.tick = tick;
        value.textContent = tick;
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
          value.animate(
            [
              { transform: "scale(1.35) rotate(-8deg)" },
              { transform: "scale(.94) rotate(3deg)", offset: 0.75 },
              { transform: "scale(1) rotate(0deg)" },
            ],
            { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" },
          );
      }
      const caption = burst.querySelector("[data-countdown-caption]")!;
      const text =
        state!.phase === "playing" && state!.turn === 9
          ? "Score time!"
          : "Next draw!";
      if (caption.textContent !== text) caption.textContent = text;
    }
  }
  if (
    eligible &&
    autoDeadline &&
    Date.now() >= autoDeadline &&
    state!.owner === uid &&
    !busy
  ) {
    autoDeadline = 0;
    void send({
      type:
        state!.phase === "playing" && state!.turn === 9
          ? "next-round"
          : "reveal",
    }).then((ok) => {
      if (!ok) {
        autoFailed = true;
        render();
      }
    });
  }
}
setInterval(updateAuto, 100);
function render() {
  const old = document.activeElement as HTMLElement | null;
  const identity = old
    ? {
        card: old.dataset.card,
        cell: old.dataset.cell,
        bonus: old.dataset.bonus,
        game: old.dataset.game,
        page: old.dataset.page,
        panel: old.dataset.panel,
        tab: old.dataset.tab,
        delta: old.dataset.delta,
        player: old.dataset.player,
        action: old.dataset.action,
        form: old.closest("form")?.id,
        name: old.getAttribute("name"),
      }
    : undefined;
  app.innerHTML = room
    ? `${tableMenu()}<main class="game-page ${routePath().startsWith("/tabletop/") ? "wide-tabletop" : ""}" data-room="${room}" data-revision="${state?.revision ?? 0}">${!state || state.phase === "empty" ? `<div class="connection-state"><h1>${message.startsWith("No table") ? "Table not found" : gameRoomLaunch?.mode === "join" ? "Waiting for your friends…" : "Opening your table…"}</h1><p>${gameRoomLaunch?.mode === "join" ? "Your seat will appear as soon as the table creator arrives." : "The latest choices are being loaded from Firebase."}</p></div>` : state.phase === "lobby" ? lobby() : playing()}<div class="game-notice ${message && !feedbackPlayer ? "has-message" : ""}" role="status" aria-live="polite">${feedbackPlayer ? "" : escape(message)}${repo?.needsRetry() ? '<button data-game="retry" class="outlined-button">Retry pending choices</button>' : ""}</div></main>`
    : `${front()}${message ? `<div class="game-notice has-message" role="status">${escape(message)}</div>` : ""}`;
  document.body.classList.toggle(
    "is-tabletop",
    routePath().startsWith("/tabletop/"),
  );
  if (inspector.isOpen) {
    try {
      inspector.render(feedback());
    } catch {
      inspector.close();
    }
  }
  observeCards();
  updateAuto();
  if (utility.open) renderPanel();
  if (identity) {
    let selector = "";
    if (identity.card && identity.cell !== undefined)
      selector = `[data-card="${identity.card}"][data-cell="${identity.cell}"]`;
    else if (identity.card && identity.bonus !== undefined)
      selector = `[data-card="${identity.card}"][data-bonus="${identity.bonus}"]`;
    else if (identity.game)
      selector = `[data-game="${identity.game}"]${identity.player ? `[data-player="${identity.player}"]` : ""}${identity.card ? `[data-card="${identity.card}"]` : ""}`;
    else if (identity.form && identity.name)
      selector = `#${identity.form} [name="${identity.name}"]`;
    if (identity.game)
      for (const attribute of ["page", "panel", "tab", "delta"] as const) {
        if (identity[attribute] !== undefined)
          selector += `[data-${attribute}="${identity[attribute]}"]`;
      }
    const root = utility.open ? utility : dialog.open ? dialog : app;
    if (selector)
      root.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }
}
async function attach(code: string) {
  room = code.toUpperCase();
  autoPaused = localStorage.getItem(`supermega:paused:${previewScope}:${room}`) === "true";
  if (!validTableCode(room)) throw Error("Use the eight-character table code.");
  const { connect, repository } = await import("./repository.ts");
  const connection = await connect();
  uid = connection.uid;
  repo?.close();
  return new Promise<State>((resolve, reject) => {
    repo = repository(
      connection.db,
      uid,
      room,
      (next, s, publication) => {
        const before = state;
        if (publication.rollback) { awards.cancel(); cancelLightning(); fanfare.cancel(); }
        const live = before && before.phase !== "empty";
        const freshEvents = next.slice(events.length);
        const newPresentation = freshEvents.filter(e => !publication.acknowledged?.includes(e.id));
        if (
          live &&
          newPresentation.some(
            (e) => e.command.type === "undo" || e.command.type === "rematch",
          )
        ) {
          awards.cancel();
          fanfare.cancel();
          cancelLightning();
        }
        const roundScored =
          live &&
          before.phase === "playing" &&
          before.turn === 9 &&
          freshEvents.some((e) => e.command.type === "next-round");
        const outgoing = before?.phase === "playing" && before.round === s.round && s.turn === before.turn + 1
          ? app.querySelector<HTMLElement>(".live-number") : undefined;
        const from = outgoing?.getBoundingClientRect();
        const drawChanged =
          state &&
          state.phase !== "empty" &&
          s.phase === "playing" &&
          (state.round !== s.round || state.turn !== s.turn);
        // The last card takes the deck with it when the table rerenders.
        const source = drawChanged && app.querySelector<HTMLElement>(".live-deck");
        const origin = source ? cardPosition(source) : undefined;
        if (state?.phase !== s.phase || state?.round !== s.round)
          cardPages.clear();
        for (const command of [...newPresentation.map(e => e.command), ...(publication.localChoice ? [publication.localChoice] : [])]) {
          if ("playerId" in command) {
            if (command.type === "choose") selections.delete(command.playerId);
            const card =
              command.type === "mark"
                ? command.cardId
                : command.type === "bonus"
                  ? (command.targetCard ?? command.cardId)
                  : command.type === "choose"
                    ? command.cards.at(-1)
                    : undefined;
            if (card) lastCards.set(command.playerId, card);
          }
        }
        events = next;
        state = s;
        if (!submitting) busy = false;
        autoFailed = false;
        localStorage.setItem(lastRoomKey, room);
        if (activeBonus) {
          const p = s.players.find((p) => p.id === activeBonus!.playerId);
          if (
            !p ||
            !pendingBonuses(p).some(
              (b) =>
                b.cardId === activeBonus!.cardId &&
                b.bonus === activeBonus!.bonus,
            )
          )
            activeBonus = undefined;
        }
        if (live && !roundScored && !publication.rollback) awards.capture(before, s);
        const localChoice = publication.localChoice;
        if (localChoice?.type === "mark" || (localChoice?.type === "bonus" && localChoice.targetCard !== undefined && localChoice.cell !== undefined)) {
          const id = localChoice.type === "mark" ? localChoice.cardId : localChoice.targetCard!;
          const cell = localChoice.cell!;
          const cost = localChoice.type === "mark" ? Math.abs(localChoice.delta) : 0;
          const box = findBox(id).box;
          activeBonus = undefined;
          message = `Marked ${cardById(box.template).numbers[cell]}${localChoice.type === "bonus" ? " · bonus applied" : cost ? ` · spent ${cost} lightning` : ""}.`;
        }
        render();
        if (live && !roundScored && !publication.rollback) fanfare.capture(before, s, uid);
        if (publication.localChoice) {
          const choice = publication.localChoice;
          if (choice.type !== "bonus" || choice.targetCard !== undefined)
            playSound(sounds[choice.type] ?? "select");
          if (choice.type === "finish" && inspector.isOpen) void inspector.close();
        }
        if (roundScored) {
          void inspector.close().then(() => scoring.show(before, s));
        }
        if (outgoing && from && before) moveToSpread(outgoing, from, drawId(before.round, before.turn));
        if (drawChanged) {
          const target = app.querySelector<HTMLElement>(".live-number");
          if (target && origin) animateDraw(origin, target, currentNumber(s));
        }
        resolve(s);
        queueMicrotask(() => void processGameRoomLaunch());
      },
      (error) => {
        message = error.message;
        busy = false;
        render();
        reject(error);
      },
    );
  });
}
const soundedErrors = new WeakSet<object>();
const sounds: Record<string, SoundKind> = {
  mark: "mark",
  bonus: "bonus",
  finish: "ready",
  undo: "undo",
  reveal: "reveal",
  "next-round": "score",
  start: "reveal",
  choose: "select",
  join: "select",
  create: "select",
  rematch: "score",
};
async function send(command: Command) {
  if (busy) return false;
  const immediate = immediateChoice(command);
  submitting++;
  busy = !immediate;
  feedbackPlayer = "playerId" in command ? command.playerId : "";
  message = "";
  render();
  try {
    await repo!.append(command);
    if (!immediate) playSound(sounds[command.type] ?? "select");
    return true;
  } catch (error) {
    message = (error as Error).message;
    if (typeof error !== "object" || error === null || !soundedErrors.has(error)) {
      playSound("error");
      if (typeof error === "object" && error !== null) soundedErrors.add(error);
    }
    return false;
  } finally {
    submitting--;
    if (!submitting) busy = false;
    autoDeadline = 0;
    render();
    queueMicrotask(() => void processGameRoomLaunch());
  }
}
function notice(error: unknown) {
  feedbackPlayer = "";
  message = error instanceof Error ? error.message : String(error);
  busy = false;
  render();
}
app.addEventListener("input", (e) => {
  const input = e.target as HTMLInputElement;
  if (input.name === "name") entry.name = input.value;
  if (input.name === "code") entry.code = input.value.toUpperCase();
});
app.addEventListener("change", (e) => {
  const input = e.target as HTMLSelectElement;
  if (input.name === "mode") {
    entry.mode = input.value;
    render();
  }
  if (input.name === "capacity") entry.capacity = Number(input.value);
});
function dismissTableMenu() {
  tableMenuOpen = false;
  const controls = app.querySelector<HTMLElement>("#table-controls");
  if (controls) controls.hidden = true;
  app.querySelector('[data-game="table-menu"]')?.setAttribute("aria-expanded", "false");
  autoDeadline = 0;
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && tableMenuOpen) {
    event.preventDefault();
    dismissTableMenu();
    app.querySelector<HTMLElement>('[data-game="table-menu"]')?.focus({preventScroll: true});
  }
});
document.addEventListener("pointerdown", unlockSound, { once: true });
document.addEventListener("keydown", unlockSound, { once: true });
app.addEventListener("submit", async (e) => {
  e.preventDefault();
  unlockSound();
  try {
    const form = e.target as HTMLFormElement;
    if (form.id === "create-game") {
      creating = true;
      busy = true;
      render();
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join(
        "",
      );
      await attach(code);
      if (
        !(await send({
          type: "create",
          name: entry.name,
          mode: entry.mode === "tabletop" ? "tabletop" : "web",
          capacity: entry.mode === "solo" ? 1 : entry.capacity,
          seed: crypto.randomUUID(),
        }))
      )
        throw Error(message || "Could not create the table.");
      if (entry.mode === "tabletop")
        for (let i = 1; i < entry.capacity; i++)
          if (
            !(await send({
              type: "join",
              name: ["Alex", "Robin", "Sam", "Jamie", "Jules", "Morgan"][i],
            }))
          )
            throw Error(message || "Could not seat this player.");
      history.pushState(
        null,
        "",
        tablePath(code, entry.mode === "tabletop"),
      );
      localStorage.setItem("supermega:name", entry.name);
      qr = await QRCode.toDataURL(`${location.origin}${tablePath(room)}`, {
        width: 180,
        margin: 1,
      });
      render();
    }
    if (form.id === "join-game") {
      const code = entry.code.trim().toUpperCase();
      await attach(code);
      history.pushState(null, "", tablePath(room));
      if (
        state!.phase === "lobby" &&
        !state!.players.some((p) => p.controller === uid)
      )
        await send({ type: "join", name: entry.name });
      render();
    }
    if (form.id === "join-seat") {
      await send({ type: "join", name: entry.name });
      localStorage.setItem("supermega:name", entry.name);
    }
  } catch (error) {
    notice(error);
  } finally {
    creating = false;
    render();
  }
});
document.addEventListener("click", async (e) => {
  const target = e.target as Element;
  if (tableMenuOpen && !target.closest(".table-menu")) dismissTableMenu();
  const button = (e.target as Element).closest<HTMLButtonElement>("button");
  if (!button) return;
  const game = button.dataset.game,
    action = button.dataset.action;
  try {
    if (game === "table-menu") {
      tableMenuOpen = !tableMenuOpen;
      render();
      return;
    }
    if (game === "score-page") {
      scorePages.set(button.dataset.layout!, Number(button.dataset.page));
      render();
      return;
    }
    if (game === "front-tab") {
      frontTab = button.dataset.tab!;
      render();
      return;
    }
    if (game === "panel") {
      tableMenuOpen = false;
      render();
      panel = button.dataset.panel!;
      panelPage =
        panel === "log" ? Math.max(0, Math.ceil(events.length / 5) - 1) : 0;
      renderPanel();
      if (!utility.open) utility.showModal();
      updateAuto();
      return;
    }
    if (game === "close-panel") {
      utility.close();
      autoDeadline = 0;
      return;
    }
    if (game === "panel-page") {
      panelPage += Number(button.dataset.delta);
      renderPanel();
      return;
    }
    if (game === "auto-pause") {
      tableMenuOpen = false;
      autoPaused = autoFailed ? false : !autoPaused;
      localStorage.setItem(`supermega:paused:${previewScope}:${room}`, String(autoPaused));
      autoFailed = false;
      autoDeadline = 0;
      render();
      return;
    }
    if (game === "card-page") {
      cardPages.set(button.dataset.player!, Number(button.dataset.page));
      render();
      return;
    }
    if (game === "close-inspector") {
      inspector.close();
      return;
    }
    if (game === "sound") {
      toggleSound();
      render();
      return;
    }
    if (game === "copy") {
      if (!navigator.clipboard) {
        tableMenuOpen = false;
        message = "Select the invitation link to copy it.";
        render();
        const input = app.querySelector<HTMLInputElement>(".invite input");
        input?.focus();
        input?.select();
        return;
      }
      await navigator.clipboard.writeText(`${location.origin}${tablePath(room)}`);
      tableMenuOpen = false;
      message = "Invitation link copied.";
      playSound("select");
      render();
      return;
    }
    if (game === "retry") {
      busy = true;
      render();
      await repo!.retry();
      busy = false;
      render();
      return;
    }
    if (game === "seat") {
      if (utility.open) utility.close();
      selectedPlayer = button.dataset.player!;
      activeBonus = undefined;
      playSound("select");
      render();
      return;
    }
    if (game === "rotate") {
      const id = button.dataset.player!;
      if (rotations.has(id)) rotations.delete(id);
      else rotations.add(id);
      playSound("select");
      render();
      return;
    }
    if (game === "cancel-bonus") {
      activeBonus = undefined;
      playSound("select");
      render();
      return;
    }
    if (game === "choose-card") {
      const id = button.dataset.player!,
        p = state!.players.find((p) => p.id === id)!,
        list = [...(selections.get(id) ?? [])],
        index = list.indexOf(button.dataset.card!);
      if (index >= 0) list.splice(index, 1);
      else list.push(button.dataset.card!);
      selections.set(id, list);
      if (list.length !== (state!.round === 1 ? 3 : 1)) playSound("select");
      if (list.length === (state!.round === 1 ? 3 : 1)) {
        if (await send({ type: "choose", playerId: id, cards: list }))
          selections.delete(id);
      }
      render();
      return;
    }
    if (game === "undo" || action === "undo") {
      cancelLightning();
      awards.cancel();
      const playerId =
        button.dataset.player ??
        findBox(button.closest<HTMLElement>("[data-card-id]")!.dataset.cardId!)
          .p.id;
      activeBonus = undefined;
      selections.delete(playerId);
      await send({ type: "undo", playerId });
      return;
    }
    if (game === "finish") {
      if (await send({ type: "finish", playerId: button.dataset.player! })) {
        if (inspector.isOpen) inspector.close();
      }
      return;
    }
    if (game === "start" || game === "reveal" || game === "next-round") {
      if (creating) return;
      activeBonus = undefined;
      await send({ type: game });
      return;
    }
    if (game === "rematch") {
      await send({ type: "rematch", seed: crypto.randomUUID() });
      return;
    }
    if (action === "inspect") {
      const found = findBox(button.dataset.card!);
      inspectedPlayer = found.p.id;
      inspector.show(found.box.id, button, feedback());
      playSound("select");
      return;
    }
    if (action === "apply-bonus") {
      const { p, box } = findBox(button.dataset.card!),
        bonus = Number(button.dataset.bonus),
        value = cardById(box.template).rewards[bonus];
      lastCards.set(p.id, box.id);
      feedbackPlayer = p.id;
      if (
        (typeof value === "number" || value === "wild") &&
        targets(p, value).length
      ) {
        activeBonus = { playerId: p.id, cardId: box.id, bonus };
        message = `${p.name}: choose ${typeof value === "number" ? `a ${value}` : "any open square"} on your cards.`;
        playSound("select");
        render();
      } else
        await send({ type: "bonus", playerId: p.id, cardId: box.id, bonus });
      return;
    }
    if (action === "mark") {
      const { p, box } = findBox(button.dataset.card!),
        cell = Number(button.dataset.cell);
      lastCards.set(p.id, box.id);
      const command = commandForTarget(
        state!,
        p.id,
        box.id,
        cell,
        activeBonus?.playerId === p.id ? activeBonus : undefined,
      );
      const cost = command.type === "mark" ? Math.abs(command.delta) : 0;
      const origin = app
        .querySelector<HTMLElement>(
          `[data-player-zone="${p.id}"] .seat-resources .token-bolt`,
        )
        ?.getBoundingClientRect();
      const sent = send(command);
      const root = dialog.open ? dialog : app;
      const target = root.querySelector<HTMLElement>(`[data-card="${box.id}"][data-cell="${cell}"]`);
      if (cost && origin && target?.classList.contains("is-marked")) animateLightning(origin, target, cost, dialog.open ? dialog : document.body);
      await sent;
      return;
    }
  } catch (error) {
    notice(error);
  }
});
window.addEventListener("online", () => {
  message = "Connection restored. Firebase is catching up.";
  render();
});
window.addEventListener("offline", () => {
  message =
    "You are offline. Your last acknowledged table is shown; reconnect before making more choices.";
  render();
});
async function processGameRoomLaunch() {
  if (
    !gameRoomLaunch ||
    !state ||
    !uid ||
    !repo ||
    busy ||
    launchPending ||
    launchRevision === state.revision
  )
    return;
  const launch = gameRoomLaunch;
  try {
    const command = launchCommand(launch, state, uid, crypto.randomUUID());
    if (!command) {
      if (state.players.some((p) => p.controller === uid))
        finishGameRoomLaunch();
      return;
    }
    launchRevision = state.revision;
    launchPending = true;
    if (await send(command)) {
      localStorage.setItem("supermega:name", launch.name);
      finishGameRoomLaunch();
    }
  } catch (error) {
    gameRoomLaunch = null;
    notice(error);
  } finally {
    launchPending = false;
  }
}
function finishGameRoomLaunch() {
  if (!state?.players.some((p) => p.controller === uid)) return;
  gameRoomLaunch = null;
  const destination = new URL(tablePath(room), location.origin);
  if (legacyReturnTo) destination.searchParams.set("returnTo", legacyReturnTo);
  history.replaceState(null, "", destination.pathname + destination.search);
  render();
}
let launchError: unknown;
try {
  gameRoomLaunch = readLaunch(location.search);
  if (gameRoomLaunch) entry.name = gameRoomLaunch.name;
} catch (error) {
  launchError = error;
}
render();
const route = routePath().match(
  /^\/(?:table|tabletop)\/([A-Z0-9]{8})\/?$/i,
);
const initialTable = gameRoomLaunch?.table ?? route?.[1] ?? new URLSearchParams(location.search).get("table");
if (launchError) notice(launchError);
else if (initialTable) {
  void attach(initialTable)
    .then(async () => {
      if (state?.phase === "empty" && !gameRoomLaunch) {
        message =
          "No table with that code. Check the link or create a new table.";
        render();
        return;
      }
      if (state?.phase === "lobby")
        qr = await QRCode.toDataURL(`${location.origin}${tablePath(room)}`, {
          width: 180,
          margin: 1,
        });
      render();
      await processGameRoomLaunch();
      if (state?.version === 1 && state.phase === "playing") {
        for (const p of state.players.filter((p) => p.controller === uid)) {
          const bonus = automaticBonuses(state, p)[0];
          if (bonus)
            await send({
              type: "bonus",
              playerId: p.id,
              cardId: bonus.cardId,
              bonus: bonus.bonus,
            });
        }
      }
    })
    .catch(notice);
}

let viewportSnapshot = "";
function resizeGame() {
  const viewport = window.visualViewport;
  if (viewport && viewport.scale !== 1) return;
  const snapshot = `${innerWidth}:${innerHeight}:${Math.floor(viewport?.height ?? innerHeight)}`;
  if (snapshot === viewportSnapshot) return;
  viewportSnapshot = snapshot;
  if (!viewport || viewport.scale === 1)
    app.style.setProperty("--game-height", `${Math.floor(viewport?.height ?? innerHeight)}px`);
  if (utility.open) renderPanel();
  render();
}
window.addEventListener("resize", resizeGame);
window.visualViewport?.addEventListener("resize", resizeGame);
resizeGame();
