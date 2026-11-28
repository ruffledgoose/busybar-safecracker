import { device } from "@shared/device";
import type { DisplayDrawParams } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";
import { level, MAX_LEVEL, MAX_STRIKES, RESET_GRACE, type Level } from "./levels";

const APP = manifest.id;
const STORAGE_KEY = "safe_v1";

type Element = NonNullable<DisplayDrawParams["elements"]>[number];
type Screen = "menu" | "sounds" | "play" | "won" | "alarm";

const WHITE = "#FFFFFFFF";
const MUTED = "#7A8496FF";
const DIM = "#2A303CFF";
const STEEL = "#4A5568FF";
const AMBER = "#FFB020FF";
const GREEN = "#34C759FF";
const RED = "#FF3B30FF";
const POINTER = "#FF5A3CFF";

/** Sounds packaged in src/sounds, with a priority: a louder event replaces a queued quieter one. */
const SND = {
  tick: { path: "sounds/tick.snd", prio: 0 },
  warm: { path: "sounds/tick_warm.snd", prio: 1 },
  clunk: { path: "sounds/clunk.snd", prio: 2 },
  clank: { path: "sounds/clank.snd", prio: 2 },
  latch: { path: "sounds/latch.snd", prio: 3 },
  reset: { path: "sounds/reset.snd", prio: 3 },
  wrong: { path: "sounds/wrong.snd", prio: 3 },
  alarm: { path: "sounds/alarm.snd", prio: 4 },
  open: { path: "sounds/open.snd", prio: 4 },
} as const;
type Sound = (typeof SND)[keyof typeof SND];

/** Tape: tick slots either side of the pointer. */
/** Alarm screen timing in 400 ms ticks: flash for 4 s, then swap text every 1.6 s. */
const ALARM_FLASH_TICKS = 10;
const ALARM_SWAP_TICKS = 4;

const TAPE_HALF = 6;
const TAPE_STEP = 3;
const TAPE_CX = 36;

/** Sound test entries, in the order the dial walks through them. */
const SOUND_TEST: readonly { label: string; info: string; snd: Sound }[] = [
  { label: "TICK", info: "NORMAL CLICK", snd: SND.tick },
  { label: "WARM", info: "CLOSE TO GATE", snd: SND.warm },
  { label: "KLONK", info: "REAL GATE", snd: SND.clunk },
  { label: "KLOCK", info: "FALSE GATE", snd: SND.clank },
  { label: "LATCH", info: "NUMBER LOCKED", snd: SND.latch },
  { label: "RESET", info: "WHEELS RESET", snd: SND.reset },
  { label: "WRONG", info: "MISS", snd: SND.wrong },
  { label: "OPEN", info: "SAFE OPEN", snd: SND.open },
];

interface Saved {
  unlocked: number;
  /** Best time per level in seconds. */
  best: Record<string, number>;
}

interface Game {
  lvl: number;
  cfg: Level;
  combo: number[];
  /** Decoy gates for each number of the combination. */
  decoys: number[][];
  found: number;
  strikes: number;
  pos: number;
  /** Last turn direction: 1 clockwise (right), -1 counterclockwise (left), 0 none yet. */
  lastDir: number;
  startMs: number;
  endMs: number;
  /** Last turn landed on a false gate (cleared on the next turn). */
  onDecoy: boolean;
  /** Consecutive clicks against the required direction. */
  wrongSteps: number;
  /** Short message on the back display (false gate, wheels reset) and when it disappears. */
  notice: string;
  noticeUntil: number;
}

interface State {
  screen: Screen;
  /** Menu entry: 0 is the sound test, 1+ a level. */
  menuLvl: number;
  soundIdx: number;
  saved: Saved;
  game: Game | null;
  /** 400 ms ticks since the alarm went off. */
  alarmTick: number;
  pendingLed: string | undefined;
}

