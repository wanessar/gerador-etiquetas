/* ------------------------------------------------------------------
   Gerador de Etiquetas — motor de etiquetas
   - define os tamanhos
   - calcula o layout (tamanho do texto, quebra de linha, posições)
   - desenha em HTML (pré-visualização e impressão) e em PDF (jsPDF)
   Todas as medidas estão em milímetros. A mesma conta de layout é usada
   na tela, na impressão e no PDF, então os três saem iguais.
------------------------------------------------------------------- */
(function (global) {
  'use strict';

  var MM_PT = 25.4 / 72;        // 1 pt em mm
  var LOGO_RATIO = 3.2;
  var CODE_RATIO = 1.3;         // o código é pelo menos 30% maior que a descrição
  var CODE_STROKE = 0.03;       // reforço do negrito do código (fração do tamanho da fonte, em mm)         // largura / altura do logo (256 x 80)
  var BASE_ASC = 0.905;         // métricas da Arial/Helvetica
  var BASE_DESC = 0.212;
  var BASELINE_K = (BASE_ASC - BASE_DESC) / 2; // baseline = meio da linha + K * fonte

  var SIZES = {
    P:  { nome: 'Pequena',      w: 81,  h: 20,  pad: 2.5, logoH: 4.4, codeMax: 17, descMax: 10, descMin: 5,   radius: 3,  border: 0.5, mode: 'h' },
    M:  { nome: 'Média',        w: 124, h: 39,  pad: 3.5, logoH: 7,   codeMax: 28, descMax: 15, descMin: 6.5, radius: 4,  border: 0.6, mode: 'h' },
    MG: { nome: 'Média grande', w: 139, h: 58,  pad: 5,   logoH: 9,   codeMax: 38, descMax: 22, descMin: 8,   radius: 8,  border: 0.9, mode: 'h' },
    G:  { nome: 'Grande',       w: 140, h: 196, pad: 11,  logoH: 24,  codeMax: 60, descMax: 42, descMin: 15, radius: 16, border: 1.1, mode: 'v',
          headerPt: 20, footerPt: 17, gapLogo: 6, gapHeader: 12, gapFooter: 6 }
  };
  var SIZE_ORDER = ['P', 'M', 'MG', 'G'];

  /* ---------- medição de texto (Helvetica bold do jsPDF) ---------- */
  var measureDoc = null;
  function mdoc() {
    if (!measureDoc) {
      measureDoc = new global.jspdf.jsPDF({ unit: 'mm' });
      measureDoc.setFont('helvetica', 'bold');
    }
    return measureDoc;
  }
  var widthCache = {};
  function textW(str, pt) {
    var k = pt + '|' + str;
    var v = widthCache[k];
    if (v === undefined) {
      var d = mdoc();
      d.setFontSize(pt);
      v = d.getTextWidth(str);
      if (Object.keys(widthCache).length > 20000) widthCache = {};
      widthCache[k] = v;
    }
    return v;
  }

  function clean(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  /* quebra em linhas; devolve null se uma palavra sozinha não couber (a menos que hard=true) */
  function wrap(text, pt, maxW, hard) {
    var words = text ? text.split(' ') : [];
    var lines = [];
    var cur = '';
    function pushLongWord(w) {
      var piece = '';
      for (var i = 0; i < w.length; i++) {
        if (textW(piece + w[i], pt) > maxW && piece) { lines.push(piece); piece = ''; }
        piece += w[i];
      }
      return piece;
    }
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (textW(w, pt) > maxW) {
        if (!hard) return null;
        if (cur) { lines.push(cur); cur = ''; }
        cur = pushLongWord(w);
        continue;
      }
      var test = cur ? cur + ' ' + w : w;
      if (textW(test, pt) <= maxW) cur = test;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function ellipsize(line, pt, maxW) {
    var s = line;
    while (s.length > 1 && textW(s + '…', pt) > maxW) s = s.slice(0, -1).replace(/\s+$/, '');
    return s + '…';
  }

  /* etiqueta Grande: folha A4 inteira, tudo centralizado */
  function layoutV(S, sizeKey, code, desc, extra) {
    var w = S.w, h = S.h, pad = S.pad, innerW = w - 2 * pad;
    var logoH = S.logoH, logoW = logoH * LOGO_RATIO;
    var header = clean(extra.header).toLocaleUpperCase('pt-BR');
    var local = clean(extra.local);
    var footerText = local ? 'ALMOXARIFADO (' + local + ')' : '';

    var hpt = S.headerPt;
    while (header && textW(header, hpt) > innerW && hpt > 10) hpt -= 0.5;
    var hmm = hpt * MM_PT, hLH = hmm * 1.2;
    var fpt = S.footerPt, fmm = fpt * MM_PT, fLH = fmm * 1.2;

    var codePt = S.codeMax;
    while (textW(code, codePt) > innerW && codePt > 10) codePt -= 0.5;
    var codeMm = codePt * MM_PT, codeLH = codeMm * 1.15, gapCD = codeMm * 0.4;
    var descMaxEff = Math.min(S.descMax, codePt / CODE_RATIO);

    var footBlock = footerText ? fLH + S.gapFooter : 0;
    var avail = h - 2 * pad - footBlock;
    var headBlock = header ? hLH + S.gapHeader : S.gapHeader;
    var fixed = logoH + S.gapLogo + headBlock + codeLH + gapCD;

    var lines = null, descPt = S.descMin, dlh = 0, truncated = false;
    for (var pt = descMaxEff; pt >= S.descMin - 1e-9; pt -= 0.5) {
      var ls = wrap(desc, pt, innerW, false);
      if (!ls) continue;
      var lh = pt * MM_PT * 1.15;
      if (fixed + ls.length * lh <= avail + 1e-9) { lines = ls; descPt = pt; dlh = lh; break; }
    }
    if (!lines) {
      descPt = S.descMin;
      dlh = descPt * MM_PT * 1.15;
      lines = wrap(desc, descPt, innerW, true) || [];
      var maxLines = Math.max(1, Math.floor((avail - fixed) / dlh));
      if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
        lines[maxLines - 1] = ellipsize(lines[maxLines - 1], descPt, innerW);
        truncated = true;
      }
    }

    var total = fixed + lines.length * dlh;
    var top0 = pad;
    var descShift = Math.max(0, (avail - total) / 2);
    var hdrTop = top0 + logoH + S.gapLogo;
    var codeTop = hdrTop + headBlock;
    var cw = textW(code, codePt);
    var codeBase = codeTop + codeLH / 2 + BASELINE_K * codeMm;
    var out = {
      size: sizeKey, w: w, h: h, radius: S.radius, border: S.border,
      logo: { x: (w - logoW) / 2, y: top0, w: logoW, h: logoH },
      header: header ? { text: header, pt: hpt, top: hdrTop, lh: hLH, base: hdrTop + hLH / 2 + BASELINE_K * hmm } : null,
      code: { text: code, pt: codePt, top: codeTop, lh: codeLH, base: codeBase, w: cw, stroke: codeMm * CODE_STROKE },
      underline: { y: codeBase + codeMm * 0.15, t: Math.max(0.4, codeMm * 0.085), x1: (w - cw) / 2, x2: (w + cw) / 2 },
      desc: { pt: descPt, lines: [] },
      footer: null,
      truncated: truncated
    };
    var ytop = codeTop + codeLH + gapCD + descShift;
    for (var i = 0; i < lines.length; i++) {
      var tp = ytop + i * dlh;
      out.desc.lines.push({ text: lines[i], top: tp, lh: dlh, base: tp + dlh / 2 + BASELINE_K * descPt * MM_PT });
    }
    if (footerText) {
      var ftop = h - pad - fLH;
      out.footer = { text: footerText, pt: fpt, top: ftop, lh: fLH, base: ftop + fLH / 2 + BASELINE_K * fmm };
    }
    return out;
  }

  /* ---------- layout de uma etiqueta ---------- */
  function layout(sizeKey, code, desc, extra) {
    var S = SIZES[sizeKey];
    if (S.mode === 'v') return layoutV(S, sizeKey, clean(code), clean(desc).toLocaleUpperCase('pt-BR'), extra || {});
    var w = S.w, h = S.h, pad = S.pad;
    var innerW = w - 2 * pad;
    code = clean(code);
    desc = clean(desc).toLocaleUpperCase('pt-BR');

    var logoH = S.logoH, logoW = logoH * LOGO_RATIO;
    var codePt = S.codeMax;
    while (textW(code, codePt) > innerW && codePt > 6) codePt -= 0.5;

    var logo, overlap = false, topLimit, bottom = h - pad;

    if (S.mode === 'h') {
      logo = { x: pad, y: pad, w: logoW, h: logoH };
      var clearW = w - 2 * (pad + logoW + 1.5);
      overlap = textW(code, codePt) <= clearW;
      if (!overlap) {
        var t = codePt;
        while (t > S.codeMax * 0.75 && textW(code, t) > clearW) t -= 0.5;
        if (textW(code, t) <= clearW) { codePt = t; overlap = true; }
      }
      topLimit = overlap ? pad : pad + logoH + 1.2;
    } else {
      logo = { x: (w - logoW) / 2, y: pad, w: logoW, h: logoH };
      topLimit = pad + logoH + S.gapLogo;
    }

    var codeMm = codePt * MM_PT;
    var descMaxEff = Math.min(S.descMax, codePt / CODE_RATIO);
    var codeLH = codeMm * 1.15;
    var gapCD = codeMm * 0.35;
    var avail = bottom - topLimit;

    var lines = null, descPt = S.descMin, dlh = 0, truncated = false;
    for (var pt = descMaxEff; pt >= S.descMin - 1e-9; pt -= 0.25) {
      var ls = wrap(desc, pt, innerW, false);
      if (!ls) continue;
      var lh = pt * MM_PT * 1.15;
      if (codeLH + gapCD + ls.length * lh <= avail + 1e-9) { lines = ls; descPt = pt; dlh = lh; break; }
    }
    if (!lines) {
      descPt = S.descMin;
      dlh = descPt * MM_PT * 1.15;
      lines = wrap(desc, descPt, innerW, true) || [];
      var maxLines = Math.max(1, Math.floor((avail - codeLH - gapCD) / dlh));
      if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
        lines[maxLines - 1] = ellipsize(lines[maxLines - 1], descPt, innerW);
        truncated = true;
      }
    }

    var total = codeLH + gapCD + lines.length * dlh;
    var y0;
    if (S.mode === 'h') {
      y0 = Math.max(topLimit, (h - total) / 2);
      y0 = Math.min(y0, bottom - total);
    } else {
      var blockH = logoH + S.gapLogo + total;
      var top0 = Math.max(pad, (h - blockH) / 2);
      logo.y = top0;
      y0 = top0 + logoH + S.gapLogo;
    }

    var cw = textW(code, codePt);
    var codeBase = y0 + codeLH / 2 + BASELINE_K * codeMm;
    var out = {
      size: sizeKey, w: w, h: h, radius: S.radius, border: S.border,
      logo: logo,
      code: { text: code, pt: codePt, top: y0, lh: codeLH, base: codeBase, w: cw, stroke: codeMm * CODE_STROKE },
      underline: { y: codeBase + codeMm * 0.15, t: Math.max(0.4, codeMm * 0.085), x1: (w - cw) / 2, x2: (w + cw) / 2 },
      desc: { pt: descPt, lines: [] },
      truncated: truncated
    };
    var ytop = y0 + codeLH + gapCD;
    for (var i = 0; i < lines.length; i++) {
      var top = ytop + i * dlh;
      out.desc.lines.push({ text: lines[i], top: top, lh: dlh, base: top + dlh / 2 + BASELINE_K * descPt * MM_PT });
    }
    return out;
  }

  /* ---------- desenho em HTML ---------- */
  function mm(v) { return (Math.round(v * 1000) / 1000) + 'mm'; }

  function labelEl(L, logoSrc) {
    var el = document.createElement('div');
    el.className = 'lbl';
    el.style.width = mm(L.w);
    el.style.height = mm(L.h);

    var frame = document.createElement('div');
    frame.className = 'lbl-frame';
    frame.style.borderWidth = mm(L.border);
    frame.style.borderRadius = mm(L.radius);
    el.appendChild(frame);

    var img = document.createElement('img');
    img.className = 'lbl-logo';
    img.alt = '';
    img.src = logoSrc;
    img.style.left = mm(L.logo.x); img.style.top = mm(L.logo.y);
    img.style.width = mm(L.logo.w); img.style.height = mm(L.logo.h);
    el.appendChild(img);

    function text(cls, str, top, lh, pt) {
      var t = document.createElement('div');
      t.className = cls;
      t.textContent = str;
      t.style.top = mm(top);
      t.style.height = mm(lh);
      t.style.lineHeight = mm(lh);
      t.style.fontSize = pt + 'pt';
      el.appendChild(t);
    }
    if (L.header) text('lbl-desc', L.header.text, L.header.top, L.header.lh, L.header.pt);
    text('lbl-code', L.code.text, L.code.top, L.code.lh, L.code.pt);
    el.lastChild.style.webkitTextStroke = mm(L.code.stroke) + ' #000';
    var ul = document.createElement('div');
    ul.className = 'lbl-ul';
    ul.style.left = mm(L.underline.x1);
    ul.style.width = mm(L.underline.x2 - L.underline.x1);
    ul.style.top = mm(L.underline.y - L.underline.t / 2);
    ul.style.height = mm(L.underline.t);
    el.appendChild(ul);
    L.desc.lines.forEach(function (ln) { text('lbl-desc', ln.text, ln.top, ln.lh, L.desc.pt); });
    if (L.footer) text('lbl-desc', L.footer.text, L.footer.top, L.footer.lh, L.footer.pt);
    return el;
  }

  /* ---------- desenho em PDF ---------- */
  function drawPDF(doc, L, ox, oy, logoData) {
    var b = L.border;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(b);
    doc.roundedRect(ox + b / 2, oy + b / 2, L.w - b, L.h - b, L.radius - b / 2, L.radius - b / 2, 'S');
    doc.addImage(logoData, 'PNG', ox + L.logo.x, oy + L.logo.y, L.logo.w, L.logo.h, 'mobit-logo', 'FAST');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    if (L.header) {
      doc.setFontSize(L.header.pt);
      doc.text(L.header.text, ox + L.w / 2, oy + L.header.base, { align: 'center' });
    }
    doc.setFontSize(L.code.pt);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(L.code.stroke);
    doc.text(L.code.text, ox + L.w / 2, oy + L.code.base, { align: 'center', renderingMode: 'fillThenStroke' });
    doc.setLineWidth(L.underline.t);
    doc.line(ox + L.underline.x1, oy + L.underline.y, ox + L.underline.x2, oy + L.underline.y);
    doc.setFontSize(L.desc.pt);
    L.desc.lines.forEach(function (ln) {
      doc.text(ln.text, ox + L.w / 2, oy + ln.base, { align: 'center' });
    });
    if (L.footer) {
      doc.setFontSize(L.footer.pt);
      doc.text(L.footer.text, ox + L.w / 2, oy + L.footer.base, { align: 'center' });
    }
  }

  /* ---------- empacotamento em folhas A4 ---------- */
  var A4 = { w: 210, h: 297 };
  var MARGIN = 7, GAP = 3;

  function pageDims(orient) {
    return orient === 'paisagem' ? { w: A4.h, h: A4.w } : { w: A4.w, h: A4.h };
  }

  /* items: [{w,h,...}] ; devolve [{items:[{...,x,y}]}] — "first fit decreasing" por prateleiras */
  function pack(items, orient) {
    var P = pageDims(orient);
    var maxX = P.w - MARGIN, maxY = P.h - MARGIN;
    var sorted = items.map(function (it, i) { return { it: it, i: i }; })
      .sort(function (a, b) { return (b.it.h - a.it.h) || (a.i - b.i); });
    var pages = [];
    sorted.forEach(function (o) {
      var it = o.it, placed = false;
      for (var p = 0; p < pages.length && !placed; p++) {
        var pg = pages[p];
        for (var s = 0; s < pg.shelves.length && !placed; s++) {
          var sh = pg.shelves[s];
          if (it.h <= sh.h + 1e-9 && sh.x + it.w <= maxX + 1e-9) {
            pg.items.push(Object.assign({}, it, { x: sh.x, y: sh.y }));
            sh.x += it.w + GAP;
            placed = true;
          }
        }
        if (!placed && pg.nextY + it.h <= maxY + 1e-9) {
          var shelf = { x: MARGIN, y: pg.nextY, h: it.h };
          pg.shelves.push(shelf);
          pg.nextY += it.h + GAP;
          pg.items.push(Object.assign({}, it, { x: shelf.x, y: shelf.y }));
          shelf.x += it.w + GAP;
          placed = true;
        }
      }
      if (!placed) {
        var np = { items: [], shelves: [], nextY: MARGIN };
        var sh2 = { x: MARGIN, y: MARGIN, h: it.h };
        np.shelves.push(sh2);
        np.nextY += it.h + GAP;
        np.items.push(Object.assign({}, it, { x: sh2.x, y: sh2.y }));
        sh2.x += it.w + GAP;
        pages.push(np);
      }
    });
    return { orient: orient, dims: P, pages: pages.map(function (pg) { return { items: pg.items }; }) };
  }

  function packAuto(items, orient) {
    if (orient === 'retrato' || orient === 'paisagem') return pack(items, orient);
    var a = pack(items, 'retrato'), b = pack(items, 'paisagem');
    return b.pages.length < a.pages.length ? b : a;
  }

  global.Labels = {
    SIZES: SIZES, SIZE_ORDER: SIZE_ORDER, LOGO_RATIO: LOGO_RATIO,
    layout: layout, labelEl: labelEl, drawPDF: drawPDF,
    pack: packAuto, pageDims: pageDims, clean: clean
  };
})(window);
