/* Mis finanzas — app web (PWA). Datos en Google Sheets a través de Apps Script. */
(function () {
  'use strict';

  /* ---------- Estado ---------- */
  var CFG = window.APP_CONFIG || {};
  var LS = { url: 'fz_url', token: 'fz_token', user: 'fz_user', data: 'fz_data', cur: 'fz_cur' };
  var S = {
    url: CFG.API_URL || lsGet(LS.url) || '',
    token: lsGet(LS.token),
    user: lsGet(LS.user),
    data: parseJSON(lsGet(LS.data)),
    cur: lsGet(LS.cur) || 'ARS',
    form: null,
    ui: {},
    modal: null,
    syncing: 0,
    loadedAt: 0,
    serverV: Number(lsGet('fz_sv') || 1),
    loginError: '',
    loggingIn: false
  };
  var modalHandlers = {};
  var app = document.getElementById('app');

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function parseJSON(s) { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  /* ---------- Utilidades ---------- */
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var CATS = {
    gasto: ['Comida', 'Transporte', 'Casa', 'Salud', 'Ocio', 'Servicios', 'Regalos', 'Otros'],
    ingreso: ['Sueldo', 'Extra', 'Venta', 'Regalo', 'Intereses', 'Reintegro', 'Alquiler', 'Otros']
  };
  var COLOR = { gasto: '#FFA36C', ingreso: '#7CC4FF', deuda: '#C6B5FF', ahorro: '#4C9BFF' };

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() {
    var a = new Uint8Array(10); crypto.getRandomValues(a);
    return 'x' + Array.prototype.map.call(a, function (b) { return (b % 36).toString(36); }).join('') + Date.now().toString(36).slice(-4);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return isoDate(new Date()); }
  function yesterday() { var d = new Date(); d.setDate(d.getDate() - 1); return isoDate(d); }
  function ym(f) { return String(f || '').slice(0, 7); }
  function parseD(f) { var p = String(f).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fechaCorta(f) { if (!f) return ''; var d = parseD(f); return d.getDate() + ' ' + MES3[d.getMonth()]; }
  function diaLabel(f) {
    if (f === today()) return 'Hoy';
    if (f === yesterday()) return 'Ayer';
    var d = parseD(f); return DIAS[d.getDay()] + ' ' + d.getDate() + ' ' + MES3[d.getMonth()];
  }
  function mesLabel(k) { var p = k.split('-'); return cap(MESES[+p[1] - 1]) + ' ' + p[0]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function addMonths(k, n) { var p = k.split('-'); var d = new Date(+p[0], +p[1] - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function round2(n) { return Math.round(n * 100) / 100; }
  function fmt(n, cur, sign) {
    var neg = n < 0, a = Math.abs(n);
    var s = a.toLocaleString('es-AR', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return (neg ? '−' : (sign && n > 0 ? '+' : '')) + (cur === 'USD' ? 'US$ ' : '$ ') + s;
  }
  function fmtMil(n, cur) {
    if (cur === 'USD') return fmt(n, cur);
    var a = Math.abs(n);
    if (a >= 1000000) return (n < 0 ? '−' : '') + '$ ' + (a / 1000000).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' M';
    if (a >= 10000) return (n < 0 ? '−' : '') + '$ ' + Math.round(a / 1000).toLocaleString('es-AR') + ' mil';
    return fmt(n, cur);
  }
  function initial(s) { return esc(String(s || '?').trim().charAt(0).toUpperCase()); }

  function ico(name, size) {
    size = size || 22;
    var p = {
      home: '<path d="M4 11l8-7 8 7v9H4z"/>',
      chart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
      swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
      down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
      up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
      back: '<path d="M15 5l-7 7 7 7"/>',
      close: '<path d="M6 6l12 12M18 6L6 18"/>',
      trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
      check: '<path d="M5 12l5 5 9-10"/>',
      note: '<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4"/>',
      left: '<path d="M14 6l-6 6 6 6"/>',
      right: '<path d="M10 6l6 6-6 6"/>',
      list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
      edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
      chev: '<path d="M9 6l6 6-6 6"/>',
      lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
    }[name];
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  }

  /* ---------- Datos y cálculos ---------- */
  function D() { return S.data || { Movimientos: [], Fijos: [], Metas: [], Deudas: [] }; }
  function movs() { return D().Movimientos; }
  function byId(sheet, id) { return D()[sheet].filter(function (r) { return r.id === id; })[0]; }

  function cuentaIngreso(m) { return m.tipo === 'ingreso' && (!m.persona || m.verificado); }
  function efecto(m) {
    switch (m.tipo) {
      case 'gasto': return -m.monto;
      case 'ingreso': return cuentaIngreso(m) ? m.monto : 0;
      case 'ahorro': return 0; // el ahorro va aparte: no toca el saldo
      case 'deuda_entra': return m.monto;
      case 'deuda_sale': return -m.monto;
    }
    return 0;
  }
  function disponible(cur) { return movs().reduce(function (a, m) { return m.moneda === cur ? a + efecto(m) : a; }, 0); }
  function totalesMes(k, cur) {
    var ing = 0, gas = 0;
    movs().forEach(function (m) {
      if (m.moneda !== cur || ym(m.fecha) !== k) return;
      if (m.tipo === 'gasto') gas += m.monto;
      else if (cuentaIngreso(m)) ing += m.monto;
    });
    return { ing: round2(ing), gas: round2(gas) };
  }
  function porCobrar(cur) {
    return movs().reduce(function (a, m) { return (m.tipo === 'ingreso' && m.persona && !m.verificado && m.moneda === cur) ? a + m.monto : a; }, 0);
  }
  function hijos(m) { return m.grupo && m.tipo === 'gasto' ? movs().filter(function (x) { return x.grupo === m.grupo && x.id !== m.id; }) : []; }
  function esHijo(m) { return m.tipo === 'ingreso' && m.grupo && byId('Movimientos', m.grupo); }
  function ordenar(list) {
    return list.slice().sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : (a.creado < b.creado ? 1 : -1); });
  }
  function tipoBase(t) { return t.indexOf('deuda') === 0 ? 'deuda' : t; }
  function titulo(m) { return m.categoria || cap(tipoBase(m.tipo)); }
  function colorDe(m) { var e = efecto(m); if (tipoBase(m.tipo) === 'deuda') return 'c-debt'; if (m.tipo === 'ahorro') return 'c-accent'; return e < 0 ? 'c-out' : 'c-in'; }
  function montoDe(m) {
    if (m.tipo === 'ingreso') return fmt(m.monto, m.moneda, true);
    var e = efecto(m); return fmt(e, m.moneda, true);
  }
  function personas() {
    var set = {};
    D().Deudas.forEach(function (d) { if (d.persona) set[d.persona] = 1; });
    movs().forEach(function (m) { if (m.persona) set[m.persona] = 1; });
    return Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  }
  var DIAS_SEM = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  var DIAS_PL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];
  function esSemanal(f) { return f.frecuencia === 'semanal'; }
  function diaSemana(d) { return ((d.getDay() + 6) % 7) + 1; } // 1 = lunes … 7 = domingo
  function inicioSemana(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (diaSemana(x) - 1)); return x; }
  function periodoFijo(f) {
    if (esSemanal(f)) { var a = inicioSemana(new Date()), b = new Date(a); b.setDate(a.getDate() + 6); return [isoDate(a), isoDate(b)]; }
    var k = ym(today()); return [k + '-01', k + '-31'];
  }
  function fijoHecho(f) { var p = periodoFijo(f); return movs().filter(function (m) { return m.fijo_id === f.id && m.fecha >= p[0] && m.fecha <= p[1]; })[0]; }
  function fechaFijo(f) {
    var hoy = new Date();
    if (esSemanal(f)) { var a = inicioSemana(hoy); a.setDate(a.getDate() + (Math.min(7, Math.max(1, f.dia)) - 1)); return a; }
    var ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
    return new Date(hoy.getFullYear(), hoy.getMonth(), Math.min(f.dia, ultimo));
  }
  function vecesEnMes(f) {
    if (!esSemanal(f)) return 1;
    var hoy = new Date(), n = 0, ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
    for (var i = 1; i <= ultimo; i++) if (diaSemana(new Date(hoy.getFullYear(), hoy.getMonth(), i)) === f.dia) n++;
    return n;
  }
  function diaFijoTxt(f) { return esSemanal(f) ? 'Todos los ' + DIAS_PL[f.dia - 1] : 'Día ' + f.dia + ' de cada mes'; }
  function totalAhorro(c) { return movs().reduce(function (a, m) { return m.tipo === 'ahorro' && m.moneda === c ? a + m.monto : a; }, 0); }
  function metaAhorrado(meta) { return movs().reduce(function (a, m) { return m.tipo === 'ahorro' && m.meta_id === meta.id ? a + m.monto : a; }, 0); }
  function deudaResta(d) { return round2(d.monto - (d.devuelto || 0)); }

  /* ---------- API ---------- */
  function api(body) {
    if (!S.url) return Promise.reject(new Error('Falta la dirección del servidor.'));
    return fetch(S.url, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) { if (!r.ok) throw new Error('El servidor respondió ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j.ok && j.code === 'AUTH') { cerrarSesion(true); throw new Error(j.error); }
        if (!j.ok) throw new Error(j.error || 'Error desconocido');
        return j;
      });
  }

  var cola = Promise.resolve();
  function aplicar(ops) {
    var d = D();
    ops.forEach(function (op) {
      var arr = d[op.sheet];
      if (op.op === 'add') op.rows.forEach(function (r) { arr.push(JSON.parse(JSON.stringify(r))); });
      if (op.op === 'update') arr.forEach(function (r) { if (r.id === op.id) Object.keys(op.fields).forEach(function (k) { r[k] = op.fields[k]; }); });
      if (op.op === 'remove') d[op.sheet] = arr.filter(function (r) { return op.ids.indexOf(r.id) < 0; });
    });
    S.data = d;
  }
  function guardar(ops, ok) {
    aplicar(ops);
    persistir();
    render();
    if (ok) toast(ok);
    S.syncing++; syncDot();
    cola = cola.then(function () { return api({ action: 'batch', token: S.token, ops: ops }); })
      .catch(function (e) { toast('No se pudo guardar: ' + e.message, true); return recargar(); })
      .then(function () { S.syncing--; syncDot(); });
  }
  function persistir() { lsSet(LS.data, JSON.stringify(S.data)); }
  function recargar(silencioso) {
    if (!S.token) return Promise.resolve();
    S.syncing++; syncDot();
    return api({ action: 'load', token: S.token }).then(function (j) {
      S.data = j.data; S.serverV = j.v || 1; lsSet('fz_sv', String(S.serverV)); S.loadedAt = Date.now(); persistir(); render();
    }).catch(function (e) { if (!silencioso) toast('No se pudieron traer los datos: ' + e.message, true); })
      .then(function () { S.syncing--; syncDot(); });
  }
  function syncDot() { var el = document.getElementById('sync'); if (el) el.className = 'sync' + (S.syncing > 0 ? ' on' : ''); }

  function cerrarSesion(vencida) {
    S.token = null; S.user = null; S.data = null; S.modal = null;
    lsSet(LS.token, null); lsSet(LS.user, null); lsSet(LS.data, null);
    S.loginError = vencida ? 'Tu sesión venció. Volvé a entrar.' : '';
    location.hash = '#/';
    render();
  }

  var toastTimer;
  function toast(msg, err) {
    var el = document.getElementById('toast');
    el.textContent = msg; el.className = 'toast' + (err ? ' err' : ''); el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.hidden = true; }, err ? 4500 : 2200);
  }

  /* ---------- Rutas ---------- */
  function ruta() { var h = location.hash.replace(/^#\/?/, '').split('?')[0]; return h || 'inicio'; }
  function ir(r) { location.hash = '#/' + r; }
  var TABS = ['inicio', 'movimientos', 'historico', 'metas', 'deudas'];

  function render() {
    var html;
    if (!S.token) html = vLogin();
    else {
      var r = ruta();
      var v = { inicio: vInicio, cargar: vCargar, movimientos: vMovimientos, historico: vHistorico, fijos: vFijos, metas: vMetas, deudas: vDeudas }[r] || vInicio;
      html = v();
      if (TABS.indexOf(r) >= 0 || !V[r]) html += vTabbar(r);
    }
    if (S.modal) html += vModal();
    var y = window.scrollY;
    app.innerHTML = html;
    if (S.keepScroll) window.scrollTo(0, y);
    S.keepScroll = false;
    var foco = app.querySelector('[data-autofocus]'); if (foco) foco.focus();
  }
  var V = { inicio: 1, cargar: 1, movimientos: 1, historico: 1, fijos: 1, metas: 1, deudas: 1 };

  function vTabbar(r) {
    function t(id, href, icon, label) { return '<a href="#/' + href + '" class="' + (r === id ? 'on' : '') + '"' + (r === id ? ' aria-current="page"' : '') + '>' + ico(icon) + label + '</a>'; }
    return '<nav class="tabbar" aria-label="Secciones">' + t('inicio', '', 'home', 'Inicio') + t('movimientos', 'movimientos', 'list', 'Movimientos') +
      '<a href="#/cargar" class="plus" aria-label="Cargar movimiento">' + ico('plus', 26) + '</a>' +
      t('historico', 'historico', 'chart', 'Histórico') + t('metas', 'metas', 'target', 'Metas') + t('deudas', 'deudas', 'swap', 'Deudas') + '</nav>';
  }
  function segMoneda() {
    return '<div class="seg" role="group" aria-label="Moneda"><button data-act="cur" data-v="ARS" class="' + (S.cur === 'ARS' ? 'on' : '') + '">ARS</button><button data-act="cur" data-v="USD" class="' + (S.cur === 'USD' ? 'on' : '') + '">USD</button></div>';
  }
  function header(t, back, extra) {
    return '<div class="row">' + (back !== null && back !== undefined ? '<a href="#/' + back + '" class="icon-btn" aria-label="Volver">' + ico('back', 20) + '</a>' : '') +
      '<h1 class="title grow" style="font-size:24px">' + t + '</h1>' + (extra || '') + '</div>';
  }

  /* ---------- Login ---------- */
  function vLogin() {
    var pideUrl = !CFG.API_URL;
    return '<main class="login"><div class="logo">' + ico('lock', 30) + '</div>' +
      '<h1 class="title">Mis finanzas</h1><p class="small" style="font-size:14px">Entrá con tu usuario y contraseña.</p>' +
      '<form data-form="login" class="col" style="gap:12px" autocomplete="on">' +
      (pideUrl ? '<label class="field">Dirección del servidor (URL de Apps Script)<input name="url" type="url" inputmode="url" autocapitalize="none" autocorrect="off" required value="' + esc(S.url) + '" placeholder="https://script.google.com/macros/s/…/exec"></label>' : '') +
      '<label class="field">Usuario<input name="user" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required value="' + esc(S.loginUser || lsGet(LS.user) || '') + '"></label>' +
      '<label class="field">Contraseña<input name="pass" type="password" autocomplete="current-password" required></label>' +
      (S.loginError ? '<p class="err-msg" role="alert">' + esc(S.loginError) + '</p>' : '') +
      '<button class="btn block" type="submit"' + (S.loggingIn ? ' disabled' : '') + '>' + (S.loggingIn ? 'Entrando…' : 'Entrar') + '</button></form></main>';
  }
  function doLogin(form) {
    var url = form.url ? form.url.value.trim() : S.url;
    if (form.url && !/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { S.loginError = 'La dirección tiene que ser la URL de la app web de Apps Script (empieza con https://script.google.com/).'; render(); return; }
    S.url = url; lsSet(LS.url, url);
    S.loginUser = form.user.value;
    S.loggingIn = true; S.loginError = ''; render();
    api({ action: 'login', user: form.user.value, pass: form.pass.value }).then(function (j) {
      S.token = j.token; S.user = j.user; lsSet(LS.token, j.token); lsSet(LS.user, j.user);
      S.loggingIn = false; S.data = null;
      render(); return recargar();
    }).catch(function (e) { S.loggingIn = false; S.loginError = e.message; render(); });
  }

  /* ---------- Inicio ---------- */
  function vInicio() {
    var cur = S.cur, k = ym(today());
    var t = totalesMes(k, cur), pc = porCobrar(cur);
    var h = '<main class="screen">';
    h += '<div class="between"><div class="col"><span class="small" style="font-size:13px">' + mesLabel(k) + '</span><h1 class="title">Mis finanzas</h1></div>' +
      '<div class="row" style="gap:8px">' + segMoneda() + '<button class="icon-btn" data-act="ajustes" aria-label="Ajustes">' + ico('gear', 20) + '</button></div></div>';
    if (!S.data) h += '<p class="empty">Cargando tus datos…</p>';

    h += '<section class="card hero" style="gap:14px"><span class="small" style="font-size:13px;color:var(--soft)">Disponible</span>' +
      '<span class="big">' + fmt(disponible(cur), cur) + '</span><div class="divider"></div>' +
      '<div class="grid2"><div class="col" style="gap:4px"><span class="small">Ingresos del mes</span><span class="amount c-in" style="font-size:17px">' + fmt(t.ing, cur, true) + '</span></div>' +
      '<div class="col vline" style="gap:4px"><span class="small">Gastos del mes</span><span class="amount c-out" style="font-size:17px">' + fmt(-t.gas, cur) + '</span></div></div>' +
      (pc > 0 ? '<a href="#/movimientos?f=cobrar" class="between" style="padding-top:10px;border-top:1px solid rgba(140,180,255,0.2);color:var(--text)"><span class="small" style="color:var(--soft)">Por cobrar de gastos divididos</span><span class="amount c-in">' + fmt(pc, cur) + ' ›</span></a>' : '') +
      '</section>';

    h += '<nav class="grid4 quick" aria-label="Carga rápida">' +
      '<button data-act="nuevo" data-v="gasto"><span class="c-out">' + ico('down') + '</span>Gasto</button>' +
      '<button data-act="nuevo" data-v="ingreso"><span class="c-in">' + ico('up') + '</span>Ingreso</button>' +
      '<button data-act="nuevo" data-v="deuda"><span class="c-debt">' + ico('swap') + '</span>Deuda</button>' +
      '<button data-act="nuevo" data-v="ahorro"><span class="c-accent">' + ico('target') + '</span>Ahorro</button></nav>';

    var ahArs = totalAhorro('ARS'), ahUsd = totalAhorro('USD');
    h += '<section class="card" style="padding:4px 8px"><a href="#/metas" class="tap-row" style="text-decoration:none" aria-label="Ver ahorros"><span class="c-accent" style="color:#8EC3FF">' + ico('target', 22) + '</span>' +
      '<span class="col grow"><span class="strong">Ahorros</span><span class="small">Aparte de tu saldo</span></span><span class="col" style="align-items:flex-end"><span class="amount">' + fmt(ahArs, 'ARS') + '</span>' + (ahUsd ? '<span class="small" style="color:var(--soft)">' + fmt(ahUsd, 'USD') + '</span>' : '') + '</span><span class="chev">' + ico('chev', 18) + '</span></a></section>';

    // gráfico 6 meses
    var meses = []; for (var i = 5; i >= 0; i--) meses.push(addMonths(k, -i));
    h += '<section class="card"><div class="between"><h2 class="h2">Últimos 6 meses</h2><a href="#/historico" class="link">Ver histórico</a></div>' + leyenda() + grafico(meses, cur, k, 130, false) + '</section>';

    // fijos
    var fijos = D().Fijos.filter(function (f) { return f.activo && !fijoHecho(f); }).sort(function (a, b) { return fechaFijo(a) - fechaFijo(b); }).slice(0, 3);
    h += '<section class="card list"><div class="between" style="padding:12px 0 4px"><h2 class="h2">Próximos fijos</h2><a href="#/fijos" class="link">Ver todos</a></div>';
    if (!fijos.length) h += '<p class="small" style="padding:8px 0 14px">' + (D().Fijos.some(function (f) { return f.activo; }) ? 'Tus fijos están al día.' : 'Todavía no cargaste gastos o ingresos fijos.') + '</p>';
    fijos.forEach(function (f) {
      var fd = fechaFijo(f), hoy0 = parseD(today()), falta = Math.round((fd - hoy0) / 86400000);
      var cuando = esSemanal(f) ? DIAS_SEM[f.dia - 1] : 'el ' + fd.getDate();
      cuando = falta < 0 ? (f.tipo === 'ingreso' ? 'Sin cobrar desde ' : 'Vencido desde ') + (esSemanal(f) ? 'el ' : '') + cuando : falta === 0 ? 'Hoy' : (f.tipo === 'ingreso' ? 'Cobro ' : 'Vence ') + (esSemanal(f) ? 'el ' : '') + cuando + (falta <= 7 ? ' · en ' + falta + (falta === 1 ? ' día' : ' días') : '');
      if (esSemanal(f)) cuando += ' · semanal';
      h += '<div class="item"><div class="col grow"><span class="strong ellipsis">' + esc(f.nombre) + '</span><span class="small">' + cuando + '</span></div>' +
        '<span class="amount ' + (f.tipo === 'ingreso' ? 'c-in' : 'c-out') + '">' + fmt(f.tipo === 'ingreso' ? f.monto : -f.monto, f.moneda, true) + '</span></div>';
    });
    h += '</section>';

    // deudas
    var deudas = D().Deudas.filter(function (d) { return d.estado !== 'saldada'; }).slice(0, 2);
    if (deudas.length) {
      h += '<section class="card debt"><div class="between"><h2 class="h2">Deudas abiertas</h2><a href="#/deudas" class="link">Ver todas</a></div>';
      deudas.forEach(function (d) { h += filaDeudaCorta(d); });
      h += '</section>';
    }

    // movimientos
    var ult = ordenar(movs().filter(function (m) { return !esHijo(m) && m.tipo !== 'ahorro'; })).slice(0, 5);
    h += '<section class="card list"><div class="between" style="padding:12px 0 4px"><h2 class="h2">Últimos movimientos</h2><a href="#/movimientos" class="link">Ver todos</a></div>';
    if (!ult.length) h += '<p class="small" style="padding:8px 0 14px">Cargá tu primer movimiento con el botón +.</p>';
    ult.forEach(function (m) {
      var hs = hijos(m), pend = hs.filter(function (x) { return !x.verificado; }).reduce(function (a, x) { return a + x.monto; }, 0);
      var sub = diaLabel(m.fecha) + (hs.length ? ' · dividido entre ' + (hs.length + 1) + (pend ? ' · te deben ' + fmt(pend, m.moneda) : '') : (tipoBase(m.tipo) === 'deuda' ? ' · ' + tipoTexto(m) : (m.nota ? ' · ' + esc(m.nota) : '')));
      h += '<button class="item tap-item" data-act="editMov" data-id="' + esc(m.id) + '" aria-label="Editar ' + esc(titulo(m)) + ', ' + esc(montoDe(m)) + '"><span class="col grow"><span class="strong ellipsis">' + esc(titulo(m)) + '</span><span class="small ellipsis">' + sub + '</span></span><span class="amount ' + colorDe(m) + '">' + montoDe(m) + '</span><span class="chev">' + ico('chev', 18) + '</span></button>';
    });
    h += '</section></main>';
    return h;
  }
  function filaDeudaCorta(d) {
    var debo = d.sentido === 'me_prestaron';
    return '<div class="row"><div class="avatar ' + (debo ? 'debt' : '') + '">' + initial(d.persona) + '</div><div class="col grow"><span class="strong ellipsis">' + (debo ? 'Le debo a ' : '') + esc(d.persona) + (debo ? '' : ' me debe') + '</span>' +
      '<span class="small" style="color:var(--soft)">' + fmt(deudaResta(d), d.moneda) + (d.vence ? ' · devolver ' + fechaCorta(d.vence) : '') + '</span></div>' +
      '<button class="btn small" style="background:' + (debo ? 'var(--debt)' : 'var(--in)') + ';color:#10122E;min-height:44px" data-act="saldar" data-id="' + esc(d.id) + '">' + (debo ? 'Devolví' : 'Me pagó') + '</button></div>';
  }
  function leyenda() { return '<div class="legend"><span><i class="dot" style="background:var(--in)"></i>Ingresos</span><span><i class="dot" style="background:var(--out)"></i>Gastos</span></div>'; }
  function grafico(meses, cur, sel, alto, clic) {
    var ts = meses.map(function (k) { return totalesMes(k, cur); });
    var max = Math.max.apply(null, ts.map(function (t) { return Math.max(t.ing, t.gas); }).concat([1]));
    var barH = alto - 26, w = meses.length > 6 ? 7 : 12;
    var h = '<div class="chart" style="grid-template-columns:repeat(' + meses.length + ',minmax(0,1fr));height:' + alto + 'px">';
    meses.forEach(function (k, i) {
      var on = k === sel, op = on ? 1 : 0.5;
      var lab = MES3[+k.split('-')[1] - 1];
      if (meses.length > 6) lab = lab.charAt(0).toUpperCase();
      var tag = clic ? 'button' : 'div';
      h += '<' + tag + ' class="bar-col' + (on && clic ? ' on' : '') + '"' + (clic ? ' data-act="selmes" data-v="' + k + '" aria-label="' + mesLabel(k) + '"' : '') + '>' +
        '<span class="bars" style="height:' + barH + 'px"><span class="bar" style="width:' + w + 'px;background:var(--in);opacity:' + op + ';height:' + Math.round(ts[i].ing / max * barH) + 'px"></span>' +
        '<span class="bar" style="width:' + w + 'px;background:var(--out);opacity:' + op + ';height:' + Math.round(ts[i].gas / max * barH) + 'px"></span></span>' +
        '<span class="tiny" style="' + (on ? 'color:var(--text);font-weight:600' : '') + '">' + lab + '</span></' + tag + '>';
    });
    return h + '</div>';
  }

  /* ---------- Cargar / editar ---------- */
  function nuevoForm(tipo, extra) {
    var f = { frec: 'mensual', tipo: tipo || 'gasto', cur: S.cur, digits: '', cat: null, otro: '', fecha: 'hoy', fechaOtra: today(), fijo: false, dividir: false, con: {}, nuevaPersona: '', nota: '', sentido: 'entra', persona: null, vence: '', metaId: null, error: '', edit: null };
    if (extra) Object.keys(extra).forEach(function (k) { f[k] = extra[k]; });
    return f;
  }
  function aDigits(n) { return String(round2(n)).replace('.', ','); }
  function fechaEnForm(b, f) { b.fecha = f === today() ? 'hoy' : f === yesterday() ? 'ayer' : 'otra'; b.fechaOtra = f || today(); }
  function formEditar(id, volver) {
    var m = byId('Movimientos', id); if (!m) return null;
    if (esHijo(m)) m = byId('Movimientos', m.grupo);
    var base = { cur: m.moneda, digits: aDigits(m.monto), nota: m.nota || '', volver: volver };
    fechaEnForm(base, m.fecha);
    if (m.deuda_id) {
      var d = byId('Deudas', m.deuda_id);
      if (d && esOrigenDeuda(m)) return formDeuda(d, volver);
      base.edit = { kind: 'pago', id: m.id, deudaId: m.deuda_id };
      return nuevoForm('deuda', base);
    }
    base.edit = { kind: 'mov', id: m.id, fijo: !!m.fijo_id };
    if (m.tipo === 'ahorro') {
      if (m.meta_id && byId('Metas', m.meta_id)) base.cat = 'meta:' + m.meta_id;
      else if (!m.categoria || m.categoria === 'Ahorro') base.cat = 'Ahorro';
      else { base.cat = 'Otros'; base.otro = m.categoria; }
      return nuevoForm('ahorro', base);
    }
    if (CATS[m.tipo].indexOf(m.categoria) >= 0) base.cat = m.categoria;
    else { base.cat = 'Otros'; base.otro = m.categoria === 'Otros' ? '' : (m.categoria || ''); }
    var hs = hijos(m);
    if (hs.length) { base.dividir = true; base.con = {}; hs.forEach(function (x) { base.con[x.persona] = true; }); }
    return nuevoForm(m.tipo, base);
  }
  function formDeuda(d, volver) {
    var base = { cur: d.moneda, digits: aDigits(d.monto), nota: d.nota || '', sentido: d.sentido === 'me_prestaron' ? 'entra' : 'sale', persona: d.persona, vence: d.vence || '', volver: volver, edit: { kind: 'deuda', id: d.id } };
    fechaEnForm(base, d.fecha);
    return nuevoForm('deuda', base);
  }
  function montoForm(f) { return Number((f.digits || '0').replace(',', '.')) || 0; }
  function interruptor(k, on, titulo, sub) {
    return '<div class="between"><div class="col"><span class="strong" style="font-size:15px">' + titulo + '</span><span class="small">' + sub + '</span></div>' +
      '<button class="switch' + (on ? ' on' : '') + '" data-act="ftoggle" data-k="' + k + '" role="switch" aria-checked="' + on + '" aria-label="' + titulo + '"><span></span></button></div>';
  }
  function vCargar() {
    if (!S.form) S.form = nuevoForm('gasto');
    var f = S.form, color = COLOR[f.tipo], e = f.edit;
    var hints = { gasto: '¿Cuánto gastaste?', ingreso: '¿Cuánto entró?', deuda: '¿Cuánto y con quién?', ahorro: '¿Cuánto separás?' };
    var tituloForm = !e ? 'Nuevo movimiento' : e.kind === 'deuda' ? 'Editar deuda' : e.kind === 'pago' ? 'Editar devolución' : 'Editar ' + f.tipo;
    var dPago = e && e.kind === 'pago' ? byId('Deudas', e.deudaId) : null;
    var h = '<main class="screen no-tabs" style="gap:12px">';
    h += '<div class="between"><a href="#/' + esc(f.volver || '') + '" class="icon-btn" aria-label="Cerrar sin guardar" data-act="cancelarForm">' + ico('close', 20) + '</a><h1 class="h2" style="font-size:17px">' + tituloForm + '</h1>' +
      (dPago ? '<span style="width:44px"></span>' : '<div class="seg" role="group" aria-label="Moneda"><button data-act="fcur" data-v="ARS" class="' + (f.cur === 'ARS' ? 'on' : '') + '" aria-pressed="' + (f.cur === 'ARS') + '">$</button><button data-act="fcur" data-v="USD" class="' + (f.cur === 'USD' ? 'on' : '') + '" aria-pressed="' + (f.cur === 'USD') + '">US$</button></div>') + '</div>';
    if (!e) {
      h += '<div class="tabs4" role="group" aria-label="Tipo">' + ['gasto', 'ingreso', 'deuda', 'ahorro'].map(function (t) {
        var on = f.tipo === t; return '<button data-act="ftipo" data-v="' + t + '" aria-pressed="' + on + '" style="' + (on ? 'background:' + COLOR[t] + ';color:var(--ink)' : '') + '">' + cap(t) + '</button>';
      }).join('') + '</div>';
    }
    h += '<div class="col" style="align-items:center;padding:4px 0"><span class="small">' + (dPago ? 'Monto devuelto' : hints[f.tipo]) + '</span><span id="montoDisplay" style="font-size:46px;font-weight:700;letter-spacing:-0.03em;line-height:1.1;color:' + color + '">' + (f.cur === 'USD' ? 'US$ ' : '$ ') + esc(formatoDigits(f.digits)) + '</span></div>';

    // Opciones por tipo
    if (dPago) {
      h += '<p class="small" style="text-align:center;margin-top:-6px">Devolución de la deuda ' + (dPago.sentido === 'me_prestaron' ? 'con ' : 'de ') + esc(dPago.persona) + ' (total ' + fmt(dPago.monto, dPago.moneda) + ')</p>';
    } else if (f.tipo === 'deuda') {
      h += '<div class="grid2" role="group" aria-label="Sentido">' +
        '<button class="btn ghost" data-act="fset" data-k="sentido" data-v="entra" aria-pressed="' + (f.sentido === 'entra') + '" style="' + (f.sentido === 'entra' ? 'border-color:var(--debt);background:rgba(198,181,255,0.18)' : 'color:var(--soft)') + '">Me prestaron</button>' +
        '<button class="btn ghost" data-act="fset" data-k="sentido" data-v="sale" aria-pressed="' + (f.sentido === 'sale') + '" style="' + (f.sentido === 'sale' ? 'border-color:var(--debt);background:rgba(198,181,255,0.18)' : 'color:var(--soft)') + '">Yo presté</button></div>';
      h += '<h2 class="label" style="margin:0">' + (f.sentido === 'entra' ? '¿Quién te prestó?' : '¿A quién le prestaste?') + '</h2>';
      var gente = personas(); if (f.persona && gente.indexOf(f.persona) < 0) gente.push(f.persona);
      if (gente.length) h += '<div class="row" style="flex-wrap:wrap;gap:8px">' + gente.map(function (p) {
        return '<button class="pill' + (f.persona === p ? ' on' : '') + '" data-act="fset" data-k="persona" data-v="' + esc(p) + '" aria-pressed="' + (f.persona === p) + '">' + (f.persona === p ? '✓ ' : '') + esc(p) + '</button>';
      }).join('') + '</div>';
      h += '<div class="row" style="gap:8px"><label class="field grow" style="margin:0"><input aria-label="Nombre de otra persona" data-model="nuevaPersona" value="' + esc(f.nuevaPersona) + '" placeholder="Nombre de otra persona" autocapitalize="words"></label><button class="btn soft" data-act="addPersonaDeuda">Usar</button></div>';
      h += '<label class="field">Fecha para devolver (opcional)<input type="date" data-model="vence" value="' + esc(f.vence) + '"></label>';
    } else {
      var cats;
      if (f.tipo === 'ahorro') {
        cats = D().Metas.filter(function (m) { return m.activa; }).map(function (m) { return { label: m.nombre, v: 'meta:' + m.id }; });
        cats.push({ label: 'Sin meta', v: 'Ahorro' }); cats.push({ label: 'Otros', v: 'Otros' });
      } else cats = CATS[f.tipo].map(function (c) { return { label: c, v: c }; });
      h += '<div class="grid4" role="group" aria-label="Categoría">' + cats.map(function (c) {
        var on = f.cat === c.v;
        return '<button class="chip' + (on ? ' on' : '') + '" style="' + (on ? 'border-color:' + color : '') + '" data-act="fset" data-k="cat" data-v="' + esc(c.v) + '" aria-pressed="' + on + '">' + esc(c.label) + '</button>';
      }).join('') + '</div>';
      if (f.tipo === 'ahorro') h += '<p class="small">El ahorro queda aparte: no resta de tu saldo disponible.</p>';
      if (f.cat === 'Otros') h += '<label class="field">Nombre de la categoría (opcional)<input data-model="otro" value="' + esc(f.otro) + '" placeholder="Ej: Mascotas" autocapitalize="sentences"></label>';
    }

    // Fecha
    h += '<div class="row" style="gap:8px" role="group" aria-label="Fecha">' + [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['otra', 'Otra fecha']].map(function (o) {
      var on = f.fecha === o[0];
      return '<button class="btn ghost grow" aria-pressed="' + on + '" style="min-height:40px;font-size:13px;' + (on ? 'border-color:var(--accent);background:rgba(76,155,255,0.18)' : 'color:var(--soft)') + '" data-act="fset" data-k="fecha" data-v="' + o[0] + '">' + o[1] + '</button>';
    }).join('') + '</div>';
    if (f.fecha === 'otra') h += '<label class="field">Fecha<input type="date" data-model="fechaOtra" value="' + esc(f.fechaOtra) + '" max="' + today() + '"></label>';

    // Fijo mensual (solo al crear)
    if (!e && (f.tipo === 'gasto' || f.tipo === 'ingreso')) {
      h += '<section class="card" style="padding:14px;gap:10px">' + interruptor('fijo', f.fijo, 'Fijo', 'Se repite cada mes o cada semana');
      if (f.fijo) {
        var fd = parseD(fechaDeForm(f)), semOk = S.serverV >= 2;
        h += '<div class="seg" role="group" aria-label="Frecuencia" style="align-self:flex-start"><button data-act="fset" data-k="frec" data-v="mensual" class="' + (f.frec !== 'semanal' ? 'on' : '') + '" aria-pressed="' + (f.frec !== 'semanal') + '">Mensual</button>' +
          '<button data-act="fset" data-k="frec" data-v="semanal" class="' + (f.frec === 'semanal' ? 'on' : '') + '" aria-pressed="' + (f.frec === 'semanal') + '"' + (semOk ? '' : ' disabled style="opacity:.4"') + '>Semanal</button></div>';
        h += '<p class="small">' + (f.frec === 'semanal' ? 'Va a aparecer en Fijos todos los ' + DIAS_PL[diaSemana(fd) - 1] + '.' : 'Va a aparecer en Fijos todos los meses el día ' + fd.getDate() + '.') + ' El día sale de la fecha que elegiste arriba.</p>';
        if (!semOk) h += '<p class="tiny">Para usar fijos semanales, actualizá el servidor (paso "Actualizar el servidor" de la guía).</p>';
      }
      h += '</section>';
    }
    if (e && e.fijo) h += '<p class="small">Este movimiento es el pago de un fijo. Los cambios no modifican el fijo.</p>';

    // Dividir
    if (f.tipo === 'gasto') {
      h += '<section class="card" style="padding:14px;gap:10px">' + interruptor('dividir', f.dividir, 'Dividir gasto', 'Pagaste vos y te devuelven');
      if (f.dividir) {
        var lista = personas(); Object.keys(f.con).forEach(function (p) { if (lista.indexOf(p) < 0) lista.push(p); });
        var n = Object.keys(f.con).filter(function (p) { return f.con[p]; }).length, total = montoForm(f), parte = round2(total / (n + 1));
        h += '<span class="small">¿Con quién? (vos ya estás incluido)</span>';
        if (lista.length) h += '<div class="row" style="flex-wrap:wrap;gap:8px">' + lista.map(function (p) {
          var on = !!f.con[p]; return '<button class="pill' + (on ? ' on' : '') + '" data-act="fcon" data-v="' + esc(p) + '" aria-pressed="' + on + '">' + (on ? '✓ ' : '') + esc(p) + '</button>';
        }).join('') + '</div>';
        h += '<div class="row" style="gap:8px"><label class="field grow" style="margin:0"><input data-model="nuevaPersona" value="' + esc(f.nuevaPersona) + '" placeholder="Agregar persona" autocapitalize="words" aria-label="Agregar persona"></label><button class="btn soft" data-act="addPersona">Agregar</button></div>';
        h += '<div class="grid2" style="padding-top:10px;border-top:1px solid var(--line)"><div class="col"><span class="tiny">Gasto total</span><span class="amount c-out" style="font-size:16px;font-weight:700">' + fmt(total, f.cur) + '</span></div>' +
          '<div class="col"><span class="tiny">' + (n ? 'Te deben (' + fmt(parte, f.cur) + ' c/u × ' + n + ')' : 'Elegí con quién') + '</span><span class="amount c-in" style="font-size:16px;font-weight:700">' + fmt(round2(parte * n), f.cur, true) + '</span></div></div>';
        if (e) h += '<p class="tiny">Si cambiás el monto o las personas, se recalcula lo que te debe cada uno. Los pagos ya verificados se mantienen.</p>';
      }
      h += '</section>';
    }

    h += '<label class="field">Nota (opcional)<input data-model="nota" value="' + esc(f.nota) + '" placeholder="Ej: cena con amigos" maxlength="120" autocapitalize="sentences"></label>';
    h += '<div class="keypad" role="group" aria-label="Teclado del monto">' + ['1', '2', '3', 'del', '4', '5', '6', '000', '7', '8', '9', ',', '0', 'C'].map(function (k) {
      if (k === 'del') return '<button data-act="key" data-v="del" aria-label="Borrar un número" class="fn">⌫</button>';
      if (k === 'C') return '<button data-act="key" data-v="C" aria-label="Borrar todo el monto" class="fn">C</button>';
      if (k === '0') return '<button data-act="key" data-v="0" class="wide">0</button>';
      return '<button data-act="key" data-v="' + k + '"' + (k.length > 1 || k === ',' ? ' class="fn"' : '') + '>' + k + '</button>';
    }).join('') + '</div>';
    if (f.error) h += '<p class="err-msg" role="alert">' + esc(f.error) + '</p>';
    h += '<button class="btn block" style="background:' + color + '" data-act="guardarForm">' + (e ? 'Guardar cambios' : 'Guardar') + '</button>';
    if (e) h += '<button class="btn block ghost" style="color:#FFB4A9;border-color:rgba(255,138,122,0.45)" data-act="eliminarForm">' + ico('trash', 18) + (e.kind === 'deuda' ? 'Eliminar deuda' : 'Eliminar movimiento') + '</button>';
    return h + '</main>';
  }
  function formatoDigits(d) {
    if (!d) return '0';
    var p = d.split(','), ent = Number(p[0] || '0').toLocaleString('es-AR');
    return p.length > 1 ? ent + ',' + p[1] : ent;
  }
  function fechaDeForm(f) { return f.fecha === 'hoy' ? today() : f.fecha === 'ayer' ? yesterday() : (f.fechaOtra || today()); }
  function categoriaForm(f) {
    if (f.tipo === 'ahorro') {
      if (f.cat.indexOf('meta:') === 0) { var meta = byId('Metas', f.cat.slice(5)); return { categoria: meta ? meta.nombre : 'Ahorro', meta_id: meta ? meta.id : '' }; }
      return { categoria: f.cat === 'Otros' ? ((f.otro || '').trim() || 'Ahorro') : 'Ahorro', meta_id: '' };
    }
    return { categoria: f.cat === 'Otros' ? ((f.otro || '').trim() || 'Otros') : f.cat };
  }
  function salirForm() { var v = S.form && S.form.volver; S.form = null; location.hash = '#/' + (v || 'movimientos'); }
  function error(f, msg) { f.error = msg; S.keepScroll = true; render(); }

  function guardarForm() {
    var f = S.form, monto = round2(montoForm(f));
    f.error = '';
    if (!(monto > 0)) return error(f, 'Poné un monto.');
    if (f.tipo !== 'deuda' && !f.cat) return error(f, f.tipo === 'ahorro' ? 'Elegí una meta o "Sin meta".' : 'Elegí una categoría.');
    if (f.tipo === 'deuda' && !(f.edit && f.edit.kind === 'pago') && !f.persona) return error(f, 'Elegí o escribí la persona.');
    var con = f.tipo === 'gasto' && f.dividir ? Object.keys(f.con).filter(function (p) { return f.con[p]; }) : [];
    if (f.tipo === 'gasto' && f.dividir && !con.length) return error(f, 'Elegí con quién dividir, o apagá "Dividir gasto".');
    if (f.edit) return guardarEdicion(f, monto, con);

    var fecha = fechaDeForm(f), creado = new Date().toISOString(), id = uid();
    var nota = (f.nota || '').trim(), ops = [];
    var mov = { id: id, fecha: fecha, moneda: f.cur, monto: monto, nota: nota, creado: creado };

    if (f.tipo === 'gasto' || f.tipo === 'ingreso') {
      mov.tipo = f.tipo;
      mov.categoria = categoriaForm(f).categoria;
      if (f.fijo) {
        var fid = uid();
        var sem = f.frec === 'semanal' && S.serverV >= 2;
        ops.push({ op: 'add', sheet: 'Fijos', rows: [{ id: fid, nombre: nota || mov.categoria, tipo: f.tipo, moneda: f.cur, monto: monto, dia: sem ? diaSemana(parseD(fecha)) : parseD(fecha).getDate(), frecuencia: sem ? 'semanal' : 'mensual', categoria: mov.categoria, activo: true, creado: creado }] });
        mov.fijo_id = fid;
      }
      var filas = [mov];
      if (con.length) {
        var parte = round2(monto / (con.length + 1));
        mov.grupo = id;
        con.forEach(function (p) {
          filas.push({ id: uid(), fecha: fecha, tipo: 'ingreso', moneda: f.cur, monto: parte, categoria: 'Reintegro', nota: nota || mov.categoria, persona: p, verificado: false, grupo: id, creado: creado });
        });
      }
      ops.push({ op: 'add', sheet: 'Movimientos', rows: filas });
    } else if (f.tipo === 'deuda') {
      var did = uid(), entra = f.sentido === 'entra';
      ops.push({ op: 'add', sheet: 'Deudas', rows: [{ id: did, fecha: fecha, persona: f.persona, sentido: entra ? 'me_prestaron' : 'yo_preste', moneda: f.cur, monto: monto, devuelto: 0, vence: f.vence || '', nota: nota, estado: 'abierta', creado: creado }] });
      mov.tipo = entra ? 'deuda_entra' : 'deuda_sale'; mov.categoria = f.persona; mov.deuda_id = did;
      ops.push({ op: 'add', sheet: 'Movimientos', rows: [mov] });
    } else {
      var c = categoriaForm(f);
      mov.tipo = 'ahorro'; mov.categoria = c.categoria; mov.meta_id = c.meta_id;
      ops.push({ op: 'add', sheet: 'Movimientos', rows: [mov] });
      if (!f.volver) f.volver = 'metas'; // el ahorro se ve en Metas, no en Movimientos
    }
    salirForm();
    guardar(ops, 'Guardado');
  }

  function guardarEdicion(f, monto, con) {
    var e = f.edit, ops = [], fecha = fechaDeForm(f), nota = (f.nota || '').trim(), creado = new Date().toISOString();
    if (e.kind === 'mov') {
      var m = byId('Movimientos', e.id);
      if (!m) { salirForm(); return toast('Ese movimiento ya no existe.', true); }
      var fields = { fecha: fecha, moneda: f.cur, monto: monto, nota: nota };
      var c = categoriaForm(f); fields.categoria = c.categoria; if (f.tipo === 'ahorro') fields.meta_id = c.meta_id;
      var extra = [];
      if (f.tipo === 'gasto') {
        var hs = hijos(m), porPersona = {}, parte = round2(monto / (con.length + 1)), nuevos = [];
        hs.forEach(function (x) { porPersona[x.persona] = x; });
        var quitar = hs.filter(function (x) { return con.indexOf(x.persona) < 0; }).map(function (x) { return x.id; });
        if (quitar.length) extra.push({ op: 'remove', sheet: 'Movimientos', ids: quitar });
        con.forEach(function (p) {
          var campos = { fecha: fecha, moneda: f.cur, monto: parte, nota: nota || fields.categoria };
          if (porPersona[p]) extra.push({ op: 'update', sheet: 'Movimientos', id: porPersona[p].id, fields: campos });
          else nuevos.push(Object.assign({ id: uid(), tipo: 'ingreso', categoria: 'Reintegro', persona: p, verificado: false, grupo: m.id, creado: creado }, campos));
        });
        if (nuevos.length) extra.push({ op: 'add', sheet: 'Movimientos', rows: nuevos });
        fields.grupo = con.length ? m.id : '';
      }
      ops.push({ op: 'update', sheet: 'Movimientos', id: m.id, fields: fields });
      ops = ops.concat(extra);
    } else if (e.kind === 'deuda') {
      var d = byId('Deudas', e.id);
      if (!d) { salirForm(); return toast('Esa deuda ya no existe.', true); }
      if (monto < (d.devuelto || 0)) return error(f, 'Ya se devolvieron ' + fmt(d.devuelto, d.moneda) + ': el monto no puede ser menor.');
      var entra = f.sentido === 'entra';
      ops.push({ op: 'update', sheet: 'Deudas', id: d.id, fields: { fecha: fecha, persona: f.persona, sentido: entra ? 'me_prestaron' : 'yo_preste', moneda: f.cur, monto: monto, vence: f.vence || '', nota: nota, estado: (d.devuelto || 0) >= monto ? 'saldada' : 'abierta' } });
      movs().filter(function (x) { return x.deuda_id === d.id; }).forEach(function (x) {
        var origen = esOrigenDeuda(x);
        var campos = { categoria: f.persona, moneda: f.cur, tipo: origen ? (entra ? 'deuda_entra' : 'deuda_sale') : (entra ? 'deuda_sale' : 'deuda_entra') };
        if (origen) { campos.fecha = fecha; campos.monto = monto; campos.nota = nota; }
        ops.push({ op: 'update', sheet: 'Movimientos', id: x.id, fields: campos });
      });
    } else if (e.kind === 'pago') {
      var p = byId('Movimientos', e.id), dd = byId('Deudas', e.deudaId);
      if (!p || !dd) { salirForm(); return toast('Esa devolución ya no existe.', true); }
      var dev = round2((dd.devuelto || 0) - p.monto + monto);
      if (dev > dd.monto) return error(f, 'No puede superar lo que quedaba por devolver: ' + fmt(round2(dd.monto - (dd.devuelto || 0) + p.monto), dd.moneda) + '.');
      ops.push({ op: 'update', sheet: 'Movimientos', id: p.id, fields: { fecha: fecha, monto: monto, nota: nota } });
      ops.push({ op: 'update', sheet: 'Deudas', id: dd.id, fields: { devuelto: dev, estado: dev >= dd.monto ? 'saldada' : 'abierta' } });
    }
    salirForm();
    guardar(ops, 'Cambios guardados');
  }
  function eliminarDesdeForm() {
    var e = S.form.edit; if (!e) return;
    if (e.kind === 'deuda') {
      var d = byId('Deudas', e.id); if (!d) return salirForm();
      var origen = movs().filter(function (x) { return x.deuda_id === d.id && esOrigenDeuda(x); })[0];
      if (origen) return borrarMov(origen.id, salirForm);
      var rel = movs().filter(function (x) { return x.deuda_id === d.id; }).map(function (x) { return x.id; });
      return confirmar('¿Eliminar la deuda con ' + d.persona + '?', 'Se borran la deuda y sus devoluciones.', 'Eliminar', true, function () {
        salirForm(); guardar([{ op: 'remove', sheet: 'Movimientos', ids: rel }, { op: 'remove', sheet: 'Deudas', ids: [d.id] }], 'Eliminado');
      });
    }
    borrarMov(e.id, salirForm);
  }

  /* ---------- Movimientos ---------- */
  function vMovimientos() {
    var filtro = (location.hash.split('?f=')[1] || S.ui.movFiltro || 'todos');
    var k = S.ui.movMes || ym(today()), cur = S.cur;
    var h = '<main class="screen"><div class="between"><h1 class="title">Movimientos</h1>' + segMoneda() + '</div>';
    var pc = porCobrar(cur);
    if (pc > 0 || filtro === 'cobrar') {
      var pend = movs().filter(function (m) { return m.tipo === 'ingreso' && m.persona && m.moneda === cur; });
      var rec = pend.filter(function (m) { return m.verificado; }).length;
      h += '<section class="card hero" style="padding:14px 16px;flex-direction:row;align-items:center"><div class="col grow"><span class="small" style="color:var(--soft)">Por cobrar de gastos divididos</span><span style="font-size:22px;font-weight:700" class="c-in">' + fmt(pc, cur) + '</span></div><span class="small strong" style="color:var(--soft)">' + rec + ' de ' + pend.length + ' recibidos</span></section>';
    }
    h += '<div class="tabs4" role="group" aria-label="Filtro">' + [['todos', 'Todos'], ['gasto', 'Gastos'], ['ingreso', 'Ingresos'], ['cobrar', 'Por cobrar']].map(function (o) {
      var on = filtro === o[0]; return '<button data-act="movFiltro" data-v="' + o[0] + '" aria-pressed="' + on + '" style="' + (on ? 'background:var(--accent);color:var(--ink)' : '') + '">' + o[1] + '</button>';
    }).join('') + '</div>';
    if (filtro !== 'cobrar') {
      h += '<div class="between"><button class="icon-btn" data-act="movMes" data-v="-1" aria-label="Mes anterior">' + ico('left', 20) + '</button><span class="strong">' + mesLabel(k) + '</span>' +
        '<button class="icon-btn" data-act="movMes" data-v="1" aria-label="Mes siguiente"' + (k >= ym(today()) ? ' disabled style="opacity:.35"' : '') + '>' + ico('right', 20) + '</button></div>';
    }
    var lista = movs().filter(function (m) {
      if (esHijo(m) || m.tipo === 'ahorro') return false;
      if (filtro === 'cobrar') return hijos(m).some(function (x) { return !x.verificado; }) || (m.tipo === 'ingreso' && m.persona && !m.verificado);
      if (ym(m.fecha) !== k) return false;
      if (filtro === 'gasto') return m.tipo === 'gasto';
      if (filtro === 'ingreso') return m.tipo === 'ingreso';
      return true;
    });
    lista = ordenar(lista);
    if (!lista.length) h += '<p class="empty">' + (filtro === 'cobrar' ? 'No te debe nada nadie. ' : 'No hay movimientos en ' + mesLabel(k).toLowerCase() + '.') + '</p>';
    var dia = null;
    lista.forEach(function (m) {
      if (m.fecha !== dia) { dia = m.fecha; h += '<h2 class="label">' + esc(diaLabel(dia)) + '</h2>'; }
      h += tarjetaMov(m);
    });
    return h + '</main>';
  }
  function tarjetaMov(m) {
    var hs = hijos(m);
    var tipoTxt = tipoTexto(m);
    var sub = tipoTxt + (hs.length ? ' · dividido entre ' + (hs.length + 1) : '') + (m.fijo_id ? ' · fijo' : '') + (m.moneda === 'USD' ? ' · USD' : '');
    var h = '<section class="card list" style="padding:4px 6px 4px 4px"><div class="row" style="gap:6px">' +
      '<button class="tap-row grow" data-act="editMov" data-id="' + esc(m.id) + '" aria-label="Editar ' + esc(titulo(m)) + ', ' + esc(montoDe(m)) + '"><span class="col grow"><span class="strong ellipsis" style="font-size:15px">' + esc(titulo(m)) + '</span><span class="small ellipsis">' + esc(sub) + '</span></span>' +
      '<span class="amount ' + colorDe(m) + '" style="font-weight:700">' + montoDe(m) + '</span><span class="chev">' + ico('chev', 18) + '</span></button>' +
      '<button class="icon-btn trash" data-act="borrarMov" data-id="' + esc(m.id) + '" aria-label="Eliminar ' + esc(titulo(m)) + '">' + ico('trash', 18) + '</button></div><div style="padding:0 10px">';
    if (m.nota) h += '<div class="note"><span class="c-accent" style="color:#8EC3FF">' + ico('note', 14) + '</span><span>' + esc(m.nota) + '</span></div>';
    if (m.tipo === 'ingreso' && m.persona && !hs.length) h += filaVerificar(m, true);
    hs.forEach(function (x) { h += filaVerificar(x); });
    return h + '</div></section>';
  }
  function filaVerificar(x, solo) {
    return '<div class="sub"' + (solo ? ' style="border-top:1px solid rgba(140,180,255,0.12)"' : '') + '><div class="avatar sm">' + initial(x.persona) + '</div><div class="col grow"><span class="ellipsis" style="font-size:14px;font-weight:500">' + esc(x.persona) + '</span><span class="tiny">' + (x.verificado ? 'Te lo pasó' : 'Pendiente') + '</span></div>' +
      '<span class="amount c-in" style="font-size:14px">' + fmt(x.monto, x.moneda, true) + '</span>' +
      '<button class="btn small ' + (x.verificado ? 'ok' : '') + '" style="min-width:96px" data-act="verificar" data-id="' + esc(x.id) + '" aria-pressed="' + !!x.verificado + '">' + (x.verificado ? '✓ Recibido' : 'Verificar') + '</button></div>';
  }
  function tipoTexto(m) {
    if (m.tipo === 'ingreso') return m.persona ? 'Te devuelve ' + m.persona : 'Ingreso';
    if (m.tipo === 'deuda_entra') return esOrigenDeuda(m) ? 'Préstamo recibido' : 'Te devolvieron';
    if (m.tipo === 'deuda_sale') return esOrigenDeuda(m) ? 'Préstamo dado' : 'Devolución';
    return cap(m.tipo);
  }
  function esOrigenDeuda(m) {
    if (!m.deuda_id) return false;
    var d = byId('Deudas', m.deuda_id); if (!d) return false;
    return (d.sentido === 'me_prestaron' && m.tipo === 'deuda_entra') || (d.sentido === 'yo_preste' && m.tipo === 'deuda_sale');
  }
  function borrarMov(id, despues) {
    var m = byId('Movimientos', id); if (!m) return;
    var hs = hijos(m), ops = [], texto = 'No se puede deshacer.';
    if (hs.length) {
      ops.push({ op: 'remove', sheet: 'Movimientos', ids: [m.id].concat(hs.map(function (x) { return x.id; })) });
      texto = 'También se borran los ' + fmt(hs.reduce(function (a, x) { return a + x.monto; }, 0), m.moneda) + ' que te deben ' + listaNombres(hs.map(function (x) { return x.persona; })) + '.';
    } else if (m.deuda_id && esOrigenDeuda(m)) {
      var d = byId('Deudas', m.deuda_id);
      var rel = movs().filter(function (x) { return x.deuda_id === m.deuda_id; }).map(function (x) { return x.id; });
      ops.push({ op: 'remove', sheet: 'Movimientos', ids: rel });
      if (d) ops.push({ op: 'remove', sheet: 'Deudas', ids: [d.id] });
      texto = 'Se borra la deuda con ' + (d ? d.persona : 'esa persona') + ' y sus devoluciones.';
    } else if (m.deuda_id) {
      var d2 = byId('Deudas', m.deuda_id);
      ops.push({ op: 'remove', sheet: 'Movimientos', ids: [m.id] });
      if (d2) ops.push({ op: 'update', sheet: 'Deudas', id: d2.id, fields: { devuelto: Math.max(0, round2((d2.devuelto || 0) - m.monto)), estado: 'abierta' } });
      texto = 'La deuda vuelve a quedar abierta por ese monto.';
    } else {
      ops.push({ op: 'remove', sheet: 'Movimientos', ids: [m.id] });
      if (m.fijo_id) texto = 'El fijo vuelve a figurar como pendiente este mes.';
    }
    confirmar('¿Eliminar «' + titulo(m) + '» (' + fmt(m.monto, m.moneda) + ')?', texto, 'Eliminar', true, function () { if (despues) despues(); guardar(ops, 'Eliminado'); });
  }
  function listaNombres(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1]; }

  /* ---------- Histórico ---------- */
  function vHistorico() {
    var cur = S.cur, hoy = ym(today());
    var anio = S.ui.anio || hoy.slice(0, 4);
    var sel = S.ui.selMes && S.ui.selMes.slice(0, 4) === anio ? S.ui.selMes : (anio === hoy.slice(0, 4) ? hoy : anio + '-12');
    var anios = {}; anios[hoy.slice(0, 4)] = 1; movs().forEach(function (m) { anios[m.fecha.slice(0, 4)] = 1; });
    var listaAnios = Object.keys(anios).sort().slice(-3);
    var meses = []; for (var i = 1; i <= 12; i++) meses.push(anio + '-' + pad(i));
    var t = totalesMes(sel, cur);
    var h = '<main class="screen"><div class="between"><h1 class="title">Histórico</h1>' + segMoneda() + '</div>';
    if (listaAnios.length > 1) h += '<div class="row" style="gap:6px">' + listaAnios.map(function (a) { return '<button class="pill' + (a === anio ? ' on' : '') + '" data-act="anio" data-v="' + a + '">' + a + '</button>'; }).join('') + '</div>';
    h += '<section class="card" style="padding:16px">' + '<div class="between">' + leyenda() + '<span class="tiny">en ' + (cur === 'USD' ? 'US$' : '$ ARS') + '</span></div>' + grafico(meses, cur, sel, 150, true) + '<p class="tiny" style="text-align:center">Tocá un mes para ver su resultado</p>' +
      '<div class="between" style="padding-top:10px;border-top:1px solid var(--line)"><span class="small" style="color:var(--soft);font-size:13px">' + mesLabel(sel) + '</span><span class="strong">' + (t.ing - t.gas >= 0 ? 'Ahorraste ' : 'Gastaste de más ') + '<span class="' + (t.ing - t.gas >= 0 ? 'c-in' : 'c-out') + '">' + fmt(Math.abs(t.ing - t.gas), cur) + '</span></span></div></section>';
    var conDatos = meses.filter(function (k) { var x = totalesMes(k, cur); return x.ing || x.gas; });
    var prom = conDatos.length ? conDatos.reduce(function (a, k) { var x = totalesMes(k, cur); return a + x.ing - x.gas; }, 0) / conDatos.length : 0;
    var caro = conDatos.slice().sort(function (a, b) { return totalesMes(b, cur).gas - totalesMes(a, cur).gas; })[0];
    var enMetas = movs().reduce(function (a, m) { return m.tipo === 'ahorro' && m.moneda === cur ? a + m.monto : a; }, 0);
    h += '<div class="grid3">' + stat('Resultado promedio', fmtMil(prom, cur), '') + stat('Mes más caro', caro ? cap(MESES[+caro.slice(5) - 1]) : '—', 'c-out') + stat('Ahorrado', fmtMil(enMetas, cur), '') + '</div>';
    if (conDatos.length) {
      h += '<div class="card" style="padding:2px 12px;gap:0"><table class="t"><thead><tr><th scope="col" style="width:22%">Mes</th><th scope="col" style="width:26%">Ingresos</th><th scope="col" style="width:26%">Gastos</th><th scope="col" style="width:26%">Resultado</th></tr></thead><tbody>' +
        conDatos.slice().reverse().map(function (k) {
          var x = totalesMes(k, cur), r = x.ing - x.gas;
          return '<tr><th scope="row" style="font-weight:' + (k === hoy ? 700 : 500) + '">' + cap(MES3[+k.slice(5) - 1]) + (k === hoy ? '*' : '') + '</th><td class="c-in">' + sinMon(fmtMil(x.ing, cur)) + '</td><td class="c-out">' + sinMon(fmtMil(x.gas, cur)) + '</td><td style="font-weight:600">' + sinMon(fmtMil(r, cur)) + '</td></tr>';
        }).join('') + '</tbody></table>' + (conDatos.indexOf(hoy) >= 0 ? '<p class="tiny" style="padding:4px 0 10px">*mes en curso</p>' : '') + '</div>';
    } else h += '<p class="empty">Todavía no hay movimientos en ' + anio + '.</p>';
    return h + '</main>';
  }
  function sinMon(t) { return t.replace(/US\$ |\$ /, ''); }
  function stat(l, v, c) { return '<div class="card" style="padding:12px;gap:4px;border-radius:16px"><span class="tiny">' + l + '</span><span class="strong ' + c + '" style="font-size:15px">' + v + '</span></div>'; }

  /* ---------- Fijos ---------- */
  function vFijos() {
    var k = ym(today()), edit = S.ui.fijosEdit;
    var activos = D().Fijos.filter(function (f) { return f.activo; }).sort(function (a, b) { return (esSemanal(a) - esSemanal(b)) || (a.dia - b.dia); });
    var gastos = activos.filter(function (f) { return f.tipo === 'gasto'; }), ingresos = activos.filter(function (f) { return f.tipo === 'ingreso'; });
    function suma(l, c) { return l.reduce(function (a, f) { return f.moneda === c ? a + f.monto * vecesEnMes(f) : a; }, 0); }
    var ing = suma(ingresos, 'ARS'), gas = suma(gastos, 'ARS'), pct = ing ? Math.min(100, Math.round(gas / ing * 100)) : 0;
    var pag = gastos.filter(function (f) { return fijoHecho(f); }).length;
    var h = '<main class="screen no-tabs">' + header('Fijos', '', '<button class="link" data-act="fijosEdit">' + (edit ? 'Listo' : 'Editar') + '</button>');
    h += '<section class="card hero"><div class="between"><span class="small" style="color:var(--soft);font-size:13px">Libre por mes<br>después de fijos</span><span style="font-size:26px;font-weight:700">' + fmt(ing - gas, 'ARS') + '</span></div>' +
      '<div class="progress"><div style="width:' + pct + '%;background:var(--out)"></div></div>' +
      '<div class="between small" style="color:var(--soft)"><span>Fijos: <strong class="c-out">' + fmt(gas, 'ARS') + '</strong>' + (ing ? ' (' + pct + '%)' : '') + '</span><span>' + pag + ' de ' + gastos.length + ' al día</span></div>' +
      (activos.some(esSemanal) ? '<span class="tiny">Los semanales se cuentan tantas veces como caen en ' + MESES[new Date().getMonth()] + '.</span>' : '') +
      (suma(gastos, 'USD') || suma(ingresos, 'USD') ? '<span class="small">En dólares: ingresos ' + fmt(suma(ingresos, 'USD'), 'USD') + ' · gastos ' + fmt(suma(gastos, 'USD'), 'USD') + '</span>' : '') + '</section>';
    h += '<h2 class="label">Gastos fijos</h2>' + listaFijos(gastos, k, edit, 'Pagar', 'Pagado');
    h += '<h2 class="label">Ingresos fijos</h2>' + listaFijos(ingresos, k, edit, 'Cobrar', 'Cobrado');
    h += '<button class="btn block soft" style="border:1px dashed rgba(140,190,255,0.45);color:#8EC3FF" data-act="modal" data-v="nuevoFijo">' + ico('plus', 18) + 'Agregar fijo</button>';
    return h + '</main>';
  }
  function listaFijos(l, k, edit, accion, hecho) {
    if (!l.length) return '<p class="empty">Nada cargado.</p>';
    return '<div class="card list" style="padding:0 14px">' + l.map(function (f) {
      var m = fijoHecho(f);
      return '<div class="item" style="' + (m ? 'opacity:.6' : '') + '"><div class="col grow"><span class="strong ellipsis">' + esc(f.nombre) + '</span><span class="small">' + diaFijoTxt(f) + (f.moneda === 'USD' ? ' · en dólares' : '') + '</span>' +
        (esSemanal(f) ? '<span class="tiny">' + (m ? 'Esta semana: listo' : 'Esta semana: pendiente') + ' · ' + fmt(f.monto * vecesEnMes(f), f.moneda) + ' por mes</span>' : '') + '</div>' +
        '<span class="amount ' + (f.tipo === 'gasto' ? 'c-out' : 'c-in') + '" style="font-size:14px">' + fmt(f.monto, f.moneda) + '</span>' +
        (edit ? '<button class="icon-btn trash" data-act="borrarFijo" data-id="' + esc(f.id) + '" aria-label="Quitar fijo">' + ico('trash', 18) + '</button>'
          : '<button class="btn small ' + (m ? 'ok' : '') + '" style="min-width:78px" data-act="fijo" data-id="' + esc(f.id) + '" aria-pressed="' + !!m + '">' + (m ? '✓ ' + hecho : accion) + '</button>') + '</div>';
    }).join('') + '</div>';
  }
  function toggleFijo(id) {
    var f = byId('Fijos', id), m = fijoHecho(f);
    if (m) return confirmar('¿Desmarcar «' + f.nombre + '»?', 'Se borra el movimiento de ' + (esSemanal(f) ? 'esta semana.' : 'este mes.'), 'Desmarcar', true, function () { guardar([{ op: 'remove', sheet: 'Movimientos', ids: [m.id] }]); });
    guardar([{ op: 'add', sheet: 'Movimientos', rows: [{ id: uid(), fecha: today(), tipo: f.tipo, moneda: f.moneda, monto: f.monto, categoria: f.categoria || f.nombre, nota: f.nombre, fijo_id: f.id, creado: new Date().toISOString() }] }], f.tipo === 'gasto' ? 'Marcado como pagado' : 'Marcado como cobrado');
  }

  /* ---------- Metas ---------- */
  function vMetas() {
    var metas = D().Metas.filter(function (m) { return m.activa; });
    var total = totalAhorro;
    var h = '<main class="screen"><div class="between"><h1 class="title">Metas</h1><button class="icon-btn" style="color:#8EC3FF" data-act="modal" data-v="nuevaMeta" aria-label="Nueva meta">' + ico('plus', 20) + '</button></div>';
    h += '<section class="card hero" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr))"><div class="col" style="gap:4px"><span class="small" style="color:var(--soft)">Ahorrado en pesos</span><span style="font-size:22px;font-weight:700">' + fmt(total('ARS'), 'ARS') + '</span></div>' +
      '<div class="col vline" style="gap:4px"><span class="small" style="color:var(--soft)">Ahorrado en dólares</span><span style="font-size:22px;font-weight:700">' + fmt(total('USD'), 'USD') + '</span></div>' +
      '<p class="small" style="grid-column:1/-1;color:var(--soft)">Tus ahorros van aparte: no restan de tu saldo disponible ni cuentan como gasto.</p></section>';
    if (!metas.length) h += '<p class="empty">Creá tu primera meta con el botón +. También podés cargar ahorro sin meta desde el botón de carga.</p>';
    metas.forEach(function (m) {
      var v = metaAhorrado(m), p = m.objetivo ? Math.min(100, Math.round(v / m.objetivo * 100)) : 0, falta = Math.max(0, m.objetivo - v);
      var pasos = m.moneda === 'USD' ? [50, 100, 200] : [10000, 50000, 100000];
      h += '<section class="card" style="padding:16px;gap:10px"><div class="between"><h2 class="h2 ellipsis">' + esc(m.nombre) + '</h2><div class="row" style="gap:6px"><span class="strong c-accent" style="color:#8EC3FF;font-size:13px">' + p + '%</span>' +
        '<button class="icon-btn trash" style="width:36px;height:36px" data-act="borrarMeta" data-id="' + esc(m.id) + '" aria-label="Archivar meta">' + ico('trash', 16) + '</button></div></div>' +
        '<div class="progress"><div style="width:' + p + '%"></div></div><div class="between small" style="color:var(--soft)"><span>' + fmt(v, m.moneda) + ' de ' + fmt(m.objetivo, m.moneda) + '</span><span>' + (falta ? 'Faltan ' + fmt(falta, m.moneda) : '¡Cumplida!') + '</span></div>' +
        '<div class="grid4">' + pasos.map(function (s) {
          return '<button class="btn ghost" style="min-height:40px;font-size:13px" data-act="sumarMeta" data-id="' + esc(m.id) + '" data-v="' + s + '">+' + (m.moneda === 'USD' ? s : (s / 1000) + ' mil') + '</button>';
        }).join('') + '<button class="btn ghost" style="min-height:40px;font-size:13px;color:#8EC3FF" data-act="otroMeta" data-id="' + esc(m.id) + '">Otro</button></div></section>';
    });
    var ah = ordenar(movs().filter(function (m) { return m.tipo === 'ahorro'; })).slice(0, 15);
    h += '<button class="btn block soft" data-act="nuevo" data-v="ahorro">' + ico('plus', 18) + 'Cargar ahorro</button>';
    if (ah.length) {
      h += '<h2 class="label">Movimientos de ahorro</h2><div class="card list" style="padding:0 12px">' + ah.map(function (m) {
        return '<button class="item tap-item" data-act="editMov" data-id="' + esc(m.id) + '" aria-label="Editar ahorro ' + esc(m.categoria) + ', ' + esc(fmt(m.monto, m.moneda)) + '"><span class="col grow"><span class="strong ellipsis">' + esc(m.categoria || 'Ahorro') + '</span><span class="small ellipsis">' + esc(diaLabel(m.fecha)) + (m.nota ? ' · ' + esc(m.nota) : '') + '</span></span>' +
          '<span class="amount c-accent" style="color:#8EC3FF">' + fmt(m.monto, m.moneda, true) + '</span><span class="chev">' + ico('chev', 18) + '</span></button>';
      }).join('') + '</div>';
    }
    return h + '</main>';
  }

  /* ---------- Deudas ---------- */
  function vDeudas() {
    var abiertas = D().Deudas.filter(function (d) { return d.estado !== 'saldada'; }).sort(function (a, b) { return (a.vence || '9') < (b.vence || '9') ? -1 : 1; });
    var saldadas = D().Deudas.filter(function (d) { return d.estado === 'saldada'; }).sort(function (a, b) { return a.creado < b.creado ? 1 : -1; }).slice(0, 10);
    function suma(s, c) { return abiertas.reduce(function (a, d) { return d.sentido === s && d.moneda === c ? a + deudaResta(d) : a; }, 0); }
    var dUsd = suma('me_prestaron', 'USD'), mUsd = suma('yo_preste', 'USD');
    var cantMe = abiertas.filter(function (d) { return d.sentido === 'yo_preste'; }).length;
    var h = '<main class="screen"><div class="between"><h1 class="title">Deudas</h1><button class="icon-btn" style="color:#8EC3FF" data-act="nuevo" data-v="deuda" aria-label="Nueva deuda">' + ico('plus', 20) + '</button></div>';
    h += '<div class="grid2"><div class="card debt" style="padding:16px;gap:4px;border-radius:20px"><span class="small" style="color:#CFC4F5">Yo debo</span><span style="font-size:20px;font-weight:700">' + fmt(suma('me_prestaron', 'ARS'), 'ARS') + '</span>' + (dUsd ? '<span class="small" style="color:#CFC4F5">+ ' + fmt(dUsd, 'USD') + '</span>' : '') + '</div>' +
      '<div class="card hero" style="padding:16px;gap:4px;border-radius:20px"><span class="small" style="color:var(--soft)">Me deben</span><span style="font-size:20px;font-weight:700">' + fmt(suma('yo_preste', 'ARS'), 'ARS') + '</span>' + (mUsd ? '<span class="small" style="color:var(--soft)">+ ' + fmt(mUsd, 'USD') + '</span>' : '<span class="small" style="color:var(--soft)">' + cantMe + (cantMe === 1 ? ' persona' : ' personas') + '</span>') + '</div></div>';
    h += '<h2 class="label">Abiertas</h2>';
    if (!abiertas.length) h += '<p class="empty">No tenés deudas abiertas.</p>';
    abiertas.forEach(function (d) {
      var debo = d.sentido === 'me_prestaron', resta = deudaResta(d);
      h += '<section class="card" style="padding:6px 8px 14px;gap:10px;border-radius:20px"><button class="tap-row" data-act="editDeuda" data-id="' + esc(d.id) + '" aria-label="Editar deuda con ' + esc(d.persona) + '"><span class="avatar ' + (debo ? 'debt' : '') + '">' + initial(d.persona) + '</span>' +
        '<span class="col grow"><span class="strong">' + (debo ? 'Le debo a ' + esc(d.persona) : esc(d.persona) + ' me debe') + '</span><span class="small">' + (debo ? 'Me prestó' : 'Le presté') + ' el ' + fechaCorta(d.fecha) + ' · ' + (d.vence ? 'devolver ' + fechaCorta(d.vence) : 'sin fecha') + '</span>' +
        (d.devuelto ? '<span class="tiny">Ya ' + (debo ? 'devolviste ' : 'te devolvió ') + fmt(d.devuelto, d.moneda) + ' de ' + fmt(d.monto, d.moneda) + '</span>' : '') + (d.nota ? '<span class="tiny ellipsis">' + esc(d.nota) + '</span>' : '') + '</span>' +
        '<span class="amount ' + (debo ? 'c-debt' : 'c-in') + '" style="font-weight:700">' + fmt(resta, d.moneda) + '</span><span class="chev">' + ico('chev', 18) + '</span></button>' +
        '<div style="display:grid;grid-template-columns:2fr 1fr;gap:8px;padding:0 6px"><button class="btn" style="background:' + (debo ? 'var(--debt)' : 'var(--in)') + ';color:#10122E;min-height:42px" data-act="saldar" data-id="' + esc(d.id) + '">' + (debo ? 'Ya se lo devolví' : 'Ya me pagó') + '</button>' +
        '<button class="btn ghost" style="min-height:42px;color:var(--soft)" data-act="parcial" data-id="' + esc(d.id) + '">Parcial</button></div></section>';
    });
    if (saldadas.length) {
      h += '<h2 class="label">Saldadas</h2><div class="card list" style="padding:0 14px;background:rgba(120,170,255,0.05)">' + saldadas.map(function (d) {
        return '<button class="item tap-item" style="min-height:48px;color:var(--muted);font-size:14px" data-act="editDeuda" data-id="' + esc(d.id) + '" aria-label="Editar deuda saldada con ' + esc(d.persona) + '"><span class="c-in">' + ico('check', 18) + '</span><span class="grow ellipsis">' + esc(d.persona) + (d.sentido === 'me_prestaron' ? ' · le devolví' : ' · me pagó') + '</span><span>' + fmt(d.monto, d.moneda) + '</span><span class="chev">' + ico('chev', 18) + '</span></button>';
      }).join('') + '</div>';
    }
    return h + '</main>';
  }
  function pagoDeuda(d, monto) {
    monto = round2(Math.min(monto, deudaResta(d)));
    if (!(monto > 0)) return;
    var debo = d.sentido === 'me_prestaron', dev = round2((d.devuelto || 0) + monto);
    guardar([
      { op: 'add', sheet: 'Movimientos', rows: [{ id: uid(), fecha: today(), tipo: debo ? 'deuda_sale' : 'deuda_entra', moneda: d.moneda, monto: monto, categoria: d.persona, nota: debo ? 'Devolución' : 'Me devolvió', deuda_id: d.id, creado: new Date().toISOString() }] },
      { op: 'update', sheet: 'Deudas', id: d.id, fields: { devuelto: dev, estado: dev >= d.monto ? 'saldada' : 'abierta' } }
    ], dev >= d.monto ? 'Deuda saldada' : 'Pago parcial registrado');
  }

  /* ---------- Modales ---------- */
  function confirmar(titulo, texto, ok, peligro, fn) {
    S.modal = { kind: 'confirm', titulo: titulo, texto: texto, ok: ok, peligro: peligro };
    modalHandlers.ok = fn; S.keepScroll = true; render();
  }
  function cerrarModal() { S.modal = null; S.keepScroll = true; render(); }
  function vModal() {
    var m = S.modal, h = '<div class="modal-bg" data-act="modalBg"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">';
    if (m.kind === 'confirm') {
      h += '<h2 id="mt" class="h2" style="font-size:18px">' + esc(m.titulo) + '</h2><p class="small" style="font-size:14px;color:var(--soft)">' + esc(m.texto) + '</p>' +
        '<div class="grid2"><button class="btn ghost" data-act="cerrarModal">Cancelar</button><button class="btn ' + (m.peligro ? 'danger' : '') + '" data-act="modalOk" data-autofocus>' + esc(m.ok) + '</button></div>';
    } else if (m.kind === 'nuevoFijo') {
      h += '<h2 id="mt" class="h2" style="font-size:18px">Nuevo fijo</h2><form data-form="nuevoFijo" class="col" style="gap:12px">' +
        '<label class="field">Nombre<input name="nombre" required maxlength="60" placeholder="Ej: Alquiler" autocapitalize="sentences" data-autofocus></label>' +
        '<div class="grid2"><label class="field">Tipo<select name="tipo"><option value="gasto">Gasto</option><option value="ingreso">Ingreso</option></select></label>' +
        '<label class="field">Moneda<select name="moneda"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></label></div>' +
        '<div class="grid2"><label class="field">Monto<input name="monto" inputmode="decimal" required placeholder="0"></label>' +
        '<label class="field">Frecuencia<select name="frecuencia" data-frec>' + '<option value="mensual">Cada mes</option>' + (S.serverV >= 2 ? '<option value="semanal">Cada semana</option>' : '') + '</select></label></div>' +
        '<label class="field" data-dia="mensual">Día del mes<select name="diaMes">' + Array.apply(null, Array(31)).map(function (_, i) { return '<option' + (i + 1 === new Date().getDate() ? ' selected' : '') + '>' + (i + 1) + '</option>'; }).join('') + '</select></label>' +
        '<label class="field" data-dia="semanal" hidden>Día de la semana<select name="diaSem">' + DIAS_SEM.map(function (d, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === diaSemana(new Date()) ? ' selected' : '') + '>' + cap(d) + '</option>'; }).join('') + '</select></label>' +
        (S.serverV >= 2 ? '' : '<p class="tiny">Para fijos semanales, primero actualizá el servidor (ver guía).</p>') +
        botonesForm('Agregar') + '</form>';
    } else if (m.kind === 'nuevaMeta') {
      h += '<h2 id="mt" class="h2" style="font-size:18px">Nueva meta</h2><form data-form="nuevaMeta" class="col" style="gap:12px">' +
        '<label class="field">Nombre<input name="nombre" required maxlength="40" placeholder="Ej: Viaje a Brasil" autocapitalize="sentences" data-autofocus></label>' +
        '<div class="grid2"><label class="field">Moneda<select name="moneda"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></label>' +
        '<label class="field">Objetivo<input name="objetivo" inputmode="decimal" required placeholder="0"></label></div>' + botonesForm('Crear') + '</form>';
    } else if (m.kind === 'parcial') {
      var d = byId('Deudas', m.id);
      h += '<h2 id="mt" class="h2" style="font-size:18px">Pago parcial</h2><p class="small">Quedan ' + fmt(deudaResta(d), d.moneda) + (d.sentido === 'me_prestaron' ? ' por devolverle a ' : ' que te debe ') + esc(d.persona) + '.</p>' +
        '<form data-form="parcial" class="col" style="gap:12px"><label class="field">Monto<input name="monto" inputmode="decimal" required placeholder="0" data-autofocus></label>' + botonesForm('Registrar') + '</form>';
    } else if (m.kind === 'ajustes') {
      h += '<h2 id="mt" class="h2" style="font-size:18px">Ajustes</h2><p class="small">Sesión iniciada como <strong style="color:var(--text)">' + esc(S.user) + '</strong></p>' +
        '<button class="btn ghost" data-act="recargar">Actualizar datos</button><button class="btn ghost" data-act="modal" data-v="password">Cambiar contraseña</button>' +
        '<button class="btn danger" data-act="logout">Cerrar sesión</button><button class="btn soft" data-act="cerrarModal">Volver</button>' +
        '<p class="tiny" style="word-break:break-all">Servidor: ' + esc(S.url) + '</p>';
    } else if (m.kind === 'password') {
      h += '<h2 id="mt" class="h2" style="font-size:18px">Cambiar contraseña</h2><form data-form="password" class="col" style="gap:12px">' +
        '<label class="field">Contraseña actual<input name="old" type="password" autocomplete="current-password" required data-autofocus></label>' +
        '<label class="field">Nueva contraseña (mínimo 10 caracteres)<input name="nueva" type="password" autocomplete="new-password" minlength="10" required></label>' +
        (m.error ? '<p class="err-msg">' + esc(m.error) + '</p>' : '') + botonesForm('Cambiar') + '</form>';
    }
    return h + '</div></div>';
  }
  function botonesForm(ok) { return '<div class="grid2"><button type="button" class="btn ghost" data-act="cerrarModal">Cancelar</button><button type="submit" class="btn">' + ok + '</button></div>'; }
  function num(v) { return Number(String(v || '').replace(/\./g, '').replace(',', '.')); }

  /* ---------- Acciones ---------- */
  var A = {
    cur: function (el) { S.cur = el.dataset.v; lsSet(LS.cur, S.cur); S.keepScroll = true; render(); },
    ajustes: function () { S.modal = { kind: 'ajustes' }; S.keepScroll = true; render(); },
    modal: function (el) { S.modal = { kind: el.dataset.v }; S.keepScroll = true; render(); },
    cerrarModal: cerrarModal,
    modalBg: function (el, ev) { if (ev.target === el) cerrarModal(); },
    modalOk: function () { var fn = modalHandlers.ok; S.modal = null; modalHandlers.ok = null; if (fn) fn(); else render(); },
    recargar: function () { S.modal = null; render(); recargar().then(function () { toast('Datos actualizados'); }); },
    logout: function () { cerrarSesion(false); },
    nuevo: function (el) { S.form = nuevoForm(el.dataset.v, { volver: ruta() === 'inicio' ? '' : ruta() }); ir('cargar'); },
    cancelarForm: function () { S.form = null; },
    fcur: function (el) { S.form.cur = el.dataset.v; render(); },
    ftipo: function (el) { var f = S.form; f.tipo = el.dataset.v; f.cat = null; f.error = ''; if (f.tipo !== 'gasto') f.dividir = false; if (f.tipo === 'deuda' || f.tipo === 'ahorro') f.fijo = false; render(); },
    fset: function (el) { S.form[el.dataset.k] = el.dataset.v; S.form.error = ''; S.keepScroll = true; render(); },
    ftoggle: function (el) { S.form[el.dataset.k] = !S.form[el.dataset.k]; S.keepScroll = true; render(); },
    fcon: function (el) { var c = S.form.con; c[el.dataset.v] = !c[el.dataset.v]; S.keepScroll = true; render(); },
    addPersona: function () { var n = (S.form.nuevaPersona || '').trim(); if (!n) return; S.form.con[n] = true; S.form.nuevaPersona = ''; S.keepScroll = true; render(); },
    addPersonaDeuda: function () { var n = (S.form.nuevaPersona || '').trim(); if (!n) return; S.form.persona = n; S.form.nuevaPersona = ''; S.keepScroll = true; render(); },
    key: function (el) {
      var f = S.form, v = el.dataset.v, d = f.digits || '';
      if (v === 'del') d = d.slice(0, -1);
      else if (v === 'C') d = '';
      else if (v === ',') { if (d.indexOf(',') < 0) d = (d || '0') + ','; }
      else {
        if (d.indexOf(',') >= 0 && d.split(',')[1].length + v.length > 2) return;
        if (d.replace(',', '').length + v.length > 11) return;
        d = (d === '0' ? '' : d) + v;
        if (/^0+$/.test(d)) d = '0';
      }
      f.digits = d;
      var el2 = document.getElementById('montoDisplay');
      if (el2 && !f.dividir) el2.textContent = (f.cur === 'USD' ? 'US$ ' : '$ ') + formatoDigits(d);
      else { S.keepScroll = true; render(); }
    },
    guardarForm: guardarForm,
    eliminarForm: eliminarDesdeForm,
    editMov: function (el) { var f = formEditar(el.dataset.id, ruta()); if (!f) return toast('Ese movimiento ya no existe.', true); S.form = f; ir('cargar'); },
    editDeuda: function (el) { var d = byId('Deudas', el.dataset.id); if (!d) return; S.form = formDeuda(d, 'deudas'); ir('cargar'); },
    movFiltro: function (el) { S.ui.movFiltro = el.dataset.v; if (location.hash.indexOf('?') >= 0) { location.hash = '#/movimientos'; } else render(); },
    movMes: function (el) { S.ui.movMes = addMonths(S.ui.movMes || ym(today()), +el.dataset.v); render(); },
    borrarMov: function (el) { borrarMov(el.dataset.id); },
    verificar: function (el) {
      var m = byId('Movimientos', el.dataset.id); S.keepScroll = true;
      guardar([{ op: 'update', sheet: 'Movimientos', id: m.id, fields: { verificado: !m.verificado } }], !m.verificado ? m.persona + ' te pagó' : null);
    },
    anio: function (el) { S.ui.anio = el.dataset.v; render(); },
    selmes: function (el) { S.ui.selMes = el.dataset.v; S.keepScroll = true; render(); },
    fijosEdit: function () { S.ui.fijosEdit = !S.ui.fijosEdit; render(); },
    fijo: function (el) { S.keepScroll = true; toggleFijo(el.dataset.id); },
    borrarFijo: function (el) {
      var f = byId('Fijos', el.dataset.id);
      confirmar('¿Quitar «' + f.nombre + '» de tus fijos?', 'Los movimientos ya cargados se mantienen.', 'Quitar', true, function () { guardar([{ op: 'update', sheet: 'Fijos', id: f.id, fields: { activo: false } }], 'Fijo quitado'); });
    },
    sumarMeta: function (el) {
      var m = byId('Metas', el.dataset.id), v = +el.dataset.v; S.keepScroll = true;
      guardar([{ op: 'add', sheet: 'Movimientos', rows: [{ id: uid(), fecha: today(), tipo: 'ahorro', moneda: m.moneda, monto: v, categoria: m.nombre, meta_id: m.id, creado: new Date().toISOString() }] }], 'Sumaste ' + fmt(v, m.moneda) + ' a ' + m.nombre);
    },
    otroMeta: function (el) { var m = byId('Metas', el.dataset.id); S.form = nuevoForm('ahorro', { cat: 'meta:' + m.id, cur: m.moneda, volver: 'metas' }); ir('cargar'); },
    borrarMeta: function (el) {
      var m = byId('Metas', el.dataset.id);
      confirmar('¿Archivar «' + m.nombre + '»?', 'Lo ahorrado sigue contando en tus totales.', 'Archivar', true, function () { guardar([{ op: 'update', sheet: 'Metas', id: m.id, fields: { activa: false } }], 'Meta archivada'); });
    },
    saldar: function (el) {
      var d = byId('Deudas', el.dataset.id), debo = d.sentido === 'me_prestaron';
      confirmar(debo ? '¿Le devolviste ' + fmt(deudaResta(d), d.moneda) + ' a ' + d.persona + '?' : '¿' + d.persona + ' te pagó ' + fmt(deudaResta(d), d.moneda) + '?', 'La deuda pasa a saldadas y se registra el movimiento.', 'Sí, saldar', false, function () { pagoDeuda(d, deudaResta(d)); });
    },
    parcial: function (el) { S.modal = { kind: 'parcial', id: el.dataset.id }; S.keepScroll = true; render(); }
  };

  var FORMS = {
    login: doLogin,
    nuevoFijo: function (f) {
      var monto = num(f.monto.value); if (!(monto > 0)) return toast('Poné un monto válido', true);
      S.modal = null;
      var sem = f.frecuencia.value === 'semanal';
      guardar([{ op: 'add', sheet: 'Fijos', rows: [{ id: uid(), nombre: f.nombre.value.trim(), tipo: f.tipo.value, moneda: f.moneda.value, monto: round2(monto), dia: sem ? +f.diaSem.value : +f.diaMes.value, frecuencia: sem ? 'semanal' : 'mensual', categoria: f.nombre.value.trim(), activo: true, creado: new Date().toISOString() }] }], 'Fijo agregado');
    },
    nuevaMeta: function (f) {
      var obj = num(f.objetivo.value); if (!(obj > 0)) return toast('Poné un objetivo válido', true);
      S.modal = null;
      guardar([{ op: 'add', sheet: 'Metas', rows: [{ id: uid(), nombre: f.nombre.value.trim(), moneda: f.moneda.value, objetivo: round2(obj), activa: true, creado: new Date().toISOString() }] }], 'Meta creada');
    },
    parcial: function (f) {
      var d = byId('Deudas', S.modal.id), v = num(f.monto.value);
      if (!(v > 0)) return toast('Poné un monto válido', true);
      S.modal = null; pagoDeuda(d, v);
    },
    password: function (f) {
      var btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Cambiando…';
      api({ action: 'password', token: S.token, old: f.old.value, nueva: f.nueva.value }).then(function (j) {
        S.token = j.token; lsSet(LS.token, j.token); S.modal = null; render(); toast('Contraseña cambiada');
      }).catch(function (e) { S.modal = { kind: 'password', error: e.message }; render(); });
    }
  };

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var fn = A[el.dataset.act];
    if (!fn) return;
    if (el.tagName === 'BUTTON') ev.preventDefault();
    fn(el, ev);
  });
  document.addEventListener('submit', function (ev) {
    var f = ev.target.closest('[data-form]'); if (!f) return;
    ev.preventDefault();
    if (FORMS[f.dataset.form]) FORMS[f.dataset.form](f);
  });
  document.addEventListener('input', function (ev) {
    var k = ev.target.dataset && ev.target.dataset.model;
    if (k && S.form) S.form[k] = ev.target.value;
  });
  document.addEventListener('change', function (ev) {
    if (!ev.target.hasAttribute || !ev.target.hasAttribute('data-frec')) return;
    var v = ev.target.value, form = ev.target.form;
    Array.prototype.forEach.call(form.querySelectorAll('[data-dia]'), function (el) { el.hidden = el.getAttribute('data-dia') !== v; });
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && S.modal) cerrarModal(); });
  window.addEventListener('hashchange', function () {
    if (ruta() !== 'movimientos') S.ui.movFiltro = null;
    if (ruta() !== 'cargar') S.form = null;
    if (ruta() === 'cargar' && !S.form) S.form = nuevoForm('gasto');
    S.modal = null; render(); window.scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && S.token && Date.now() - S.loadedAt > 60000 && S.syncing === 0) recargar(true);
  });

  /* ---------- Inicio de la app ---------- */
  render();
  if (S.token) recargar(true);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});

  window.__fz = { S: S, render: render }; // para pruebas
})();
