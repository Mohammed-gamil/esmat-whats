#!/usr/bin/env python3
"""Generate real app icons (stdlib only, no dependencies).

Overwrites the 1x1 placeholder images with a proper WhatsApp-green
chat-bubble icon:
  public/icon.png       (256x256, used by the window + installer)
  public/tray-icon.png  (32x32, used by the system tray)
  public/icon.ico       (multi-size 16/32/48/256, required by Squirrel Setup.exe)

Usage: python3 scripts/generate-icons.py
"""
import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")

BG = (15, 23, 42)        # slate-900 (app background)
GREEN = (37, 211, 102)   # WhatsApp green
GREEN_DARK = (18, 140, 70)
WHITE = (255, 255, 255)


def _png_chunk(ctype, data):
    chunk = ctype + data
    return struct.pack(">I", len(data)) + chunk + struct.pack(">I", zlib.crc32(chunk) & 0xFFFFFFFF)


def write_ico(path, pngs):
    """Wrap PNG payloads (must be <=256px) into a multi-image .ico."""
    header = struct.pack("<HHH", 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries, blob = b"", b""
    for size, data in pngs:
        w = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", w, w, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
        blob += data
    with open(path, "wb") as f:
        f.write(header + entries + blob)


def draw_icon(size):
    """Render the icon pixel by pixel."""
    cx, cy = size / 2, size / 2 - size * 0.02
    radius = size * 0.34
    pixels = []
    for y in range(size):
        row = []
        for x in range(size):
            # Rounded-square background
            r = size * 0.22
            nx, ny = min(x, size - 1 - x), min(y, size - 1 - y)
            in_bg = nx >= 0 and ny >= 0 and (nx >= r or ny >= r or
                                             math.hypot(max(0.0, r - nx), max(0.0, r - ny)) <= r)
            if not in_bg:
                row.append((BG[0], BG[1], BG[2], 0))
                continue
            # Vertical green gradient on the badge circle
            d = math.hypot(x - cx, y - cy) / radius
            if d <= 1.0:
                t = max(0.0, min(1.0, (y - (cy - radius)) / (2 * radius)))
                g = tuple(int(GREEN[i] + (GREEN_DARK[i] - GREEN[i]) * t) for i in range(3))
                # White chat bubble: circle + tail
                bdx, bdy = (x - cx) / radius, (y - cy) / radius
                in_bubble = (bdx ** 2 + bdy ** 2) <= 0.30
                tail = (bdx > -0.05 and bdx < 0.30 and bdy > 0.30 and bdy < 0.75
                        and bdy < 0.30 + (0.35 - bdx) * 1.1)
                # Three dots inside the bubble
                dot = any(math.hypot(bdx - dx, bdy + 0.05) < 0.075 for dx in (-0.28, 0.0, 0.28))
                if tail:
                    row.append((WHITE[0], WHITE[1], WHITE[2], 255))
                elif in_bubble and not dot:
                    row.append((WHITE[0], WHITE[1], WHITE[2], 255))
                elif in_bubble and dot:
                    row.append((g[0], g[1], g[2], 255))
                else:
                    # soft edge anti-alias
                    a = 255 if d < 0.96 else int(255 * (1.0 - d) / 0.04)
                    row.append((g[0], g[1], g[2], a))
            else:
                a = 255 if d > 1.04 else int(255 * (d - 1.0) / 0.04)
                row.append((BG[0], BG[1], BG[2], 255 - a if a < 255 else 255))
            # end background handling
        pixels.append(row)
    return pixels


def render(size):
    pixels = draw_icon(size)
    raw = b"".join(b"\x00" + b"".join(struct.pack("BBBB", *px) for px in row) for row in pixels)
    png = (b"\x89PNG\r\n\x1a\n"
           + _png_chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
           + _png_chunk(b"IDAT", zlib.compress(raw, 9))
           + _png_chunk(b"IEND", b""))
    return png


def main():
    os.makedirs(PUBLIC, exist_ok=True)
    for name, size in (("icon.png", 256), ("tray-icon.png", 32)):
        data = render(size)
        with open(os.path.join(PUBLIC, name), "wb") as f:
            f.write(data)
        print(f"[icons] wrote public/{name} ({size}x{size})")
    ico_parts = [(s, render(s)) for s in (16, 32, 48, 256)]
    write_ico(os.path.join(PUBLIC, "icon.ico"), ico_parts)
    print("[icons] wrote public/icon.ico (16/32/48/256)")


if __name__ == "__main__":
    main()
