#!/usr/bin/env python3
"""Genera le icone della PWA (SVG e PNG 192/512) senza librerie esterne.

Uso: python build/genera_icone.py
Disegno: logo Cum Cura, cinque tratti blu su fondo bianco, ognuno con un filo bianco attorno.
"""
import math
import os
import struct
import zlib

QUI = os.path.dirname(os.path.abspath(__file__))
DEST = os.path.normpath(os.path.join(QUI, "..", "app", "icone"))
BLU = (0x00, 0x39, 0xA6)
BIANCO = (255, 255, 255)

SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 88" width="880" height="880">
<title>Cum Cura</title>
<rect width="88" height="88" fill="#FFFFFF"/>
<g transform="translate(7 11.3) scale(0.74)" fill="none" stroke-linecap="round" stroke-linejoin="round">
<path d="M25.2 44 V52 A24.4 24.4 0 0 0 49.6 76.4 H48.7" stroke="#FFFFFF" stroke-width="12.60"/><path d="M25.2 44 V52 A24.4 24.4 0 0 0 49.6 76.4 H48.7" stroke="#0039A6" stroke-width="10.8"/>
<path d="M37.6 22 V52 A12.0 12.0 0 0 0 49.6 64.0 H48.7" stroke="#FFFFFF" stroke-width="12.60"/><path d="M37.6 22 V52 A12.0 12.0 0 0 0 49.6 64.0 H48.7" stroke="#0039A6" stroke-width="10.8"/>
<path d="M62.4 16 V52 A12.0 12.0 0 0 1 50.4 64.0 H51.3" stroke="#FFFFFF" stroke-width="12.60"/><path d="M62.4 16 V52 A12.0 12.0 0 0 1 50.4 64.0 H51.3" stroke="#0039A6" stroke-width="10.8"/>
<path d="M74.8 28 V52 A24.4 24.4 0 0 1 50.4 76.4 H51.3" stroke="#FFFFFF" stroke-width="12.60"/><path d="M74.8 28 V52 A24.4 24.4 0 0 1 50.4 76.4 H51.3" stroke="#0039A6" stroke-width="10.8"/>
<path d="M50 12 V51.6" stroke="#FFFFFF" stroke-width="12.60"/><path d="M50 12 V51.6" stroke="#0039A6" stroke-width="10.8"/>
</g></svg>
"""

# Stessa geometria dell'SVG: riquadro 88, gruppo spostato di (7, 11.3) e scalato di 0.74
LATO, DX, DY, SCALA = 88.0, 7.0, 11.3, 0.74
MEZZO_FILO, MEZZO_TRATTO = 12.60 / 2, 10.8 / 2
# Tratti nell'ordine di disegno: (x, y iniziale, y finale, curva).
# curva = (centro x, raggio, x finale): quarto di cerchio verso il basso, poi il breve tratto orizzontale.
TRATTI = [
    (25.2, 44.0, 52.0, (49.6, 24.4, 48.7)),
    (37.6, 22.0, 52.0, (49.6, 12.0, 48.7)),
    (62.4, 16.0, 52.0, (50.4, 12.0, 51.3)),
    (74.8, 28.0, 52.0, (50.4, 24.4, 51.3)),
    (50.0, 12.0, 51.6, None),
]


def dist_segmento(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / (vx * vx + vy * vy)))
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def dist_tratto(px, py, x, y0, y1, curva):
    d = dist_segmento(px, py, x, y0, x, y1)
    if curva:
        cx, r, xf = curva
        # quarto di cerchio: sotto il centro, dal lato del tratto verticale
        if py >= y1 and (px - cx) * (x - cx) >= 0:
            d = min(d, abs(math.hypot(px - cx, py - y1) - r))
        d = min(d, dist_segmento(px, py, cx, y1 + r, xf, y1 + r))
    return d


def pixel(x, y, n):
    """Colore del pixel (x, y) per un'icona di lato n, con i bordi sfumati (antialias)."""
    passo = LATO / n / SCALA  # lato di un pixel nelle coordinate del gruppo
    px = ((x + 0.5) * LATO / n - DX) / SCALA
    py = ((y + 0.5) * LATO / n - DY) / SCALA
    colore = BIANCO
    for tratto in TRATTI:
        d = dist_tratto(px, py, *tratto)
        for mezzo, tinta in ((MEZZO_FILO, BIANCO), (MEZZO_TRATTO, BLU)):
            a = max(0.0, min(1.0, 0.5 + (mezzo - d) / passo))
            if a:
                colore = tuple(c + (t - c) * a for c, t in zip(colore, tinta))
    return tuple(int(c + 0.5) for c in colore) + (255,)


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
