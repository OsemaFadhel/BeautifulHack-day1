/* Dov'è la mia cura? - logica della pagina
   JavaScript semplice, senza librerie. Nessun salvataggio, nessun tracciamento. */
(function () {
  "use strict";

  var DATI = null;
  var STUDI = null;     // studi.json (ClinicalTrials.gov): facoltativo, senza l'app funziona lo stesso
  var SPIEGATI = null;  // studi_spiegati.json: testi mostrati solo se approvati dal team
  var BOZZE = /[?&]bozze=1(&|$)/.test(location.search);
  var schermata = document.getElementById("schermata");
  var annuncio = document.getElementById("annuncio");
  var barraMedico = document.getElementById("barra-medico");
  var stampa = document.getElementById("stampa");
  var pieFonti = document.getElementById("pie-fonti");

  // Testi delle quattro tappe, in linguaggio semplice
  var TAPPE = {
    ue: {
      titolo: "Approvato in Europa",
      breve: "Approvato in Europa",
      spiega: "L'Europa ha dato il via libera: la Commissione europea ha autorizzato il farmaco dopo il parere " +
        "dell'Agenzia europea dei medicinali (EMA). Da questa data può essere venduto nei Paesi dell'Unione. " +
        "Il rimborso in Italia è un passo a parte, e arriva dopo.",
      vuoto: "Questa data non compare nelle liste che consultiamo. Il tuo specialista può dirti a che punto è."
    },
    cnn: {
      titolo: "Arrivato in Italia, rimborso non ancora deciso",
      breve: "Arrivato in Italia (classe C(nn))",
      spiega: "AIFA, l'Agenzia italiana del farmaco, ha inserito il farmaco nella classe C(nn): è la classe dei " +
        "farmaci autorizzati in Italia per cui, alla data di questo provvedimento, il rimborso non era ancora deciso.",
      vuoto: "Questa data non compare nelle liste che consultiamo. Il tuo specialista può dirti a che punto è."
    },
    rimborso: {
      titolo: "Rimborsato dal Servizio sanitario nazionale",
      breve: "Rimborsato dal Servizio sanitario",
      spiega: "Da questa data il Servizio sanitario paga la terapia per questa malattia. Per prescriverla, lo specialista " +
        "compila un registro di monitoraggio: è lo strumento con cui AIFA segue come viene usato il farmaco.",
      vuoto: "Il rimborso non compare nelle liste che consultiamo. Parlane con il tuo specialista."
    },
    regione: {
      titolo: "Prescrivibile nella tua regione",
      breve: "Prescrivibile nella tua regione",
      spiega: "Non tutti gli ospedali possono prescriverla: solo le strutture abilitate al registro. " +
        "Qui trovi quelle della tua regione. Portale al medico: saprà dirti a quale rivolgerti.",
      vuoto: "Parlane con il tuo specialista."
    }
  };

  var TIPOLOGIE = {
    "Registro": "registro di monitoraggio",
    "Registro semplificato": "registro di monitoraggio semplificato",
    "Piano Terapeutico": "piano terapeutico (un modulo compilato dallo specialista)"
  };

  var GRUPPI = {
    registro: "Rimborsato con registro di monitoraggio",
    senza_registro: "Rimborsato senza registro",
    attesa: "Approvato in Europa, rimborso non ancora risultante"
  };

  // Regioni confinanti (per suggerire dove guardare quando la propria regione non ha strutture)
  var CONFINI = {
    "ABRUZZO": ["LAZIO", "MARCHE", "MOLISE"],
    "BASILICATA": ["CALABRIA", "CAMPANIA", "PUGLIA"],
    "CALABRIA": ["BASILICATA", "SICILIA"],
    "CAMPANIA": ["BASILICATA", "LAZIO", "MOLISE", "PUGLIA"],
    "EMILIA ROMAGNA": ["LIGURIA", "LOMBARDIA", "MARCHE", "PIEMONTE", "TOSCANA", "VENETO"],
    "FRIULI VENEZIA GIULIA": ["VENETO"],
    "LAZIO": ["ABRUZZO", "CAMPANIA", "MARCHE", "MOLISE", "TOSCANA", "UMBRIA"],
    "LIGURIA": ["EMILIA ROMAGNA", "PIEMONTE", "TOSCANA"],
    "LOMBARDIA": ["EMILIA ROMAGNA", "PIEMONTE", "PROV. AUTON. TRENTO", "VENETO"],
    "MARCHE": ["ABRUZZO", "EMILIA ROMAGNA", "LAZIO", "TOSCANA", "UMBRIA"],
    "MOLISE": ["ABRUZZO", "CAMPANIA", "LAZIO", "PUGLIA"],
    "PIEMONTE": ["EMILIA ROMAGNA", "LIGURIA", "LOMBARDIA", "VALLE D'AOSTA"],
    "PROV. AUTON. BOLZANO": ["LOMBARDIA", "PROV. AUTON. TRENTO", "VENETO"],
    "PROV. AUTON. TRENTO": ["LOMBARDIA", "PROV. AUTON. BOLZANO", "VENETO"],
    "PUGLIA": ["BASILICATA", "CAMPANIA", "MOLISE"],
    "SARDEGNA": [],
    "SICILIA": ["CALABRIA"],
    "TOSCANA": ["EMILIA ROMAGNA", "LAZIO", "LIGURIA", "MARCHE", "UMBRIA"],
    "UMBRIA": ["LAZIO", "MARCHE", "TOSCANA"],
    "VALLE D'AOSTA": ["PIEMONTE"],
    "VENETO": ["EMILIA ROMAGNA", "FRIULI VENEZIA GIULIA", "LOMBARDIA", "PROV. AUTON. BOLZANO", "PROV. AUTON. TRENTO"]
  };

  var DOMANDE = [
    "Questa terapia può andare bene per me?",
    "A quale struttura mi conviene rivolgermi, e con quale impegnativa?",
    "Cosa devo fare prima che la prescrizione passi dal registro?"
  ];

  // ---------- Utilità ----------
  function el(tag, attrs, figli) {
    var e = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "text") e.textContent = attrs[k];
        else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, attrs[k]);
      });
    }
    (figli || []).forEach(function (f) {
      if (f === null || f === undefined || f === "") return;
      e.appendChild(typeof f === "string" ? document.createTextNode(f) : f);
    });
    return e;
  }

  function dataIt(iso) {
    if (!iso) return "";
    var p = iso.split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  var MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  function dataLunga(iso) {
    if (!iso) return "";
    var p = iso.split("-");
    return parseInt(p[2], 10) + " " + MESI[parseInt(p[1], 10) - 1] + " " + p[0];
  }
  function dataMedia(iso) {
    if (!iso) return "";
    var p = iso.split("-");
    return parseInt(p[2], 10) + " " + MESI[parseInt(p[1], 10) - 1].slice(0, 3) + " " + p[0];
  }

  function maiuscolaIniziale(s) {
    s = (s || "").toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function nomeRegione(r) {
    var speciali = {
      "PROV. AUTON. BOLZANO": "Provincia autonoma di Bolzano",
      "PROV. AUTON. TRENTO": "Provincia autonoma di Trento",
      "EMILIA ROMAGNA": "Emilia-Romagna",
      "FRIULI VENEZIA GIULIA": "Friuli Venezia Giulia",
      "VALLE D'AOSTA": "Valle d'Aosta"
    };
    return speciali[r] || maiuscolaIniziale(r);
  }

  function mesiTra(a, b) {
    if (!a || !b) return null;
    var da = new Date(a), db = new Date(b);
    var m = (db.getFullYear() - da.getFullYear()) * 12 + (db.getMonth() - da.getMonth());
    return m < 0 ? null : m;
  }
  function testoMesi(m) {
    if (m === null) return "";
    if (m < 1) return "meno di un mese";
    if (m < 24) return m + " mesi";
    var anni = Math.floor(m / 12), resto = m % 12;
    return anni + " anni" + (resto ? " e " + resto + " mesi" : "");
  }

  function vai(hash) { location.hash = hash; }

  function annuncia(testo) {
    annuncio.textContent = "";
    setTimeout(function () { annuncio.textContent = testo; }, 50);
  }

  function focusTitolo() {
    var h = schermata.querySelector("h1");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    window.scrollTo(0, 0);
  }

  // Indicatore "Passo N di 3" in cima a ogni schermata
  function passi(corrente) {
    var nomi = ["Cerca la terapia", "Scegli malattia e regione", "Leggi le tappe"];
    var corti = ["Cerca", "Scegli", "Leggi"];
    var ol = el("ol", { class: "passi", "aria-label": "Passo " + corrente + " di 3: " + nomi[corrente - 1] });
    nomi.forEach(function (nome, i) {
      var k = i + 1;
      var li = el("li", { class: k < corrente ? "fatto" : "", "aria-current": k === corrente ? "step" : null }, [
        el("span", { class: "n", "aria-hidden": "true", text: k < corrente ? "✓" : String(k) }),
        el("span", { class: "txt" }, [
          el("span", { class: "sr-only", text: "Passo " + k + (k < corrente ? ", fatto: " : k === corrente ? ", in corso: " : ": ") }),
          el("span", { class: "txt-lungo", text: nome }),
          el("span", { class: "txt-corto", "aria-hidden": "true", text: corti[i] })
        ])
      ]);
      ol.appendChild(li);
    });
    return ol;
  }

  // ---------- Guida in tre passi ----------
  var guida = document.getElementById("guida");
  var guidaBox = guida.querySelector(".guida");
  var ultimoFocus = null;
  var paginaGuida = 0;
  var PAGINE_GUIDA = 4; // 0 = presentazione, 1-3 = i tre passi
  var btnAvanti = document.getElementById("guida-avanti");
  var btnIndietro = document.getElementById("guida-indietro");

  function mostraPaginaGuida(n) {
    paginaGuida = n;
    Array.prototype.forEach.call(guidaBox.querySelectorAll(".guida-pagina"), function (s) {
      s.hidden = parseInt(s.getAttribute("data-pagina"), 10) !== n;
    });
    Array.prototype.forEach.call(guidaBox.querySelectorAll(".guida-punti span"), function (p, i) {
      p.className = i === n ? "attivo" : "";
    });
    document.getElementById("guida-dove").textContent = n === 0 ? "Introduzione" : "Passo " + n + " di 3";
    btnIndietro.hidden = n === 0;
    btnAvanti.textContent = n === PAGINE_GUIDA - 1 ? "Inizia" : "Avanti";
    var h = guidaBox.querySelector(".guida-pagina:not([hidden]) h2");
    if (h) { h.setAttribute("tabindex", "-1"); h.focus(); }
  }
  function apriGuida() {
    ultimoFocus = document.activeElement;
    guida.hidden = false;
    document.body.style.overflow = "hidden";
    mostraPaginaGuida(0);
  }
  btnAvanti.addEventListener("click", function () {
    if (paginaGuida < PAGINE_GUIDA - 1) mostraPaginaGuida(paginaGuida + 1);
    else chiudiGuida(true);
  });
  btnIndietro.addEventListener("click", function () { if (paginaGuida > 0) mostraPaginaGuida(paginaGuida - 1); });
  function chiudiGuida(vaiAllaRicerca) {
    guida.hidden = true;
    document.body.style.overflow = "";
    try { sessionStorage.setItem("guida-vista", "1"); } catch (e) { /* senza memoria di sessione la guida si ripresenta */ }
    if (vaiAllaRicerca) {
      if (location.hash && location.hash !== "#/") vai("#/");
      var cerca = document.getElementById("cerca");
      if (cerca) cerca.focus();
    } else if (ultimoFocus && ultimoFocus.focus) {
      ultimoFocus.focus();
    }
  }
  document.getElementById("apri-guida").addEventListener("click", apriGuida);
  document.getElementById("guida-chiudi").addEventListener("click", function () { chiudiGuida(false); });
  guida.addEventListener("click", function (ev) { if (ev.target === guida) chiudiGuida(false); });
  guida.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") { chiudiGuida(false); return; }
    if (ev.key !== "Tab") return;
    // Il focus resta dentro la guida finche' e' aperta
    var f = Array.prototype.filter.call(guidaBox.querySelectorAll("button"), function (b) { return !b.hidden; });
    var primo = f[0], ultimo = f[f.length - 1];
    if (ev.shiftKey && document.activeElement === primo) { ev.preventDefault(); ultimo.focus(); }
    else if (!ev.shiftKey && document.activeElement === ultimo) { ev.preventDefault(); primo.focus(); }
  });
  function guidaSeServe() {
    var vista = false;
    try { vista = sessionStorage.getItem("guida-vista") === "1"; } catch (e) { vista = false; }
    var telefono = window.matchMedia("(max-width: 40rem)").matches;
    var home = !location.hash || location.hash === "#/" || location.hash === "#";
    if (!vista && telefono && home) apriGuida();
  }

  var hashProspetto = "";
  function pulsanteMedico(hash) {
    return el("button", { type: "button", class: "btn btn-pieno btn-medico", onclick: function () { vai(hash); } }, [
      "Da portare al tuo medico",
      el("span", { class: "btn-sotto", text: "prospetto con tappe, strutture e fonti" })
    ]);
  }

  // ---------- PDF del prospetto, generato nell'app (A4, nessuna libreria) ----------
  function creaPdfProspetto(pa, pt, regione, strutture, mesi) {
    var P = window.PdfA4, pdf = new P.Pdf();
    var L = P.L, H = P.H, M = 40, W = L - 2 * M;
    var BLU = "#0066cc", NOTTE = "#17324d", GRIGIO = "#5c6f82", VERDE = "#008758", VERDE_S = "#00573a", LINEA = "#c5c7c9";
    var t = {};
    pt.tappe.forEach(function (x) { t[x.id] = x; });
    var oggi = dataIt(new Date().toISOString().slice(0, 10));
    var n = strutture.length;
    var pagina = 0, y = 0;

    function testata() {
      pagina++;
      pdf.testo(M, 44, "Dov'è la mia cura?", 9, { bold: true, colore: NOTTE });
      pdf.testo(M + P.larghezza("Dov'è la mia cura?", 9, true) + 4, 44, "· prospetto per il medico", 8, { colore: NOTTE });
      var dx = "Stampato il " + oggi + " · dati AIFA";
      pdf.testo(L - M - P.larghezza(dx, 8), 44, dx, 8, { colore: NOTTE });
      pdf.linea(M, 50, L - M, 50, 1.5, BLU);
      y = 64;
    }
    function piede() {
      pdf.linea(M, H - 40, L - M, H - 40, 0.5, "#999999");
      pdf.testo(M, H - 29, "Dov'è la mia cura? · " + pa.principio_attivo + " · " + maiuscolaIniziale(pt.patologia) + " · " + nomeRegione(regione), 7.5, { colore: "#333333" });
      var pg = "Pagina " + pagina;
      pdf.testo(L - M - P.larghezza(pg, 7.5), H - 29, pg, 7.5, { colore: "#333333" });
    }
    function assicura(h) {
      if (y + h > H - 52) { piede(); pdf.nuovaPagina(); testata(); }
    }
    function sezione(titolo) {
      assicura(26);
      y += 8;
      pdf.testo(M, y + 10, titolo, 10.5, { bold: true, colore: NOTTE });
      pdf.linea(M, y + 14, L - M, y + 14, 0.5, LINEA);
      y += 20;
    }

    testata();
    pdf.testo(M, y + 18, pa.principio_attivo, 20, { bold: true, colore: NOTTE });
    y += 26;
    y = pdf.paragrafo(M, y, W, "Malattia: " + maiuscolaIniziale(pt.patologia) + " · Regione: " + nomeRegione(regione) + (pa.atc ? " · Codice ATC " + pa.atc : ""), 9.5, { colore: "#333333" });
    y += 6;

    // Le quattro tappe
    var tappe = [];
    var mancante = pa.gruppo === "attesa" ? "non_risulta" : "superata";
    var testoMancante = pa.gruppo === "attesa" ? "Dato non presente nelle liste" : "Superata, data non nelle liste";
    tappe.push({ stato: t.ue.data ? "fatto" : mancante, nome: "1. " + TAPPE.ue.breve, data: t.ue.data ? dataMedia(t.ue.data) : "", esito: t.ue.data ? "Decisione della Commissione europea" : testoMancante });
    tappe.push({ stato: t.cnn.data ? "fatto" : mancante, nome: "2. " + TAPPE.cnn.breve, data: t.cnn.data ? dataMedia(t.cnn.data) : "", esito: t.cnn.data ? "Provvedimento AIFA di inserimento" : testoMancante });
    if (pa.gruppo === "attesa") {
      tappe.push({ stato: "non_ancora", nome: "3. Rimborso dal Servizio sanitario", data: "in attesa", esito: "non risultante nelle liste al " + dataIt(t.rimborso.aggiornato_al) });
      tappe.push({ stato: "non_ancora", nome: "4. " + TAPPE.regione.breve, data: "-", esito: "dopo la decisione sul rimborso" });
    } else if (pa.gruppo === "senza_registro") {
      tappe.push({ stato: "fatto", nome: "3. " + TAPPE.rimborso.breve, data: "sì", esito: "senza registro (classe " + (t.rimborso.classe_h ? "H" : "A") + ")" });
      tappe.push({ stato: "fatto", nome: "4. " + TAPPE.regione.breve, data: "regole ordinarie", esito: "nessun elenco di strutture" });
    } else {
      tappe.push({ stato: "fatto", nome: "3. " + TAPPE.rimborso.breve, data: t.rimborso.data ? dataMedia(t.rimborso.data) : "-", esito: "Con " + (TIPOLOGIE[t.rimborso.tipologia] || "registro").split(" (")[0] });
      tappe.push({ stato: n ? "fatto" : "non_ancora", nome: "4. " + TAPPE.regione.breve, data: n ? n + (n === 1 ? " struttura" : " strutture") : "nessuna", esito: n ? "abilitate in " + nomeRegione(regione) : "risultante al " + dataIt(t.regione.aggiornato_al) });
    }
    var colW = W / 4, r = 12, cy = y + r + 2;
    tappe.forEach(function (tp, i) {
      var cx = M + colW * i + colW / 2;
      if (i < 3) pdf.linea(cx + r, cy, cx + colW - r, cy, 2.5, (tp.stato === "fatto" || tp.stato === "superata") ? VERDE : LINEA);
    });
    tappe.forEach(function (tp, i) {
      var cx = M + colW * i + colW / 2;
      if (tp.stato === "fatto") { pdf.cerchio(cx, cy, r, { riempi: VERDE }); pdf.spunta(cx, cy, r, "#ffffff"); }
      else if (tp.stato === "superata") { pdf.cerchio(cx, cy, r, { riempi: "#ffffff", bordo: VERDE, spess: 2 }); pdf.spunta(cx, cy, r, VERDE); }
      else {
        pdf.cerchio(cx, cy, r, { riempi: "#ffffff", bordo: GRIGIO, spess: 2 });
        pdf.testo(cx - P.larghezza(String(i + 1), 11, true) / 2, cy + 4, String(i + 1), 11, { bold: true, colore: GRIGIO });
      }
    });
    var yNomi = cy + r + 8, yMax = yNomi;
    tappe.forEach(function (tp, i) {
      var x = M + colW * i + 4, lw = colW - 8;
      var yy = pdf.paragrafo(x, yNomi, lw, tp.nome, 8.5, { bold: true, colore: NOTTE, allinea: "centro" });
      yy = Math.max(yy, yNomi + 2 * 8.5 * 1.3) + 2;
      if (tp.data) { yy = pdf.paragrafo(x, yy, lw, tp.data, 11, { bold: true, allinea: "centro" }); }
      yy = pdf.paragrafo(x, yy + 1, lw, tp.esito, 8, { colore: (tp.stato === "fatto" || tp.stato === "superata") ? VERDE_S : "#333333", allinea: "centro" });
      yMax = Math.max(yMax, yy);
    });
    y = yMax + 8;

    // Due riquadri: tempo e domande
    var bw = (W - 10) / 2, bx1 = M, bx2 = M + bw + 10;
    var domande = ["Questa terapia può andare bene per me?", n ? "A quale di queste strutture mi conviene rivolgermi, e con quale impegnativa?" : "A quale struttura posso rivolgermi, anche fuori regione?", "Cosa devo fare prima che la prescrizione passi dal registro?"];
    var hDom = 18;
    domande.forEach(function (d) { hDom += pdf.altezzaParagrafo(d, bw - 24, 8.5); });
    var hTempo = 18 + 18 + pdf.altezzaParagrafo(mesi !== null ? "tra la decisione europea e l'apertura del registro in Italia" : "una delle due date non è presente nelle liste consultate", bw - 16, 8.5);
    var bh = Math.max(hDom, hTempo) + 10;
    assicura(bh + 6);
    pdf.rettangolo(bx1, y, bw, bh, { bordo: LINEA, spess: 0.8 });
    pdf.rettangolo(bx1, y, 3, bh, { riempi: BLU });
    pdf.testo(bx1 + 10, y + 13, "Dall'approvazione europea al rimborso", 9.5, { bold: true, colore: NOTTE });
    pdf.testo(bx1 + 10, y + 30, mesi !== null ? testoMesi(mesi) : "n.d.", 16, { bold: true, colore: BLU });
    pdf.paragrafo(bx1 + 10, y + 36, bw - 16, mesi !== null ? "tra la decisione europea e l'apertura del registro in Italia" : "una delle due date non è presente nelle liste consultate", 8.5);
    pdf.rettangolo(bx2, y, bw, bh, { bordo: LINEA, spess: 0.8 });
    pdf.rettangolo(bx2, y, 3, bh, { riempi: BLU });
    pdf.testo(bx2 + 10, y + 13, "Domande per il colloquio", 9.5, { bold: true, colore: NOTTE });
    var yd = y + 18;
    domande.forEach(function (d) {
      pdf.cerchio(bx2 + 14, yd + 6, 1.5, { riempi: "#000000" });
      yd = pdf.paragrafo(bx2 + 20, yd, bw - 26, d, 8.5);
    });
    y += bh + 4;

    if (pt.indicazioni && pt.indicazioni.length) {
      sezione("Indicazione rimborsata (testo ufficiale AIFA)");
      pt.indicazioni.forEach(function (ind) {
        var h = pdf.altezzaParagrafo(ind, W - 10, 8.5);
        assicura(h + 4);
        pdf.linea(M + 1, y, M + 1, y + h, 1.5, LINEA);
        y = pdf.paragrafo(M + 8, y, W - 10, ind, 8.5, { colore: "#222222" }) + 3;
      });
    }

    sezione("Strutture del Servizio sanitario abilitate alla prescrizione in " + nomeRegione(regione) + (n ? " (" + n + ")" : ""));
    if (n) {
      var cw = (W - 14) / 2, i = 0, col = 0, yTop = y;
      while (i < strutture.length) {
        var voce = (i + 1) + ". " + strutture[i];
        var h = pdf.altezzaParagrafo(voce, cw - 4, 8.5, false, 11);
        if (y + h > H - 52) {
          if (col === 0) { col = 1; y = yTop; continue; }
          piede(); pdf.nuovaPagina(); testata(); col = 0; yTop = y;
        }
        y = pdf.paragrafo(M + col * (cw + 14), y, cw - 4, voce, 8.5, { interlinea: 11 });
        i++;
      }
      if (col === 1) { /* la colonna destra puo' essere piu' corta: si riparte dal punto piu' basso */ }
      y = Math.max(y, yTop) + 4;
      if (t.regione.corrispondenza === "medicinale") {
        assicura(14);
        y = pdf.paragrafo(M, y, W, "Elenco riferito al farmaco nel suo insieme: la fonte non distingue la singola malattia.", 8, { colore: GRIGIO });
      }
    } else if (pa.gruppo === "attesa") {
      y = pdf.paragrafo(M, y, W, "Al " + dataIt(t.rimborso.aggiornato_al) + " il rimborso non risulta nelle liste consultate: le strutture abilitate vengono indicate dopo la decisione sul rimborso.", 9);
    } else if (pa.gruppo === "senza_registro") {
      y = pdf.paragrafo(M, y, W, "Il farmaco è rimborsato senza registro di monitoraggio: non esiste un elenco di strutture abilitate, la prescrizione segue le regole ordinarie.", 9);
    } else {
      y = pdf.paragrafo(M, y, W, "Non risultano strutture abilitate al " + dataIt(t.regione.aggiornato_al) + ". Lo specialista può indicare il percorso nella regione o in una regione vicina.", 9);
    }

    sezione("Fonti ufficiali");
    [["1", t.ue], ["2", t.cnn], ["3", t.rimborso], ["4", t.regione]].forEach(function (c) {
      var link = c[1].link || "";
      var rif = /\/documents\/|\.pdf$/i.test(link) ? "provvedimento AIFA (PDF) su aifa.gov.it" : link;
      var riga = "Tappa " + c[0] + " · " + c[1].fonte + (c[1].aggiornato_al ? " (aggiornata al " + dataIt(c[1].aggiornato_al) + ")" : "") + " · " + rif;
      var h = pdf.altezzaParagrafo(riga, W, 8);
      assicura(h + 2);
      y = pdf.paragrafo(M, y, W, riga, 8, { colore: "#222222" }) + 1;
    });
    assicura(16);
    y = pdf.paragrafo(M, y + 2, W, "Dati: AIFA, Liste dei farmaci, licenza CC BY 4.0 (https://www.aifa.gov.it/liste-dei-farmaci). Generato da un prototipo non commerciale, Beautiful Hack 2026.", 8, { colore: GRIGIO });

    var avviso = "Queste informazioni non sostituiscono il medico e non valutano l'idoneità a una terapia. In emergenza chiama il 112.";
    var ha = pdf.altezzaParagrafo(avviso, W - 16, 9) + 12;
    assicura(ha + 10);
    y += 6;
    pdf.rettangolo(M, y, W, ha, { bordo: "#000000", spess: 1.2 });
    pdf.paragrafo(M + 8, y + 6, W - 16, avviso, 9);
    piede();
    return pdf.byte();
  }

  function scaricaPdf(pa, pt, regione, strutture, mesi) {
    var bytes = creaPdfProspetto(pa, pt, regione, strutture, mesi);
    var blob = new Blob([bytes], { type: "application/pdf" });
    var nome = "dove-la-mia-cura-" + pa.chiave.slice(0, 30) + "-" + nomeRegione(regione).toLowerCase().replace(/[^a-z]+/g, "-") + ".pdf";
    var url = URL.createObjectURL(blob);
    var a = el("a", { href: url, download: nome });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 2000);
    annuncia("PDF generato: " + nome);
  }

  // ---------- Schermata 4: prospetto a schermo, da salvare in PDF o condividere ----------
  function schermataProspetto(pa, patIdx, regione) {
    var pt = pa.patologie[patIdx];
    var t = {};
    pt.tappe.forEach(function (x) { t[x.id] = x; });
    var strutture = (t.regione.per_regione[regione] || []).map(function (i) { return DATI.strutture[i]; })
      .sort(function (a, b) { return a.localeCompare(b, "it"); });
    var mesi = mesiTra(t.ue.data, t.rimborso.data);
    preparaStampa(pa, pt, regione, strutture, mesi);

    var indietro = "#/" + pa.chiave + "/" + patIdx + "/" + encodeURIComponent(regione);
    schermata.innerHTML = "";
    barraMedico.hidden = true;
    schermata.appendChild(passi(3));
    schermata.appendChild(el("button", { type: "button", class: "btn-indietro", text: "← Torna alle tappe", onclick: function () { vai(indietro); } }));
    schermata.appendChild(el("h1", { text: "Prospetto per il medico" }));
    schermata.appendChild(el("p", { class: "intro", text: "Qui c'è tutto quello che serve per parlarne con il medico: le tappe, le strutture, le fonti e tre domande. Scaricalo in PDF o stampalo." }));

    var azioni = el("div", { class: "azioni" });
    azioni.appendChild(el("button", { type: "button", class: "btn btn-pieno", text: "Scarica PDF (A4)", onclick: function () { scaricaPdf(pa, pt, regione, strutture, mesi); } }));
    azioni.appendChild(el("button", { type: "button", class: "btn", text: "Stampa", onclick: function () { window.print(); } }));
    if (navigator.share) {
      azioni.appendChild(el("button", { type: "button", class: "btn", text: "Condividi", onclick: function () {
        navigator.share({
          title: "Dov'è la mia cura? " + pa.principio_attivo,
          text: pa.principio_attivo + " · " + maiuscolaIniziale(pt.patologia) + " · " + nomeRegione(regione) + " (dati AIFA)",
          url: location.href
        }).catch(function () { /* condivisione annullata */ });
      } }));
    }
    schermata.appendChild(azioni);
    schermata.appendChild(el("p", { class: "nota", text: "Il PDF nasce qui, sul tuo dispositivo: funziona anche senza rete ed è in formato A4. \"Stampa\" usa invece la stampa del browser." }));

    // Due anteprime dello stesso contenuto: foglio A4 in scala (come in stampa) e vista di lettura
    var vista = el("div", { class: "prospetto-vista", "aria-label": "Prospetto, vista di lettura" });
    vista.innerHTML = stampa.innerHTML;
    var foglio = el("div", { class: "foglio-a4" });
    foglio.innerHTML = stampa.innerHTML;
    var cornice = el("div", { class: "foglio-a4-cornice", "aria-label": "Prospetto, anteprima del foglio A4" }, [foglio]);

    var telefono = window.matchMedia("(max-width: 40rem)").matches;
    var modo = telefono ? "lettura" : "a4";
    var btnModo = el("button", { type: "button", class: "btn", "aria-pressed": "false" });
    function applicaModo() {
      cornice.hidden = modo !== "a4";
      vista.hidden = modo !== "lettura";
      btnModo.textContent = modo === "a4" ? "Vista di lettura" : "Anteprima foglio A4";
      if (modo === "a4") scalaFoglio();
    }
    function scalaFoglio() {
      var larg = cornice.clientWidth;
      if (!larg) return;
      var k = Math.min(1, larg / 794);
      foglio.style.transform = "scale(" + k + ")";
      foglio.style.left = Math.max(0, Math.floor((larg - 794 * k) / 2)) + "px";
      cornice.style.height = Math.ceil(foglio.offsetHeight * k + 16) + "px";
    }
    btnModo.addEventListener("click", function () { modo = modo === "a4" ? "lettura" : "a4"; applicaModo(); });
    window.addEventListener("resize", function () { if (!cornice.hidden) scalaFoglio(); });
    azioni.appendChild(btnModo);
    schermata.appendChild(el("p", { class: "nota", text: "L'anteprima del foglio mostra la pagina esattamente com'è stampata, in formato A4 verticale." }));
    schermata.appendChild(cornice);
    schermata.appendChild(vista);
    applicaModo();
    setTimeout(scalaFoglio, 50);

    schermata.appendChild(el("div", { class: "azioni" }, [
      el("button", { type: "button", class: "btn btn-pieno", text: "Scarica PDF (A4)", onclick: function () { scaricaPdf(pa, pt, regione, strutture, mesi); } }),
      el("button", { type: "button", class: "btn", text: "← Torna alle tappe", onclick: function () { vai(indietro); } })
    ]));
    annuncia("Prospetto per il medico di " + pa.principio_attivo + ". Pulsante Scarica PDF.");
    focusTitolo();

    // Gancio di verifica automatica: con ?pdf=base64 il PDF viene scritto nella pagina (nessun download)
    if (/[?&]pdf=base64/.test(location.search)) {
      var b = creaPdfProspetto(pa, pt, regione, strutture, mesi), s = "";
      for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
      schermata.appendChild(el("textarea", { id: "pdf-base64", hidden: "", text: btoa(s) }));
    }
  }

  // ---------- Schermata 1: ricerca ----------
  function schermataRicerca() {
    barraMedico.hidden = true;
    stampa.innerHTML = "";
    schermata.innerHTML = "";

    var lista = el("ul", { id: "suggerimenti", class: "suggerimenti", role: "listbox", "aria-label": "Principi attivi trovati" });
    var input = el("input", {
      type: "search", id: "cerca", autocomplete: "off", spellcheck: "false", autocapitalize: "off",
      placeholder: "Esempio: tofersen", "aria-describedby": "aiuto-cerca",
      role: "combobox", "aria-autocomplete": "list", "aria-controls": "suggerimenti", "aria-expanded": "false"
    });
    var opzioni = [];
    var attivo = -1;

    function evidenzia(i) {
      opzioni.forEach(function (o, k) { o.setAttribute("aria-selected", k === i ? "true" : "false"); });
      attivo = i;
      if (i >= 0) {
        input.setAttribute("aria-activedescendant", opzioni[i].id);
        opzioni[i].scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    }

    function aggiorna() {
      var q = input.value.trim().toLowerCase();
      lista.innerHTML = "";
      opzioni = [];
      evidenzia(-1);
      if (q.length < 2) { input.setAttribute("aria-expanded", "false"); return; }
      var trovati = DATI.principi_attivi.filter(function (p) {
        return p.principio_attivo.toLowerCase().indexOf(q) >= 0 ||
          p.patologie.some(function (pt) { return pt.patologia.toLowerCase().indexOf(q) >= 0; });
      }).slice(0, 12);
      if (!trovati.length) {
        lista.appendChild(el("li", { class: "vuoto", text: "Con questo nome non troviamo nulla. Prova a controllare come è scritto, oppure chiedi al farmacista come si chiama il principio attivo." }));
        annuncia("Nessun risultato.");
      } else {
        annuncia(trovati.length + (trovati.length === 1 ? " risultato. " : " risultati. ") + "Usa le frecce su e giù per scorrere, Invio per scegliere.");
      }
      trovati.forEach(function (p, i) {
        var sotto;
        if (p.gruppo === "registro") {
          sotto = p.patologie.map(function (pt) { return maiuscolaIniziale(pt.patologia); }).slice(0, 3).join(" · ");
          if (p.patologie.length > 3) sotto += " · …";
        } else {
          sotto = GRUPPI[p.gruppo];
        }
        var b = el("button", { type: "button", role: "option", id: "opzione-" + i, "aria-selected": "false", tabindex: "-1",
          onclick: function () { vai("#/" + p.chiave); } }, [p.principio_attivo, el("small", { text: sotto })]);
        opzioni.push(b);
        lista.appendChild(el("li", null, [b]));
      });
      input.setAttribute("aria-expanded", "true");
    }
    input.addEventListener("input", aggiorna);
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown" && opzioni.length) { ev.preventDefault(); evidenzia((attivo + 1) % opzioni.length); }
      else if (ev.key === "ArrowUp" && opzioni.length) { ev.preventDefault(); evidenzia((attivo - 1 + opzioni.length) % opzioni.length); }
      else if (ev.key === "Enter") {
        ev.preventDefault();
        var scelta = attivo >= 0 ? opzioni[attivo] : opzioni[0];
        if (scelta) scelta.click();
      } else if (ev.key === "Escape") { input.value = ""; aggiorna(); }
    });

    function chipsDi(lista, etichetta) {
      var ul = el("ul", { class: "chips", "aria-label": etichetta });
      lista.forEach(function (p) {
        ul.appendChild(el("li", null, [el("button", { type: "button", text: p.principio_attivo, onclick: function () { vai("#/" + p.chiave); } })]));
      });
      return ul;
    }
    var nuovi = DATI.principi_attivi.filter(function (p) { return p.nuovo_2026; });
    var chips = chipsDi(nuovi.slice(0, 14), "Principi attivi con rimborso iniziato nel 2026");
    // In attesa: approvati in Europa di recente, rimborso non ancora risultante (i piu' recenti prima)
    var attesa = DATI.principi_attivi.filter(function (p) { return p.gruppo === "attesa" && p.principio_attivo.length <= 30; })
      .sort(function (a, b) { return (b.patologie[0].tappe[0].data || "").localeCompare(a.patologie[0].tappe[0].data || ""); });
    var chipsAttesa = chipsDi(attesa.slice(0, 10), "Principi attivi approvati in Europa, rimborso non ancora risultante");

    var col1 = el("div", null, [
      passi(1),
      el("h1", { text: "Cerca la tua terapia" }),
      el("p", { class: "intro", text: "Scrivi il nome del principio attivo: lo trovi sulla prescrizione o sul foglietto. Se non lo ricordi, scrivi la malattia." }),
      el("label", { for: "cerca", text: "Principio attivo o malattia" }),
      input,
      el("p", { id: "aiuto-cerca", class: "campo-aiuto", text: "Bastano due lettere. Cerchiamo per principio attivo, non per nome commerciale." }),
      lista,
      el("h2", { text: "Rimborsate da quest'anno" }),
      el("p", { class: "nota", text: "Terapie il cui registro di monitoraggio è stato aperto nel 2026." }),
      chips,
      el("h2", { text: "Approvate in Europa, in attesa in Italia" }),
      el("p", { class: "nota", text: "Autorizzate da poco: in Italia il rimborso non risulta ancora nelle liste." }),
      chipsAttesa
    ]);
    var col2 = el("div", null, [
      el("div", { class: "card card-primaria" }, [
        el("h2", { text: "Che cosa trovi qui" }),
        el("p", { text: "Per ogni terapia ti mostriamo quattro tappe: quando è stata approvata in Europa, quando è arrivata in Italia, se e da quando il Servizio sanitario la rimborsa, e in quali strutture della tua regione può essere prescritta." }),
        el("p", { text: "I dati sono quelli pubblici di AIFA, con la data di ogni lista. Di te non raccogliamo nulla." })
      ]),
      el("div", { class: "card" }, [
        el("h2", { text: "Accanto al medico" }),
        el("p", { text: "Questa pagina ti aiuta a capire a che punto è il percorso e a preparare le domande. Se una terapia è adatta a te, lo decide il medico insieme a te." })
      ])
    ]);
    schermata.appendChild(el("div", { class: "griglia griglia-timeline" }, [col1, col2]));
    annuncia("Ricerca della terapia.");
    focusTitolo();
  }

  // ---------- Schermata 2: scelta patologia e regione ----------
  function schermataScelta(pa, patIdx, regione) {
    barraMedico.hidden = true;
    stampa.innerHTML = "";
    schermata.innerHTML = "";

    schermata.appendChild(passi(2));
    schermata.appendChild(el("button", { type: "button", class: "btn-indietro", text: "← Torna alla ricerca", onclick: function () { vai("#/"); } }));
    schermata.appendChild(el("h1", { text: pa.principio_attivo }));
    if (pa.area) schermata.appendChild(el("p", { class: "intro", text: "Area terapeutica: " + pa.area.toLowerCase() + "." }));

    if (patIdx === null) {
      schermata.appendChild(el("h2", { text: "Per quale malattia?" }));
      schermata.appendChild(el("p", { class: "nota", text: "Lo stesso farmaco può essere rimborsato per più malattie, con tempi diversi. Scegli la tua." }));
      var lista = el("ul", { class: "lista-scelte" });
      pa.patologie.forEach(function (pt, i) {
        var rimb = pt.tappe[2].data;
        lista.appendChild(el("li", null, [
          el("button", { type: "button", onclick: function () { vai("#/" + pa.chiave + "/" + i); } }, [
            maiuscolaIniziale(pt.patologia),
            el("small", { text: rimb ? "Rimborsato dal " + dataIt(rimb) : "" })
          ])
        ]));
      });
      schermata.appendChild(lista);
      annuncia(pa.principio_attivo + ": scegli la malattia tra " + pa.patologie.length + ".");
      focusTitolo();
      return;
    }

    var pt = pa.patologie[patIdx];
    schermata.appendChild(el("ul", { class: "riepilogo" }, [el("li", null, ["Malattia: ", el("b", { text: maiuscolaIniziale(pt.patologia) })])]));
    if (pa.patologie.length > 1) {
      schermata.appendChild(el("button", { type: "button", class: "btn-indietro", text: "Cambia malattia", onclick: function () { vai("#/" + pa.chiave); } }));
    }

    var sel = el("select", { id: "regione", "aria-describedby": "aiuto-regione" });
    sel.appendChild(el("option", { value: "", text: "Scegli la regione…" }));
    DATI.regioni.forEach(function (r) {
      var o = el("option", { value: r, text: nomeRegione(r) });
      if (r === regione) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener("change", function () {
      if (sel.value) vai("#/" + pa.chiave + "/" + patIdx + "/" + encodeURIComponent(sel.value));
    });
    schermata.appendChild(el("label", { for: "regione", text: "In quale regione vivi?" }));
    schermata.appendChild(sel);
    schermata.appendChild(el("p", { id: "aiuto-regione", class: "campo-aiuto", text: "Ci serve solo per mostrarti le strutture abilitate vicino a te. Non usiamo il GPS e non salviamo nulla." }));
    annuncia(pa.principio_attivo + ", " + maiuscolaIniziale(pt.patologia) + ": scegli la regione.");
    focusTitolo();
    sel.focus();
  }

  // ---------- Studi clinici (ClinicalTrials.gov) ----------
  var STATI_STUDIO = {
    RECRUITING: "Recluta partecipanti", NOT_YET_RECRUITING: "Non recluta ancora", COMPLETED: "Concluso",
    ACTIVE_NOT_RECRUITING: "In corso, non recluta", ENROLLING_BY_INVITATION: "Partecipazione solo su invito",
    TERMINATED: "Terminato in anticipo", SUSPENDED: "Sospeso", UNKNOWN: "Stato non aggiornato nel registro"
  };
  var FASI = {
    EARLY_PHASE1: ["1 iniziale", "Le primissime prove, su poche persone."],
    PHASE1: ["1", "Le prime prove, di solito su poche persone: si valuta soprattutto la sicurezza."],
    PHASE2: ["2", "Si studiano gli effetti della terapia sulla malattia e si continua a valutarne la sicurezza."],
    PHASE3: ["3", "Coinvolge in genere più persone, per raccogliere altre informazioni su efficacia e sicurezza."],
    PHASE4: ["4", "Si svolge dopo l'autorizzazione, per raccogliere altre informazioni sulla terapia."]
  };
  var SCOPI = { TREATMENT: "Studiare un trattamento", PREVENTION: "Studiare la prevenzione", DIAGNOSTIC: "Studiare la diagnosi", SUPPORTIVE_CARE: "Studiare le cure di supporto" };
  var ASSEGNAZIONI = {
    RANDOMIZED: "I partecipanti sono assegnati ai gruppi in modo casuale.",
    NON_RANDOMIZED: "I partecipanti sono assegnati ai gruppi in modo non casuale.",
    NA: "L'assegnazione a più gruppi non è prevista."
  };
  var CHI_NON_SA = { PARTICIPANT: "i partecipanti", INVESTIGATOR: "gli sperimentatori", CARE_PROVIDER: "chi assiste i partecipanti", OUTCOMES_ASSESSOR: "chi valuta i risultati" };
  var CONTROLLI = {
    PLACEBO_COMPARATOR: "Un gruppo riceve un placebo, cioè un prodotto senza principio attivo.",
    SHAM_COMPARATOR: "Un gruppo riceve una procedura simulata, senza il trattamento in studio.",
    NO_INTERVENTION: "Un gruppo non riceve il trattamento in studio."
  };

  // Il registro usa date complete (2020-06-19) o solo mese e anno (2028-11)
  function dataStudio(iso) {
    var p = (iso || "").split("-");
    return p.length === 3 ? dataLunga(iso) : p.length === 2 ? MESI[parseInt(p[1], 10) - 1] + " " + p[0] : p[0];
  }

  function linkEsterno(url, testo) {
    return el("a", { href: url, target: "_blank", rel: "noopener" }, [testo, el("span", { class: "sr-only", text: " (si apre in una nuova scheda)" })]);
  }

  function studiDi(pa, patIdx) {
    return (STUDI && STUDI.principi[pa.chiave] && STUDI.principi[pa.chiave][pa.patologie[patIdx].patologia]) || null;
  }

  function nomeFasi(s) {
    var n = s.fasi.filter(function (f) { return FASI[f]; }).map(function (f) { return FASI[f][0]; });
    return n.length ? "Studio di fase " + n.join(" e ") : "Studio clinico";
  }

  function cardStudi(pa, patIdx, regione) {
    var voce = studiDi(pa, patIdx);
    var card = el("section", { class: "card card-studi", "aria-labelledby": "titolo-studi" }, [el("h2", { id: "titolo-studi", text: "Studi clinici" })]);
    if (!voce) {
      card.appendChild(el("p", { text: "In questo prototipo non abbiamo ancora cercato gli studi di questa terapia. Chiedi allo specialista se ce ne sono." }));
      card.appendChild(el("p", { class: "fonte" }, ["Registri ufficiali, in inglese: ", linkEsterno("https://clinicaltrials.gov/", "ClinicalTrials.gov"), " e ", linkEsterno("https://euclinicaltrials.eu/", "registro europeo CTIS"), "."]));
      return card;
    }
    var base = "#/" + pa.chiave + "/" + patIdx + "/" + encodeURIComponent(regione) + "/studio/";
    [["aperti", "Reclutano in Italia"], ["risultati", "Fase 3 con risultati pubblicati"]].forEach(function (g) {
      var ids = voce[g[0]], n = voce["n_" + g[0]], esclusi = voce["esclusi_" + g[0]];
      card.appendChild(el("h3", { text: g[1] }));
      if (ids.length) {
        card.appendChild(el("ul", { class: "lista-studi" }, ids.map(function (id) {
          var s = STUDI.studi[id];
          return el("li", null, [el("a", { href: base + id }, [
            el("b", { text: nomeFasi(s) }),
            el("span", { text: STATI_STUDIO[s.stato] || "Stato non presente" }),
            el("small", { text: id + (s.partecipanti ? " · " + s.partecipanti + " partecipanti" + (s.partecipanti_tipo === "ESTIMATED" ? " previsti" : "") : "") })
          ])]);
        })));
        if (n > ids.length) card.appendChild(el("p", { class: "nota", text: "Sono i " + ids.length + " aggiornati più di recente su " + n + ". L'ordine non è una classifica." }));
      } else if (!esclusi) {
        card.appendChild(el("p", { class: "nota", text: "Al " + dataIt(STUDI.dati_registro) + " la nostra ricerca non ne trova." }));
      }
      if (esclusi) {
        card.appendChild(el("p", { class: "nota", text: (esclusi === 1 ? "Nel registro c'è " + (ids.length ? "un altro studio" : "uno studio") + " che qui non mostriamo: può" : "Nel registro ci sono " + (ids.length ? "altri " : "") + esclusi + " studi che qui non mostriamo: possono") + " riguardare confronti tra trattamenti o dosaggi. Parlane con lo specialista." }));
      }
    });
    card.appendChild(el("p", { class: "nota", text: pa.gruppo === "registro" ?
      "Cerchiamo per principio attivo e malattia, senza distinguere lo stadio o le cure già fatte." :
      "Cerchiamo solo per principio attivo: le liste AIFA consultate non distinguono la malattia." }));
    card.appendChild(el("p", { class: "fonte" }, ["Fonte: ", linkEsterno("https://clinicaltrials.gov/", "ClinicalTrials.gov"), " (dati del registro al " + dataIt(STUDI.dati_registro) + ")"]));
    return card;
  }

  function schermataStudio(pa, patIdx, regione, s) {
    var pt = pa.patologie[patIdx];
    var t = {};
    pt.tappe.forEach(function (x) { t[x.id] = x; });
    var strutture = (t.regione.per_regione[regione] || []).map(function (i) { return DATI.strutture[i]; })
      .sort(function (a, b) { return a.localeCompare(b, "it"); });
    preparaStampa(pa, pt, regione, strutture, mesiTra(t.ue.data, t.rimborso.data));
    var indietro = "#/" + pa.chiave + "/" + patIdx + "/" + encodeURIComponent(regione);
    hashProspetto = indietro + "/prospetto";
    var scheda = "https://clinicaltrials.gov/study/" + s.nct;

    schermata.innerHTML = "";
    var colonna = el("div");
    colonna.appendChild(passi(3));
    colonna.appendChild(el("button", { type: "button", class: "btn-indietro", text: "← Torna alle tappe", onclick: function () { vai(indietro); } }));
    colonna.appendChild(el("h1", { text: nomeFasi(s) + " su " + pa.principio_attivo.toLowerCase() }));
    var malattia = s.condizioni.length ? s.condizioni.join(", ") : (pa.gruppo === "registro" ? maiuscolaIniziale(pt.patologia) : "");
    colonna.appendChild(el("ul", { class: "riepilogo", "aria-label": "Lo studio in breve" }, [
      malattia ? el("li", null, ["Malattia: ", el("b", { text: malattia })]) : null,
      el("li", null, ["Stato: ", el("b", { text: STATI_STUDIO[s.stato] || "Dato non presente" })]),
      el("li", null, ["Codice: ", el("b", { text: s.nct })])
    ]));
    colonna.appendChild(el("p", { class: "avviso-studio", text: "Questa pagina spiega com'è fatto lo studio. Non dice se puoi partecipare o se la terapia è adatta a te: parlane con il tuo specialista. In emergenza chiama il 112." }));

    var testo = SPIEGATI && SPIEGATI.testi && SPIEGATI.testi[s.nct];
    if (testo && (testo.rivisto === true || BOZZE)) {
      colonna.appendChild(el("section", { class: "card card-primaria" }, [
        testo.rivisto === true ? null : el("p", { class: "etichetta-bozza", text: "Bozza da rivedere" }),
        el("h2", { text: "Che cosa voleva capire lo studio?" }),
        el("p", { text: testo.obiettivo }),
        el("p", { text: testo.misura }),
        el("p", { class: "nota", text: "Testo in parole semplici basato sulla scheda ufficiale. Non descrive i risultati." })
      ]));
    }

    function sezione(titolo, righe) {
      var dl = el("dl", { class: "dati-studio" });
      righe.forEach(function (r) {
        if (!r || !r[1] || !r[1].length) return;
        dl.appendChild(el("dt", { text: r[0] }));
        [].concat(r[1]).forEach(function (x) { dl.appendChild(el("dd", null, [x])); });
      });
      if (!dl.children.length) return;
      colonna.appendChild(el("h2", { text: titolo }));
      colonna.appendChild(dl);
    }

    var chi = s.chi_cecita.map(function (x) { return CHI_NON_SA[x]; }).filter(Boolean);
    sezione("Com'è fatto", [
      ["Fase", s.fasi.filter(function (f) { return FASI[f]; }).map(function (f) { return "Fase " + FASI[f][0] + ". " + FASI[f][1]; })],
      ["Scopo", SCOPI[s.scopo]],
      ["Partecipanti", s.partecipanti ? s.partecipanti + (s.partecipanti_tipo === "ESTIMATED" ? " previsti" : "") : null],
      ["Gruppi", [ASSEGNAZIONI[s.assegnazione]].concat(s.gruppi.map(function (g) { return CONTROLLI[g]; })).filter(Boolean)],
      ["Chi conosce il trattamento", s.cecita === "NONE" ? "Lo studio è in aperto: il trattamento assegnato è noto." :
        (chi.length ? "Non sanno quale trattamento è assegnato: " + chi.join(", ") + "." : null)]
    ]);
    sezione("A che punto è", [
      ["Inizio" + (s.inizio_tipo === "ESTIMATED" ? " previsto" : ""), dataStudio(s.inizio)],
      ["Fine" + (s.fine_tipo === "ESTIMATED" ? " prevista" : ""), dataStudio(s.fine)],
      ["Risultati", s.risultati_dal ? ["Pubblicati nel registro il " + dataStudio(s.risultati_dal) + ". Chiedi allo specialista di spiegarteli."] : "Nel registro non risultano pubblicati."],
      ["Ultimo aggiornamento della scheda", dataStudio(s.aggiornato)]
    ]);

    colonna.appendChild(el("h2", { text: "Dove si svolge in Italia" }));
    if (s.citta.length) {
      colonna.appendChild(el("ul", { class: "strutture" }, s.citta.map(function (c) {
        return el("li", { text: c.citta + (c.recluta ? " · recluta" : s.stato === "RECRUITING" ? " · non risulta in reclutamento" : "") });
      })));
      colonna.appendChild(el("p", { class: "nota", text: "Sono le città indicate nel registro per tutta l'Italia, non solo per la tua regione." }));
    } else {
      colonna.appendChild(el("p", { text: "Nel registro non risultano sedi italiane per questo studio." }));
    }

    colonna.appendChild(el("h2", { text: "Scheda ufficiale e fonte" }));
    colonna.appendChild(el("p", null, [linkEsterno(scheda, "Apri la scheda completa su ClinicalTrials.gov"), " (in inglese)."]));
    colonna.appendChild(el("p", { class: "fonte", text: "Fonte: ClinicalTrials.gov. Dati del registro al " + dataIt(STUDI.dati_registro) + ", scaricati il " + dataIt(STUDI.scaricato_il) + "." }));
    colonna.appendChild(el("p", { class: "fonte", text: "Modifiche ai dati: abbiamo scelto alcuni campi, li abbiamo tradotti e spiegati in italiano. Delle sedi mostriamo solo le città italiane, con nomi uniformati e senza quelle incoerenti nella fonte. Non riportiamo titolo, promotore, altri trattamenti, criteri di partecipazione, contatti e contenuto dei risultati. Lo studio può comprendere anche altri trattamenti." }));

    var laterale = el("div", { class: "laterale" }, [
      el("div", { class: "card card-primaria" }, [
        el("h2", { text: "Cosa chiedere al medico" }),
        el("ul", null, [
          el("li", { text: "Che cosa riguarda questo studio, in parole semplici?" }),
          el("li", { text: "I risultati sono pubblicati? Me li può spiegare?" }),
          el("li", { text: "Ci sono altri studi sulla mia malattia di cui parlare?" })
        ])
      ]),
      el("div", { class: "card laterale-mobile-nascosto" }, [
        el("h2", { text: "Prospetto per il medico" }),
        el("p", { text: "Un foglio A4 con le tappe della terapia. Gli studi clinici non sono compresi: annota il codice " + s.nct + "." }),
        pulsanteMedico(hashProspetto)
      ])
    ]);
    schermata.appendChild(el("div", { class: "griglia griglia-timeline" }, [colonna, laterale]));
    barraMedico.hidden = false;
    annuncia(nomeFasi(s) + " su " + pa.principio_attivo + ", codice " + s.nct + ".");
    focusTitolo();
  }

  // ---------- Schermata 3: linea del tempo ----------
  function schermataTimeline(pa, patIdx, regione) {
    var pt = pa.patologie[patIdx];
    var t = {};
    pt.tappe.forEach(function (x) { t[x.id] = x; });
    var strutture = (t.regione.per_regione[regione] || []).map(function (i) { return DATI.strutture[i]; })
      .sort(function (a, b) { return a.localeCompare(b, "it"); });
    var n = strutture.length;
    var mesi = mesiTra(t.ue.data, t.rimborso.data);
    hashProspetto = "#/" + pa.chiave + "/" + patIdx + "/" + encodeURIComponent(regione) + "/prospetto";

    schermata.innerHTML = "";
    var colonna = el("div");
    colonna.appendChild(passi(3));
    colonna.appendChild(el("button", { type: "button", class: "btn-indietro", text: "← Cambia malattia o regione", onclick: function () { vai("#/" + pa.chiave + "/" + patIdx); } }));
    colonna.appendChild(el("h1", { text: pa.principio_attivo }));
    colonna.appendChild(el("ul", { class: "riepilogo", "aria-label": "Scelte fatte" }, [
      el("li", null, ["Malattia: ", el("b", { text: maiuscolaIniziale(pt.patologia) })]),
      el("li", null, ["Regione: ", el("b", { text: nomeRegione(regione) })])
    ]));

    if (pt.indicazioni && pt.indicazioni.length) {
      var det = el("details", null, [el("summary", { text: "Indicazione rimborsata (testo ufficiale)" })]);
      pt.indicazioni.forEach(function (ind) { det.appendChild(el("p", { class: "indicazione", text: ind })); });
      colonna.appendChild(det);
    }

    var barra = barraTempo(t, pa.gruppo);
    if (barra) colonna.appendChild(barra);

    var ol = el("ol", { class: "timeline", "aria-label": "Le quattro tappe del percorso" });

    // Se il rimborso c'e', le tappe precedenti sono per forza superate anche senza data
    var superate = pa.gruppo !== "attesa";
    ["ue", "cnn"].forEach(function (id, k) {
      var x = t[id];
      var fatto = x.stato === "fatto" && x.data;
      var stato = fatto ? "fatto" : (superate ? "superata" : "non_risulta");
      ol.appendChild(tappa(k + 1, stato, TAPPE[id].titolo, [
        el("p", { class: "data", text: fatto ? dataLunga(x.data) : "Tappa superata, la data non è nelle liste" }),
        el("p", { class: "spiega", text: fatto ? TAPPE[id].spiega : (superate ? "Il farmaco è già rimborsato, quindi questo passaggio è stato fatto. La data però non compare nelle liste che consultiamo." : TAPPE[id].vuoto) })
      ], x));
    });

    var r = t.rimborso;
    var figli3, stato3 = "fatto";
    if (pa.gruppo === "attesa") {
      stato3 = "in_corso";
      figli3 = [
        el("p", { class: "data", text: "Al " + dataIt(r.aggiornato_al) + " il rimborso non risulta ancora" }),
        el("p", { class: "spiega", text: "Il farmaco è autorizzato, ma nelle liste di quelli rimborsati dal Servizio sanitario non compare ancora. Parlane con il tuo specialista: può dirti a che punto è." })
      ];
    } else if (pa.gruppo === "senza_registro") {
      figli3 = [
        el("p", { class: "data", text: "Rimborsato, senza registro di monitoraggio" }),
        el("p", { class: "spiega", text: "Il Servizio sanitario rimborsa questo farmaco (classe " + (r.classe_h ? "H, uso in ospedale" : "A") + ") e non serve un registro: lo prescrive il medico con le regole di sempre." })
      ];
    } else {
      figli3 = [
        el("p", { class: "data", text: r.data ? "Dal " + dataLunga(r.data) : "La data non è nelle liste" }),
        el("p", { class: "spiega", text: "Da questa data il Servizio sanitario paga la terapia per questa malattia. Per prescriverla, lo specialista compila un " + (TIPOLOGIE[r.tipologia] || "registro di monitoraggio") + "." })
      ];
      if (mesi !== null) figli3.push(el("p", { class: "nota", text: "Dall'approvazione in Europa al rimborso sono passati " + testoMesi(mesi) + "." }));
    }
    ol.appendChild(tappa(3, stato3, pa.gruppo === "attesa" ? "Rimborso dal Servizio sanitario nazionale" : TAPPE.rimborso.titolo, figli3, r));

    var x4 = t.regione;
    var titolo4 = n ? "Prescrivibile in " + nomeRegione(regione) + " in " + n + (n === 1 ? " struttura" : " strutture") : "Prescrivibile in " + nomeRegione(regione);
    var figli4;
    if (pa.gruppo === "attesa") {
      figli4 = [
        el("p", { class: "spiega", text: "Le strutture vengono abilitate solo dopo la decisione sul rimborso. Per ora questa tappa non è ancora iniziata." })
      ];
    } else if (pa.gruppo === "senza_registro") {
      figli4 = [
        el("p", { class: "spiega", text: "Qui non c'è un elenco di strutture, perché non serve un registro: la prescrizione segue le regole ordinarie della tua regione. Il tuo medico sa come fare." })
      ];
    } else if (n) {
      var elenco = el("ul", { class: "strutture" });
      strutture.forEach(function (s) { elenco.appendChild(el("li", { text: s })); });
      var dettagli = el("details", { open: n <= 8 ? "" : null }, [el("summary", { text: "Vedi " + (n === 1 ? "la struttura" : "le " + n + " strutture") + " del Servizio sanitario abilitate alla prescrizione" })]);
      if (n > 12) {
        // Filtro per citta' o nome: utile sul telefono con elenchi lunghi
        var idF = "filtro-strutture";
        var esito = el("p", { class: "campo-aiuto", id: idF + "-esito", "aria-live": "polite", text: n + " strutture" });
        var inputF = el("input", { type: "search", id: idF, autocomplete: "off", placeholder: "Esempio: una città o un nome", "aria-describedby": idF + "-esito" });
        inputF.addEventListener("input", function () {
          var q = inputF.value.trim().toLowerCase();
          var visibili = 0;
          Array.prototype.forEach.call(elenco.children, function (li) {
            var ok = !q || li.textContent.toLowerCase().indexOf(q) >= 0;
            li.className = ok ? "" : "nascosta";
            if (ok) visibili++;
          });
          esito.textContent = q ? visibili + " su " + n + " strutture" : n + " strutture";
        });
        dettagli.appendChild(el("div", { class: "filtro-strutture" }, [
          el("label", { for: idF, text: "Cerca nell'elenco", style: "margin-top:0.5rem" }), inputF, esito
        ]));
      }
      dettagli.appendChild(elenco);
      figli4 = [
        el("p", { class: "spiega", text: TAPPE.regione.spiega }),
        dettagli
      ];
      if (x4.corrispondenza === "medicinale") figli4.push(el("p", { class: "nota", text: "L'elenco riguarda le strutture abilitate per questo farmaco: per la singola malattia il dato non è distinto nella fonte." }));
    } else {
      figli4 = [
        el("p", { class: "data", text: "Al " + dataIt(x4.aggiornato_al) + " nessuna struttura della tua regione risulta abilitata." }),
        el("p", { class: "spiega", text: "Le regioni si muovono con tempi diversi. Chiedi allo specialista come fare: può indicarti un percorso nella tua regione o in una vicina." })
      ];
      // Regioni confinanti con strutture abilitate: informazione neutra, nessuna classifica
      var vicine = (CONFINI[regione] || []).map(function (rg) {
        return { regione: rg, n: (x4.per_regione[rg] || []).length };
      }).filter(function (v) { return v.n > 0; }).sort(function (a, b) { return a.regione.localeCompare(b.regione); });
      if (vicine.length) {
        var ulV = el("ul", { class: "strutture" });
        vicine.forEach(function (v) {
          ulV.appendChild(el("li", null, [
            el("a", { href: "#/" + pa.chiave + "/" + patIdx + "/" + encodeURIComponent(v.regione), text: nomeRegione(v.regione) }),
            " (" + v.n + (v.n === 1 ? " struttura" : " strutture") + ")"
          ]));
        });
        figli4.push(el("div", { class: "card card-primaria", style: "margin-top:0.75rem" }, [
          el("h3", { text: "Regioni confinanti con strutture abilitate" }),
          el("p", { class: "nota", text: "In queste regioni vicine ci sono già strutture abilitate. Chiedi allo specialista se e come puoi rivolgerti a una di queste." }),
          ulV
        ]));
      }
    }
    var stato4 = pa.gruppo === "registro" ? (n ? "fatto" : "non_ancora") : "non_ancora";
    ol.appendChild(tappa(4, stato4, pa.gruppo === "registro" ? titolo4 : "Prescrivibile nella tua regione", figli4, x4));
    colonna.appendChild(ol);
    colonna.appendChild(el("a", { href: "#contenuto", class: "torna-su", text: "↑ Torna all'inizio della pagina", onclick: function (ev) { ev.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); focusTitolo(); } }));

    var laterale = el("div", { class: "laterale" }, [
      el("div", { class: "card laterale-mobile-nascosto" }, [
        el("h2", { text: "Prospetto per il medico" }),
        el("p", { text: "Un foglio A4 con le tappe, le strutture, le fonti e le domande per il colloquio. Da scaricare e portare con te." }),
        pulsanteMedico(hashProspetto)
      ]),
      cardStudi(pa, patIdx, regione),
      el("div", { class: "card card-primaria" }, [
        el("h2", { text: "Cosa chiedere al medico" }),
        el("ul", null, DOMANDE.map(function (d, i) {
          return el("li", { text: i === 1 ? (n ? "A quale di queste strutture mi conviene rivolgermi, e con quale impegnativa?" : "A quale struttura posso rivolgermi, anche fuori regione?") : d });
        }))
      ])
    ]);
    schermata.appendChild(el("div", { class: "griglia griglia-timeline" }, [colonna, laterale]));

    preparaStampa(pa, pt, regione, strutture, mesi);
    barraMedico.hidden = false;
    annuncia("Percorso di " + pa.principio_attivo + " per " + maiuscolaIniziale(pt.patologia) + " in " + nomeRegione(regione) + ". " +
      (n ? n + (n === 1 ? " struttura abilitata." : " strutture abilitate.") : "Nessuna struttura risultante."));
    focusTitolo();
  }

  // Barra del tempo in scala: ogni tratto e' lungo quanto i mesi trascorsi
  function barraTempo(t, gruppo) {
    var fine = DATI.generato_il;
    var punti = [];
    if (t.ue.data) punti.push({ n: 1, data: t.ue.data, nome: "Europa", colore: "seg-1" });
    if (t.cnn.data) punti.push({ n: 2, data: t.cnn.data, nome: "Italia, in attesa", colore: "seg-2" });
    if (gruppo === "registro" && t.rimborso.data) punti.push({ n: 3, data: t.rimborso.data, nome: "Rimborsato", colore: "seg-3" });
    if (gruppo === "senza_registro" || punti.length < 2 || punti[punti.length - 1].data > fine) return null;
    var giorni = function (a, b) { return (new Date(b) - new Date(a)) / 86400000; };
    var totale = giorni(punti[0].data, fine);
    if (totale <= 0) return null;
    var larghezze = punti.map(function (p, i) {
      var a = p.data, b = i + 1 < punti.length ? punti[i + 1].data : fine;
      return Math.max(8, giorni(a, b) / totale * 100);
    });
    var somma = larghezze.reduce(function (s, x) { return s + x; }, 0);
    larghezze = larghezze.map(function (x) { return x / somma * 100; });

    var segmenti = el("div", { class: "segmenti", "aria-hidden": "true" });
    var etichette = el("div", { class: "etichette", "aria-hidden": "true" });
    var testo = [];
    punti.forEach(function (p, i) {
      var b = i + 1 < punti.length ? punti[i + 1].data : fine;
      var m = mesiTra(p.data, b);
      segmenti.appendChild(el("div", { class: "segmento " + p.colore, style: "width:" + larghezze[i] + "%" }));
      etichette.appendChild(el("div", { class: "etichetta-tempo" }, [
        el("span", { class: "tappa-n " + p.colore, text: String(p.n) }),
        el("span", null, [
          el("span", { class: "tappa-txt", text: p.nome + " · " + dataMedia(p.data) }),
          el("span", { class: "tappa-durata", text: " · " + testoMesi(m) + (i + 1 < punti.length ? " fino alla tappa " + punti[i + 1].n : " fino a oggi") })
        ])
      ]));
      testo.push("da " + p.nome.toLowerCase() + " (" + dataIt(p.data) + ") " + (i + 1 < punti.length ? "a " + punti[i + 1].nome.toLowerCase() : "a oggi") + ": " + testoMesi(m));
    });
    return el("div", { class: "barra-tempo" }, [
      el("h2", { text: "Il percorso nel tempo", style: "margin-top:1.25rem" }),
      el("p", { class: "nota", text: "Ogni tratto è lungo quanto il tempo passato tra una tappa e l'altra, fino al " + dataIt(fine) + "." }),
      segmenti,
      etichette,
      el("p", { class: "sr-only", text: "In parole: " + testo.join("; ") + "." })
    ]);
  }

  var ETICHETTE_STATO = { fatto: "Fatto", superata: "Superata · data non presente", in_corso: "In corso", non_ancora: "Non ancora", non_risulta: "Dato non presente" };

  function tappa(numero, stato, titolo, figli, fonte) {
    var li = el("li", { class: "tappa " + stato });
    li.appendChild(el("span", { class: "pallino", "aria-hidden": "true", text: stato === "fatto" || stato === "superata" ? "✓" : String(numero) }));
    li.appendChild(el("span", { class: "stato" }, [el("span", { class: "sr-only", text: "Tappa " + numero + ", stato: " }), ETICHETTE_STATO[stato]]));
    li.appendChild(el("h2", { text: titolo, style: "margin-top:0" }));
    figli.forEach(function (f) { li.appendChild(f); });
    if (fonte) {
      li.appendChild(el("p", { class: "fonte" }, [
        "Fonte: ", el("a", { href: fonte.link, target: "_blank", rel: "noopener" }, [fonte.fonte, el("span", { class: "sr-only", text: " (si apre in una nuova scheda)" })]),
        fonte.aggiornato_al ? " (aggiornata al " + dataIt(fonte.aggiornato_al) + ")" : ""
      ]));
    }
    return li;
  }

  // ---------- Prospetto stampabile per il medico (infografica A4) ----------
  function preparaStampa(pa, pt, regione, strutture, mesi) {
    var t = {};
    pt.tappe.forEach(function (x) { t[x.id] = x; });
    var oggi = dataIt(new Date().toISOString().slice(0, 10));
    var n = strutture.length;
    stampa.innerHTML = "";

    // Tabella di impaginazione: il tfoot si ripete su ogni pagina e riserva lo spazio al piè fisso
    var corpo = el("td");
    var layout = el("table", { class: "st-layout", role: "presentation" }, [
      el("tbody", null, [el("tr", null, [corpo])]),
      el("tfoot", null, [el("tr", null, [el("td")])])
    ]);
    stampa.appendChild(layout);
    stampa.appendChild(el("div", { class: "st-piede", text: "Dov'è la mia cura? · " + pa.principio_attivo + " · " + maiuscolaIniziale(pt.patologia) + " · " + nomeRegione(regione) + " · stampato il " + oggi }));
    stampa = corpo;

    stampa.appendChild(el("div", { class: "st-testata" }, [
      el("span", null, [el("strong", { text: "Dov'è la mia cura?" }), " · prospetto per il medico"]),
      el("span", { text: "Stampato il " + oggi + " · dati AIFA" })
    ]));
    stampa.appendChild(el("h1", { class: "st-titolo", text: pa.principio_attivo }));
    stampa.appendChild(el("p", { class: "st-sotto" }, [
      "Malattia: ", el("b", { text: maiuscolaIniziale(pt.patologia) }), " · Regione: ", el("b", { text: nomeRegione(regione) }),
      pa.atc ? " · Codice ATC " + pa.atc : ""
    ]));

    // Infografica: quattro tappe
    function stTappa(numero, stato, nome, data, esito) {
      return el("div", { class: "st-tappa " + stato }, [
        el("div", { class: "st-pallino", text: stato === "fatto" || stato === "superata" ? "✓" : String(numero) }),
        el("div", { class: "st-nome", text: numero + ". " + nome }),
        el("div", { class: "st-data", text: data }),
        el("div", { class: "st-esito", text: esito })
      ]);
    }
    var tappe = el("div", { class: "st-tappe" });
    var statoMancante = pa.gruppo === "attesa" ? "non_risulta" : "superata";
    var testoMancante = pa.gruppo === "attesa" ? "Dato non presente nelle liste" : "Superata, data non nelle liste";
    tappe.appendChild(stTappa(1, t.ue.data ? "fatto" : statoMancante, TAPPE.ue.breve, t.ue.data ? dataMedia(t.ue.data) : "✓", t.ue.data ? "Decisione della Commissione europea" : testoMancante));
    tappe.appendChild(stTappa(2, t.cnn.data ? "fatto" : statoMancante, TAPPE.cnn.breve, t.cnn.data ? dataMedia(t.cnn.data) : "✓", t.cnn.data ? "Provvedimento AIFA di inserimento" : testoMancante));
    if (pa.gruppo === "attesa") {
      tappe.appendChild(stTappa(3, "non_ancora", "Rimborso dal Servizio sanitario", "in attesa", "non risultante nelle liste al " + dataIt(t.rimborso.aggiornato_al)));
      tappe.appendChild(stTappa(4, "non_ancora", TAPPE.regione.breve, "—", "dopo la decisione sul rimborso"));
    } else if (pa.gruppo === "senza_registro") {
      tappe.appendChild(stTappa(3, "fatto", TAPPE.rimborso.breve, "sì", "senza registro (classe " + (t.rimborso.classe_h ? "H" : "A") + ")"));
      tappe.appendChild(stTappa(4, "fatto", TAPPE.regione.breve, "regole ordinarie", "nessun elenco di strutture"));
    } else {
      tappe.appendChild(stTappa(3, "fatto", TAPPE.rimborso.breve, t.rimborso.data ? dataMedia(t.rimborso.data) : "—", "Con " + (TIPOLOGIE[t.rimborso.tipologia] || "registro").split(" (")[0]));
      tappe.appendChild(stTappa(4, n ? "fatto" : "non_ancora", TAPPE.regione.breve, n ? n + (n === 1 ? " struttura" : " strutture") : "nessuna", n ? "abilitate in " + nomeRegione(regione) : "risultante al " + dataIt(t.regione.aggiornato_al)));
    }
    stampa.appendChild(tappe);

    // Riquadri: tempo e domande
    var riquadri = el("div", { class: "st-riquadri" });
    riquadri.appendChild(el("div", { class: "st-riquadro" }, [
      el("h2", { text: "Dall'approvazione europea al rimborso" }),
      el("p", { class: "st-tempo", text: mesi !== null ? testoMesi(mesi) : "n.d." }),
      el("p", { text: mesi !== null ? "tra la decisione europea e l'apertura del registro in Italia" : "una delle due date non è presente nelle liste consultate" })
    ]));
    riquadri.appendChild(el("div", { class: "st-riquadro" }, [
      el("h2", { text: "Domande per il colloquio" }),
      el("ul", null, [
        el("li", { text: "Questa terapia può andare bene per me?" }),
        el("li", { text: n ? "A quale di queste strutture mi conviene rivolgermi, e con quale impegnativa?" : "A quale struttura posso rivolgermi, anche fuori regione?" }),
        el("li", { text: "Cosa devo fare prima che la prescrizione passi dal registro?" })
      ])
    ]));
    stampa.appendChild(riquadri);

    if (pt.indicazioni && pt.indicazioni.length) {
      var sez = el("div", { class: "st-sezione" }, [el("h2", { text: "Indicazione rimborsata (testo ufficiale AIFA)" })]);
      pt.indicazioni.forEach(function (i) { sez.appendChild(el("p", { class: "st-indicazione", text: i })); });
      stampa.appendChild(sez);
    }

    var sezS = el("div", { class: "st-sezione" }, [el("h2", { text: "Strutture del Servizio sanitario abilitate alla prescrizione in " + nomeRegione(regione) + (n ? " (" + n + ")" : "") })]);
    if (n) {
      var ul = el("ol", { class: "st-strutture" });
      strutture.forEach(function (s) { ul.appendChild(el("li", { text: s })); });
      sezS.appendChild(ul);
      if (t.regione.corrispondenza === "medicinale") sezS.appendChild(el("p", { class: "st-indicazione", text: "Elenco riferito al farmaco nel suo insieme: la fonte non distingue la singola malattia." }));
    } else if (pa.gruppo === "attesa") {
      sezS.appendChild(el("p", { text: "Al " + dataIt(t.rimborso.aggiornato_al) + " il rimborso non risulta nelle liste consultate: le strutture abilitate vengono indicate dopo la decisione sul rimborso." }));
    } else if (pa.gruppo === "senza_registro") {
      sezS.appendChild(el("p", { text: "Il farmaco è rimborsato senza registro di monitoraggio: non esiste un elenco di strutture abilitate, la prescrizione segue le regole ordinarie." }));
    } else {
      sezS.appendChild(el("p", { text: "Non risultano strutture abilitate al " + dataIt(t.regione.aggiornato_al) + ". Lo specialista può indicare il percorso corretto nella regione o in una regione vicina." }));
    }
    stampa.appendChild(sezS);

    var sezF = el("div", { class: "st-sezione" }, [el("h2", { text: "Fonti ufficiali" })]);
    var tab = el("table", { class: "st-fonti" }, [
      el("thead", null, [el("tr", null, [el("th", { text: "Tappa" }), el("th", { text: "Lista AIFA (aggiornata al)" }), el("th", { text: "Riferimento" })])])
    ]);
    var tb = el("tbody");
    [["1", t.ue], ["2", t.cnn], ["3", t.rimborso], ["4", t.regione]].forEach(function (c) {
      // L'indirizzo di un provvedimento puo' contenere un nome commerciale: a schermo e in stampa
      // si mostra solo la dicitura generica, l'indirizzo resta nel collegamento.
      var link = c[1].link || "";
      var documento = /\/documents\/|\.pdf$/i.test(link);
      tb.appendChild(el("tr", null, [
        el("td", { text: c[0] }),
        el("td", { text: c[1].fonte + (c[1].aggiornato_al ? " (" + dataIt(c[1].aggiornato_al) + ")" : "") }),
        el("td", { class: "url" }, [documento
          ? el("a", { href: link, target: "_blank", rel: "noopener", text: "Provvedimento AIFA (PDF), da aifa.gov.it" })
          : el("a", { href: link, target: "_blank", rel: "noopener", text: link })])
      ]));
    });
    tab.appendChild(tb);
    sezF.appendChild(tab);
    sezF.appendChild(el("p", { class: "nota", text: "Dati: AIFA, Liste dei farmaci, licenza CC BY 4.0 (https://www.aifa.gov.it/liste-dei-farmaci). Generato da un prototipo non commerciale, Beautiful Hack 2026." }));
    stampa.appendChild(sezF);

    stampa.appendChild(el("p", { class: "st-avviso", text: "Queste informazioni non sostituiscono il medico e non valutano l'idoneità a una terapia. In emergenza chiama il 112." }));
    stampa = document.getElementById("stampa");
  }

  barraMedico.querySelector(".btn-medico").addEventListener("click", function () { if (hashProspetto) vai(hashProspetto); });

  // ---------- Dimensione del testo (solo per la sessione corrente, nessun salvataggio) ----------
  var livelli = { "testo-normale": "", "testo-grande": "testo-grande", "testo-enorme": "testo-enorme" };
  Object.keys(livelli).forEach(function (id) {
    document.getElementById(id).addEventListener("click", function () {
      document.documentElement.className = livelli[id];
      Object.keys(livelli).forEach(function (k) { document.getElementById(k).setAttribute("aria-pressed", k === id ? "true" : "false"); });
      annuncia("Dimensione del testo: " + { "testo-normale": "normale", "testo-grande": "grande", "testo-enorme": "molto grande" }[id] + ".");
    });
  });

  // ---------- Routing con l'ancora dell'indirizzo ----------
  function instrada() {
    if (!DATI) return;
    var h = location.hash.replace(/^#\/?/, "");
    var parti = h.split("/").filter(Boolean).map(decodeURIComponent);
    if (!parti.length) return schermataRicerca();
    var pa = DATI.principi_attivi.filter(function (p) { return p.chiave === parti[0]; })[0];
    if (!pa) return schermataRicerca();
    if (pa.patologie.length === 1 && parti.length === 1) parti.push("0");
    var idx = parti.length > 1 ? parseInt(parti[1], 10) : null;
    if (idx !== null && !(idx >= 0 && idx < pa.patologie.length)) idx = null;
    var regione = parti.length > 2 && DATI.regioni.indexOf(parti[2]) >= 0 ? parti[2] : null;
    if (idx !== null && regione && parti[3] === "prospetto") return schermataProspetto(pa, idx, regione);
    if (idx !== null && regione && parti[3] === "studio") {
      // Solo studi collegati a questa terapia e malattia; altrimenti si torna alle tappe
      var voce = studiDi(pa, idx);
      if (voce && voce.aperti.concat(voce.risultati).indexOf(parti[4]) >= 0) return schermataStudio(pa, idx, regione, STUDI.studi[parti[4]]);
    }
    if (idx !== null && regione) return schermataTimeline(pa, idx, regione);
    return schermataScelta(pa, idx, regione);
  }

  window.addEventListener("hashchange", instrada);

  // ---------- Avvio ----------
  schermata.appendChild(el("p", { class: "intro", text: "Caricamento dei dati…" }));
  function caricaJson(file) {
    return fetch(file, { cache: "no-cache" }).then(function (r) { return r.json(); });
  }
  function facoltativo(file) { return caricaJson(file).catch(function () { return null; }); }
  Promise.all([caricaJson("data.json"), facoltativo("studi.json"), facoltativo("studi_spiegati.json")]).then(function (file) {
    var d = file[0];
    DATI = d;
    STUDI = file[1];
    SPIEGATI = file[2];
    var fontiTesto = d.fonti.map(function (f) { return f.nome + " (" + dataIt(f.data) + ")"; }).join("; ");
    pieFonti.textContent = "Fonte dei dati: AIFA, Liste dei farmaci, licenza CC BY 4.0. Liste usate: " + fontiTesto + ". Pagina generata il " + dataIt(d.generato_il) + "." +
      (STUDI ? " Studi clinici: ClinicalTrials.gov, dati del registro al " + dataIt(STUDI.dati_registro) + "." : "");
    instrada();
    guidaSeServe();
  }).catch(function () {
    schermata.innerHTML = "";
    schermata.appendChild(el("h1", { text: "I dati non si sono caricati" }));
    schermata.appendChild(el("p", { text: "Controlla la connessione e ricarica la pagina. Se il problema continua, i dati aperti sono comunque consultabili sul sito di AIFA." }));
  });

  // Aggiornamento automatico: a ogni apertura controlla se c'e' una versione nuova del
  // service worker; quando prende il controllo, la pagina si ricarica da sola una volta.
  if ("serviceWorker" in navigator) {
    var ricaricato = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (ricaricato) return;
      ricaricato = true;
      location.reload();
    });
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (reg) {
        reg.update();
      });
    });
  }
})();
