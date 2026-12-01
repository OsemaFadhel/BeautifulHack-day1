#!/usr/bin/env python3
"""Costruisce app/studi.json a partire dall'API pubblica di ClinicalTrials.gov.

Uso:  python build/scarica_studi.py     (una richiesta per molecola: con circa 290 molecole servono 10-15 minuti)

Cerca le molecole elencate in build/studi_config.json, filtra gli studi e salva SOLO i codici (NCT):
per tutto il resto l'app rimanda al sito del registro. Gli altri campi scaricati servono solo ai
filtri e non vengono salvati. Non scarica sponsor, criteri di idoneita', contatti o risultati.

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
TENTATIVI = 3        # se la rete o il registro non rispondono si riprova, con pause piu' lunghe
MASSIMO = 5          # codici salvati per gruppo
PAGINE_MASSIME = 10  # oltre, ci si ferma con un errore invece di troncare in silenzio
QUI = os.path.dirname(os.path.abspath(__file__))

CAMPI = ["NCTId", "BriefTitle", "OfficialTitle", "OverallStatus", "StudyType", "Phase",
         "LastUpdatePostDate", "DesignAllocation", "Condition", "ArmGroupLabel", "ArmGroupType",
         "ArmGroupInterventionName", "LocationCity", "LocationCountry", "LocationStatus", "HasResults"]

# Errori accertati nella fonte: sede "Essen, Italy" con CAP 00168 (Roma). Non conta come sede italiana.
CITTA_ERRATE = {"essen"}

RE_DOSAGGI = re.compile(r"\b(dos(e|es|ing|age|ages)|schedules?|intervals?)\b", re.I)
RE_CONFRONTO = re.compile(r"\b(?:versus|vs\.?|compared (?:with|to)|comparing|head-to-head)(?!\s+(?:placebo|sham)\b)", re.I)


def norm(s):
    """Minuscolo, con la punteggiatura trasformata in spazi."""
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def modulo(studio, nome):
    return studio.get("protocolSection", {}).get(nome, {})


# ---------- Filtri ----------
def componenti(nome):
    """Le molecole di un nome: "a + b" indica un'associazione, servono entrambe."""
    return [c.strip() for c in nome.split("+")]


def molecola_studiata(studio, nomi):
    """Vero se la molecola e' in un gruppo sperimentale, non solo nel gruppo di controllo.

    Le molecole di un'associazione devono essere nello stesso gruppo. I nomi alternativi del registro
    (otherNames) non si usano: a volte elencano farmaci diversi della stessa categoria.
    """
    for g in modulo(studio, "armsInterventionsModule").get("armGroups", []):
        if g.get("type") != "EXPERIMENTAL":
            continue
        testi = [norm(nome) for nome in g.get("interventionNames", [])]
        for nome in nomi:
            if all(any(re.search(r"\b" + re.escape(norm(c)) + r"\b", t) for t in testi) for c in componenti(nome)):
                return True
    return False


def nel_titolo(studio, nomi):
    """Vero se un titolo nomina la molecola. Altrimenti puo' essere solo una terapia di base in uno studio su altro."""
    ident = modulo(studio, "identificationModule")
    titoli = norm(ident.get("briefTitle", "") + " . " + ident.get("officialTitle", ""))
    return any(re.search(r"\b" + re.escape(norm(c)) + r"\b", titoli) for nome in nomi for c in componenti(nome))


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
    """(studi ammessi, {motivo: quanti}). Gli esclusi pertinenti servono solo al riepilogo a terminale."""
    validi, esclusi = [], {}
    for s in studi:
        if not (molecola_studiata(s, nomi) and nel_titolo(s, nomi) and malattia_corrisponde(s, termini) and ammesso(s)):
            continue
        motivo = motivo_esclusione(s)
        if motivo:
            esclusi[motivo] = esclusi.get(motivo, 0) + 1
        else:
            validi.append(s)
    return validi, esclusi


def recluta_in_italia(studio):
    """Vero se lo studio recluta in almeno una sede italiana, senza contare le citta' errate."""
    return (modulo(studio, "statusModule").get("overallStatus") == "RECRUITING"
            and any(sede.get("country") == "Italy" and sede.get("status") == "RECRUITING"
                    and norm(sede.get("city")).split(" ")[0] not in CITTA_ERRATE
                    for sede in modulo(studio, "contactsLocationsModule").get("locations", [])))


