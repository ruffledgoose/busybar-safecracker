export interface Level {
  /** Numbers in the combination. */
  readonly digits: number;
  /** Numbers on the dial (0 .. size-1). */
  readonly size: number;
  /** Distance from the target at which the click turns warm (0 = no warm clicks). */
  readonly warm: number;
  /** Warm zone also tints the number and flashes the LED. */
  readonly visualHint: boolean;
  /** Numbers must be dialled alternately right, left, right, … */
  readonly direction: boolean;
  /** False gates per number that sound like a hollow clunk. */
  readonly decoys: number;
  /** Turning back against found numbers (more than RESET_GRACE clicks) loses them all. */
  readonly reset: boolean;
}

const TABLE: readonly Level[] = [
  { digits: 3, size: 40, warm: 3, visualHint: true, direction: false, reset: false, decoys: 0 },
  { digits: 3, size: 40, warm: 2, visualHint: true, direction: false, reset: false, decoys: 0 },
  { digits: 3, size: 50, warm: 2, visualHint: false, direction: false, reset: false, decoys: 0 },
  { digits: 3, size: 60, warm: 1, visualHint: false, direction: true, reset: false, decoys: 0 },
  { digits: 4, size: 60, warm: 1, visualHint: false, direction: true, reset: false, decoys: 0 },
  { digits: 4, size: 80, warm: 1, visualHint: false, direction: true, reset: false, decoys: 1 },
  { digits: 4, size: 100, warm: 1, visualHint: false, direction: true, reset: true, decoys: 2 },
  { digits: 5, size: 100, warm: 0, visualHint: false, direction: true, reset: true, decoys: 2 },
  { digits: 5, size: 100, warm: 0, visualHint: false, direction: true, reset: true, decoys: 3 },
  { digits: 6, size: 100, warm: 0, visualHint: false, direction: true, reset: true, decoys: 3 },
  { digits: 7, size: 100, warm: 0, visualHint: false, direction: true, reset: true, decoys: 3 },
];

const ENDLESS: Level = { digits: 8, size: 100, warm: 0, visualHint: false, direction: true, reset: true, decoys: 3 };

export const MAX_LEVEL = 99;
export const MAX_STRIKES = 3;

/** Wrong-way clicks allowed after a found number before the wheels reset. */
export const RESET_GRACE = 2;

/** Level settings, 1-based. Past the table every level is the endless one. */
export function level(n: number): Level {
  return TABLE[n - 1] ?? ENDLESS;
}
