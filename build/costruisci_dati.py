#!/usr/bin/env python3
"""Costruisce app/data.json a partire dai CSV aperti di AIFA.

Uso:  python build/costruisci_dati.py [cartella_csv] [--demo]

Legge quattro file (versione piu' recente trovata nella cartella):
  - Elenco_Registri_PT_attivi_*.csv        (UTF-8 con BOM, ';')
  - Strutture_registri_regioni_*.csv       (Latin-1, ';')
  - lista_farmaci_valutati_inserimento_classe_Cnn_*.csv (Latin-1, ';')
  - Classe-H_per_principio-attivo_*.csv    (Latin-1, ';')

Solo libreria standard: nessuna dipendenza da installare.
Fonte dati: AIFA, https://www.aifa.gov.it/liste-dei-farmaci (CC BY 4.0).
"""
import csv
import glob
import json
import os
import re
import sys
from collections import defaultdict
from datetime import date

csv.field_size_limit(10_000_000)

MESI = {"gen": 1, "feb": 2, "mar": 3, "apr": 4, "mag": 5, "giu": 6,
        "lug": 7, "ago": 8, "set": 9, "ott": 10, "nov": 11, "dic": 12,
        # alcune celle del file C(nn) usano il mese in inglese ("5 Dec 2016")
        "jan": 1, "may": 5, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10, "dec": 12}

# Tipologie di monitoraggio ammesse: escluse 648/96 e fondo 5% (regola 4).
TIPOLOGIE_OK = ("Registro", "Registro semplificato", "Piano Terapeutico")

# Parole comuni che compaiono nei nomi dei registri ma non sono marchi
PAROLE_COMUNI = {"LINEA", "PRIMA", "ADIUVANTE", "PAZIENTI", "PEDIATRICI", "MAGGIORE",
                 "MINORE", "ANNO", "ANNI", "MESI", "CONSOLIDAMENTO", "TERAPIA",
                 "PROFILASSI", "RICADUTA", "PROSTATA", "MANTENIMENTO", "NEOADIUVANTE",
                 "SECONDA", "TERZA", "INDUZIONE", "PEDIATRICO", "ADULTI", "BAMBINI", "FARMACI",
                 "ACIDO", "ANTI", "COVID"}


def norm_pa(s):
    """Principio attivo normalizzato: minuscolo, solo lettere."""
    return re.sub(r"[^a-z]", "", (s or "").lower())


def norm_txt(s):
    return re.sub(r"\s+", " ", (s or "").strip().upper())


def ultimo(cartella, pattern):
    # Per data e non per nome: "02.12.2026" viene dopo "19.11.2026"
    files = sorted(glob.glob(os.path.join(cartella, pattern)),
                   key=lambda p: data_dal_nome(os.path.basename(p)) or "")
    if not files:
        sys.exit(f"File non trovato: {pattern} in {cartella}")
    return files[-1]


def data_dal_nome(nome):
    """Estrae la data dal nome file: 19.11.2026, 2026-11-27, 31-07-2026."""
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", nome)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.search(r"(\d{2})[.-](\d{2})[.-](\d{4})", nome)
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    return None


def data_it(s):
    """gg/mm/aaaa -> aaaa-mm-gg"""
    s = (s or "").strip()
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if not m:
        return None
    return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"


def data_abbr(s):
    """24-giu-21 -> 2021-06-24"""
    s = (s or "").strip().lower()
    m = re.match(r"(\d{1,2})[- ]([a-z]{3})[a-z]*[- ](\d{2,4})", s)
    if not m or m.group(2) not in MESI:
        return None
    anno = int(m.group(3))
    if anno < 100:
        anno += 2000
    try:
        return date(anno, MESI[m.group(2)], int(m.group(1))).isoformat()
    except ValueError:
        return None


def nome_pa(s):
    s = (s or "").strip()
    if s.isupper() or s.islower():
        return s[:1].upper() + s[1:].lower()
    return s[:1].upper() + s[1:]