def fase3_con_risultati(studio):
    return "PHASE3" in modulo(studio, "designModule").get("phases", []) and bool(studio.get("hasResults"))


def scegli(studi, massimo=MASSIMO):
    """I piu' aggiornati nel registro: criterio neutro, non e' una classifica."""
    return sorted(studi, key=lambda s: modulo(s, "statusModule").get("lastUpdatePostDateStruct", {}).get("date") or "",
                  reverse=True)[:massimo]


# Nome del gruppo, filtro per il registro e controllo sullo studio ricevuto
GRUPPI = (("aperti", "SEARCH[Location](AREA[LocationCountry]Italy AND AREA[LocationStatus]RECRUITING)", recluta_in_italia),
          ("risultati", "AREA[Phase]PHASE3 AND AREA[HasResults]true", fase3_con_risultati))


# ---------- Rete e file ----------
def chiama(percorso, **parametri):
    url = API + percorso + ("?" + urllib.parse.urlencode(parametri) if parametri else "")
    richiesta = urllib.request.Request(url, headers={"Accept": "application/json"})
    for tentativo in range(1, TENTATIVI + 1):
        time.sleep(PAUSA * tentativo ** 2)
        try:
            with urllib.request.urlopen(richiesta, timeout=40) as r:
                return json.load(r)
        except OSError:
            if tentativo == TENTATIVI:
                raise


def cerca(nomi):
    """Una sola ricerca per molecola, valida per tutti i gruppi: le malattie si filtrano dopo."""
    parametri = {"query.intr": " OR ".join("(" + " AND ".join('"%s"' % c for c in componenti(n)) + ")" for n in nomi),
                 "filter.advanced": "AREA[StudyType]INTERVENTIONAL AND (" + " OR ".join("(%s)" % g[1] for g in GRUPPI) + ")",
                 "pageSize": "200", "fields": ",".join(CAMPI)}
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
    ignote = [m for m in conf["molecole"] if m not in principi]
    if ignote:
        sys.exit("Molecole non presenti in data.json: " + ", ".join(ignote))
    versione = chiama("version")["dataTimestamp"]
    uscita = {}
    for chiave, nomi in conf["molecole"].items():
        studi = cerca(nomi)
        for pat in principi[chiave]["patologie"]:
            nome = pat["patologia"]
            if nome not in conf["malattie"]:
                print("  NON CERCATA, manca nella tabella: %s, %s" % (chiave, nome))
                continue
            codici, riepilogo = [], []
            for gruppo, _, ammesso in GRUPPI:
                validi, esclusi = seleziona(studi, nomi, conf["malattie"][nome], ammesso)
                for s in scegli(validi):
                    nct = modulo(s, "identificationModule")["nctId"]
                    if nct not in codici:
                        codici.append(nct)
                riepilogo.append("%s %d (+%d esclusi)" % (gruppo, len(validi), sum(esclusi.values())))
            uscita.setdefault(chiave, {})[nome] = codici
            print("%-14s %-52s %s" % (chiave, nome[:52], "  ".join(riepilogo)))
    return {"fonte": "ClinicalTrials.gov", "scaricato_il": date.today().isoformat(), "dati_registro": versione[:10],
            "principi": uscita}


def aggiorna_file(percorso, costruttore):
    """Scrive il file solo se la costruzione riesce: in caso di errore resta quello precedente."""
    try:
        dati = costruttore()
    except (OSError, ValueError, KeyError) as e:
        print("Aggiornamento non riuscito, resta il file precedente:", e, file=sys.stderr)
        return False
    parziale = percorso + ".parziale"
    with open(parziale, "w", encoding="utf-8") as f:
        json.dump(dati, f, ensure_ascii=False, indent=4)
    os.replace(parziale, percorso)
    return True


if __name__ == "__main__":
    destinazione = os.path.normpath(os.path.join(QUI, "..", "app", "studi.json"))
    if not aggiorna_file(destinazione, costruisci):
        sys.exit(1)
    print("Scritto %s: %d KB" % (destinazione, os.path.getsize(destinazione) // 1024))