function report(err: unknown): void {
  console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function mmss(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

function randInt(n: number): number {
  return Math.floor(Math.random() * n);
}

function circDist(a: number, b: number, size: number): number {
  const d = Math.abs(a - b) % size;
  return Math.min(d, size - d);
}

/** Required turn direction for combination number i: right, left, right, … */
function requiredDir(i: number): number {
  return i % 2 === 0 ? 1 : -1;
}

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const o = JSON.parse(raw) as Partial<Saved>;
      const unlocked = typeof o.unlocked === "number" ? Math.max(1, Math.min(MAX_LEVEL, Math.round(o.unlocked))) : 1;
      const best: Record<string, number> = {};
      if (o.best && typeof o.best === "object") {
        for (const k of Object.keys(o.best)) {
          const v = (o.best as Record<string, unknown>)[k];
          if (typeof v === "number" && v > 0) best[k] = v;
        }
      }
      return { unlocked, best };
    }
  } catch (err) {
    report(err);
  }
  return { unlocked: 1, best: {} };
}

function persist(saved: Saved): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch (err) {
    report(err);
  }
}

function newGame(lvl: number): Game {
  const cfg = level(lvl);
  const pos = randInt(cfg.size);
  const combo: number[] = [];
  const decoys: number[][] = [];
  const minGap = Math.floor(cfg.size / 5);
  let prev = pos;
  for (let i = 0; i < cfg.digits; i++) {
    let n = randInt(cfg.size);
    for (let tries = 0; tries < 50 && circDist(n, prev, cfg.size) < minGap; tries++) n = randInt(cfg.size);
    combo.push(n);
    const d: number[] = [];
    for (let k = 0; k < cfg.decoys; k++) {
      let x = randInt(cfg.size);
      for (
        let tries = 0;
        tries < 50 && (circDist(x, n, cfg.size) <= cfg.warm + 3 || d.indexOf(x) >= 0);
        tries++
      ) {
        x = randInt(cfg.size);
      }
      d.push(x);
    }
    decoys.push(d);
    prev = n;
  }
  return { lvl, cfg, combo, decoys, found: 0, strikes: 0, pos, lastDir: 0, startMs: Date.now(), endMs: 0, onDecoy: false, wrongSteps: 0, notice: "", noticeUntil: 0 };
}

/** Whether the dial currently sits on the gate of the number being searched, turned the right way. */
function onGate(g: Game): boolean {
  if (g.pos !== g.combo[g.found]) return false;
  return !g.cfg.direction || g.lastDir === requiredDir(g.found);
}

function warmth(g: Game): number {
  if (g.cfg.warm === 0 || (g.cfg.direction && g.lastDir !== requiredDir(g.found))) return Infinity;
  return circDist(g.pos, g.combo[g.found], g.cfg.size);
}

/** Combination for the back display: one row up to 5 numbers, otherwise rows of 4. */
function comboRows(parts: string[]): string[] {
  if (parts.length <= 5) return [parts.join(" ")];
  return [parts.slice(0, 4).join(" "), parts.slice(4).join(" ")];
}

function setNotice(g: Game, text: string): void {
  g.notice = text;
  g.noticeUntil = Date.now() + 2500;
}

function elapsedSec(g: Game): number {
  return ((g.endMs || Date.now()) - g.startMs) / 1000;
}

// ---------------------------------------------------------------------------
// Screens

/** One line on the back display (160×80): five rows, status icons on the right. */
function backText(id: string, text: string, row: number, color = WHITE): Element {
  return { id, type: "text", display: "back", text, font: "normal", color, align: "top_left", x: 3, y: 2 + row * 16, z_index: 1 };
}

