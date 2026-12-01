#!/usr/bin/env python3
"""Produce il video esplicativo "Cum Cura" (MP4 1280x720) a partire da docs/video/video.html.

Versione con meno pause: la scena finisce mezzo secondo dopo la voce, lettura al +6%.

Passi:
  1. voce narrante per ogni scena con la sintesi vocale di Windows (System.Speech, voce italiana);
  2. fotogrammi di ogni scena catturati con Chrome headless a tempo virtuale (le animazioni CSS
     avanzano in modo deterministico);
  3. montaggio con ffmpeg: ogni scena dura quanto la sua narrazione, dissolvenza tra le scene,
     audio unito.

Uso (Windows):
  python build/crea_video.py --ffmpeg "C:\\percorso\\ffmpeg.exe" [--chrome "..."] [--voce "Microsoft Elsa"]
                             [--url http://localhost:8001/docs/video/video.html] [--out docs/video/cum-cura.mp4]

Serve un server locale che serva la RADICE del repo (es. python -m http.server 8001 dalla radice).
Solo libreria standard. Strumenti esterni: ffmpeg (GPL), Chrome, sintesi vocale di Windows.
"""
import argparse
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile
import wave

QUI = os.path.dirname(os.path.abspath(__file__))
RADICE = os.path.normpath(os.path.join(QUI, "..", ".."))  # radice del repo: docs/video/.. /..

# Narrazione per scena: la didascalia e' nel video, qui la voce dice qualcosa in piu'
NARRAZIONE = [
    "Hai letto che una nuova terapia è stata approvata. Bene. Ma quando arriva davvero a chi la aspetta? "
    "Tra l'approvazione e la prima prescrizione passano mesi, a volte anni. E in quel tempo, di solito, "
    "nessuno ti dice a che punto siamo.",
    "Il percorso ha quattro tappe: l'Europa autorizza il farmaco, il farmaco arriva in Italia, il Servizio "
    "sanitario decide di rimborsarlo, e infine le strutture della tua regione vengono abilitate a prescriverlo. "
    "Sono informazioni pubbliche. Ma stanno in quattro liste diverse, scritte per gli addetti ai lavori.",
    "Dov'è la mia cura? le mette insieme per te. Primo passo: cerca la terapia. Scrivi il principio attivo, "
    "cioè il nome che leggi sulla prescrizione. Niente marchi, niente pubblicità.",
    "Secondo passo: scegli la malattia e la regione. Lo stesso farmaco può essere rimborsato per più malattie, "
    "con tempi diversi. La regione la scegli tu da un elenco: niente GPS, niente dati personali.",
    "Terzo passo: leggi le tappe. Ogni tappa te la spieghiamo in tre righe, con la data e il collegamento alla "
    "lista ufficiale di AIFA. Se una tappa è ferma, te lo diciamo, con la data in cui l'abbiamo controllata. "
    "Non inventiamo il perché e non facciamo classifiche.",
    "Alla fine hai un foglio da portare al medico: le tappe, le strutture abilitate nella tua regione, le fonti "
    "e tre domande da fare durante il colloquio. Lo scarichi in PDF, anche senza rete.",
    "Dov'è la mia cura? non prende il posto del medico: ti aiuta ad arrivarci preparato. Dati aperti di AIFA, "
    "codice aperto, nessun dato personale. In emergenza chiama il 112.",
]

VELOCITA = "+6%"   # edge-tts: velocita' di lettura (es. -8%, +5%)
TONO = "+3Hz"      # edge-tts: tono (es. +0Hz, +4Hz)
COPIONE = os.path.join(QUI, "copione.md")
VIDEO_HTML = os.path.join(QUI, "video.html")


