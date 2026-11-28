#!/usr/bin/env python3
"""Generates the Safecracker sounds as BUSY Bar .snd files.

The bar plays headerless PCM: signed 16-bit little-endian, mono, 48 kHz
(measured against the stock sounds). Run from the app folder:

    python3 scripts/make-sounds.py

Writes src/sounds/*.snd and, for listening on the Mac, scratch .wav copies
when --wav DIR is given.
"""

import math
import os
import random
import struct
import sys
import wave

RATE = 48000
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "sounds")

rng = random.Random(7)  # deterministic output


def silence(ms):
    return [0.0] * int(RATE * ms / 1000)


def damped(freq, ms, decay, amp=1.0, phase=0.0):
    n = int(RATE * ms / 1000)
    return [amp * math.exp(-i / RATE * decay) * math.sin(2 * math.pi * freq * i / RATE + phase) for i in range(n)]


def noise(ms, decay, amp=1.0):
    n = int(RATE * ms / 1000)
    return [amp * math.exp(-i / RATE * decay) * (rng.random() * 2 - 1) for i in range(n)]


def mix(*parts):
    n = max(len(p) for p in parts)
    out = [0.0] * n
    for p in parts:
        for i, v in enumerate(p):
            out[i] += v
    return out


def at(ms, part, total=None):
    """Places a part at an offset (ms) inside a buffer."""
    return silence(ms) + part


def concat(*parts):
    out = []
    for p in parts:
        out += p
    return out


def fade(buf, in_ms=1.0, out_ms=4.0):
    n_in = int(RATE * in_ms / 1000)
    n_out = int(RATE * out_ms / 1000)
    for i in range(min(n_in, len(buf))):
        buf[i] *= i / n_in
    for i in range(min(n_out, len(buf))):
        buf[-1 - i] *= i / n_out
    return buf


def normalize(buf, peak):
    m = max(abs(v) for v in buf) or 1.0
    return [v / m * peak for v in buf]


def tick():
    """Soft mechanical detent click."""
    return normalize(mix(noise(6, 900, 0.6), damped(2600, 22, 260, 0.8), damped(5200, 10, 600, 0.3)), 0.32)


def tick_warm():
    """Brighter, slightly fuller click: you are close."""
    return normalize(mix(noise(7, 700, 0.5), damped(3400, 28, 200, 0.9), damped(1700, 30, 160, 0.4)), 0.5)


def clunk():
    """Real gate: a deep drop, then the fence settles with a small metal click."""
    body = mix(damped(150, 120, 38, 1.0), damped(310, 90, 55, 0.5), damped(900, 40, 120, 0.35), noise(10, 500, 0.5))
    settle = mix(noise(4, 1500, 0.5), damped(3100, 18, 300, 0.6))
    return normalize(mix(body, at(55, settle)), 0.95)


def clank():
    """False gate: no deep body, a hollow wooden knock that rattles twice."""
    knock = mix(damped(520, 70, 60, 0.9), damped(1180, 45, 110, 0.5), noise(6, 900, 0.35))
    rattle = mix(damped(760, 30, 160, 0.5), noise(4, 1200, 0.3))
    return normalize(mix(knock, at(35, rattle), at(65, [v * 0.6 for v in rattle])), 0.7)


def reset():
    """Wheels scramble: a fast run of clicks slowing down, then a dull thud."""
    out = []
    gap = 14.0
    for k in range(14):
        c = mix(noise(4, 1400, 0.5), damped(2400 - k * 70, 14, 320, 0.7))
        out += [v * (1 - k / 18) for v in c] + silence(gap)
        gap *= 1.12
    thud = mix(damped(120, 140, 30, 1.0), noise(10, 400, 0.4))
    return normalize(out + thud, 0.8)


def latch():
    """Number locked in correctly: two short clacks with a little metal ring."""
    c = mix(noise(5, 1200, 0.7), damped(1800, 25, 180, 0.8))
    ring = damped(1240, 260, 14, 0.25)
    buf = mix(c, at(70, c), at(70, ring))
    return normalize(buf, 0.75)


def wrong():
    """Wrong number: a dull buzz."""
    n = int(RATE * 0.28)
    buf = []
    for i in range(n):
        t = i / RATE
        v = math.copysign(1.0, math.sin(2 * math.pi * 110 * t)) * 0.5 + math.sin(2 * math.pi * 165 * t) * 0.5
        buf.append(v * (1 - t / 0.28) ** 0.5)
    return normalize(buf, 0.6)


def alarm():
    """Alarm: alternating two-tone siren."""
    out = []
    for k in range(6):
        f = 960 if k % 2 == 0 else 720
        n = int(RATE * 0.16)
        seg = [math.copysign(1.0, math.sin(2 * math.pi * f * i / RATE)) * 0.6 + math.sin(2 * math.pi * f * 2 * i / RATE) * 0.2 for i in range(n)]
        out += fade(seg, 2, 6)
    return normalize(out, 0.7)


def opened():
    """Door opens: three bolts retract, then a creak rises."""
    bolt = mix(damped(180, 110, 40, 1.0), damped(700, 50, 90, 0.4), noise(12, 400, 0.5))
    n = int(RATE * 0.55)
    creak = []
    phase = 0.0
    for i in range(n):
        t = i / n
        f = 340 + 260 * t + 30 * math.sin(2 * math.pi * 9 * t)
        phase += 2 * math.pi * f / RATE
        grit = 0.6 + 0.4 * (rng.random())
        creak.append(math.sin(phase) * grit * math.sin(math.pi * t) * 0.35)
    buf = mix(bolt, at(140, bolt), at(280, bolt), at(430, creak))
    return normalize(buf, 0.9)


SOUNDS = {
    "tick": tick,
    "tick_warm": tick_warm,
    "clunk": clunk,
    "clank": clank,
    "latch": latch,
    "reset": reset,
    "wrong": wrong,
    "alarm": alarm,
    "open": opened,
}


def to_pcm(buf):
    buf = fade(list(buf))
    return b"".join(struct.pack("<h", max(-32767, min(32767, int(v * 32767)))) for v in buf)


def main():
    wav_dir = None
    if "--wav" in sys.argv:
        wav_dir = sys.argv[sys.argv.index("--wav") + 1]
        os.makedirs(wav_dir, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    for name, fn in SOUNDS.items():
        pcm = to_pcm(fn())
        with open(os.path.join(OUT, f"{name}.snd"), "wb") as f:
            f.write(pcm)
        if wav_dir:
            with wave.open(os.path.join(wav_dir, f"{name}.wav"), "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(RATE)
                w.writeframes(pcm)
        print(f"{name}.snd  {len(pcm)} bytes")


if __name__ == "__main__":
    main()