function menuElements(s: State): Element[] {
  const lvl = s.menuLvl;
  if (lvl === 0) return soundMenuElements(s);
  const best = s.saved.best[String(lvl)];
  const cfg = level(lvl);
  const els: Element[] = [
    ...(best ? openSafeIcon() : closedSafeIcon()),
    { id: "m_lvl", type: "text", text: `LEVEL ${lvl}`, font: "small", color: WHITE, align: "top_mid", x: 43, y: 0, z_index: 1 },
    {
      id: "m_sub",
      type: "text",
      text: best ? `BEST ${mmss(best)}` : `${cfg.digits} NUMBERS`,
      font: "small",
      color: best ? GREEN : MUTED,
      align: "top_mid",
      x: 43,
      y: 8,
      z_index: 1,
    },
    { id: "m_l", type: "text", text: "<", font: "small", color: WHITE, align: "top_left", x: 17, y: 4, z_index: 1 },
    { id: "m_r", type: "text", text: ">", font: "small", color: lvl < s.saved.unlocked ? WHITE : DIM, align: "top_right", x: 71, y: 4, z_index: 1 },
  ];
  const rules = [
    `${cfg.digits} NUMBERS  0-${cfg.size - 1}`,
    cfg.reset ? "STRICT RIGHT/LEFT" : cfg.direction ? "RIGHT, LEFT, RIGHT" : cfg.warm > 0 ? `WARM CLICK +/-${cfg.warm}` : "LISTEN CLOSELY",
    lvl === 1 ? "< SOUND TEST" : cfg.decoys > 0 ? `${cfg.decoys} FALSE GATE${cfg.decoys > 1 ? "S" : ""}` : best ? `BEST ${mmss(best)}` : "NO BEST YET",
  ];
  els.push(
    backText("b_t", `SAFE  LEVEL ${lvl}`, 0),
    backText("b_1", rules[0], 1),
    backText("b_2", rules[1], 2),
    backText("b_3", rules[2], 3, lvl === 1 ? MUTED : WHITE),
    backText("b_4", "START: PLAY", 4, MUTED),
  );
  return els;
}

type Rect = [x: number, y: number, w: number, h: number, color: string];

/** Menu icon (14×14 at the left edge) from plain rectangles; ids m_i0.. so the diff clears leftovers. */
function iconRects(rects: Rect[]): Element[] {
  return rects.map(([x, y, width, height, color], i) => ({
    id: `m_i${i}`,
    type: "rectangle",
    x,
    y,
    width,
    height,
    border_width: 0,
    fill: "solid",
    fill_colors: [color],
    z_index: 2 + i,
  }));
}

/** Closed safe: level not cracked yet. */
function closedSafeIcon(): Element[] {
  return [
    { id: "m_frame", type: "rectangle", x: 0, y: 1, width: 14, height: 14, radius: 2, border_width: 1, border_color: STEEL, fill: "solid", fill_colors: ["#161B24FF"], z_index: 0 },
    { id: "m_dial", type: "rectangle", x: 3, y: 5, width: 6, height: 6, radius: 3, border_width: 1, border_color: WHITE, fill: "none", z_index: 1 },
    ...iconRects([
      [5, 5, 2, 2, POINTER],
      [11, 5, 1, 5, "#C8D0E0FF"],
    ]),
  ];
}

/** Open safe with gold inside: level cracked. */
function openSafeIcon(): Element[] {
  return [
    { id: "m_frame", type: "rectangle", x: 0, y: 1, width: 14, height: 14, radius: 2, border_width: 1, border_color: GREEN, fill: "solid", fill_colors: ["#0B0E14FF"], z_index: 0 },
    ...iconRects([
      [0, 1, 3, 14, STEEL],
      [5, 11, 7, 3, AMBER],
      [6, 8, 5, 3, "#FFCC55FF"],
    ]),
  ];
}

/** Speaker: the sound test. */
function speakerIcon(): Element[] {
  return iconRects([
    [1, 6, 3, 4, WHITE],
    [4, 4, 2, 8, WHITE],
    [8, 6, 1, 4, MUTED],
    [10, 4, 1, 8, MUTED],
    [12, 2, 1, 12, MUTED],
  ]);
}

function soundMenuElements(s: State): Element[] {
  return [
    ...speakerIcon(),
    { id: "m_lvl", type: "text", text: "SOUNDS", font: "small", color: WHITE, align: "top_mid", x: 43, y: 0, z_index: 1 },
    { id: "m_sub", type: "text", text: "LISTEN", font: "small", color: MUTED, align: "top_mid", x: 43, y: 8, z_index: 1 },
    { id: "m_l", type: "text", text: "<", font: "small", color: DIM, align: "top_left", x: 17, y: 4, z_index: 1 },
    { id: "m_r", type: "text", text: ">", font: "small", color: s.saved.unlocked >= 1 ? WHITE : DIM, align: "top_right", x: 71, y: 4, z_index: 1 },
    backText("b_t", "SOUND TEST", 0),
    backText("b_1", "ALL SOUNDS OF THE", 1),
    backText("b_2", "GAME, ONE BY ONE", 2),
    backText("b_3", "", 3),
    backText("b_4", "START: OPEN", 4, MUTED),
  ];
}