def leggi_copione(path):
    """Legge video/copione.md: scene (didascalia, voce) e pronunce. Se manca, usa NARRAZIONE."""
    if not os.path.exists(path):
        return None, [], {}
    testo = open(path, encoding="utf-8").read()
    scene = []
    for blocco in re.split(r"^## Scena ", testo, flags=re.M)[1:]:
        did = re.search(r"\*\*Didascalia:\*\*\s*(.+)", blocco)
        voce = re.search(r"\*\*Voce:\*\*\s*(.+)", blocco)
        if voce:
            scene.append({"didascalia": (did.group(1).strip() if did else ""), "voce": voce.group(1).strip()})
    pronunce = {}
    m = re.search(r"^## Pronunce(.*)", testo, flags=re.M | re.S)
    if m:
        for riga in m.group(1).splitlines():
            r = re.match(r"\s*-\s*(.+?)\s*=\s*(.+?)\s*$", riga)
            if r:
                pronunce[r.group(1)] = r.group(2)
    return scene, [s["voce"] for s in scene], pronunce


def applica_pronunce(testo, pronunce):
    for grafia, lettura in sorted(pronunce.items(), key=lambda kv: -len(kv[0])):
        testo = re.sub(r"(?<![\w])" + re.escape(grafia) + r"(?![\w])", lettura, testo)
    return testo


def aggiorna_didascalie(scene):
    """Scrive le didascalie del copione dentro app/video.html, in ordine di scena."""
    if not scene or not os.path.exists(VIDEO_HTML):
        return
    s = open(VIDEO_HTML, encoding="utf-8").read()
    parti = re.split(r'(<p class="didascalia">)(.*?)(</p>)', s, flags=re.S)
    # parti: [prima, apertura, testo, chiusura, ..., ultima]
    k = 0
    for i in range(2, len(parti), 4):
        if k < len(scene) and scene[k]["didascalia"]:
            parti[i] = html.escape(scene[k]["didascalia"], quote=False)
        k += 1
    open(VIDEO_HTML, "w", encoding="utf-8").write("".join(parti))


def genera_musica(ffmpeg, lavoro):
    """Sottofondo generato: quattro accordi morbidi (Do, La minore, Fa, Sol) in dissolvenza, da ripetere."""
    accordi = [[130.81, 164.81, 196.00, 293.66], [110.00, 164.81, 261.63, 246.94],
               [87.31, 220.00, 261.63, 329.63], [98.00, 246.94, 293.66, 440.00]]
    pezzi = []
    for i, freq in enumerate(accordi):
        espr = "+".join(f"0.18*sin(2*PI*{f}*t)*(1-0.3*sin(2*PI*0.25*t))" for f in freq)
        p = os.path.join(lavoro, f"accordo{i}.wav")
        subprocess.run([ffmpeg, "-y", "-v", "error", "-f", "lavfi", "-i", f"aevalsrc={espr}:s=44100:d=10",
                        "-af", "lowpass=f=900,afade=t=in:d=2,afade=t=out:st=8:d=2", p], check=True)
        pezzi.append(p)
    lista = os.path.join(lavoro, "musica.txt")
    with open(lista, "w", encoding="utf-8") as f:
        for p in pezzi:
            f.write(f"file '{p}'\n")
    out = os.path.join(lavoro, "musica.wav")
    subprocess.run([ffmpeg, "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", lista, "-c:a", "pcm_s16le", out], check=True)
    return out


def aggiungi_musica(ffmpeg, video, musica, durata, volume, out):
    filtro = (f"[1:a]volume={volume},afade=t=in:d=3,afade=t=out:st={max(0, durata - 4):.2f}:d=4[m];"
              f"[0:a][m]amix=inputs=2:duration=first:normalize=0[a]")
    subprocess.run([ffmpeg, "-y", "-v", "error", "-i", video, "-stream_loop", "-1", "-i", musica,
                    "-filter_complex", filtro, "-map", "0:v", "-map", "[a]", "-c:v", "copy",
                    "-c:a", "aac", "-b:a", "160k", "-t", f"{durata:.3f}", "-movflags", "+faststart", out], check=True)


FPS_CATTURA = 2.5     # fotogrammi al secondo nella parte animata della scena
SECONDI_ANIMATI = 4.8  # oltre questo tempo la scena e' ferma: si tiene l'ultimo fotogramma
DISSOLVENZA = 0.4


def durata_wav(path):
    with wave.open(path, "rb") as w:
        return w.getnframes() / float(w.getframerate())


