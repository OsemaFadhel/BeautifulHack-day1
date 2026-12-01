#!/usr/bin/env python3
"""Costruisce app/studi.json a partire dall'API pubblica di ClinicalTrials.gov.

Uso:  python build/scarica_studi.py

Cerca le molecole elencate in build/studi_config.json, filtra gli studi e salva SOLO i campi
strutturati che l'app spiega. Non scarica sponsor, criteri di idoneita', contatti, responsabili
o risultati. Titoli e nomi dei gruppi servono solo ai filtri e non vengono salvati.

Solo libreria standard. API documentata: https://clinicaltrials.gov/data-api/api
Condizioni d'uso: https://clinicaltrials.gov/about-site/terms-conditions
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date

API = "https://clinicaltrials.gov/api/v2/"
PAUSA = 1.2          # secondi tra una richiesta e l'altra
MASSIMO = 3          # studi mostrati per gruppo
PAGINE_MASSIME = 10  # oltre, ci si ferma con un errore invece di troncare in silenzio
QUI = os.path.dirname(os.path.abspath(__file__))

CAMPI = ["NCTId", "BriefTitle", "OfficialTitle", "OverallStatus", "StudyType", "Phase",
         "StartDate", "StartDateType", "CompletionDate", "CompletionDateType",
         "ResultsFirstPostDate", "LastUpdatePostDate", "EnrollmentInfo",
         "DesignAllocation", "DesignPrimaryPurpose", "DesignMasking", "DesignWhoMasked",
         "Condition", "InterventionName", "ArmGroupLabel", "ArmGroupType",
         "ArmGroupInterventionName", "LocationCity", "LocationCountry", "LocationStatus", "HasResults"]

CITTA_IT = {"rome": "Roma", "milan": "Milano", "turin": "Torino", "naples": "Napoli",
            "florence": "Firenze", "genoa": "Genova", "venice": "Venezia", "padua": "Padova",
            "padova": "Padova", "mantua": "Mantova", "syracuse": "Siracusa", "leghorn": "Livorno"}

# Errori accertati nella fonte: sede "Essen, Italy" con CAP 00168 (Roma). Non si corregge, si toglie.
CITTA_ERRATE = {"essen"}
# Alcune sedi riportano anche la regione nel campo della citta' ("Napoli Campania")
RE_REGIONE = re.compile(r"\s+(Abruzzo|Basilicata|Calabria|Campania|Lazio|Liguria|Lombardia|Marche|Molise|Piemonte|"
                        r"Puglia|Sardegna|Sicilia|Toscana|Umbria|Veneto)$", re.I)

RE_DOSAGGI = re.compile(r"\b(dos(e|es|ing|age|ages)|schedules?|intervals?)\b", re.I)
RE_CONFRONTO = re.compile(r"\b(?:versus|vs\.?|compared (?:with|to)|comparing|head-to-head)(?!\s+(?:placebo|sham)\b)", re.I)


def norm(s):
    """Minuscolo, con la punteggiatura trasformata in spazi."""
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def modulo(studio, nome):
    return studio.get("protocolSection", {}).get(nome, {})


# ---------- Filtri ----------
def molecola_studiata(studio, nomi):
    """Vero se la molecola e' in un gruppo sperimentale, non solo nel gruppo di controllo."""
    cercati = [norm(n) for n in nomi]
    for g in modulo(studio, "armsInterventionsModule").get("armGroups", []):
        if g.get("type") != "EXPERIMENTAL":
            continue
        for nome in g.get("interventionNames", []):
            if any(re.search(r"\b" + re.escape(c) + r"\b", norm(nome)) for c in cercati):
                return True
    return False


def malattia_corrisponde(studio, termini):
    """Confronta i termini con le malattie dichiarate. Termini None: AIFA non distingue la malattia."""
    if termini is None:
        return True
    condizioni = [norm(c) for c in modulo(studio, "conditionsModule").get("conditions", [])]
    # "non hodgkin" non deve corrispondere a "hodgkin"
    return any(re.search(r"(?<!\bnon )\b" + re.escape(norm(t)) + r"\b", c) for t in termini for c in condizioni)