function soundTestElements(s: State): Element[] {
  const e = SOUND_TEST[s.soundIdx];
  const n = SOUND_TEST.length;
  return [
    { id: "s_l", type: "text", text: "<", font: "small", color: s.soundIdx > 0 ? WHITE : DIM, align: "top_left", x: 0, y: 4, z_index: 1 },
    { id: "s_name", type: "text", text: e.label, font: "small", color: e.snd === SND.clank ? AMBER : WHITE, align: "top_mid", x: 36, y: 0, z_index: 1 },
    { id: "s_info", type: "text", text: e.info, font: "small", color: MUTED, align: "top_mid", x: 36, y: 8, z_index: 1 },
    { id: "s_r", type: "text", text: ">", font: "small", color: s.soundIdx < n - 1 ? WHITE : DIM, align: "top_right", x: 71, y: 4, z_index: 1 },
    backText("b_t", `SOUND TEST  ${s.soundIdx + 1}/${n}`, 0),
    backText("b_1", e.label, 1),
    backText("b_2", e.info, 2),
    backText("b_3", "DIAL: NEXT SOUND", 3, MUTED),
    backText("b_4", "START: PLAY AGAIN", 4, MUTED),
  ];
}

function playElements(g: Game): Element[] {
  const cfg = g.cfg;
  const warm = cfg.visualHint && warmth(g) <= cfg.warm;
  const els: Element[] = [
    { id: "p_num", type: "text", text: pad2(g.pos), font: "bold", color: warm ? AMBER : WHITE, align: "center", x: 9, y: 8, z_index: 2 },
  ];

  // Direction: a small chevron beside the pointer, bright while turning the right way.
  if (cfg.direction) {
    const dir = requiredDir(g.found);
    const color = g.lastDir === dir ? WHITE : MUTED;
    const ax = TAPE_CX + dir * 4;
    const tip = ax + dir;
    els.push(
      { id: "p_d0", type: "rectangle", x: ax, y: 0, width: 1, height: 1, border_width: 0, fill: "solid", fill_colors: [color], z_index: 3 },
      { id: "p_d1", type: "rectangle", x: tip, y: 1, width: 1, height: 1, border_width: 0, fill: "solid", fill_colors: [color], z_index: 3 },
      { id: "p_d2", type: "rectangle", x: ax, y: 2, width: 1, height: 1, border_width: 0, fill: "solid", fill_colors: [color], z_index: 3 },
    );
  }

  // Dial tape: ticks scroll under a fixed pointer.
  for (let k = -TAPE_HALF; k <= TAPE_HALF; k++) {
    const v = (((g.pos + k) % cfg.size) + cfg.size) % cfg.size;
    const major = v % 10 === 0;
    const mid = v % 5 === 0;
    const h = major ? 11 : mid ? 8 : 5;
    els.push({
      id: `p_t${k + TAPE_HALF}`,
      type: "rectangle",
      x: TAPE_CX + k * TAPE_STEP - (major ? 1 : 0),
      y: 16 - h,
      width: major ? 2 : 1,
      height: h,
      border_width: 0,
      fill: "solid",
      fill_colors: [major ? WHITE : mid ? "#C8D0E0FF" : "#8A94A8FF"],
      z_index: 1,
    });
  }
  els.push(
    { id: "p_ptr", type: "rectangle", x: TAPE_CX - 1, y: 0, width: 3, height: 2, border_width: 0, fill: "solid", fill_colors: [POINTER], z_index: 3 },
    { id: "p_ptr2", type: "rectangle", x: TAPE_CX, y: 2, width: 1, height: 2, border_width: 0, fill: "solid", fill_colors: [POINTER], z_index: 3 },
  );

  // Counter: found/total, misses as red dashes centred below it.
  const RIGHT_CX = 64;
  els.push({ id: "p_cnt", type: "text", text: `${g.found}/${cfg.digits}`, font: "small", color: g.found > 0 ? GREEN : MUTED, align: "top_mid", x: RIGHT_CX, y: 1, z_index: 1 });
  const dashW = 3;
  const dashGap = 2;
  const dashX0 = RIGHT_CX - Math.floor((MAX_STRIKES * dashW + (MAX_STRIKES - 1) * dashGap) / 2);
  for (let i = 0; i < MAX_STRIKES; i++) {
    els.push({ id: `p_x${i}`, type: "rectangle", x: dashX0 + i * (dashW + dashGap), y: 12, width: dashW, height: 2, border_width: 0, fill: "solid", fill_colors: [i < g.strikes ? RED : DIM], z_index: 1 });
  }

  const combo = comboRows(g.combo.map((n, i) => (i < g.found ? pad2(n) : "__")));
  const noticeOn = g.notice !== "" && Date.now() < g.noticeUntil;
  const dirText = noticeOn
    ? g.notice
    : cfg.direction
      ? requiredDir(g.found) > 0
        ? "TURN RIGHT >"
        : "< TURN LEFT"
      : "START: LOCK IN";
  els.push(
    backText("b_t", `SAFE  LEVEL ${g.lvl}`, 0),
    backText("b_1", combo[0], 1),
    ...(combo.length > 1
      ? [
          backText("b_2", combo[1], 2),
          backText("b_3", `${mmss(elapsedSec(g))}  MISSES ${g.strikes}/${MAX_STRIKES}`, 3, g.strikes > 0 ? WHITE : MUTED),
        ]
      : [
          backText("b_2", `TIME ${mmss(elapsedSec(g))}`, 2),
          backText("b_3", `MISSES ${g.strikes}/${MAX_STRIKES}`, 3, g.strikes > 0 ? WHITE : MUTED),
        ]),
    backText("b_4", dirText, 4, noticeOn ? WHITE : MUTED),
  );
  return els;
}

