#!/usr/bin/env python3
"""Fondo musicale generato con ffmpeg: neutro, regolare, da video istituzionale.

Uso: python build/musica.py --ffmpeg ffmpeg.exe --stile impulso|disteso --durata 40 --out fondo.wav

Nessun campione esterno: solo sintesi additiva (seni) con inviluppi. Progressione Do, La minore,
Fa, Sol in Do maggiore, 96 battiti al minuto. Lo stile "impulso" aggiunge un arpeggio pizzicato
e un basso sui battiti; "disteso" tiene solo gli accordi con un battito morbido.
"""
import argparse
import os
import subprocess
import tempfile

BPM = 96
ACCORDI = {
    "do": [130.81, 164.81, 196.00, 261.63, 329.63],
    "lam": [110.00, 164.81, 220.00, 261.63, 329.63],
    "fa": [87.31, 174.61, 220.00, 261.63, 349.23],
    "sol": [98.00, 146.83, 196.00, 246.94, 293.66],
}
SEQUENZA = ["do", "lam", "fa", "sol"]


def espressione(freq, stile, bpm=BPM):
    b = bpm / 60.0  # battiti al secondo
    if stile == "vitale":
        # Accordi luminosi in ottava media, con respiro lento
        pad = "+".join(f"0.07*sin(2*PI*{f*2}*t)" for f in freq[1:])
        pad = f"({pad})*(0.9+0.1*sin(2*PI*0.3*t))"
        # Basso: nota sul battito e ripetizione in levare (ottavi), piu' corta
        basso = f"0.20*sin(2*PI*{freq[0]}*t)*exp(-mod(t*{b*2},1)*6)*(0.75+0.25*eq(floor(mod(t*{b*2},2)),0))"
        # Arpeggio in sedicesimi su sei note (accordo + ottava), brillante
        note = [f * 2 for f in freq[1:]] + [freq[1] * 4, freq[2] * 4]
        n = len(note)
        sel = "+".join(f"if(eq(floor(mod(t*{b*4},{n})),{i}),sin(2*PI*{nt}*t),0)" for i, nt in enumerate(note))
        arp = f"0.11*({sel})*exp(-mod(t*{b*4},1)*5)"
        # Battito: colpo secco sul battito, colpo piu' leggero in levare (come un rim-click)
        tick = (f"0.07*sin(2*PI*2200*t)*exp(-mod(t*{b},1)*70)"
                f"+0.035*sin(2*PI*3300*t)*exp(-mod(t*{b}+0.5,1)*90)")
        return f"{pad}+{basso}+{arp}+{tick}"
    # Accordi tenuti, con lieve respiro
    pad = "+".join(f"0.09*sin(2*PI*{f}*t)" for f in freq[1:])
    pad = f"({pad})*(0.85+0.15*sin(2*PI*0.2*t))"
    # Battito morbido: seno basso con inviluppo per battito
    basso = f"0.22*sin(2*PI*{freq[0]}*t)*exp(-mod(t*{b},1)*5)"
    if stile == "disteso":
        return f"{pad}+{basso}"
    # Arpeggio pizzicato: una nota per ottavo, sulle note dell'accordo in ottava alta
    note = [f * 2 for f in freq[1:5]]
    sel = "+".join(f"if(eq(floor(mod(t*{b*2},4)),{i}),sin(2*PI*{n}*t),0)" for i, n in enumerate(note))
    arp = f"0.14*({sel})*exp(-mod(t*{b*2},1)*7)"
    # Battito secco leggero (rumore filtrato non disponibile: usiamo un seno alto brevissimo)
    tick = f"0.05*sin(2*PI*1800*t)*exp(-mod(t*{b},1)*60)"
    return f"{pad}+{basso}+{arp}+{tick}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", required=True)
    ap.add_argument("--stile", choices=["impulso", "disteso", "vitale"], default="vitale")
    ap.add_argument("--durata", type=float, default=40.0)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    bpm = 116 if args.stile == "vitale" else BPM
    sequenza = ["do", "sol", "lam", "fa"] if args.stile == "vitale" else SEQUENZA
    sec_accordo = 4 * 60.0 / bpm * (1 if args.stile == "vitale" else 2)  # una o due battute per accordo
    lavoro = tempfile.mkdtemp(prefix="fondo-")
    pezzi = []
    for i, nome in enumerate(sequenza):
        p = os.path.join(lavoro, f"a{i}.wav")
        subprocess.run([args.ffmpeg, "-y", "-v", "error", "-f", "lavfi",
                        "-i", f"aevalsrc=exprs='{espressione(ACCORDI[nome], args.stile, bpm)}':s=44100:d={sec_accordo}",
                        "-af", "lowpass=f=4200" if args.stile == "vitale" else "lowpass=f=2400", p], check=True)
        pezzi.append(p)
    lista = os.path.join(lavoro, "lista.txt")
    with open(lista, "w", encoding="utf-8") as f:
        for p in pezzi:
            f.write(f"file '{p}'\n")
    giro = os.path.join(lavoro, "giro.wav")
    subprocess.run([args.ffmpeg, "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", lista, "-c:a", "pcm_s16le", giro], check=True)
    subprocess.run([args.ffmpeg, "-y", "-v", "error", "-stream_loop", "-1", "-i", giro, "-t", str(args.durata),
                    "-af", "afade=t=in:d=2,afade=t=out:st=" + str(max(0, args.durata - 3)) + ":d=3",
                    args.out], check=True)
    print("Scritto", args.out)


if __name__ == "__main__":
    main()
