#!/usr/bin/env python3
"""Scarica le cinque liste AIFA usate dal build nella loro versione piu' recente.

Uso:  python build/scarica_aifa.py [cartella]          scarica in dati_grezzi/
      python build/scarica_aifa.py --costruisci        scarica e rigenera app/data.json

Legge https://www.aifa.gov.it/liste-dei-farmaci, rispetta robots.txt, controlla ogni CSV e
sostituisce i file solo se tutti i download sono riusciti. Solo libreria standard.
Dati: AIFA, CC BY 4.0 (https://www.aifa.gov.it/open-data).
"""
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import urllib.robotparser

from costruisci_dati import data_dal_nome

SITO = "https://www.aifa.gov.it"
PAGINA = SITO + "/liste-dei-farmaci"
AGENTE = "dove-la-mia-cura/1.0"
PAUSA = 1.0
QUI = os.path.dirname(os.path.abspath(__file__))

# Elenco chiuso: le liste 648/96, uso compassionevole e per nome commerciale non possono entrare.
# Per ogni lista: nome del file, colonne obbligatorie, codifica, righe minime attese.
LISTE = {
    "registri": (r"Elenco_Registri_PT_attivi_[^/]*\.csv", ["Farmaco", "Principio attivo", "Patologia", "Tipologia di Monitoraggio"], "utf-8-sig", 200),
    "strutture": (r"Strutture_registri_regioni_[^/]*\.csv", ["Medicinale", "Regione", "Struttura sanitaria abilitata"], "latin-1", 50000),
    "cnn": (r"lista_farmaci_valutati_inserimento_classe_Cnn_[^/]*\.csv", ["PRINCIPIO ATTIVO", "DECISIONE COMMISSIONE", "PROVVEDIMENTO AIFA"], "latin-1", 500),
    "classe_a": (r"Classe-A_per_principio-attivo_[^/]*\.csv", ["Principio attivo"], "latin-1", 1000),
    "classe_h": (r"Classe-H_per_principio-attivo_[^/]*\.csv", ["Principio attivo"], "latin-1", 500),
}


def nome_file(url):
    return os.path.basename(urllib.parse.unquote(urllib.parse.urlsplit(url).path))


def trova_link(pagina):
    """{lista: url} con la versione piu' recente di ogni lista. Errore se ne manca una."""
    link = {}
    for href in re.findall(r'href="([^"]+)"', pagina):
        url = urllib.parse.urljoin(SITO + "/", html.unescape(href))
        if not url.startswith(SITO + "/documents/"):
            continue
        for lista, (modello, *_) in LISTE.items():
            if re.fullmatch(modello, nome_file(url)):
                data = data_dal_nome(nome_file(url)) or ""
                if lista not in link or data > (data_dal_nome(nome_file(link[lista])) or ""):
                    link[lista] = url
    mancanti = sorted(set(LISTE) - set(link))
    if mancanti:
        raise ValueError("Liste non trovate nella pagina AIFA: " + ", ".join(mancanti))
    return link


def controlla_csv(percorso, lista, minimo=None):
    """Errore se il file non e' il CSV atteso (pagina di errore, colonne cambiate, file tronco)."""
    _, colonne, codifica, righe_attese = LISTE[lista]
    minimo = righe_attese if minimo is None else minimo
    with open(percorso, encoding=codifica, newline="") as f:
        intestazione = [c.strip().strip('"') for c in f.readline().split(";")]
        righe = sum(1 for _ in f)
    mancanti = [c for c in colonne if c not in intestazione]
    if mancanti:
        raise ValueError("%s: colonne mancanti %s" % (os.path.basename(percorso), mancanti))
    if righe < minimo:
        raise ValueError("%s: %d righe, attese almeno %d" % (os.path.basename(percorso), righe, minimo))


def apri(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENTE}), timeout=120)


def scarica(url, destinazione):
    time.sleep(PAUSA)
    with apri(url) as r, open(destinazione, "wb") as f:
        shutil.copyfileobj(r, f)
        attesi = r.headers.get("Content-Length")
    if attesi and os.path.getsize(destinazione) != int(attesi):
        raise OSError("Download incompleto: " + url)


def scarica_tutti(link, cartella, scarica=scarica, controlla=controlla_csv):
    """Scarica e controlla tutto in una cartella temporanea, poi sposta i file nella cartella finale."""
    os.makedirs(cartella, exist_ok=True)
    with tempfile.TemporaryDirectory() as temporanea:
        for lista, url in link.items():
            destinazione = os.path.join(temporanea, nome_file(url))
            scarica(url, destinazione)
            controlla(destinazione, lista)
            print("Controllato:", nome_file(url))
        for url in link.values():
            shutil.move(os.path.join(temporanea, nome_file(url)), os.path.join(cartella, nome_file(url)))


def ricostruisci(cartella):
    """Rigenera data.json. Se il build fallisce o segnala un marchio, rimette il file precedente."""
    dati = os.path.normpath(os.path.join(QUI, "..", "app", "data.json"))
    copia = dati + ".precedente"
    shutil.copy2(dati, copia)
    esito = subprocess.run([sys.executable, os.path.join(QUI, "costruisci_dati.py"), cartella], capture_output=True, text=True)
    print(esito.stdout, esito.stderr, sep="")
    if esito.returncode or "ATTENZIONE" in esito.stdout:
        os.replace(copia, dati)
        raise ValueError("Build non valido: ripristinato data.json precedente")
    os.remove(copia)


def main():
    argomenti = [a for a in sys.argv[1:] if not a.startswith("--")]
    cartella = argomenti[0] if argomenti else os.path.normpath(os.path.join(QUI, "..", "dati_grezzi"))
    try:
        with apri(SITO + "/robots.txt") as r:
            robots = urllib.robotparser.RobotFileParser()
            robots.parse(r.read().decode("utf-8").splitlines())
        with apri(PAGINA) as r:
            link = trova_link(r.read().decode("utf-8"))
        vietati = [u for u in [PAGINA] + list(link.values()) if not robots.can_fetch(AGENTE, u)]
        if vietati:
            raise ValueError("robots.txt non permette: " + ", ".join(vietati))
        scarica_tutti(link, cartella)
        if "--costruisci" in sys.argv:
            ricostruisci(cartella)
    except (OSError, ValueError) as e:
        sys.exit("Aggiornamento non riuscito, restano i dati precedenti: %s" % e)


if __name__ == "__main__":
    main()