def motivo_esclusione(studio):
    """None se lo studio e' ammesso, altrimenti il motivo (regole 4 e 9)."""
    if modulo(studio, "designModule").get("studyType") != "INTERVENTIONAL":
        return "non_interventistico"  # esclude anche l'accesso allargato (uso compassionevole)
    ident = modulo(studio, "identificationModule")
    titoli = " . ".join([ident.get("briefTitle", ""), ident.get("officialTitle", "")])
    gruppi = modulo(studio, "armsInterventionsModule").get("armGroups", [])
    if any(g.get("type") == "ACTIVE_COMPARATOR" for g in gruppi) or RE_CONFRONTO.search(titoli):
        return "confronto"
    # Piu' gruppi sperimentali con assegnazione casuale: si confrontano trattamenti o schemi
    if (modulo(studio, "designModule").get("designInfo", {}).get("allocation") == "RANDOMIZED"
            and sum(g.get("type") == "EXPERIMENTAL" for g in gruppi) > 1):
        return "confronto"
    if RE_DOSAGGI.search(" . ".join([titoli] + [g.get("label", "") for g in gruppi])):
        return "dosaggi"
    return None


def seleziona(studi, nomi, termini, ammesso):
    """(studi ammessi, {motivo: quanti}). Conta solo gli esclusi pertinenti: l'app dichiara che esistono."""
    validi, esclusi = [], {}
    for s in studi:
        if not (molecola_studiata(s, nomi) and malattia_corrisponde(s, termini) and ammesso(s)):
            continue
        motivo = motivo_esclusione(s)
        if motivo:
            esclusi[motivo] = esclusi.get(motivo, 0) + 1
        else:
            validi.append(s)
    return validi, esclusi


# ---------- Campi salvati ----------
def citta_italiane(studio):
    """Citta' italiane con lo stato della sede. Niente nomi delle sedi: possono contenere aziende."""
    trovate = {}
    for sede in modulo(studio, "contactsLocationsModule").get("locations", []):
        citta = re.sub(r"\s+", " ", re.sub(r"[\d(].*$", "", (sede.get("city") or "").split(",")[0])).strip()
        citta = RE_REGIONE.sub("", citta)
        if sede.get("country") != "Italy" or not citta or citta.lower() in CITTA_ERRATE:
            continue
        citta = CITTA_IT.get(citta.lower(), citta.title() if citta.isupper() or citta.islower() else citta)
        trovate[citta] = trovate.get(citta, False) or sede.get("status") == "RECRUITING"
    return [{"citta": c, "recluta": trovate[c]} for c in sorted(trovate)]


def recluta_in_italia(studio):
    return (modulo(studio, "statusModule").get("overallStatus") == "RECRUITING"
            and any(c["recluta"] for c in citta_italiane(studio)))


def fase3_con_risultati(studio):
    return "PHASE3" in modulo(studio, "designModule").get("phases", []) and bool(studio.get("hasResults"))


def scheda(studio, traduzioni=None):
    """Solo i campi spiegati dall'app. E' un elenco chiuso: cio' che non e' qui non esce."""
    st, de = modulo(studio, "statusModule"), modulo(studio, "designModule")
    info = de.get("designInfo", {})
    cecita = info.get("maskingInfo", {})
    iscritti = de.get("enrollmentInfo", {})
    condizioni = []
    for c in modulo(studio, "conditionsModule").get("conditions", []):
        it = (traduzioni or {}).get(norm(c))
        if it and it not in condizioni:
            condizioni.append(it)
    return {
        "nct": modulo(studio, "identificationModule").get("nctId"),
        "stato": st.get("overallStatus"),
        "fasi": de.get("phases", []),
        "scopo": info.get("primaryPurpose"),
        "assegnazione": info.get("allocation"),
        "cecita": cecita.get("masking"),
        "chi_cecita": cecita.get("whoMasked", []),
        "gruppi": sorted({g.get("type") for g in modulo(studio, "armsInterventionsModule").get("armGroups", []) if g.get("type")}),
        "partecipanti": iscritti.get("count"),
        "partecipanti_tipo": iscritti.get("type"),
        "inizio": st.get("startDateStruct", {}).get("date"),
        "inizio_tipo": st.get("startDateStruct", {}).get("type"),
        "fine": st.get("completionDateStruct", {}).get("date"),
        "fine_tipo": st.get("completionDateStruct", {}).get("type"),
        "risultati_dal": st.get("resultsFirstPostDateStruct", {}).get("date"),
        "aggiornato": st.get("lastUpdatePostDateStruct", {}).get("date"),
        "condizioni": condizioni,
        "citta": citta_italiane(studio),
    }