function endElements(s: State, g: Game): Element[] {
  const won = s.screen === "won";
  const best = s.saved.best[String(g.lvl)];
  const combo = comboRows(g.combo.map(pad2));
  const front: Element[] = [];
  if (won) {
    front.push(
      { id: "e_bg", type: "rectangle", x: 0, y: 0, width: 72, height: 16, border_width: 1, border_color: GREEN, fill: "none", radius: 2, z_index: 0 },
      { id: "e_t", type: "text", text: "OPEN!", font: "normal", color: GREEN, align: "center", x: 24, y: 8, z_index: 1 },
      { id: "e_s", type: "text", text: mmss(elapsedSec(g)), font: "small", color: WHITE, align: "center", x: 58, y: 8, z_index: 1 },
    );
  } else {
    // First 4 s: ALARM! flashing. Then ALARM! and TRY AGAIN take turns.
    const t = s.alarmTick;
    const flashing = t < ALARM_FLASH_TICKS;
    const tryAgain = !flashing && Math.floor((t - ALARM_FLASH_TICKS) / ALARM_SWAP_TICKS) % 2 === 0;
    const color = tryAgain ? WHITE : flashing && t % 2 === 1 ? "#5A1010FF" : RED;
    front.push(
      { id: "e_bg", type: "rectangle", x: 0, y: 0, width: 72, height: 16, border_width: 1, border_color: tryAgain ? STEEL : color, fill: "none", radius: 2, z_index: 0 },
      { id: "e_t", type: "text", text: tryAgain ? "TRY AGAIN" : "ALARM!", font: "normal", color, align: "center", x: 36, y: 8, z_index: 1 },
    );
  }
  return [
    ...front,
    backText("b_t", `SAFE  LEVEL ${g.lvl}`, 0),
    backText("b_1", won ? `OPEN!  ${best ? `BEST ${mmss(best)}` : ""}` : `ALARM!  ${MAX_STRIKES} MISSES`, 1),
    backText("b_2", combo[0], 2),
    backText("b_3", combo[1] ?? "", 3),
    backText("b_4", won ? "START: NEXT" : "START: RETRY", 4, MUTED),
  ];
}

// ---------------------------------------------------------------------------

