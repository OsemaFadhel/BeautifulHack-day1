/* Generatore PDF minimale, senza librerie: pagine A4, testo Helvetica, linee, cerchi, riquadri.
   Serve a produrre il prospetto per il medico direttamente nel browser, anche senza rete. */
(function (global) {
  "use strict";

  var A4_L = 595.28, A4_H = 841.89;

  // Larghezze dei caratteri Helvetica (AFM standard) per i codici 32-126, in millesimi di em
  var LARG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  var LARG_B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

  // Caratteri fuori dal WinAnsi sostituiti con equivalenti stampabili
  var SOST = { "≥": ">=", "≤": "<=", "→": "->", "–": "-", "—": "-", "’": "'", "‘": "'", "“": "\"", "”": "\"", "…": "...", " ": " ", "✓": "v", "↑": "^" };

  function pulisci(s) {
    s = String(s == null ? "" : s);
    var out = "";
    for (var i = 0; i < s.length; i++) {
      var ch = s[i], c = s.charCodeAt(i);
      if (SOST[ch] !== undefined) out += SOST[ch];
      else if (c < 32) out += " ";
      else if (c <= 255) out += ch;
      else if (c === 0x20ac) out += "\u0080";
      else out += "?";
    }
    return out;
  }

  function larghezza(testo, size, bold) {
    var t = LARG, w = 0;
    if (bold) t = LARG_B;
    for (var i = 0; i < testo.length; i++) {
      var c = testo.charCodeAt(i);
      var k = c >= 32 && c <= 126 ? t[c - 32] : 556;
      w += k;
    }
    return w * size / 1000;
  }

  function escapePdf(s) {
    return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }

  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) / 255 + " " + ((n >> 8) & 255) / 255 + " " + (n & 255) / 255;
  }

  function Pdf() {
    this.pagine = [];
    this.nuovaPagina();
  }

  Pdf.prototype.nuovaPagina = function () {
    this.ops = [];
    this.pagine.push(this.ops);
  };

  // Tutte le coordinate sono "dall'alto" in punti; conversione qui
  Pdf.prototype.testo = function (x, y, s, size, opz) {
    opz = opz || {};
    s = pulisci(s);
    var font = opz.bold ? "/F2" : "/F1";
    this.ops.push("BT " + rgb(opz.colore || "#000000") + " rg " + font + " " + size + " Tf 1 0 0 1 " +
      x.toFixed(2) + " " + (A4_H - y).toFixed(2) + " Tm (" + escapePdf(s) + ") Tj ET");
  };

  // Scrive testo a capo automatico; restituisce la y dopo l'ultima riga
  Pdf.prototype.paragrafo = function (x, y, largMax, s, size, opz) {
    opz = opz || {};
    var interlinea = opz.interlinea || size * 1.3;
    var righe = this.spezza(s, largMax, size, opz.bold);
    for (var i = 0; i < righe.length; i++) {
      var tx = x;
      if (opz.allinea === "centro") tx = x + (largMax - larghezza(righe[i], size, opz.bold)) / 2;
      else if (opz.allinea === "destra") tx = x + largMax - larghezza(righe[i], size, opz.bold);
      this.testo(tx, y + size, righe[i], size, opz);
      y += interlinea;
    }
    return y;
  };

  Pdf.prototype.spezza = function (s, largMax, size, bold) {
    var parole = pulisci(s).split(/\s+/), righe = [], riga = "";
    for (var i = 0; i < parole.length; i++) {
      var p = parole[i];
      if (!p) continue;
      var prova = riga ? riga + " " + p : p;
      if (larghezza(prova, size, bold) <= largMax || !riga) {
        riga = prova;
        // parola singola troppo lunga: spezzata a forza
        while (larghezza(riga, size, bold) > largMax && riga.length > 1) {
          var n = riga.length;
          while (n > 1 && larghezza(riga.slice(0, n), size, bold) > largMax) n--;
          righe.push(riga.slice(0, n));
          riga = riga.slice(n);
        }
      } else {
        righe.push(riga);
        riga = p;
      }
    }
    if (riga) righe.push(riga);
    return righe;
  };

  Pdf.prototype.altezzaParagrafo = function (s, largMax, size, bold, interlinea) {
    return this.spezza(s, largMax, size, bold).length * (interlinea || size * 1.3);
  };

  Pdf.prototype.linea = function (x1, y1, x2, y2, spess, colore) {
    this.ops.push(rgb(colore || "#000000") + " RG " + (spess || 1) + " w " + x1.toFixed(2) + " " + (A4_H - y1).toFixed(2) +
      " m " + x2.toFixed(2) + " " + (A4_H - y2).toFixed(2) + " l S");
  };

  Pdf.prototype.rettangolo = function (x, y, l, h, opz) {
    opz = opz || {};
    var cmd = [];
    if (opz.riempi) cmd.push(rgb(opz.riempi) + " rg");
    if (opz.bordo) cmd.push(rgb(opz.bordo) + " RG " + (opz.spess || 1) + " w");
    cmd.push(x.toFixed(2) + " " + (A4_H - y - h).toFixed(2) + " " + l.toFixed(2) + " " + h.toFixed(2) + " re");
    cmd.push(opz.riempi && opz.bordo ? "B" : opz.riempi ? "f" : "S");
    this.ops.push(cmd.join(" "));
  };

  Pdf.prototype.cerchio = function (cx, cy, r, opz) {
    opz = opz || {};
    var k = 0.5523, y = A4_H - cy;
    var cmd = [];
    if (opz.riempi) cmd.push(rgb(opz.riempi) + " rg");
    if (opz.bordo) cmd.push(rgb(opz.bordo) + " RG " + (opz.spess || 1) + " w");
    cmd.push((cx + r).toFixed(2) + " " + y.toFixed(2) + " m");
    cmd.push([cx + r, y + k * r, cx + k * r, y + r, cx, y + r].map(function (v) { return v.toFixed(2); }).join(" ") + " c");
    cmd.push([cx - k * r, y + r, cx - r, y + k * r, cx - r, y].map(function (v) { return v.toFixed(2); }).join(" ") + " c");
    cmd.push([cx - r, y - k * r, cx - k * r, y - r, cx, y - r].map(function (v) { return v.toFixed(2); }).join(" ") + " c");
    cmd.push([cx + k * r, y - r, cx + r, y - k * r, cx + r, y].map(function (v) { return v.toFixed(2); }).join(" ") + " c");
    cmd.push(opz.riempi && opz.bordo ? "B" : opz.riempi ? "f" : "S");
    this.ops.push(cmd.join(" "));
  };

  Pdf.prototype.spunta = function (cx, cy, r, colore) {
    this.ops.push(rgb(colore) + " RG 2.2 w 1 J 1 j " +
      (cx - r * 0.45).toFixed(2) + " " + (A4_H - cy).toFixed(2) + " m " +
      (cx - r * 0.1).toFixed(2) + " " + (A4_H - cy - r * 0.4).toFixed(2) + " l " +
      (cx + r * 0.5).toFixed(2) + " " + (A4_H - cy + r * 0.4).toFixed(2) + " l S");
  };

  Pdf.prototype.byte = function () {
    var oggetti = [];
    function agg(s) { oggetti.push(s); return oggetti.length; }
    var catalogo = agg(""); // segnaposto
    var pagineObj = agg("");
    var f1 = agg("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    var f2 = agg("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    var idPagine = [];
    for (var i = 0; i < this.pagine.length; i++) {
      var contenuto = this.pagine[i].join("\n");
      var stream = agg("<< /Length " + lunghezzaByte(contenuto) + " >>\nstream\n" + contenuto + "\nendstream");
      var pg = agg("<< /Type /Page /Parent " + pagineObj + " 0 R /MediaBox [0 0 " + A4_L + " " + A4_H + "] " +
        "/Resources << /Font << /F1 " + f1 + " 0 R /F2 " + f2 + " 0 R >> >> /Contents " + stream + " 0 R >>");
      idPagine.push(pg + " 0 R");
    }
    oggetti[catalogo - 1] = "<< /Type /Catalog /Pages " + pagineObj + " 0 R >>";
    oggetti[pagineObj - 1] = "<< /Type /Pages /Kids [" + idPagine.join(" ") + "] /Count " + idPagine.length + " >>";

    var out = "%PDF-1.4\n%âãÏÓ\n", offsets = [];
    for (var j = 0; j < oggetti.length; j++) {
      offsets.push(lunghezzaByte(out));
      out += (j + 1) + " 0 obj\n" + oggetti[j] + "\nendobj\n";
    }
    var xref = lunghezzaByte(out);
    out += "xref\n0 " + (oggetti.length + 1) + "\n0000000000 65535 f \n";
    for (var k = 0; k < offsets.length; k++) out += ("0000000000" + offsets[k]).slice(-10) + " 00000 n \n";
    out += "trailer\n<< /Size " + (oggetti.length + 1) + " /Root " + catalogo + " 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
    var bytes = new Uint8Array(out.length);
    for (var m = 0; m < out.length; m++) bytes[m] = out.charCodeAt(m) & 255;
    return bytes;
  };

  function lunghezzaByte(s) { return s.length; } // tutte le stringhe sono gia' a un byte per carattere

  global.PdfA4 = { Pdf: Pdf, larghezza: larghezza, L: A4_L, H: A4_H };
})(window);