def sintetizza(testo, voce, path, motore="sapi", ffmpeg=None):
    """Scrive un WAV con la voce scelta.

    motore "sapi": sintesi vocale di Windows (offline, voce piatta).
    motore "edge": voci neurali di Microsoft Edge tramite la libreria open source edge-tts
                   (pip install edge-tts). Il testo viene inviato al servizio Microsoft.
                   Voci italiane: it-IT-IsabellaNeural, it-IT-DiegoNeural, it-IT-ElsaNeural.
    """
    if motore == "edge":
        mp3 = path[:-4] + ".mp3"
        subprocess.run([sys.executable, "-m", "edge_tts", "--voice", voce, f"--rate={VELOCITA}", f"--pitch={TONO}",
                        "--text", testo, "--write-media", mp3], check=True)
        subprocess.run([ffmpeg, "-y", "-v", "error", "-i", mp3, "-ar", "44100", "-ac", "1", path], check=True)
        return
    testo_ps = testo.replace("'", "''")
    script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"try {{ $s.SelectVoice('{voce}') }} catch {{ }}; "
        "$s.Rate = -1; "
        f"$s.SetOutputToWaveFile('{path}'); "
        f"$s.Speak('{testo_ps}'); $s.Dispose()"
    )
    subprocess.run(["powershell", "-NoProfile", "-Command", script], check=True)


