#!/usr/bin/env python3
"""Draws the Safecracker app icons (a safe with a dial) as PNGs.

    python3 scripts/make-icons.py

Front: 8x8 RGBA. Back: 11x11 grayscale. Same formats as the other apps.
"""

import os
import struct
import zlib

APPMETA = os.path.join(os.path.dirname(__file__), "..", "src", "appmeta")

# Front palette (RGBA), shaded like the other apps' icons. "." is transparent.
FRONT_COLORS = {
    ".": (0, 0, 0, 0),
    "A": (0x5B, 0x95, 0xD6, 0xFF),  # lit edge
    "B": (0x35, 0x6C, 0xB0, 0xFF),  # door
    "D": (0x1F, 0x44, 0x7A, 0xFF),  # shadow edge
    "G": (0xFF, 0xC8, 0x3D, 0xFF),  # dial
    "g": (0x9A, 0x9A, 0x77, 0xFF),  # dial corner, half gold half door: rounds it off
    "R": (0xFF, 0x4B, 0x3A, 0xFF),  # dial pointer
    "H": (0xDD, 0xE6, 0xF2, 0xFF),  # handle
}

FRONT = [
    ".AAAAAA.",
    "ABBBBBBD",
    "AgRGgBBD",
    "AGGGGBHD",
    "AGGGGBHD",
    "AgGGgBBD",
    "ABBBBBBD",
    ".DDDDDD.",
]

# Back palette (grayscale).
BACK_COLORS = {".": 0, "F": 200, "B": 110, "S": 60, "r": 255, "c": 30, "p": 255, "H": 230}

BACK = [
    ".FFFFFFFFF.",
    "FBBBBBBBBBS",
    "FBBBBBBBBBS",
    "FBBrrrBBBBS",
    "FBrcpcrBHBS",
    "FBrcccrBHBS",
    "FBrcccrBHBS",
    "FBBrrrBBBBS",
    "FBBBBBBBBBS",
    "FBBBBBBBBBS",
    ".SSSSSSSSS.",
]


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def write_png(path, width, height, color_type, rows):
    raw = b"".join(b"\0" + row for row in rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def main():
    assert all(len(r) == 8 for r in FRONT) and len(FRONT) == 8
    assert all(len(r) == 11 for r in BACK) and len(BACK) == 11
    front_rows = [b"".join(bytes(FRONT_COLORS[c]) for c in r) for r in FRONT]
    write_png(os.path.join(APPMETA, "icon_front_8x8.png"), 8, 8, 6, front_rows)
    back_rows = [bytes(BACK_COLORS[c] for c in r) for r in BACK]
    write_png(os.path.join(APPMETA, "icon_back_11x11.png"), 11, 11, 0, back_rows)
    print("icon_front_8x8.png, icon_back_11x11.png written")


if __name__ == "__main__":
    main()