def leggi_registri(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        righe = list(csv.DictReader(f, delimiter=";"))
    out = []
    for r in righe:
        tip = (r.get("Tipologia di Monitoraggio") or "").strip()
        if tip not in TIPOLOGIE_OK:
            continue  # esclude "Registro 648/96", fondo 5%, righe vuote
        stato = (r.get("Stato del Monitoraggio") or "").strip()
        if stato not in ("Attivo", "Passaggio a Registro Semplificato"):
            continue
        # Alcune celle AIFA contengono residui di modulo ("Campo obbligatorio") e a capo
        pa = re.sub(r"\s*Campo obbligatorio\s*", " ", r.get("Principio attivo") or "")
        pa = re.sub(r"\s+", " ", pa).strip()
        if not pa:
            continue
        out.append({
            "farmaco": norm_txt(r.get("Farmaco")),
            "pa": pa,
            "pa_norm": norm_pa(pa),
            "atc": (r.get("Codice ATC") or "").strip(),
            "indicazione": re.sub(r"\s+", " ", (r.get("Indicazione rimborsata") or "").strip()),
            "patologia": norm_txt(r.get("Patologia")) or "PATOLOGIA NON INDICATA",
            "tipologia": tip,
            "area": (r.get("Area terapeutica") or "").strip(),
            "data": data_it(r.get("Data inizio monitoraggio")),
        })
    return out


def leggi_strutture(path):
    """medicinale -> patologia -> regione -> set(strutture)"""
    idx = defaultdict(lambda: defaultdict(lambda: defaultdict(set)))
    regioni = set()
    n = 0
    with open(path, encoding="latin-1", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            med = norm_txt(r.get("Medicinale"))
            pat = norm_txt(r.get("Descrizione sintetica patologia"))
            reg = norm_txt(r.get("Regione"))
            st = re.sub(r"\s+", " ", (r.get("Struttura sanitaria abilitata") or "").strip())
            if not (med and reg and st):
                continue
            idx[med][pat][reg].add(st)
            regioni.add(reg)
            n += 1
    return idx, sorted(regioni), n


TIPOLOGIE_CNN = {"Prima autorizzazione", "Nuove confezioni", "Generico / Equivalente / Biosimilare",
                 "Rettifica", "Rettifica di Determina"}


def leggi_cnn(path, marchi, parole_pa):
    """pa_norm -> {chmp, ue, cnn, link}. Riempie anche marchi: NOME COMMERCIALE -> principio attivo.

    Usa le righe "Prima autorizzazione". Per i principi attivi che ne sono privi (righe piu'
    vecchie senza tipologia) ripiega sulla riga con decisione UE piu' antica che non sia
    una nuova confezione, un generico o una rettifica.
    """
    prime = {}
    ripiego = {}
    with open(path, encoding="latin-1", newline="") as f:
        rd = csv.reader(f, delimiter=";")
        head = [h.strip() for h in next(rd)][:16]
        col = {h: i for i, h in enumerate(head)}
        i_tip = col["Tipologia"]
        i_prov = col["PROVVEDIMENTO AIFA"]
        for riga in rd:
            riga = riga[:18]
            if len(riga) < 14:
                continue
            pa_txt = riga[col["PRINCIPIO ATTIVO"]].strip()
            pa = norm_pa(pa_txt)
            if not pa:
                continue
            for w in re.sub(r"[^A-Z]", " ", pa_txt.upper()).split():
                parole_pa.add(w)
            nome = re.sub(r"[^A-Z]", " ", riga[0].upper()).split()
            if nome and len(nome[0]) >= 4:
                marchi.setdefault(nome[0], nome_pa(pa_txt))
            tip = riga[i_tip].strip()
            if tip in TIPOLOGIE_CNN and tip != "Prima autorizzazione":
                continue
            ue = data_abbr(riga[col["DECISIONE COMMISSIONE"]])
            chmp = data_abbr(riga[col["PARERE CHMP"]])
            cnn = data_it(riga[i_prov + 1]) if len(riga) > i_prov + 1 else None
            link = riga[i_prov + 2].strip() if len(riga) > i_prov + 2 else ""
            if not link.startswith("http"):
                link = ""
            voce = {"chmp": chmp, "ue": ue, "cnn": cnn, "link": link,
                    "pa": nome_pa(pa_txt), "atc": riga[col["ATC"]].strip()}
            dest = prime if tip == "Prima autorizzazione" else ripiego
            prev = dest.get(pa)
            # Tiene la decisione UE piu' vecchia (prima autorizzazione del principio attivo)
            if prev is None or (ue and (not prev["ue"] or ue < prev["ue"])):
                dest[pa] = voce
    out = dict(ripiego)
    out.update(prime)
    return out


def leggi_classe_h(path, parole_pa):
    """pa_norm -> nome del principio attivo da mostrare (Classe A e Classe H hanno lo stesso formato)."""
    s = {}
    with open(path, encoding="latin-1", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            pa = (r.get("Principio attivo") or "").strip()
            k = norm_pa(pa)
            if k and k not in s:
                s[k] = nome_pa(pa)
            for w in re.sub(r"[^A-Z]", " ", pa.upper()).split():
                parole_pa.add(w)
    return s


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    demo = "--demo" in sys.argv
    cartella = args[0] if args else "dati_grezzi"
    qui = os.path.dirname(os.path.abspath(__file__))
    out_path = os.path.normpath(os.path.join(qui, "..", "app", "data.json"))

    f_reg = ultimo(cartella, "Elenco_Registri_PT_attivi_*.csv")
    f_str = ultimo(cartella, "Strutture_registri_regioni_*.csv")
    f_cnn = ultimo(cartella, "lista_farmaci_valutati_inserimento_classe_Cnn_*.csv")
    f_h = ultimo(cartella, "Classe-H_per_principio-attivo_*.csv")
    f_a = ultimo(cartella, "Classe-A_per_principio-attivo_*.csv")

    registri = leggi_registri(f_reg)
    strutture, regioni, n_str = leggi_strutture(f_str)
    # Nomi commerciali (chiavi interne, mai mostrati): primo token alfabetico del nome.
    # Le parole che sono nomi di principio attivo non sono marchi e non vanno toccate.
    marchi = {}
    parole_pa = set()
    for r in registri:
        for w in re.sub(r"[^A-Z]", " ", r["pa"].upper()).split():
            parole_pa.add(w)
        tok = re.sub(r"[^A-Z]", " ", r["farmaco"]).split()
        if tok and len(tok[0]) >= 4:
            marchi.setdefault(tok[0], nome_pa(r["pa"]))
    for med in strutture:
        tok = re.sub(r"[^A-Z]", " ", med).split()
        if tok and len(tok[0]) >= 4:
            marchi.setdefault(tok[0], None)
    cnn = leggi_cnn(f_cnn, marchi, parole_pa)
    classe_h = leggi_classe_h(f_h, parole_pa)
    classe_a = leggi_classe_h(f_a, parole_pa)  # stesso formato della Classe H
    marchi = {k: v for k, v in marchi.items() if k not in PAROLE_COMUNI and k not in parole_pa}
    re_marchi = re.compile(r"\b(" + "|".join(sorted(map(re.escape, marchi), key=len, reverse=True)) + r")\b",
                           re.IGNORECASE)
    print(f"Registri ammessi: {len(registri)}  Strutture: {n_str} righe, "
          f"{len(strutture)} medicinali, {len(regioni)} regioni")
    print(f"C(nn) prime autorizzazioni: {len(cnn)} principi attivi  Classe H: {len(classe_h)} principi attivi")

    # Elenco globale delle strutture, referenziate per indice (file piu' piccolo)
    elenco_strutture = {}

    def id_struttura(nome):
        if nome not in elenco_strutture:
            elenco_strutture[nome] = len(elenco_strutture)
        return elenco_strutture[nome]

    # Aggregazione per principio attivo -> patologia
    per_pa = {}
    match_med = 0
    match_pat = 0
    for r in registri:
        voce = per_pa.setdefault(r["pa_norm"], {
            "principio_attivo": nome_pa(r["pa"]),
            "atc": r["atc"],
            "area": r["area"],
            "patologie": {},
        })
        pat = voce["patologie"].setdefault(r["patologia"], {
            "patologia": r["patologia"],
            "tipologia": r["tipologia"],
            "indicazioni": [],
            "data_rimborso": None,
            "_regioni": defaultdict(set),
            "_match": None,
        })
        if r["data"] and (pat["data_rimborso"] is None or r["data"] < pat["data_rimborso"]):
            pat["data_rimborso"] = r["data"]
        # Indicazione senza nome commerciale: il nome del farmaco diventa il principio attivo
        def sost(m):
            return marchi.get(m.group(1).upper()) or voce["principio_attivo"]
        ind = re_marchi.sub(sost, r["indicazione"])
        ind = re.sub(r"\s+", " ", ind).strip()
        if ind and ind not in pat["indicazioni"]:
            pat["indicazioni"].append(ind)
        # Strutture: stesso medicinale, stessa patologia
        med = strutture.get(r["farmaco"])
        if med:
            match_med += 1
            per_pat = med.get(r["patologia"])
            if per_pat:
                match_pat += 1
                pat["_match"] = "patologia"
            else:
                # Ripiego: tutte le strutture abilitate per quel medicinale
                per_pat = defaultdict(set)
                for p in med.values():
                    for reg, s in p.items():
                        per_pat[reg] |= s
                pat["_match"] = pat["_match"] or "medicinale"
            for reg, s in per_pat.items():
                pat["_regioni"][reg] |= s

    print(f"Incrocio registri-strutture: medicinale {match_med}/{len(registri)}, "
          f"patologia {match_pat}/{len(registri)}")

    data_reg = data_dal_nome(f_reg)
    data_str = data_dal_nome(f_str)
    data_cnn = data_dal_nome(f_cnn)
    data_h = data_dal_nome(f_h)
    data_a = data_dal_nome(f_a)
    link_liste = "https://www.aifa.gov.it/liste-dei-farmaci"
    link_registri = "https://www.aifa.gov.it/registri-farmaci-sottoposti-a-monitoraggio"

    principi = []
    for pa_key, voce in per_pa.items():
        c = cnn.get(pa_key, {})
        in_h = pa_key in classe_h
        patologie = []
        for pat in voce["patologie"].values():
            tappe = [
                {"id": "ue", "stato": "fatto" if c.get("ue") else "non_risulta", "data": c.get("ue"),
                 "fonte": "AIFA, lista farmaci valutati per la classe C(nn)", "aggiornato_al": data_cnn,
                 "link": c.get("link") or link_liste},
                {"id": "cnn", "stato": "fatto" if c.get("cnn") else "non_risulta", "data": c.get("cnn"),
                 "fonte": "AIFA, lista farmaci valutati per la classe C(nn)", "aggiornato_al": data_cnn,
                 "link": c.get("link") or link_liste},
                {"id": "rimborso", "stato": "fatto", "data": pat["data_rimborso"],
                 "tipologia": pat["tipologia"], "classe_h": in_h,
                 "fonte": "AIFA, registri di monitoraggio e piani terapeutici attivi",
                 "aggiornato_al": data_reg, "link": link_registri},
                {"id": "regione",
                 "per_regione": {reg: sorted(id_struttura(s) for s in sorted(ss))
                                 for reg, ss in sorted(pat["_regioni"].items())},
                 "corrispondenza": pat["_match"],
                 "fonte": "AIFA, strutture abilitate alla prescrizione per regione",
                 "aggiornato_al": data_str, "link": link_liste},
            ]
            patologie.append({
                "patologia": pat["patologia"],
                "indicazioni": pat["indicazioni"],
                "tappe": tappe,
            })
        patologie.sort(key=lambda p: p["patologia"])
        principi.append({
            "principio_attivo": voce["principio_attivo"],
            "chiave": pa_key,
            "atc": voce["atc"],
            "area": voce["area"],
            "gruppo": "registro",
            "nuovo_2026": any((p["tappe"][2]["data"] or "").startswith("2026") for p in patologie),
            "patologie": patologie,
        })

    # Principi attivi della lista C(nn) senza registro attivo: due esiti.
    #  - presenti in Classe A o H: rimborsati senza registro (nessuna data, nessuna struttura);
    #  - assenti da entrambe: il rimborso non risulta ancora nelle liste (tappa 3 "in corso").
    #    Per questo esito si tengono solo le decisioni UE degli ultimi tre anni: le piu' vecchie
    #    sono quasi sempre farmaci la cui situazione non e' descritta dalle liste consultate.
    soglia_attesa = f"{date.today().year - 3}-01-01"
    n_senza = n_attesa = 0
    for pa_key, c in cnn.items():
        if pa_key in per_pa or not c.get("ue") or not c.get("pa"):
            continue
        rimborsato = pa_key in classe_a or pa_key in classe_h
        if not rimborsato and c["ue"] < soglia_attesa:
            continue
        if rimborsato:
            n_senza += 1
            gruppo = "senza_registro"
            tappa3 = {"id": "rimborso", "stato": "fatto", "data": None, "tipologia": "Senza registro",
                      "classe_h": pa_key in classe_h, "classe_a": pa_key in classe_a,
                      "fonte": "AIFA, liste Classe A e Classe H per principio attivo",
                      "aggiornato_al": data_h if pa_key in classe_h else data_a, "link": link_liste}
        else:
            n_attesa += 1
            gruppo = "attesa"
            tappa3 = {"id": "rimborso", "stato": "in_corso", "data": None, "tipologia": None,
                      "classe_h": False, "classe_a": False,
                      "fonte": "AIFA, liste Classe A, Classe H e registri attivi",
                      "aggiornato_al": data_reg, "link": link_liste}
        tappe = [
            {"id": "ue", "stato": "fatto", "data": c["ue"],
             "fonte": "AIFA, lista farmaci valutati per la classe C(nn)", "aggiornato_al": data_cnn,
             "link": c.get("link") or link_liste},
            {"id": "cnn", "stato": "fatto" if c.get("cnn") else "non_risulta", "data": c.get("cnn"),
             "fonte": "AIFA, lista farmaci valutati per la classe C(nn)", "aggiornato_al": data_cnn,
             "link": c.get("link") or link_liste},
            tappa3,
            {"id": "regione", "per_regione": {}, "corrispondenza": None,
             "fonte": "AIFA, strutture abilitate alla prescrizione per regione",
             "aggiornato_al": data_str, "link": link_liste},
        ]
        principi.append({
            "principio_attivo": c["pa"],
            "chiave": pa_key,
            "atc": c.get("atc", ""),
            "area": "",
            "gruppo": gruppo,
            "nuovo_2026": False,
            "patologie": [{"patologia": "INDICAZIONI AUTORIZZATE (NON DISTINTE NELLE LISTE CONSULTATE)",
                           "indicazioni": [], "tappe": tappe}],
        })
    print(f"Aggiunti da C(nn): {n_senza} rimborsati senza registro, {n_attesa} con rimborso non ancora risultante")

    # Principi attivi rimborsati (Classe A o H) che non hanno una riga "Prima autorizzazione" nella
    # lista C(nn): autorizzati prima del 2014, o presenti solo come nuove confezioni / generici.
    # Il rimborso c'e', quindi le tappe 1 e 2 sono superate; la loro data non e' nelle liste.
    n_solo_classe = 0
    for pa_key in sorted(set(classe_a) | set(classe_h)):
        if pa_key in per_pa or pa_key in cnn:
            continue
        in_h = pa_key in classe_h
        nome = classe_h.get(pa_key) or classe_a.get(pa_key)
        n_solo_classe += 1
        tappe = [
            {"id": "ue", "stato": "fatto", "data": None,
             "fonte": "AIFA, lista farmaci valutati per la classe C(nn)", "aggiornato_al": data_cnn,
             "link": link_liste},
            {"id": "cnn", "stato": "fatto", "data": None,
             "fonte": "AIFA, lista farmaci valutati per la classe C(nn)", "aggiornato_al": data_cnn,
             "link": link_liste},
            {"id": "rimborso", "stato": "fatto", "data": None, "tipologia": "Senza registro",
             "classe_h": in_h, "classe_a": pa_key in classe_a,
             "fonte": "AIFA, liste Classe A e Classe H per principio attivo",
             "aggiornato_al": data_h if in_h else data_a, "link": link_liste},
            {"id": "regione", "per_regione": {}, "corrispondenza": None,
             "fonte": "AIFA, strutture abilitate alla prescrizione per regione",
             "aggiornato_al": data_str, "link": link_liste},
        ]
        principi.append({
            "principio_attivo": nome,
            "chiave": pa_key,
            "atc": "",
            "area": "",
            "gruppo": "senza_registro",
            "nuovo_2026": False,
            "patologie": [{"patologia": "INDICAZIONI AUTORIZZATE (NON DISTINTE NELLE LISTE CONSULTATE)",
                           "indicazioni": [], "tappe": tappe}],
        })
    print(f"Aggiunti da Classe A/H senza riga C(nn): {n_solo_classe} rimborsati senza registro")
    principi.sort(key=lambda p: p["principio_attivo"].lower())

    if demo:
        # Tre principi attivi con registro aperto nel 2026 e coperture regionali diverse
        cand = [p for p in principi if p["nuovo_2026"]]
        cand.sort(key=lambda p: -max(len(pt["tappe"][3]["per_regione"]) for pt in p["patologie"]))
        if len(cand) >= 3:
            principi = sorted([cand[0], cand[len(cand) // 2], cand[-1]],
                              key=lambda p: p["principio_attivo"].lower())
        else:
            principi = cand
        usati = set()
        for p in principi:
            for pt in p["patologie"]:
                for ids in pt["tappe"][3]["per_regione"].values():
                    usati.update(ids)
        inv = {v: k for k, v in elenco_strutture.items()}
        rimappa = {old: nuovo for nuovo, old in enumerate(sorted(usati))}
        for p in principi:
            for pt in p["patologie"]:
                pr = pt["tappe"][3]["per_regione"]
                for reg in pr:
                    pr[reg] = [rimappa[i] for i in pr[reg]]
        elenco_strutture = {inv[old]: nuovo for old, nuovo in rimappa.items()}

    strutture_ordinate = [None] * len(elenco_strutture)
    for nome, i in elenco_strutture.items():
        strutture_ordinate[i] = nome

    dati = {
        "generato_il": date.today().isoformat(),
        "licenza_dati": "AIFA, Liste dei farmaci, CC BY 4.0",
        "fonti": [
            {"nome": "Registri e piani terapeutici attivi", "file": os.path.basename(f_reg), "data": data_reg},
            {"nome": "Strutture abilitate alla prescrizione per regione", "file": os.path.basename(f_str), "data": data_str},
            {"nome": "Farmaci valutati per la classe C(nn)", "file": os.path.basename(f_cnn), "data": data_cnn},
            {"nome": "Classe H per principio attivo", "file": os.path.basename(f_h), "data": data_h},
            {"nome": "Classe A per principio attivo", "file": os.path.basename(f_a), "data": data_a},
        ],
        "regioni": regioni,
        "strutture": strutture_ordinate,
        "principi_attivi": principi,
    }

    # Controllo regola 2: nessun nome commerciale nei testi mostrati
    testo = json.dumps(principi, ensure_ascii=False)
    # chiavi interne e URL dei provvedimenti ufficiali non sono testo mostrato
    testo = re.sub(r'"(chiave|link)": ?"[^"]*"', "", testo)
    trovati = sorted(set(m.group(1).upper() for m in re_marchi.finditer(testo)))
    if trovati:
        print("ATTENZIONE, possibili nomi commerciali nei testi:", trovati[:30])

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(dati, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Scritto {out_path}: {len(principi)} principi attivi, "
          f"{sum(len(p['patologie']) for p in principi)} patologie, "
          f"{len(strutture_ordinate)} strutture, {os.path.getsize(out_path) // 1024} KB")


if __name__ == "__main__":
    main()