def cattura(chrome, url, scena, ms, path):
    subprocess.run([
        chrome, "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
        "--force-device-scale-factor=1", "--window-size=1280,720",
        f"--virtual-time-budget={ms}", f"--screenshot={path}",
        f"{url}?scena={scena}&auto=1&pieno=1",
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    global VELOCITA, TONO
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", required=True)
    ap.add_argument("--chrome", default=r"C:\Program Files\Google\Chrome\Application\chrome.exe")
    ap.add_argument("--voce", default=None, help="SAPI: 'Microsoft Elsa'; edge: 'it-IT-IsabellaNeural'")
    ap.add_argument("--motore", choices=["sapi", "edge"], default="sapi")
    ap.add_argument("--url", default="http://localhost:8001/docs/video/video.html")
    ap.add_argument("--out", default=os.path.join(QUI, "cum-cura.mp4"))
    ap.add_argument("--senza-voce", action="store_true")
    ap.add_argument("--musica", default="auto", help="'auto' (sottofondo generato), 'impulso', 'disteso', 'no', oppure il percorso di un file audio")
    ap.add_argument("--volume-musica", type=float, default=0.16)
    ap.add_argument("--copione", default=COPIONE)
    ap.add_argument("--velocita", default=VELOCITA, help="edge: es. -8%%, +5%%")
    ap.add_argument("--tono", default=TONO, help="edge: es. +0Hz, +4Hz")
    args = ap.parse_args()
    VELOCITA, TONO = args.velocita, args.tono

    scene, narrazione, pronunce = leggi_copione(args.copione)
    if narrazione:
        NARRAZIONE[:] = narrazione
        aggiorna_didascalie(scene)
        print(f"Copione: {len(narrazione)} scene, {len(pronunce)} pronunce")

    if not args.voce:
        args.voce = "it-IT-IsabellaNeural" if args.motore == "edge" else "Microsoft Elsa"
    lavoro = tempfile.mkdtemp(prefix="cura-video-")
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    n_scene = len(NARRAZIONE)
    durate = []

    # 1. Voce
    for i, testo in enumerate(NARRAZIONE, 1):
        wav = os.path.join(lavoro, f"voce{i}.wav")
        if args.senza_voce:
            durate.append(9.0)
            continue
        print(f"Voce scena {i}...")
        sintetizza(applica_pronunce(testo, pronunce), args.voce, wav, args.motore, args.ffmpeg)
        durate.append(max(4.0, durata_wav(wav) + 0.45))

    # 2. Fotogrammi
    clip = []
    for i in range(1, n_scene + 1):
        print(f"Fotogrammi scena {i} ({durate[i-1]:.1f} s)...")
        cartella = os.path.join(lavoro, f"s{i}")
        os.makedirs(cartella)
        passo = 1.0 / FPS_CATTURA
        tempi = []
        t = 0.3
        while t < min(SECONDI_ANIMATI, durate[i - 1]):
            tempi.append(t)
            t += passo
        lista = os.path.join(cartella, "lista.txt")
        with open(lista, "w", encoding="utf-8") as f:
            for k, tt in enumerate(tempi):
                png = os.path.join(cartella, f"f{k:03d}.png")
                cattura(args.chrome, args.url, i, int(tt * 1000), png)
                if k + 1 < len(tempi):
                    d = passo
                else:
                    d = max(0.5, durate[i - 1] - tt)
                f.write(f"file '{png}'\nduration {d:.3f}\n")
            f.write(f"file '{png}'\n")  # ultimo fotogramma ripetuto, richiesto dal concat
        mp4 = os.path.join(lavoro, f"clip{i}.mp4")
        d_clip = durate[i - 1]
        # Ogni clip: fotogrammi a cadenza costante, dissolvenza in entrata e in uscita, audio allineato
        vf = (f"scale=1280:720,format=yuv420p,fps=25,"
              f"fade=t=in:st=0:d={DISSOLVENZA},fade=t=out:st={d_clip - DISSOLVENZA:.3f}:d={DISSOLVENZA}")
        cmd = [args.ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", lista]
        if not args.senza_voce:
            cmd += ["-i", os.path.join(lavoro, f"voce{i}.wav")]
        cmd += ["-vf", vf, "-fps_mode", "cfr", "-c:v", "libx264", "-preset", "medium", "-crf", "20"]
        if not args.senza_voce:
            cmd += ["-af", f"apad,afade=t=out:st={d_clip - 0.3:.3f}:d=0.3", "-c:a", "aac", "-b:a", "128k", "-ar", "44100"]
        else:
            cmd += ["-an"]
        cmd += ["-t", f"{d_clip:.3f}", mp4]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        clip.append(mp4)

    # 3. Montaggio: concatenazione delle clip (le dissolvenze sono gia' in ogni clip)
    print("Montaggio...")
    lista_clip = os.path.join(lavoro, "clip.txt")
    with open(lista_clip, "w", encoding="utf-8") as f:
        for c in clip:
            f.write(f"file '{c}'\n")
    cmd = [args.ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", lista_clip,
           "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-fps_mode", "cfr"]
    if not args.senza_voce:
        cmd += ["-c:a", "aac", "-b:a", "128k"]
    senza_musica = os.path.join(lavoro, "senza_musica.mp4")
    cmd += ["-movflags", "+faststart", senza_musica if (args.musica != "no" and not args.senza_voce) else args.out]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    # 4. Base musicale di sottofondo
    if args.musica != "no" and not args.senza_voce:
        print("Musica di sottofondo...")
        if args.musica in ("impulso", "disteso", "vitale"):
            musica = os.path.join(lavoro, "fondo.wav")
            subprocess.run([sys.executable, os.path.join(RADICE, "build", "musica.py"), "--ffmpeg", args.ffmpeg,
                            "--stile", args.musica, "--durata", f"{sum(durate):.1f}", "--out", musica], check=True)
        else:
            musica = genera_musica(args.ffmpeg, lavoro) if args.musica == "auto" else args.musica
        aggiungi_musica(args.ffmpeg, senza_musica, musica, sum(durate), args.volume_musica, args.out)

    shutil.rmtree(lavoro, ignore_errors=True)
    print("Scritto", args.out, f"({sum(durate):.0f} s)")

    # 5. Copia nell'app, cosi' la pagina video.html riproduce l'MP4 con l'audio
    dest = os.path.join(QUI, "cum-cura.mp4")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.abspath(args.out) != os.path.abspath(dest):
        shutil.copyfile(args.out, dest)
    # Immagine di anteprima del player: primo fotogramma della scena 1
    poster = os.path.join(QUI, "anteprima.jpg")
    subprocess.run([args.ffmpeg, "-y", "-v", "error", "-ss", "2", "-i", args.out, "-frames:v", "1", "-q:v", "4", poster], check=True)
    print("Copiato in", dest)


if __name__ == "__main__":
    main()
