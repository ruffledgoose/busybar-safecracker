# Safecracker (`dev.ruffledgoose.safecracker`)

Crack the safe by ear. Turn the dial, listen to the clicks, and when the gate drops with a deep **klonk**, lock the number in.

## How to play

- **Dial:** turn the safe dial. Every number clicks.
  - A brighter click means you are close (early levels only).
  - A deep *klonk* means this is the number.
  - A hollow, rattling *klock* is a false gate (from level 6). It has no deep body and no settle click after it.

  Levels with false gates start with an ear test: first the real gate, then the false one. In level 6 the real gate still gets a warm click right before it; false gates never do. Locking in on a false gate counts as a miss and the back display says `FALSE GATE!`.
- **START or OK:** lock in the current number. Right → latch sound, green LED. Wrong → buzz, red LED, one miss.
- **3 misses** trip the alarm and the level starts over.
- **BACK:** back to the level menu; in the menu, quit.

From level 4 the numbers must be dialled **right, left, right, …** (chevron beside the pointer). The gate only drops when you turn the right way. From level 7 the direction is **strict**, like a real lock: turning back against the numbers you already have scrambles the wheels. After more than 2 clicks the wrong way every found number is lost (`WHEELS RESET`, no miss counted).

| Level | Numbers | Dial | Warm click | Hints on screen/LED | Direction | False gates |
|---|---|---|---|---|---|---|
| 1 | 3 | 0–39 | ±3 | yes | – | – |
| 2 | 3 | 0–39 | ±2 | yes | – | – |
| 3 | 3 | 0–49 | ±2 | – | – | – |
| 4 | 3 | 0–59 | ±1 | – | yes | – |
| 5 | 4 | 0–59 | ±1 | – | yes | – |
| 6 | 4 | 0–79 | ±1 | – | yes | 1 |
| 7 | 4 | 0–99 | ±1 | – | strict | 2 |
| 8 | 5 | 0–99 | – | – | strict | 2 |
| 9 | 5 | 0–99 | – | – | strict | 3 |
| 10 | 6 | 0–99 | – | – | strict | 3 |
| 11 | 7 | 0–99 | – | – | strict | 3 |
| 12–99 | 8 | 0–99 | – | – | strict | 3 |

The normal clicks are always there.

Levels unlock one by one; the best time per level is kept in `localStorage`.

Turn the menu left past level 1 to reach **SOUNDS**: a sound test that plays every game sound as you dial through them.

## Display

- **Front:** current number, a scrolling dial tape under a red pointer with a direction chevron beside it, and a `found/total` counter with three miss dashes below it.
- **Alarm:** `ALARM!` flashes for 4 s, then `ALARM!` and `TRY AGAIN` take turns until you press START or BACK.
- **Back:** level, found numbers, time, misses, next action.

## Sounds

The sounds are generated, not recorded: `python3 scripts/make-sounds.py` writes `src/sounds/*.snd`. The bar plays headerless PCM, signed 16-bit little-endian, mono, 48 kHz. Add `--wav <dir>` to also write `.wav` copies for listening on the Mac.

The app icons are drawn the same way: `python3 scripts/make-icons.py` writes `src/appmeta/icon_front_8x8.png` and `icon_back_11x11.png`.

## Build & install

Requires Node 24 (`nvm use 24`) and the BUSY Bar reachable.

```sh
cd apps/safecracker
npm install
npm run typecheck
npm run build
npm run app:install
npm run app:run
```