def scegli(studi, massimo=MASSIMO):
    """I piu' aggiornati nel registro: criterio neutro, non e' una classifica."""
    return sorted(studi, key=lambda s: modulo(s, "statusModule").get("lastUpdatePostDateStruct", {}).get("date") or "",
                  reverse=True)[:massimo]


# ---------- Rete e file ----------
def chiama(percorso, **parametri):
    time.sleep(PAUSA)
    url = API + percorso + ("?" + urllib.parse.urlencode(parametri) if parametri else "")
    richiesta = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(richiesta, timeout=40) as r:
        return json.load(r)


def cerca(nomi, termini, filtro):
    parametri = {"query.intr": " OR ".join('"%s"' % n for n in nomi), "pageSize": "200",
                 "filter.advanced": "AREA[StudyType]INTERVENTIONAL AND " + filtro, "fields": ",".join(CAMPI)}
    if termini:
        parametri["query.cond"] = " OR ".join('"%s"' % t for t in termini)
    studi = []
    for _ in range(PAGINE_MASSIME):
        pagina = chiama("studies", **parametri)
        studi += pagina.get("studies", [])
        if not pagina.get("nextPageToken"):
            return studi
        parametri["pageToken"] = pagina["nextPageToken"]
    raise ValueError("Troppi studi per %s: restringi la ricerca" % nomi)


def costruisci():
    with open(os.path.join(QUI, "studi_config.json"), encoding="utf-8") as f:
        conf = json.load(f)
    with open(os.path.join(QUI, "..", "app", "data.json"), encoding="utf-8") as f:
        principi = {p["chiave"]: p for p in json.load(f)["principi_attivi"]}
    versione = chiama("version")["dataTimestamp"]
    uscita, schede = {}, {}
    gruppi = (("aperti", "SEARCH[Location](AREA[LocationCountry]Italy AND AREA[LocationStatus]RECRUITING)", recluta_in_italia),
              ("risultati", "AREA[Phase]PHASE3 AND AREA[HasResults]true", fase3_con_risultati))
    for chiave, nomi in conf["molecole"].items():
        if chiave not in principi:
            sys.exit("Molecola non presente in data.json: " + chiave)
        for pat in principi[chiave]["patologie"]:
            nome = pat["patologia"]
            if nome not in conf["malattie"]:
                print("  DA TRADURRE, non cercata:", nome)
                continue
            termini = conf["malattie"][nome]
            voce = {}
            for gruppo, filtro, ammesso in gruppi:
                validi, esclusi = seleziona(cerca(nomi, termini, filtro), nomi, termini, ammesso)
                scelti = [scheda(s, conf["condizioni_it"]) for s in scegli(validi)]
                schede.update({s["nct"]: s for s in scelti})
                voce[gruppo] = [s["nct"] for s in scelti]
                voce["n_" + gruppo] = len(validi)
                voce["esclusi_" + gruppo] = sum(esclusi.values())
            uscita.setdefault(chiave, {})[nome] = voce
            print("%-14s %-52s aperti %d (+%d esclusi)  risultati %d (+%d esclusi)" % (
                chiave, nome[:52], voce["n_aperti"], voce["esclusi_aperti"], voce["n_risultati"], voce["esclusi_risultati"]))
    return {"fonte": "ClinicalTrials.gov", "scaricato_il": date.today().isoformat(), "dati_registro": versione[:10],
            "principi": uscita, "studi": schede}


def aggiorna_file(percorso, costruttore):
    """Scrive il file solo se la costruzione riesce: in caso di errore resta quello precedente."""
    try:
        dati = costruttore()
    except (OSError, ValueError, KeyError) as e:
        print("Aggiornamento non riuscito, resta il file precedente:", e, file=sys.stderr)
        return False
    parziale = percorso + ".parziale"
    with open(parziale, "w", encoding="utf-8") as f:
        json.dump(dati, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(parziale, percorso)
    return True


if __name__ == "__main__":
    destinazione = os.path.normpath(os.path.join(QUI, "..", "app", "studi.json"))
    if not aggiorna_file(destinazione, costruisci):
        sys.exit(1)
    print("Scritto %s: %d KB" % (destinazione, os.path.getsize(destinazione) // 1024))
