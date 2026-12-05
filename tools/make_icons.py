"""Generate the PWA PNG icons (pure stdlib). Run: python tools/make_icons.py"""
import math
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")

C1 = (0x4F, 0x7D, 0xFF)
C2 = (0x9A, 0x5C, 0xFF)
COIN = (0x1B, 0xAF, 0x7A)


def rrect(px, py, cx, cy, hw, hh, r):
    qx, qy = abs(px - cx) - hw + r, abs(py - cy) - hh + r
    return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r


def blend(dst, src, a):
    return tuple(d + (s - d) * a for d, s in zip(dst, src))


def render(size, maskable=False, opaque=False):
    rows = []
    s = float(size)
    k = 0.78 if maskable else 1.0  # glyph scale (maskable keeps glyph in the safe zone)
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            u, v = (x + 0.5) / s, (y + 0.5) / s
            t = (u + v) / 2
            bg = tuple(a + (b - a) * t for a, b in zip(C1, C2))
            if maskable or opaque:
                alpha = 1.0
            else:
                d = rrect(u, v, 0.5, 0.5, 0.5, 0.5, 0.225) * s
                alpha = min(max(0.5 - d, 0), 1)
            col = bg
            # glass highlight on the top half
            col = blend(col, (255, 255, 255), 0.10 * max(0.0, 1 - v * 1.6))
            gu, gv = 0.5 + (u - 0.5) / k, 0.5 + (v - 0.5) / k
            # card
            d = rrect(gu, gv, 0.5, 0.53, 0.29, 0.20, 0.06) * s / (1 / k)
            a = min(max(0.5 - d, 0), 1)
            col = blend(col, (255, 255, 255), a * 0.96)
            # stripe
            if a > 0:
                d2 = max(abs(gv - 0.44) - 0.035, abs(gu - 0.5) - 0.29) * s * k
                a2 = min(max(0.5 - d2, 0), 1) * a
                col = blend(col, bg, a2 * 0.85)
            # coin
            d3 = (math.hypot(gu - 0.66, gv - 0.6) - 0.055) * s * k
            a3 = min(max(0.5 - d3, 0), 1)
            col = blend(col, COIN, a3)
            row += bytes([int(round(c)) for c in col]) + bytes([int(round(alpha * 255))])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, size, kw in [("icon-192.png", 192, {}), ("icon-512.png", 512, {}),
                           ("icon-maskable-512.png", 512, {"maskable": True}),
                           ("apple-touch-icon.png", 180, {"opaque": True})]:
        with open(os.path.join(OUT, name), "wb") as f:
            f.write(render(size, **kw))
        print("wrote", name)
