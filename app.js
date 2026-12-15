/* Gerador de Etiquetas — lógica da tela */
(function () {
  'use strict';

  var L = window.Labels;
  var LOGO_SVG = 'logo-mobit.svg';
  var LOGO_PNG = 'logo-mobit.png';
  var MAX_RESULTS = 60;
  var PX_MM = 96 / 25.4;
  // escala (px por mm) da prévia de cada tamanho na lista
  var PREV_SCALE = { P: 2.2, M: 1.7, MG: 1.4, G: 0.62 };

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    app: $('app'), q: $('q'), qClear: $('q-clear'), arm: $('arm'), count: $('count'),
    results: $('results'), emptyBusca: $('empty-busca'), resultsScroll: $('results-scroll'),
    list: $('list'), emptyLista: $('empty-lista'), footLista: $('foot-lista'),
    summary: $('summary'), orient: $('orient'), clearList: $('clear-list'),
    nBadge: $('n-badge'), nTab: $('n-tab'), baseInfo: $('base-info'),
    btnSheet: $('btn-sheet'), btnPdf: $('btn-pdf'), btnPrint: $('btn-print'),
    dlg: $('sheet-dlg'), sheetBody: $('sheet-body'), sheetInfo: $('sheet-info'),
    toast: $('toast'), printArea: $('print-area'), pageStyle: $('page-style')
  };

  var state = {
    items: [],        // produtos da base
    tipos: {},        // código do tipo -> texto do cabeçalho da etiqueta Grande
    list: [],         // [{id, c, d, d0, s, q}]
    size: 'M',        // tamanho padrão para novos itens
    orient: 'auto',
    nextId: 1
  };

  /* ---------- utilidades ---------- */
  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function load(k, def) {
    try { var v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
  }
  var toastTimer;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, 1800);
  }
  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function dimsText(k) {
    var S = L.SIZES[k];
    return (S.w / 10).toString().replace('.', ',') + ' × ' + (S.h / 10).toString().replace('.', ',') + ' cm';
  }
  function sizeOptions(sel) {
    return L.SIZE_ORDER.map(function (k) {
      return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' +
        L.SIZES[k].nome + ' (' + dimsText(k) + ')</option>';
    }).join('');
  }

  /* ---------- carregar base ---------- */
  function carregarTipos() {
    return fetch('tipos.json', { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (t) { state.tipos = t || {}; });
  }

  function carregarBase() {
    return carregarTipos().then(function () { return fetch('produtos.json', { cache: 'no-cache' }); })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        state.items = data.itens.map(function (it) {
          return {
            c: it.c, d: it.d, a: it.a || [], x: it.x || [], t: it.t || '', w: it.w || [],
            nc: norm(it.c), nd: norm(it.d), n: norm(it.c + ' ' + it.d)
          };
        });
        var armSet = {};
        state.items.forEach(function (it) { it.a.forEach(function (a) { armSet[a] = 1; }); });
        Object.keys(armSet).sort().forEach(function (a) {
          var o = document.createElement('option');
          o.value = a; o.textContent = a;
          el.arm.appendChild(o);
        });
        var dt = data.gerado ? data.gerado.split('-').reverse().join('/') : '';
        el.baseInfo.textContent = state.items.length.toLocaleString('pt-BR') + ' produtos' + (dt ? ' · base de ' + dt : '');
        renderResults();
        if (state.list.length) renderList();
      })
      .catch(function () {
        el.baseInfo.textContent = 'Base não carregada';
        el.emptyBusca.className = 'empty err';
        el.emptyBusca.innerHTML = '<p><strong>Não consegui carregar a base de produtos.</strong><br>Abra o site pelo link (não pelo arquivo no computador) e confira se existe o arquivo <em>produtos.json</em>.</p>';
      });
  }

  /* ---------- busca ---------- */
  function buscar() {
    var q = norm(el.q.value).trim();
    var toks = q ? q.split(/\s+/) : [];
    var arm = el.arm.value;
    if (!toks.length && !arm) return null;
    var out = [];
    for (var i = 0; i < state.items.length; i++) {
      var it = state.items[i];
      if (arm && it.a.indexOf(arm) < 0) continue;
      var ok = true;
      for (var t = 0; t < toks.length; t++) if (it.n.indexOf(toks[t]) < 0) { ok = false; break; }
      if (!ok) continue;
      var s = 5;
      if (toks.length) {
        var t0 = toks[0];
        if (it.nc === t0) s = 0;
        else if (it.nc.indexOf(t0) === 0) s = 1;
        else if (it.nc.indexOf(t0) >= 0) s = 2;
        else if (it.nd.indexOf(t0) === 0 || it.nd.indexOf(' ' + t0) >= 0) s = 3;
        else s = 4;
      }
      out.push({ it: it, s: s });
    }
    out.sort(function (a, b) { return (a.s - b.s) || (a.it.c < b.it.c ? -1 : a.it.c > b.it.c ? 1 : 0); });
    return { toks: toks, rows: out.map(function (o) { return o.it; }) };
  }

  function highlight(text, toks) {
    if (!toks.length) return esc(text);
    var n = norm(text);
    if (n.length !== text.length) return esc(text);
    var mark = new Array(text.length);
    toks.forEach(function (t) {
      if (!t) return;
      var p = 0, i;
      while ((i = n.indexOf(t, p)) >= 0) { for (var k = i; k < i + t.length; k++) mark[k] = 1; p = i + t.length; }
    });
    var res = '', inM = false;
    for (var j = 0; j < text.length; j++) {
      if (mark[j] && !inM) { res += '<mark>'; inM = true; }
      if (!mark[j] && inM) { res += '</mark>'; inM = false; }
      res += esc(text[j]);
    }
    return res + (inM ? '</mark>' : '');
  }

  var lastResult = null;
  function renderResults() {
    var r = buscar();
    lastResult = r;
    el.qClear.hidden = !el.q.value;
    if (!r) {
      el.results.innerHTML = '';
      el.count.textContent = '';
      el.emptyBusca.hidden = false;
      if (state.items.length) {
        el.emptyBusca.className = 'empty';
        el.emptyBusca.innerHTML = '<img src="mascote.png" alt=""><p><strong>Digite um código ou parte da descrição.</strong><br>Pode ser o código incompleto ou uma ou várias palavras, sem se preocupar com acento ou maiúscula.</p>';
      }
      return;
    }
    var rows = r.rows;
    if (!rows.length) {
      el.results.innerHTML = '';
      el.count.textContent = '0 resultados';
      el.emptyBusca.hidden = false;
      el.emptyBusca.className = 'empty';
      el.emptyBusca.innerHTML = '<img src="mascote.png" alt=""><p><strong>Nada encontrado.</strong><br>Tente menos palavras ou só o começo do código.</p>';
      return;
    }
    el.emptyBusca.hidden = true;
    var shown = rows.slice(0, MAX_RESULTS);
    el.count.textContent = rows.length > MAX_RESULTS
      ? 'Mostrando ' + MAX_RESULTS + ' de ' + rows.length.toLocaleString('pt-BR')
      : plural(rows.length, 'resultado', 'resultados');
    var html = shown.map(function (it) {
      var chips = it.a.slice(0, 3).map(function (a) { return '<span class="chip" title="' + esc(a) + '">' + esc(a) + '</span>'; }).join('');
      if (it.a.length > 3) {
        chips += '<span class="chip more" title="' + esc(it.a.slice(3).join(', ')) + '">+' + (it.a.length - 3) + '</span>';
      }
      var warn = it.x.length
        ? '<div class="warn" title="' + esc('Outras descrições no cadastro: ' + it.x.join(' | ')) + '">⚠ Descrição diferente em outro armazém. Confira antes de imprimir.</div>'
        : '';
      return '<li class="res" data-code="' + esc(it.c) + '">' +
        '<div class="info"><div class="code">' + highlight(it.c, r.toks) + '</div>' +
        '<div class="desc">' + highlight(it.d, r.toks) + '</div>' +
        (chips ? '<div class="arms">' + chips + '</div>' : '') + warn + '</div>' +
        '<div class="add"><select class="sel size-sel" aria-label="Tamanho da etiqueta">' + sizeOptions(state.size) + '</select>' +
        '<button type="button" class="btn yellow add-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Adicionar</button></div>' +
        '</li>';
    }).join('');
    el.results.innerHTML = html;
  }

  /* ---------- lista ---------- */
  function saveList() {
    store('gl.list', state.list.map(function (e) { return { c: e.c, d: e.d, d0: e.d0, s: e.s, q: e.q, t: e.t, loc: e.loc }; }));
  }

  function itemOf(code) { return state.items.find(function (i) { return i.c === code; }); }
  function defaultLoc(it) {
    if (!it.w.length) return '';
    var f = el.arm.value;
    if (f) { var m = it.w.find(function (p) { return p[1] === f; }); if (m) return m[0]; }
    return it.w[0][0];
  }
  function extraOf(e) {
    var it = itemOf(e.c);
    var t = e.t || (it && it.t) || '';
    return { header: state.tipos[t] || '', local: e.loc || '' };
  }

  function addToList(code, size) {
    var it = state.items.find(function (i) { return i.c === code; });
    if (!it) return;
    state.size = size; store('gl.size', size);
    var loc = defaultLoc(it);
    var ex = state.list.find(function (e) { return e.c === code && e.s === size && e.d === e.d0 && (e.loc || '') === loc; });
    if (ex) ex.q = Math.min(99, ex.q + 1);
    else state.list.push({ id: state.nextId++, c: it.c, d: it.d, d0: it.d, s: size, q: 1, t: it.t, loc: loc });
    saveList(); renderList();
    toast('Adicionada: ' + it.c + ' (' + L.SIZES[size].nome + ')');
  }

  function previewNode(e) {
    var Lay = L.layout(e.s, e.c, e.d, extraOf(e));
    var k = PREV_SCALE[e.s];
    var wrap = document.createElement('div');
    wrap.className = 'prev';
    wrap.style.width = (Lay.w * k) + 'px';   // k = px por mm
    wrap.style.height = (Lay.h * k) + 'px';
    var node = L.labelEl(Lay, LOGO_SVG);
    node.classList.add('lbl-scale');
    node.style.transform = 'scale(' + (k / PX_MM) + ')';
    wrap.appendChild(node);
    return { wrap: wrap, truncated: Lay.truncated };
  }

  function renderList() {
    var n = state.list.reduce(function (s, e) { return s + e.q; }, 0);
    var has = state.list.length > 0;
    el.emptyLista.hidden = has;
    el.footLista.hidden = !has;
    el.clearList.hidden = !has;
    [el.nBadge, el.nTab].forEach(function (b) { b.hidden = !has; b.textContent = n; });
    el.list.innerHTML = '';
    state.list.forEach(function (e) { el.list.appendChild(itemNode(e)); });
    updateSummary();
  }

  function locSelectHTML(e) {
    var it = itemOf(e.c);
    if (!it || !it.w.length) return '';
    var opts = it.w.map(function (p) {
      return '<option value="' + esc(p[0]) + '"' + (p[0] === e.loc ? ' selected' : '') + '>' + esc(p[0]) + ' · ' + esc(p[1]) + '</option>';
    }).join('');
    return '<label class="loc-wrap"' + (e.s === 'G' ? '' : ' hidden') + '><span>Almoxarifado na etiqueta</span>' +
      '<select class="sel it-loc" aria-label="Almoxarifado na etiqueta">' + opts + '</select></label>';
  }

  function itemNode(e) {
    var li = document.createElement('li');
    li.className = 'item';
    li.dataset.id = e.id;

    var pv = previewNode(e);
    li.appendChild(pv.wrap);

    var ctrl = document.createElement('div');
    ctrl.className = 'ctrl';
    ctrl.innerHTML =
      '<select class="sel it-size" aria-label="Tamanho">' + sizeOptions(e.s) + '</select>' +
      locSelectHTML(e) +
      '<div class="line"><div class="qty"><button type="button" class="q-minus" aria-label="Menos">−</button>' +
      '<input class="q-in" type="number" inputmode="numeric" min="1" max="99" value="' + e.q + '" aria-label="Quantidade">' +
      '<button type="button" class="q-plus" aria-label="Mais">+</button></div>' +
      '<div class="tools">' +
      '<button type="button" class="icon-btn it-edit" title="Editar descrição" aria-label="Editar descrição"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg></button>' +
      '<button type="button" class="icon-btn it-del" title="Remover" aria-label="Remover"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg></button>' +
      '</div></div>' +
      '<div class="flags"></div>';
    li.appendChild(ctrl);
    refreshFlags(li, e, pv.truncated);
    return li;
  }

  function refreshFlags(li, e, truncated) {
    var f = li.querySelector('.flags');
    var h = '';
    if (e.d !== e.d0) h += '<span class="flag">Descrição editada</span> ';
    if (truncated) h += '<span class="flag">Texto muito longo: foi cortado. Edite a descrição.</span>';
    f.innerHTML = h;
    f.style.display = h ? '' : 'none';
  }

  function replacePreview(li, e) {
    var old = li.querySelector('.prev');
    var pv = previewNode(e);
    li.replaceChild(pv.wrap, old);
    refreshFlags(li, e, pv.truncated);
  }

  function updateSummary() {
    if (!state.list.length) return;
    var copies = expand();
    var pk = L.pack(copies.map(function (c) { return { w: c.lay.w, h: c.lay.h }; }), state.orient);
    el.summary.textContent = plural(copies.length, 'etiqueta', 'etiquetas') + ' · ' +
      plural(pk.pages.length, 'folha', 'folhas') + ' A4' + (pk.orient === 'paisagem' ? ' (paisagem)' : ' (retrato)');
  }

  /* expande a lista em cópias com layout calculado */
  var layCache = {};
  function layFor(e) {
    var ex = extraOf(e);
    var k = e.s + '|' + e.c + '|' + e.d + '|' + ex.header + '|' + ex.local;
    if (!layCache[k]) {
      if (Object.keys(layCache).length > 500) layCache = {};
      layCache[k] = L.layout(e.s, e.c, e.d, ex);
    }
    return layCache[k];
  }
  function expand() {
    var out = [];
    state.list.forEach(function (e) {
      var lay = layFor(e);
      for (var i = 0; i < e.q; i++) out.push({ lay: lay });
    });
    return out;
  }
  function buildPages() {
    var copies = expand();
    var pk = L.pack(copies.map(function (c) { return { w: c.lay.w, h: c.lay.h, lay: c.lay }; }), state.orient);
    return pk;
  }

  /* ---------- folhas (HTML) ---------- */
  function sheetEl(page, dims) {
    var s = document.createElement('div');
    s.className = 'sheet';
    s.style.width = dims.w + 'mm';
    s.style.height = dims.h + 'mm';
    page.items.forEach(function (it) {
      var n = L.labelEl(it.lay, LOGO_SVG);
      n.style.left = it.x + 'mm';
      n.style.top = it.y + 'mm';
      s.appendChild(n);
    });
    return s;
  }

  function openSheet() {
    var pk = buildPages();
    el.sheetBody.innerHTML = '';
    el.sheetInfo.textContent = plural(pk.pages.length, 'folha', 'folhas') + ' · ' + (pk.orient === 'paisagem' ? 'paisagem' : 'retrato');
    if (!el.dlg.open) el.dlg.showModal();
    var avail = Math.min(el.dlg.clientWidth - 40, 780);
    var k = Math.min(1.15, avail / (pk.dims.w * PX_MM));
    pk.pages.forEach(function (pg) {
      var wrap = document.createElement('div');
      wrap.className = 'sheet-wrap';
      wrap.style.width = (pk.dims.w * PX_MM * k) + 'px';
      wrap.style.height = (pk.dims.h * PX_MM * k) + 'px';
      var s = sheetEl(pg, pk.dims);
      s.style.transform = 'scale(' + k + ')';
      wrap.appendChild(s);
      el.sheetBody.appendChild(wrap);
    });
  }

  /* ---------- imprimir ---------- */
  function imprimir() {
    if (!state.list.length) return;
    var pk = buildPages();
    el.printArea.innerHTML = '';
    pk.pages.forEach(function (pg) { el.printArea.appendChild(sheetEl(pg, pk.dims)); });
    el.pageStyle.textContent = '@page{size:A4 ' + (pk.orient === 'paisagem' ? 'landscape' : 'portrait') + ';margin:0}';
    var imgs = Array.prototype.slice.call(el.printArea.querySelectorAll('img'));
    Promise.all(imgs.map(function (i) { return i.decode ? i.decode().catch(function () {}) : Promise.resolve(); }))
      .then(function () { setTimeout(function () { window.print(); }, 50); });
  }

  /* ---------- PDF ---------- */
  var logoData = null;
  function getLogo() {
    if (logoData) return Promise.resolve(logoData);
    return fetch(LOGO_PNG).then(function (r) { return r.blob(); }).then(function (b) {
      return new Promise(function (res, rej) {
        var fr = new FileReader();
        fr.onload = function () { logoData = fr.result; res(logoData); };
        fr.onerror = rej;
        fr.readAsDataURL(b);
      });
    });
  }

  function baixarPdf() {
    if (!state.list.length) return;
    var pk = buildPages();
    getLogo().then(function (logo) {
      var doc = new window.jspdf.jsPDF({
        unit: 'mm', format: 'a4',
        orientation: pk.orient === 'paisagem' ? 'landscape' : 'portrait',
        compress: true
      });
      doc.setProperties({ title: 'Etiquetas', creator: 'Gerador de Etiquetas' });
      pk.pages.forEach(function (pg, i) {
        if (i > 0) doc.addPage('a4', pk.orient === 'paisagem' ? 'landscape' : 'portrait');
        pg.items.forEach(function (it) { L.drawPDF(doc, it.lay, it.x, it.y, logo); });
      });
      var d = new Date();
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      doc.save('etiquetas_' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + '.pdf');
      toast('PDF gerado');
    }).catch(function () { toast('Não foi possível gerar o PDF'); });
  }

  /* ---------- eventos ---------- */
  var debounce;
  el.q.addEventListener('input', function () {
    clearTimeout(debounce);
    debounce = setTimeout(renderResults, 80);
    el.qClear.hidden = !el.q.value;
  });
  el.q.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && lastResult && lastResult.rows.length) {
      ev.preventDefault();
      var first = el.results.querySelector('.res');
      var size = first ? first.querySelector('.size-sel').value : state.size;
      addToList(lastResult.rows[0].c, size);
      el.q.select();
    }
  });
  el.qClear.addEventListener('click', function () { el.q.value = ''; renderResults(); el.q.focus(); });
  el.arm.addEventListener('change', renderResults);

  el.results.addEventListener('click', function (ev) {
    var b = ev.target.closest('.add-btn');
    if (!b) return;
    var li = b.closest('.res');
    addToList(li.dataset.code, li.querySelector('.size-sel').value);
  });
  el.results.addEventListener('change', function (ev) {
    if (ev.target.classList.contains('size-sel')) {
      state.size = ev.target.value; store('gl.size', state.size);
    }
  });

  function entryOf(node) {
    var li = node.closest('.item');
    var id = +li.dataset.id;
    return { li: li, e: state.list.find(function (x) { return x.id === id; }) };
  }
  function setQty(o, v) {
    v = Math.max(1, Math.min(99, parseInt(v, 10) || 1));
    o.e.q = v;
    o.li.querySelector('.q-in').value = v;
    saveList(); renderCounts(); updateSummary();
  }
  function renderCounts() {
    var n = state.list.reduce(function (s, e) { return s + e.q; }, 0);
    [el.nBadge, el.nTab].forEach(function (b) { b.textContent = n; });
  }

  el.list.addEventListener('click', function (ev) {
    var t = ev.target.closest('button');
    if (!t) return;
    var o = entryOf(t);
    if (t.classList.contains('q-minus')) setQty(o, o.e.q - 1);
    else if (t.classList.contains('q-plus')) setQty(o, o.e.q + 1);
    else if (t.closest('.it-del')) {
      state.list = state.list.filter(function (x) { return x !== o.e; });
      saveList(); renderList();
    } else if (t.closest('.it-edit')) {
      var ex = o.li.querySelector('.edit-desc');
      if (ex) { ex.focus(); return; }
      var inp = document.createElement('input');
      inp.className = 'edit-desc';
      inp.value = o.e.d;
      inp.setAttribute('aria-label', 'Descrição da etiqueta');
      o.li.querySelector('.ctrl').insertBefore(inp, o.li.querySelector('.line'));
      inp.addEventListener('input', function () {
        o.e.d = L.clean(inp.value);
        replacePreview(o.li, o.e);
        saveList(); updateSummary();
      });
      inp.addEventListener('keydown', function (k) { if (k.key === 'Enter') inp.blur(); });
      inp.addEventListener('blur', function () { if (inp.parentNode) inp.parentNode.removeChild(inp); });
      inp.focus();
    }
  });
  el.list.addEventListener('change', function (ev) {
    var o = entryOf(ev.target);
    if (ev.target.classList.contains('q-in')) setQty(o, ev.target.value);
    else if (ev.target.classList.contains('it-size')) {
      o.e.s = ev.target.value;
      var lw = o.li.querySelector('.loc-wrap');
      if (lw) lw.hidden = o.e.s !== 'G';
      saveList();
      replacePreview(o.li, o.e);
      updateSummary();
    } else if (ev.target.classList.contains('it-loc')) {
      o.e.loc = ev.target.value;
      saveList();
      replacePreview(o.li, o.e);
      updateSummary();
    }
  });

  el.clearList.addEventListener('click', function () {
    if (confirm('Remover todas as etiquetas da lista?')) { state.list = []; saveList(); renderList(); }
  });
  el.orient.addEventListener('change', function () {
    state.orient = el.orient.value; store('gl.orient', state.orient); updateSummary();
    if (el.dlg.open) openSheet();
  });
  el.btnSheet.addEventListener('click', openSheet);
  el.btnPdf.addEventListener('click', baixarPdf);
  el.btnPrint.addEventListener('click', imprimir);
  $('sheet-close').addEventListener('click', function () { el.dlg.close(); });
  $('sheet-pdf').addEventListener('click', baixarPdf);
  $('sheet-print').addEventListener('click', function () { el.dlg.close(); imprimir(); });
  el.dlg.addEventListener('click', function (ev) { if (ev.target === el.dlg) el.dlg.close(); });

  document.querySelectorAll('.tabbar button').forEach(function (b) {
    b.addEventListener('click', function () {
      el.app.dataset.tab = b.dataset.go;
      document.querySelectorAll('.tabbar button').forEach(function (x) { x.classList.toggle('on', x === b); });
    });
  });

  /* ---------- início ---------- */
  state.size = load('gl.size', 'M');
  if (!L.SIZES[state.size]) state.size = 'M';
  state.orient = load('gl.orient', 'auto');
  el.orient.value = state.orient;
  (load('gl.list', []) || []).forEach(function (e) {
    if (e && L.SIZES[e.s] && e.c) {
      state.list.push({ id: state.nextId++, c: String(e.c), d: String(e.d || ''), d0: String(e.d0 || e.d || ''), s: e.s, q: Math.max(1, Math.min(99, e.q | 0 || 1)), t: e.t || '', loc: e.loc || '' });
    }
  });
  renderList();
  carregarBase().then(function () { el.q.focus({ preventScroll: true }); });
})();