function main(): void {
  const state: State = {
    screen: "menu",
    menuLvl: 1,
    soundIdx: 0,
    saved: loadSaved(),
    game: null,
    alarmTick: 0,
    pendingLed: undefined,
  };
  state.menuLvl = state.saved.unlocked;

  let stopped = false;
  let clockTimer: ReturnType<typeof setInterval> | undefined;
  let blinkTimer: ReturnType<typeof setInterval> | undefined;
  let demoTimer: ReturnType<typeof setTimeout> | undefined;

  // --- Display: one request in flight, only changed elements are sent.
  const shown = new Map<string, string>();
  let drawing = false;
  let dirty = false;

  const build = (): Element[] => {
    if (state.screen === "sounds") return soundTestElements(state);
    if (state.screen === "menu" || !state.game) return menuElements(state);
    if (state.screen === "play") return playElements(state.game);
    return endElements(state, state.game);
  };

  const draw = (): void => {
    if (stopped) return;
    if (drawing) {
      dirty = true;
      return;
    }
    dirty = false;
    const els = build();
    const ids = new Set<string>();
    const changed: Element[] = [];
    for (const el of els) {
      ids.add(el.id);
      const json = JSON.stringify(el);
      if (shown.get(el.id) !== json) {
        changed.push(el);
        shown.set(el.id, json);
      }
    }
    const gone: string[] = [];
    shown.forEach((_v, id) => {
      if (!ids.has(id)) gone.push(id);
    });
    for (const id of gone) shown.delete(id);

    const led = state.pendingLed;
    state.pendingLed = undefined;
    if (changed.length === 0 && gone.length === 0 && led === undefined) return;
    const toSend = changed.length > 0 ? changed : led !== undefined ? [els[0]] : [];

    drawing = true;
    const work = (async () => {
      if (gone.length) await device.DisplayClear({ application_name: APP, element_ids: gone });
      if (toSend.length) {
        const params: DisplayDrawParams = { application_name: APP, priority: 50, elements: toSend };
        if (led !== undefined) params.led_notification_color = led;
        await device.DisplayDraw(params);
      }
    })();
    work
      .catch((err: unknown) => {
        report(err);
        // Resend everything next time; the device state is unknown now.
        shown.clear();
      })
      .then(() => {
        drawing = false;
        if (dirty && !stopped) draw();
      })
      .catch(report);
  };

  // --- Audio: one request in flight; a queued sound is replaced by a newer one of equal or higher priority.
  let playing = false;
  let queued: Sound | null = null;

  const play = (snd: Sound): void => {
    if (stopped) return;
    if (playing) {
      if (!queued || snd.prio >= queued.prio) queued = snd;
      return;
    }
    playing = true;
    device
      .AudioPlay({ application_name: APP, path: snd.path })
      .catch(report)
      .then(() => {
        playing = false;
        const next = queued;
        queued = null;
        if (next) play(next);
      })
      .catch(report);
  };

  // --- Timers
  const stopClock = (): void => {
    if (clockTimer !== undefined) clearInterval(clockTimer);
    clockTimer = undefined;
  };
  const stopBlink = (): void => {
    if (blinkTimer !== undefined) clearInterval(blinkTimer);
    blinkTimer = undefined;
  };

  const toMenu = (): void => {
    stopClock();
    stopBlink();
    stopDemo();
    state.screen = "menu";
    state.game = null;
    draw();
  };

  const stopDemo = (): void => {
    if (demoTimer !== undefined) clearTimeout(demoTimer);
    demoTimer = undefined;
  };

  const startLevel = (lvl: number): void => {
    stopBlink();
    stopDemo();
    state.game = newGame(lvl);
    state.screen = "play";
    stopClock();
    clockTimer = setInterval(draw, 1000);
    // Levels with false gates start with an ear test: real gate, then a false one.
    if (state.game.cfg.decoys > 0) {
      play(SND.clunk);
      demoTimer = setTimeout(() => {
        demoTimer = undefined;
        if (state.screen === "play") play(SND.clank);
      }, 900);
    }
    draw();
  };

  const finish = (won: boolean): void => {
    const g = state.game;
    if (!g) return;
    g.endMs = Date.now();
    stopClock();
    state.screen = won ? "won" : "alarm";
    if (won) {
      const sec = Math.max(1, Math.round(elapsedSec(g)));
      const key = String(g.lvl);
      const prevBest = state.saved.best[key];
      if (!prevBest || sec < prevBest) state.saved.best[key] = sec;
      if (g.lvl + 1 > state.saved.unlocked && g.lvl < MAX_LEVEL) state.saved.unlocked = g.lvl + 1;
      persist(state.saved);
      state.pendingLed = GREEN;
      play(SND.open);
    } else {
      state.pendingLed = RED;
      play(SND.alarm);
      state.alarmTick = 0;
      // Runs while the alarm screen is up; startLevel/toMenu/quit stop it.
      blinkTimer = setInterval(() => {
        state.alarmTick++;
        if (state.alarmTick < ALARM_FLASH_TICKS && state.alarmTick % 2 === 0) state.pendingLed = RED;
        draw();
      }, 400);
    }
    draw();
  };

  const turn = (delta: number): void => {
    const g = state.game;
    if (!g) return;
    g.pos = (g.pos + delta + g.cfg.size) % g.cfg.size;
    g.lastDir = delta;

    // Like a real lock: turning back against the dialled numbers scrambles the wheels.
    if (g.cfg.reset && g.found > 0) {
      if (delta !== requiredDir(g.found)) g.wrongSteps++;
      else g.wrongSteps = 0;
      if (g.wrongSteps > RESET_GRACE) {
        g.found = 0;
        g.wrongSteps = 0;
        g.onDecoy = g.decoys[0].indexOf(g.pos) >= 0;
        setNotice(g, "WHEELS RESET");
        play(SND.reset);
        state.pendingLed = RED;
        draw();
        return;
      }
    }

    g.onDecoy = g.decoys[g.found].indexOf(g.pos) >= 0;
    if (onGate(g)) {
      play(SND.clunk);
    } else if (g.onDecoy) {
      play(SND.clank);
    } else if (warmth(g) <= g.cfg.warm) {
      play(SND.warm);
      if (g.cfg.visualHint) state.pendingLed = AMBER;
    } else {
      play(SND.tick);
    }
    draw();
  };

  const lockIn = (): void => {
    const g = state.game;
    if (!g) return;
    if (onGate(g)) {
      g.found++;
      if (g.found >= g.cfg.digits) {
        finish(true);
        return;
      }
      g.onDecoy = g.decoys[g.found].indexOf(g.pos) >= 0;
      g.wrongSteps = 0;
      play(SND.latch);
      state.pendingLed = GREEN;
    } else {
      g.strikes++;
      if (g.onDecoy) setNotice(g, "FALSE GATE!");
      if (g.strikes >= MAX_STRIKES) {
        finish(false);
        return;
      }
      play(SND.wrong);
      state.pendingLed = RED;
    }
    draw();
  };

  const quit = (): void => {
    stopped = true;
    stopClock();
    stopBlink();
    stopDemo();
    void device.DisplayClear({ application_name: APP }).catch(report);
    setTimeout(unbind, 0);
  };

  const unbind = listen("input", (event) => {
    if (stopped) return;
    try {
      if (event.key === "encoder") {
        if (state.screen === "play") {
          turn(event.delta);
        } else if (state.screen === "sounds") {
          const next = Math.max(0, Math.min(SOUND_TEST.length - 1, state.soundIdx + event.delta));
          if (next !== state.soundIdx) {
            state.soundIdx = next;
            play(SOUND_TEST[next].snd);
            draw();
          }
        } else if (state.screen === "menu") {
          const next = Math.max(0, Math.min(state.saved.unlocked, state.menuLvl + event.delta));
          if (next !== state.menuLvl) {
            state.menuLvl = next;
            play(SND.tick);
            draw();
          }
        }
        return;
      }
      if (event.action !== "short") return;

      if (event.key === "back") {
        if (state.screen === "menu") quit();
        else toMenu();
        return;
      }

      // START (the big button) and OK both act.
      if (state.screen === "menu" && state.menuLvl === 0) {
        state.screen = "sounds";
        play(SOUND_TEST[state.soundIdx].snd);
        draw();
      } else if (state.screen === "sounds") {
        play(SOUND_TEST[state.soundIdx].snd);
      } else if (state.screen === "menu") {
        startLevel(state.menuLvl);
      } else if (state.screen === "play") {
        lockIn();
      } else if (state.game) {
        const lvl = state.screen === "won" ? Math.min(MAX_LEVEL, state.game.lvl + 1) : state.game.lvl;
        state.menuLvl = lvl;
        startLevel(lvl);
      }
    } catch (err) {
      report(err);
    }
  });

  draw();
}

main();
