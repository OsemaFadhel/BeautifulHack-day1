#!/usr/bin/env python3
"""Genera le icone della PWA (SVG e PNG 192/512) senza librerie esterne.

Uso: python build/genera_icone.py
Disegno: quadrato verde con angoli arrotondati, anello bianco e segno di spunta.
"""
import math
import os
import struct
import zlib

QUI = os.path.dirname(os.path.abspath(__file__))
DEST = os.path.normpath(os.path.join(QUI, "..", "app", "icone"))
VERDE = (0x0B, 0x5C, 0x5C)
BIANCO = (255, 255, 255)

SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect x="0" y="0" width="48" height="48" rx="11" fill="#0b5c5c"/>
  <circle cx="24" cy="24" r="13" fill="none" stroke="#fff" stroke-width="4"/>
  <path d="M16.5 24.5 22 30 32 18.5" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
"""


def dist_segmento(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def pixel(x, y, n):
    """Colore del pixel (x, y) per un'icona di lato n, coordinate in unita' 0..48."""
    u = (x + 0.5) * 48.0 / n
    v = (y + 0.5) * 48.0 / n
    # quadrato arrotondato: fuori dagli angoli e' trasparente
    r = 11.0
    cx = min(max(u, r), 48 - r)
    cy = min(max(v, r), 48 - r)
    if math.hypot(u - cx, v - cy) > r:
        return (0, 0, 0, 0)
    # anello
    d = math.hypot(u - 24, v - 24)
    if 11.0 <= d <= 15.0:
        return BIANCO + (255,)
    # spunta
    if dist_segmento(u, v, 16.5, 24.5, 22, 30) <= 2.0 or dist_segmento(u, v, 22, 30, 32, 18.5) <= 2.0:
        return BIANCO + (255,)
    return VERDE + (255,)


def png(n, path):
    righe = []
    for y in range(n):
        riga = bytearray([0])
        for x in range(n):
            riga.extend(pixel(x, y, n))
        righe.append(bytes(riga))
    raw = b"".join(righe)

    def chunk(tipo, dati):
        c = tipo + dati
        return struct.pack(">I", len(dati)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(raw, 9)))
        f.write(chunk(b"IEND", b""))


def main():
    os.makedirs(DEST, exist_ok=True)
    with open(os.path.join(DEST, "icona.svg"), "w", encoding="utf-8") as f:
        f.write(SVG)
    for n in (192, 512):
        png(n, os.path.join(DEST, f"icona-{n}.png"))
    print("Icone scritte in", DEST)


if __name__ == "__main__":
    main()
