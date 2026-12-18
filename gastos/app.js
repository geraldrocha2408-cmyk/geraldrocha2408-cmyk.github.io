// Gastos Familia — lógica de la app.

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

const state = {
  datos: LS.get('cache', { personas: [], tarjetas: [], movs: [] }),
  tipo: 'gasto', moneda: 'NIO', abonoBanco: '', modo: 'general', tarjeta: LS.get('ultTarjeta', ''), personas: [], split: 'iguales',
  detalle: null
};

// ---------- utilidades de UI ----------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

function segmento(sel, onChange) {
  $$(sel + ' button').forEach(b => b.addEventListener('click', () => {
    $$(sel + ' button').forEach(x => x.classList.toggle('on', x === b));
    onChange(b.dataset.v);
  }));
}

function numero(s) {
  s = String(s || '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  // acepta 1,234.50 o 1234,50
  if (s.indexOf(',') >= 0 && s.indexOf('.') < 0 && /,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  s = s.replace(/,/g, '');
  return Number(s);
}

function claseBanco(b) { b = String(b || '').toLowerCase(); return b.includes('bac') ? 'bac' : b.includes('banpro') ? 'banpro' : ''; }

function guardarCache() { LS.set('cache', state.datos); }


function actualizarModo() {
  $('#modo').textContent = esDemo() ? 'Demo' : (navigator.onLine ? 'En línea' : 'Sin conexión');
  const pend = LS.get('pend', []);
  $('#pend').textContent = pend.length + ' sin enviar';
  $('#pend').classList.toggle('hidden', !pend.length);
}

// ---------- carga y sincronización ----------
async function cargar(silencioso) {
  try {
    const d = await api('init');
    state.datos = { personas: d.personas || [], tarjetas: d.tarjetas || [], movs: d.movs || [], alias: d.alias || {} };
    guardarCache();
    pintarTodo();
    if (!silencioso) toast('Datos actualizados');
  } catch (e) {
    if (e.servidor) { toast(e.message); if (/clave/i.test(e.message)) irA('ajustes'); }
    else if (!silencioso) toast('Sin conexión: mostrando lo último guardado');
  }
  actualizarModo();
}

async function enviarPendientes() {
  let pend = LS.get('pend', []);
  if (!pend.length || esDemo()) return;
  for (const items of pend.slice()) {
    try {
      await api('add', { items: items });
      pend = LS.get('pend', []).filter(p => p[0].id !== items[0].id);
      LS.set('pend', pend);
    } catch (e) { break; }
  }
  actualizarModo();
  if (!LS.get('pend', []).length) cargar(true);
}

// ---------- navegación ----------
const TITULOS = { registrar: 'Registrar', movs: 'Movimientos', resumen: 'Resumen', analisis: 'Análisis', ajustes: 'Ajustes' };
function irA(v) {
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'v-' + v));
  $$('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#titulo').textContent = TITULOS[v];
  if (v === 'movs') pintarMovs();
  if (v === 'resumen') pintarResumen();
  if (v === 'analisis') pintarAnalisis();
  if (v === 'ajustes') pintarAjustes();
  window.scrollTo(0, 0);
}

// ---------- registrar ----------
function pintarChips() {
  const tar = state.datos.tarjetas;
  if (state.tarjeta && !tar.some(t => t.nombre === state.tarjeta)) state.tarjeta = '';
  $('#chipsTarjeta').innerHTML = tar.map(t =>
    `<button class="chip ${claseBanco(t.banco)} ${t.nombre === state.tarjeta ? 'on' : ''}" data-t="${esc(t.nombre)}">${esc(t.nombre)}${t.banco ? `<small>${esc(t.banco)}</small>` : ''}</button>`).join('');
  $$('#chipsTarjeta .chip').forEach(b => b.onclick = () => {
    state.tarjeta = state.tarjeta === b.dataset.t ? '' : b.dataset.t;
    pintarChips();
  });

  state.personas = state.personas.filter(n => state.datos.personas.some(p => p.nombre === n));
  $('#chipsPersona').innerHTML = state.datos.personas.map(p =>
    `<button class="chip ${state.personas.includes(p.nombre) ? 'on' : ''}" data-p="${esc(p.nombre)}">${esc(p.nombre)}${p.yo ? '<small>propio</small>' : ''}</button>`).join('')
    + `<button class="chip nueva" id="chipNueva">+ Nueva persona</button>`;
  $('#chipNueva').onclick = nuevaPersonaRapida;
  $$('#chipsPersona .chip[data-p]').forEach(b => b.onclick = () => {
    const n = b.dataset.p;
    if (state.tipo === 'abono') state.personas = [n];
    else state.personas = state.personas.includes(n) ? state.personas.filter(x => x !== n) : state.personas.concat(n);
    pintarChips();
  });
  pintarSplit();
}

async function nuevaPersonaRapida() {
  const n = (prompt('Nombre de la persona nueva (ej. Tío Juan):') || '').trim();
  if (!n) return;
  try {
    const r = await api('addPersona', { nombre: n });
    state.datos.personas = r.personas; guardarCache();
    if (state.tipo === 'abono') state.personas = [n]; else state.personas = state.personas.concat(n);
    pintarChips(); toast(n + ' agregado ✓');
  } catch (e) { toast(e.servidor || esDemo() ? e.message : 'Sin conexión: no se pudo agregar'); }
}

function pintarSplit() {
  const multi = state.tipo === 'gasto' && state.personas.length > 1;
  $('#bloqueSplit').classList.toggle('hidden', !multi);
  if (!multi) return;
  const total = numero($('#fMonto').value);
  const n = state.personas.length;
  const prev = {};
  $$('#splitLineas input').forEach(i => prev[i.dataset.p] = i.value);
  $('#splitLineas').innerHTML = state.personas.map((p, i) => {
    let val = '';
    if (state.split === 'iguales') val = isNaN(total) ? '' : partesIguales(total, n)[i].toFixed(2);
    else val = prev[p] || '';
    return `<div class="split-line"><span>${esc(p)}</span><input type="text" inputmode="decimal" data-p="${esc(p)}" value="${val}" ${state.split === 'iguales' ? 'readonly' : ''} placeholder="0.00"></div>`;
  }).join('');
  $$('#splitLineas input').forEach(i => i.oninput = revisarSplit);
  revisarSplit();
}

function partesIguales(total, n) {
  const cent = Math.round(total * 100);
  const base = Math.floor(cent / n), resto = cent - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < resto ? 1 : 0)) / 100);
}

function revisarSplit() {
  const h = $('#splitHint');
  if (state.split === 'iguales') { h.textContent = 'Total ÷ ' + state.personas.length; h.classList.remove('err'); return true; }
  const total = numero($('#fMonto').value);
  const suma = $$('#splitLineas input').reduce((a, i) => a + (numero(i.value) || 0), 0);
  const dif = Math.round(((total || 0) - suma) * 100) / 100;
  if (Math.abs(dif) < 0.005) { h.textContent = 'Cuadra con el total ✓'; h.classList.remove('err'); return true; }
  h.textContent = (dif > 0 ? 'Faltan ' : 'Te pasaste por ') + money(Math.abs(dif), state.moneda);
  h.classList.add('err');
  return false;
}

function aplicarTipo() {
  const abono = state.tipo === 'abono';
  $('#bloqueGasto').classList.toggle('hidden', abono);
  $('#bloqueAbono').classList.toggle('hidden', !abono);
  $('#lblPara').innerHTML = abono ? '¿Quién te pagó?' : '¿A quién le corresponde? <span class="hint">(toca varios si es compartido)</span>';
  if (abono && state.personas.length > 1) state.personas = [state.personas[0]];
  $('#btnGuardar').textContent = abono ? 'Guardar abono' : 'Guardar gasto';
  pintarChips();
}

async function guardar() {
  const total = numero($('#fMonto').value);
  if (!(total > 0)) return toast('Escribe el monto');
  if (!state.personas.length) return toast(state.tipo === 'abono' ? '¿Quién te pagó?' : '¿A quién le corresponde?');
  if (state.tipo === 'gasto' && !state.tarjeta) return toast('Elige la tarjeta');
  const fecha = $('#fFecha').value || hoyISO();
  const yo = cfg().yo;
  const desc = descGuardar($('#fDesc').value);
  const com = $('#fCom').value.trim();
  let items;

  if (state.tipo === 'abono') {
    if (!state.foto && !confirm('No le tomaste foto al comprobante. ¿Guardar el abono sin foto?')) return;
    items = [{ id: uid(), fecha, tipo: 'abono', descripcion: 'Abono', monto: total, moneda: state.moneda, tarjeta: state.abonoBanco,
      persona: state.personas[0], grupo: '', comentario: com, registradoPor: yo }];
    if (state.foto) items[0].foto = state.foto;
  } else {
    let montos;
    if (state.personas.length === 1) montos = [total];
    else if (state.split === 'iguales') montos = partesIguales(total, state.personas.length);
    else {
      if (!revisarSplit()) return toast('Los montos no cuadran con el total');
      montos = $$('#splitLineas input').map(i => numero(i.value) || 0);
    }
    const grupo = state.personas.length > 1 ? uid() : '';
    const nota = grupo ? `Total ${money(total, state.moneda)} entre ${state.personas.length}` : '';
    items = state.personas.map((p, i) => ({
      id: uid() + i, fecha, tipo: 'gasto', descripcion: desc, monto: montos[i], moneda: state.moneda,
      tarjeta: state.tarjeta, persona: p, grupo, comentario: [com, nota].filter(Boolean).join(' · '), registradoPor: yo
    }));
  }

  // Queda fijado a qué estado de cuenta pertenece, con el día de corte de su tarjeta.
  const mapaB = bancosMapa(), diasB = diasCorte();
  items.forEach(i => { const c = corteDe(i, mapaB, diasB); if (c) i.corte = c; });

  // Lo mostramos de inmediato y lo enviamos.
  state.datos.movs = state.datos.movs.concat(items.map(i => {
    const m = Object.assign({ creado: new Date().toISOString(), _pend: true }, i);
    if (m.foto) { delete m.foto; m._foto = true; } // la foto no se guarda en el celular, solo se envía
    return m;
  }));
  guardarCache();
  LS.set('ultTarjeta', state.tarjeta);
  limpiarForm();
  pintarUltimos();

  const btn = $('#btnGuardar'); btn.disabled = true;
  try {
    const r = await api('add', { items });
    items.forEach(i => {
      const m = state.datos.movs.find(x => x.id === i.id); if (!m) return;
      delete m._pend; delete m._foto;
      if (r && r.comprobantes && r.comprobantes[i.id]) m.comprobante = r.comprobantes[i.id];
    });
    guardarCache();
    toast(state.tipo === 'abono' ? 'Abono guardado ✓' : 'Gasto guardado ✓');
  } catch (e) {
    if (e.servidor) {
      state.datos.movs = state.datos.movs.filter(m => !items.some(i => i.id === m.id));
      guardarCache();
      toast('No se guardó: ' + e.message);
    } else {
      LS.set('pend', LS.get('pend', []).concat([items]));
      toast('Sin conexión: se enviará después');
    }
  }
  btn.disabled = false;
  pintarUltimos();
  actualizarModo();
}

// ---------- foto del comprobante ----------
async function comprimirFoto(file) {
  let img;
  try { img = await createImageBitmap(file); }
  catch (e) { img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = URL.createObjectURL(file); }); }
  const max = 1400, k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}
async function tomarFoto(input) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  try {
    const url = await comprimirFoto(f);
    state.foto = url.split(',')[1];
    $('#fotoImg').src = url; $('#fotoPrev').classList.remove('hidden'); $('#fotoBtns').classList.add('hidden');
  } catch (e) { toast('No se pudo leer la foto'); }
}
function quitarFoto() {
  state.foto = ''; $('#fotoImg').removeAttribute('src');
  $('#fotoPrev').classList.add('hidden'); $('#fotoBtns').classList.remove('hidden');
}

// Si lo escrito es una forma conocida de un lugar (PEYA → PedidosYa), se guarda con el nombre bueno.
function descGuardar(t) {
  t = String(t || '').trim(); if (!t) return '';
  const k = claveLugar(t), c = lugarCanon(t);
  const conocido = ALIAS_BASE[k] || (state.datos.alias || {})[k] || state.datos.movs.some(m => m.tipo === 'gasto' && claveLugar(m.descripcion) === k);
  return conocido && c !== 'Sin descripción' ? c : t;
}
function avisoDesc() {
  const t = $('#fDesc').value.trim(), g = descGuardar(t);
  $('#descCanon').classList.toggle('hidden', !t || g === t);
  $('#descCanon').innerHTML = '✓ Se guardará como <b>' + esc(g) + '</b>';
}

function limpiarForm() {
  $('#fMonto').value = ''; $('#fDesc').value = ''; $('#fCom').value = ''; $('#descCanon').classList.add('hidden');
  quitarFoto();
  $('#fFecha').value = hoyISO();
  state.personas = [];
  pintarChips();
}

function filaMov(m, conPersona, conFecha, conBorrar) {
  const s = [];
  if (conPersona) s.push(esc(m.persona));
  if (m.tarjeta) s.push(m.tipo === 'abono' ? 'corte ' + esc(m.tarjeta) : esc(m.tarjeta));
  if (m.comentario) s.push(esc(m.comentario));
  if (m.comprobante) s.push(`<a class="comp" href="${esc(m.comprobante)}" target="_blank" rel="noopener">📎 Ver comprobante</a>`);
  else if (m._foto) s.push('📎 subiendo foto…');
  if (m.registradoPor) s.push('por ' + esc(m.registradoPor));
  const t = (conFecha ? fechaCorta(m.fecha) + ' · ' : '') + (m.tipo === 'abono' ? 'Abono' : (m.descripcion || 'Gasto'));
  return `<li data-id="${esc(m.id)}">
    <div class="main"><div class="t">${esc(t)}${m.grupo ? '<span class="badge">compartido</span>' : ''}${m._pend ? '<span class="badge">enviando…</span>' : ''}</div>
    <div class="s">${s.join(' · ')}</div></div>
    <div class="amt ${m.tipo === 'abono' ? 'abono' : ''}">${m.tipo === 'abono' ? '−' : ''}${money(m.monto, m.moneda)}</div>
    ${conBorrar && puedeBorrar() ? `<button class="borrar" data-borrar="${esc(m.id)}" aria-label="Borrar"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button>` : ''}</li>`;
}

function pintarUltimos() {
  const ult = state.datos.movs.slice().sort((a, b) => String(b.creado || '').localeCompare(String(a.creado || ''))).slice(0, 6);
  $('#ultimos').innerHTML = ult.length ? ult.map(m => filaMov(m, true, true, true)).join('') : '<li class="empty" style="display:block">Todavía no hay movimientos.</li>';
  $$('#ultimos [data-borrar]').forEach(b => b.onclick = () => borrarMov(b.dataset.borrar));
  // Sugerencias: los lugares ya conocidos, escritos bien, los más usados primero.
  const usos = {};
  state.datos.movs.forEach(m => { if (m.tipo === 'gasto' && m.descripcion) { const n = lugarCanon(m.descripcion); usos[n] = (usos[n] || 0) + 1; } });
  $('#sugDesc').innerHTML = Object.keys(usos).sort((a, b) => usos[b] - usos[a]).slice(0, 120).map(d => `<option value="${esc(d)}">`).join('');
}

// ---------- movimientos ----------
function pintarMovs() {
  const selP = $('#mPersona'), selT = $('#mTarjeta'), selQ = $('#mQuien');
  const vp = selP.value, vt = selT.value, vq = selQ.value;
  const nombresQ = [...new Set(['Gerald', 'Betzayra'].concat(state.datos.movs.map(m => m.registradoPor).filter(Boolean)))];
  selQ.innerHTML = '<option value="">Registrado por cualquiera</option>' + nombresQ.map(n => `<option value="${esc(n)}">Registrado por ${esc(n)}</option>`).join('');
  selQ.value = vq;
  selP.innerHTML = '<option value="">Todas las personas</option>' + state.datos.personas.map(p => `<option>${esc(p.nombre)}</option>`).join('');
  selT.innerHTML = '<option value="">Todas las tarjetas</option><option value="__abono">Solo abonos</option>' + state.datos.tarjetas.map(t => `<option>${esc(t.nombre)}</option>`).join('');
  selP.value = vp; selT.value = vt;
  const q = $('#mBuscar').value.trim().toLowerCase();
  let movs = state.datos.movs.filter(m =>
    (!vp || m.persona === vp) && (!vq || m.registradoPor === vq) &&
    (!vt || (vt === '__abono' ? m.tipo === 'abono' : m.tarjeta === vt)) &&
    (!q || [m.descripcion, m.comentario, m.persona, m.tarjeta].join(' ').toLowerCase().includes(q)));
  movs.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || String(b.creado || '').localeCompare(String(a.creado || '')));
  movs = movs.slice(0, 300);
  if (!movs.length) { $('#movsLista').innerHTML = '<div class="card empty">No hay movimientos.</div>'; return; }
  let html = '', dia = null;
  movs.forEach(m => {
    if (m.fecha !== dia) {
      if (dia !== null) html += '</ul></div>';
      dia = m.fecha;
      html += `<div class="daybar">${fechaLarga(dia)}</div><div class="card" style="padding:4px 14px"><ul class="list">`;
    }
    html += filaMov(m, true, false, true);
  });
  html += '</ul></div>';
  html += '<div class="hint" style="text-align:center">' + (puedeBorrar() ? 'Toca 🗑 para borrar un movimiento.' : 'Solo Gerald puede borrar movimientos.') + '</div>';
  $('#movsLista').innerHTML = html;
  $$('#movsLista [data-borrar]').forEach(b => b.onclick = () => borrarMov(b.dataset.borrar));
}

function puedeBorrar() { return esDemo() || !!cfg().admin; }
async function borrarMov(id) {
  const m = state.datos.movs.find(x => x.id === id);
  if (!m) return;
  const partes = m.grupo ? state.datos.movs.filter(x => x.grupo === m.grupo) : [m];
  const txt = (m.tipo === 'abono' ? 'Abono de ' + m.persona : (m.descripcion || 'Gasto')) + ' – ' + money(m.monto, m.moneda);
  const msg = partes.length > 1
    ? `¿Borrar "${m.descripcion}"? Es compartido: se borran las ${partes.length} partes (${partes.map(p => p.persona).join(', ')}).`
    : `¿Borrar "${txt}"?`;
  if (!confirm(msg)) return;
  try {
    await api('delete', Object.assign({ admin: cfg().admin || '' }, m.grupo ? { grupo: m.grupo } : { id: m.id }));
    state.datos.movs = state.datos.movs.filter(x => m.grupo ? x.grupo !== m.grupo : x.id !== m.id);
    LS.set('pend', LS.get('pend', []).filter(p => !p.some(i => partes.some(x => x.id === i.id))));
    guardarCache(); pintarMovs(); pintarUltimos(); actualizarModo();
    if ($('#v-resumen').classList.contains('active')) pintarResumen();
    toast('Borrado ✓');
  } catch (e) { toast(e.servidor ? e.message : 'Sin conexión: no se pudo borrar'); }
}

// ---------- resumen ----------
function bancosMapa() { const b = {}; state.datos.tarjetas.forEach(t => b[t.nombre] = t.banco); return b; }
function movsModo() {
  if (state.modo === 'general') return state.datos.movs;
  const mapa = bancosMapa();
  const dias = diasCorte();
  return state.datos.movs.filter(m => bancoDe(m, mapa) === state.modo).map(m => Object.assign({ _c: corteDe(m, mapa, dias) }, m));
}
// Días de corte: por tarjeta ("t:Walmart": 10) y por banco (el más tardío de sus tarjetas, para abonos y rangos).
const CORTE_INICIAL = { Amex: 3, 'La Colonia': 3, Walmart: 10, Gold: 13, Uno: 13 };
function corteTarjeta(nombre, banco) {
  const g = LS.get('cortesTarjeta', {});
  return Number(g[nombre] || CORTE_INICIAL[nombre] || (banco === 'BAC' ? 3 : 13));
}
function diasCorte() {
  const d = { BAC: diaCorte('BAC'), Banpro: diaCorte('Banpro') };
  state.datos.tarjetas.forEach(t => { if (t.banco) d['t:' + t.nombre] = corteTarjeta(t.nombre, t.banco); });
  return d;
}
// Si las fechas elegidas son exactamente un estado de cuenta, se filtra por estado (no por fechas).
function corteActivo() {
  if (state.modo === 'general') return null;
  const d = $('#rDesde').value, h = $('#rHasta').value;
  for (let off = 1; off >= -24; off--) { const r = rangoCorte(state.modo, off); if (r[0] === d && r[1] === h) return state.modo + ' ' + r[1].slice(0, 7); }
  return null;
}
function ecDe(lista, desde, hasta) { const k = corteActivo(); return k ? estadoCuenta(lista, k, k, '_c') : estadoCuenta(lista, desde, hasta); }
function enPeriodo(m, desde, hasta) { const k = corteActivo(); return k ? m._c === k : (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta); }
function etiquetaModo() { const k = corteActivo(); return k ? etqPago(k) : state.modo === 'BAC' ? 'Tarjetas BAC' : state.modo === 'Banpro' ? 'Tarjetas Banpro' : ''; }
// Día de corte de cada banco (las compras hasta ese día entran al estado que se paga el 15 / el 30).
function diaCorte(banco) {
  const ds = state.datos.tarjetas.filter(t => t.banco === banco).map(t => corteTarjeta(t.nombre, banco));
  return ds.length ? Math.max(...ds) : (banco === 'BAC' ? 3 : 13);
}
function textoCortes(banco) {
  const g = {};
  state.datos.tarjetas.filter(t => t.banco === banco).forEach(t => { const d = corteTarjeta(t.nombre, banco); (g[d] = g[d] || []).push(t.nombre); });
  return Object.keys(g).sort((a, b) => a - b).map(d => g[d].join(' y ') + (g[d].length > 1 ? ' cortan el ' : ' corta el ') + d).join('; ');
}
function diaPago(banco, y, m) { const ult = new Date(y, m + 1, 0).getDate(); return Math.min(banco === 'BAC' ? 15 : 30, ult); }
const MES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// off = 0: estado en curso; -1: el último cerrado; -2: el anterior…
function rangoCorte(banco, off) {
  const h = new Date(), c = diaCorte(banco);
  const m = (h.getDate() <= c ? h.getMonth() : h.getMonth() + 1) + off; // mes en que se paga
  return [isoDe(new Date(h.getFullYear(), m - 1, c + 1)), isoDe(new Date(h.getFullYear(), m, c))];
}
function etqCorte(off) {
  const f = new Date(rangoCorte(state.modo, off)[1] + 'T12:00');
  return 'Pago ' + diaPago(state.modo, f.getFullYear(), f.getMonth()) + ' ' + MES3[f.getMonth()];
}
function pintarPresets() {
  const p = state.modo === 'general'
    ? [['mes', 'Este mes'], ['mesAnt', 'Mes pasado'], ['30', 'Últimos 30 días'], ['todo', 'Todo']]
    : [['c-1', etqCorte(-1) + ' (cerrado)'], ['c0', etqCorte(0) + ' (en curso)'], ['c-2', etqCorte(-2)], ['c-3', etqCorte(-3)], ['todo', 'Todo']];
  $('#presets').innerHTML = p.map(x => `<button class="chip" data-p="${x[0]}">${x[1]}</button>`).join('');
  $$('#presets .chip').forEach(c => c.onclick = () => {
    const r = rango(c.dataset.p); $('#rDesde').value = r[0]; $('#rHasta').value = r[1];
    $$('#presets .chip').forEach(x => x.classList.toggle('on', x === c)); pintarResumen();
  });
  const c = diaCorte(state.modo);
  $('#notaCorte').innerHTML = state.modo === 'BAC' ? `Solo tarjetas <b>BAC</b> (Amex, La Colonia) y abonos para BAC. ${textoCortes('BAC')}. Se paga el 15.`
    : state.modo === 'Banpro' ? `Solo tarjetas <b>Banpro</b> (Uno, Gold, Walmart) y abonos para Banpro. ${textoCortes('Banpro')}. Se paga el 30.`
    : 'Todos los gastos y abonos, de todas las tarjetas.';
}
function pintarCortes() {
  const ts = state.datos.tarjetas.filter(t => t.banco === 'BAC' || t.banco === 'Banpro');
  $('#aCortes').innerHTML = ts.map(t => `<div><label class="lbl">${esc(t.nombre)} <span class="hint">${esc(t.banco)}</span></label>
    <input type="number" min="1" max="28" inputmode="numeric" data-t="${esc(t.nombre)}" value="${corteTarjeta(t.nombre, t.banco)}"></div>`).join('');
  $$('#aCortes input').forEach(i => i.onchange = () => {
    const v = Math.round(Number(i.value)); if (!(v >= 1 && v <= 28)) return toast('Pon un día del 1 al 28');
    const g = LS.get('cortesTarjeta', {}); g[i.dataset.t] = v; LS.set('cortesTarjeta', g);
    toast('Corte de ' + i.dataset.t + ' guardado: día ' + v); if (state.modo !== 'general') pintarPresets();
  });
}

function rango(p) {
  if (/^c-?\d+$/.test(p)) return rangoCorte(state.modo, Number(p.slice(1)));
  const h = new Date();
  if (p === 'mes') return [isoDe(new Date(h.getFullYear(), h.getMonth(), 1)), isoDe(new Date(h.getFullYear(), h.getMonth() + 1, 0))];
  if (p === 'mesAnt') return [isoDe(new Date(h.getFullYear(), h.getMonth() - 1, 1)), isoDe(new Date(h.getFullYear(), h.getMonth(), 0))];
  if (p === '30') { const d = new Date(h); d.setDate(d.getDate() - 30); return [isoDe(d), isoDe(h)]; }
  return ['', ''];
}

function pintarResumen() {
  if (!$('#rDesde').value && !$('#rHasta').value && !pintarResumen._init) {
    pintarPresets();
    const r = rango('mes'); $('#rDesde').value = r[0]; $('#rHasta').value = r[1]; pintarResumen._init = true;
  }
  $$('#modoSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === state.modo));
  const desde = $('#rDesde').value, hasta = $('#rHasta').value;
  $$('#presets .chip').forEach(c => { const r = rango(c.dataset.p); c.classList.toggle('on', r[0] === desde && r[1] === hasta); });
  if (state.detalle) return pintarDetalle();
  $('#resLista').classList.remove('hidden'); $('#resDetalle').classList.add('hidden');

  const base = movsModo();
  const filas = state.datos.personas.filter(p => !p.yo).map(p => {
    const ec = ecDe(base.filter(m => m.persona === p.nombre), desde, hasta);
    return { p, ec };
  }).filter(x => x.ec.periodo.length || x.ec.final.NIO || x.ec.final.USD)
    .sort((a, b) => (b.ec.final.NIO + b.ec.final.USD * 37) - (a.ec.final.NIO + a.ec.final.USD * 37));

  $('#resPersonas').innerHTML = filas.length ? filas.map(x => `
    <div class="person" data-p="${esc(x.p.nombre)}"><div class="ini">${esc(x.p.nombre.replace(/^(Doña|Don)\s+/i, '').charAt(0).toUpperCase())}</div><div class="n">${esc(x.p.nombre)}</div>
    <div class="v">${textoMontos(x.ec.final)}<small>periodo: ${textoMontos(x.ec.gastos)}${(x.ec.abonos.NIO || x.ec.abonos.USD) ? ' · abonó ' + textoMontos(x.ec.abonos) : ''}</small></div><div>›</div></div>`).join('')
    : '<div class="empty">Nadie te debe nada en este periodo.</div>';
  $$('#resPersonas .person').forEach(d => d.onclick = () => { state.detalle = d.dataset.p; state.detPer = ''; pintarDetalle(); window.scrollTo(0, 0); });
  $('#btnXlsTodos').onclick = () => conEspera($('#btnXlsTodos'), () => excelTodos(filas.map(x => ({ nombre: x.p.nombre, ec: x.ec })), desde, hasta, etiquetaModo()), 'Excel descargado ✓');
  $('#btnMailTodos').onclick = () => enviarCorreo($('#btnMailTodos'), '', desde, hasta);

  const enRango = base.filter(m => m.tipo === 'gasto' && enPeriodo(m, desde, hasta));
  const porT = {};
  enRango.forEach(m => { const k = m.tarjeta || 'Sin tarjeta'; (porT[k] = porT[k] || []).push(m); });
  const bancos = {}; state.datos.tarjetas.forEach(t => bancos[t.nombre] = t.banco);
  $('#resTarjetas').innerHTML = Object.keys(porT).length ? Object.keys(porT).sort().map(k =>
    `<div class="kv"><span>${esc(k)}${bancos[k] ? ` <span class="badge ${claseBanco(bancos[k])}">${esc(bancos[k])}</span>` : ''}</span><b>${textoMontos(saldo(porT[k]))}</b></div>`).join('')
    + `<div class="kv total"><span>Total</span><span>${textoMontos(saldo(enRango))}</span></div>`
    : '<div class="empty">Sin gastos en este periodo.</div>';

  const propios = state.datos.personas.filter(p => p.yo);
  const mios = enRango.filter(m => propios.some(p => p.nombre === m.persona));
  $('#resYo').closest('.card').querySelector('h2').textContent = 'Gastos propios del hogar en el periodo';
  $('#resYo').innerHTML = propios.map(p => {
    const ms = mios.filter(m => m.persona === p.nombre);
    return `<div class="kv"><span>${esc(p.nombre)} <span class="hint">(${ms.length})</span></span><b>${textoMontos(saldo(ms))}</b></div>`;
  }).join('') + `<div class="kv total"><span>Total propio</span><span>${textoMontos(saldo(mios))}</span></div>`;

  const todosRango = base.filter(m => enPeriodo(m, desde, hasta));
  const quienes = {};
  todosRango.forEach(m => { const k = m.registradoPor || 'Sin nombre'; (quienes[k] = quienes[k] || []).push(m); });
  $('#resQuien').innerHTML = Object.keys(quienes).length ? Object.keys(quienes).sort().map(k => {
    const g = quienes[k].filter(m => m.tipo === 'gasto'), a = quienes[k].filter(m => m.tipo === 'abono');
    return `<div class="person" data-q="${esc(k)}"><div class="ini">${esc(k.charAt(0).toUpperCase())}</div><div class="n">${esc(k)}<div class="hint" style="margin:0">${g.length} gastos${a.length ? ' · ' + a.length + ' abonos' : ''}</div></div>
      <div class="v" style="color:var(--brand)">${textoMontos(saldo(g))}</div><div>›</div></div>`;
  }).join('') : '<div class="empty">Sin registros en este periodo.</div>';
  $$('#resQuien .person').forEach(d => d.onclick = () => { irA('movs'); $('#mQuien').value = d.dataset.q; pintarMovs(); });
}

// Movimientos desde la última vez que la persona quedó en cero (lo que forma su deuda actual).
function pendienteDe(lista) {
  const ord = lista.slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || String(a.creado || '').localeCompare(String(b.creado || '')));
  let n = 0, u = 0, ini = 0;
  ord.forEach((m, i) => {
    const s = (m.tipo === 'abono' ? -1 : 1) * (Number(m.monto) || 0);
    if (m.moneda === 'USD') u += s; else n += s;
    if (Math.abs(n) < 0.01 && Math.abs(u) < 0.01) ini = i + 1;
  });
  const periodo = ord.slice(ini);
  return { anterior: { NIO: 0, USD: 0 }, periodo, gastos: sumar(periodo, 'gasto'), abonos: sumar(periodo, 'abono'), final: saldo(ord) };
}

function linkPublico(p, desde, hasta, corteK) {
  const base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  let u = base + 'resumen.html?t=' + encodeURIComponent(p.token);
  if (desde) u += '&d=' + desde;
  if (hasta) u += '&h=' + hasta;
  if (state.modo !== 'general') u += '&b=' + state.modo;
  const k = corteK === undefined ? corteActivo() : corteK; if (k) u += '&c=' + encodeURIComponent(k) + '&cd=' + diaCorte(state.modo);
  if (!window.APP_CONFIG.url && cfg().url) u += '&u=' + encodeURIComponent(cfg().url);
  return u;
}

function pintarDetalle() {
  const p = state.datos.personas.find(x => x.nombre === state.detalle);
  if (!p) { state.detalle = null; return pintarResumen(); }
  $('#resLista').classList.add('hidden'); $('#resDetalle').classList.remove('hidden');
  const lista = movsModo().filter(m => m.persona === p.nombre);
  const kRes = corteActivo();
  // Sin repetir las opciones de arriba: el corte elegido arriba (si hay), todo lo que debe y todo el historial.
  const ops = [];
  if (kRes) ops.push(['res', 'Solo ' + etqPago(kRes).replace(/^\w+ · /, '').replace(/ \d{4}$/, '')]);
  ops.push(['pend', 'Todo lo que debe'], ['todo', 'Todo el historial']);
  if (!state.detPer || !ops.some(o => o[0] === state.detPer)) state.detPer = kRes ? 'res' : 'pend';
  $('#detPer').innerHTML = ops.map(o => `<button class="chip ${o[0] === state.detPer ? 'on' : ''}" data-p="${o[0]}">${o[1]}</button>`).join('');
  $$('#detPer .chip').forEach(c => c.onclick = () => { state.detPer = c.dataset.p; pintarDetalle(); });
  let desde = '', hasta = '', ec, corteK = '';
  if (state.detPer === 'pend') { ec = pendienteDe(lista); desde = ec.periodo.length ? ec.periodo[0].fecha : ''; }
  else if (state.detPer === 'res') { corteK = kRes; desde = $('#rDesde').value; hasta = $('#rHasta').value; ec = estadoCuenta(lista, kRes, kRes, '_c'); }
  else ec = estadoCuenta(lista, '', '');
  const etq = corteK ? etqPago(corteK) : state.modo === 'general' ? '' : 'Tarjetas ' + state.modo;
  $('#detNombre').textContent = p.nombre + (etq ? ' · ' + etq : '');
  $('#detPerNota').textContent = state.detPer === 'pend'
    ? (ec.periodo.length ? 'Todo lo que forma su deuda actual, desde ' + fechaLarga(desde) + '.' : 'No debe nada. ✓')
    : state.detPer === 'todo' ? 'Todos sus movimientos.' : 'Solo lo que entra en este estado de cuenta (compras del ' + fechaLarga(desde) + ' al ' + fechaLarga(hasta) + ').';
  const kv = [];
  if (ec.anterior.NIO || ec.anterior.USD) kv.push(['Saldo anterior', textoMontos(ec.anterior)]);
  const sufijo = state.detPer === 'pend' || state.detPer === 'todo' ? '' : ' del periodo';
  kv.push(['Gastos' + sufijo, textoMontos(ec.gastos)]);
  if (ec.abonos.NIO || ec.abonos.USD) kv.push(['Abonos' + sufijo, '− ' + textoMontos(ec.abonos)]);
  $('#detTotales').innerHTML = kv.map(k => `<div class="kv"><span>${k[0]}</span><span>${k[1]}</span></div>`).join('')
    + `<div class="kv total"><span>Saldo pendiente</span><span>${textoMontos(ec.final)}</span></div>`;
  $('#detLista').innerHTML = ec.periodo.length ? ec.periodo.slice().reverse().map(m => filaMov(m, false, true)).join('')
    : '<li class="empty" style="display:block">Sin movimientos en este periodo.</li>';
  const link = esDemo() ? '' : linkPublico(p, desde, hasta, corteK);
  const texto = textoWhatsApp(p.nombre, ec, desde, hasta, link, etq);
  $('#detTexto').textContent = texto;
  $('#btnWa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank');
  $('#btnCopiar').onclick = () => copiar(texto, 'Texto copiado');
  $('#btnImg').onclick = () => conEspera($('#btnImg'), () => compartirImagen(p.nombre, ec, desde, hasta, etq), r => r === 'descargado' ? 'Imagen descargada ✓ (búscala en Descargas)' : r === 'compartido' ? 'Listo ✓' : '');
  $('#btnXls').onclick = () => conEspera($('#btnXls'), () => excelPersona(p.nombre, ec, desde, hasta, etq), 'Excel descargado ✓');
  $('#btnMail').onclick = () => enviarCorreo($('#btnMail'), p.nombre, desde, hasta, corteK, etq);
  $('#btnLink').onclick = () => esDemo() ? toast('En modo demo no hay link público') : copiar(link, 'Link copiado');
}

async function conEspera(btn, fn, ok) {
  const html = btn.innerHTML; btn.disabled = true; btn.style.opacity = '.7';
  try { const r = await fn(); const msg = typeof ok === 'function' ? ok(r) : ok; if (msg) toast(msg); }
  catch (e) { toast(e.message || 'No se pudo'); }
  btn.disabled = false; btn.style.opacity = ''; btn.innerHTML = html;
}

async function enviarCorreo(btn, persona, desde, hasta, corteK, etq) {
  if (esDemo()) return toast('En modo demo no se puede enviar correo');
  if (corteK === undefined) { corteK = corteActivo() || ''; etq = etiquetaModo(); }
  if (!confirm('Se enviará el resumen' + (persona ? ' de ' + persona : ' de todos') + (etq ? ' (' + etq + ')' : '') + ' a tu correo y se guardará una copia en tu Google Drive. ¿Continuar?')) return;
  await conEspera(btn, async () => {
    toast('Preparando… puede tardar unos segundos');
    const r = await api('exportar', { persona, desde, hasta, banco: state.modo === 'general' ? '' : state.modo, corte: corteK, dias: diasCorte() });
    return r;
  }, r => r && r.correo ? 'Enviado a ' + r.correo + ' ✓ y guardado en Drive' : '');
}

async function copiar(txt, ok) {
  try { await navigator.clipboard.writeText(txt); toast(ok); }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(ok); } catch (e2) { toast('No se pudo copiar'); }
    ta.remove();
  }
}

// ---------- ajustes ----------
function pintarAjustes() {
  const c = cfg();
  $('#aYo').value = c.yo; $('#aClave').value = c.clave; $('#aAdmin').value = c.admin || '';
  $$('#quienChips .chip').forEach(b => b.classList.toggle('on', b.dataset.q === c.yo));
  $('#aUrl').value = LS.get('cfg', {}).url || '';
  $('#bloqueUrl').classList.toggle('hidden', !!(window.APP_CONFIG && window.APP_CONFIG.url));
  $('#aUrl').placeholder = (window.APP_CONFIG && window.APP_CONFIG.url) ? 'Usando la de config.js' : 'https://script.google.com/macros/s/…/exec';
  $('#aPersonas').innerHTML = state.datos.personas.map(p => `<span class="chip">${esc(p.nombre)}${p.yo ? '<small>gasto propio</small>' : ''}</span>`).join('');
  pintarCortes();
  $('#aTarjetas').innerHTML = state.datos.tarjetas.map(t => `<span class="chip">${esc(t.nombre)}${t.banco ? `<small>${esc(t.banco)}</small>` : ''}</span>`).join('');
  $('#aEstado').textContent = esDemo() ? 'Modo demo: los datos se guardan solo en este celular.' : (cfg().clave ? 'Conectado al Google Sheet ✓' : 'Escribe la clave y toca Guardar y conectar.');
}

function guardarCfg() {
  const c = LS.get('cfg', {});
  c.yo = $('#aYo').value.trim();
  c.clave = $('#aClave').value.trim();
  c.admin = $('#aAdmin').value.trim();
  c.url = $('#aUrl').value.trim();
  LS.set('cfg', c);
}

function pintarTodo() {
  pintarChips(); pintarUltimos();
  const v = ($$('nav.tabs button.on')[0] || {}).dataset;
  if (v && v.v === 'movs') pintarMovs();
  if (v && v.v === 'resumen') pintarResumen();
  if (v && v.v === 'analisis') pintarAnalisis();
  if (v && v.v === 'ajustes') pintarAjustes();
}

// ---------- instalar ----------
let eventoInstalar = null;
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function ayudaInstalar() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return 'En iPhone: abre este link en <b>Safari</b>, toca el botón Compartir (cuadro con flecha ⬆️) y elige <b>"Agregar a pantalla de inicio"</b>.';
  if (/SamsungBrowser/.test(ua)) return 'En Samsung Internet: toca el ícono <b>⬇</b> que aparece en la barra de direcciones (junto al link), o el menú <b>☰</b> → <b>"Agregar página a"</b> → <b>"Pantalla de inicio"</b>.';
  if (/Android/.test(ua)) return 'En Android: en Chrome toca el menú <b>⋮</b> (arriba a la derecha) y elige <b>"Agregar a la pantalla principal"</b> o <b>"Instalar app"</b>. Si abriste el link desde WhatsApp, primero toca ⋮ → <b>"Abrir en Chrome"</b>.';
  return 'En la computadora: en Chrome busca el ícono de instalar (pantalla con flecha) al lado derecho de la barra de direcciones, o menú ⋮ → <b>"Transmitir, guardar y compartir"</b> → <b>"Instalar página como app"</b>.';
}
function pintarInstalar() {
  const ya = instalada();
  $('#cardInstalar').classList.toggle('hidden', ya);
  $('#btnInstalar').classList.toggle('hidden', !eventoInstalar);
  $('#instalarAyuda').innerHTML = eventoInstalar ? '' : ayudaInstalar();
  $('#instalarBanner').classList.toggle('hidden', ya || !eventoInstalar || LS.get('ocultarInstalar', false));
}
async function instalar() {
  if (!eventoInstalar) { irA('ajustes'); return; }
  eventoInstalar.prompt();
  const r = await eventoInstalar.userChoice;
  if (r.outcome === 'accepted') toast('¡Instalada! Búscala con el ícono RS');
  eventoInstalar = null; pintarInstalar();
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); eventoInstalar = e; pintarInstalar(); });
window.addEventListener('appinstalled', () => { eventoInstalar = null; pintarInstalar(); });

// ---------- inicio ----------
function iniciar() {
  $('#fFecha').value = hoyISO();
  // Si la app quedó abierta de un día para otro, al volver a ella pone la fecha de hoy
  // (solo si no cambiaste la fecha a mano).
  let fechaAuto = hoyISO();
  const refrescarFecha = () => {
    if (document.visibilityState !== 'visible') return;
    const hoy = hoyISO();
    if (hoy !== fechaAuto && $('#fFecha').value === fechaAuto) $('#fFecha').value = hoy;
    fechaAuto = hoy;
  };
  document.addEventListener('visibilitychange', refrescarFecha);
  // Al volver a la app (estaba minimizada): trae los datos nuevos y revisa si hay versión nueva de la app.
  let ultimaCarga = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - ultimaCarga < 60000) return;
    ultimaCarga = Date.now();
    if (esDemo() || cfg().clave) cargar(true).then(enviarPendientes);
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
  });
  // Si llegó una versión nueva y no estás escribiendo nada, se recarga sola.
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!$('#fMonto').value && !$('#fDesc').value) location.reload();
      else toast('Hay una versión nueva: se verá la próxima vez que abras la app');
    });
  }
  window.addEventListener('focus', refrescarFecha);
  segmento('#tipoSeg', v => { state.tipo = v; aplicarTipo(); });
  segmento('#monSeg', v => { state.moneda = v; revisarSplit(); });
  segmento('#splitSeg', v => { state.split = v; pintarSplit(); });
  $('#fMonto').addEventListener('input', () => { if (state.split === 'iguales') pintarSplit(); else revisarSplit(); });
  $('#btnGuardar').onclick = guardar;
  $$('nav.tabs button').forEach(b => b.onclick = () => { if (b.dataset.v === 'resumen') state.detalle = null; irA(b.dataset.v); });
  ['#mPersona', '#mTarjeta', '#mQuien', '#mBuscar'].forEach(s => $(s).addEventListener('input', pintarMovs));
  segmento('#modoSeg', v => {
    state.modo = v; state.detalle = null; pintarPresets();
    const r = rango(v === 'general' ? 'mes' : 'c-1'); $('#rDesde').value = r[0]; $('#rHasta').value = r[1];
    const ch = $(`#presets [data-p="${v === 'general' ? 'mes' : 'c-1'}"]`); if (ch) ch.classList.add('on'); pintarResumen();
  });
  segmento('#abonoSeg', v => { state.abonoBanco = v; });
  iniciarAnalisis();
  $('#fDesc').addEventListener('input', avisoDesc);
  $('#btnFotoCam').onclick = () => $('#fFotoCam').click();
  $('#btnFotoGal').onclick = () => $('#fFotoGal').click();
  $('#fFotoCam').onchange = () => tomarFoto($('#fFotoCam'));
  $('#fFotoGal').onchange = () => tomarFoto($('#fFotoGal'));
  $('#btnFotoQuitar').onclick = quitarFoto;
  pintarCortes();
  ['#rDesde', '#rHasta'].forEach(s => $(s).addEventListener('change', pintarResumen));
  $('#resVolver').onclick = () => { state.detalle = null; pintarResumen(); };
  $('#aYo').addEventListener('change', () => { guardarCfg(); pintarAjustes(); });
  $('#aAdmin').addEventListener('change', () => { guardarCfg(); pintarUltimos(); toast(cfg().admin ? 'Listo: este celular puede borrar 🗑' : 'Este celular ya no puede borrar'); });
  $$('#quienChips .chip').forEach(b => b.onclick = () => { $('#aYo').value = b.dataset.q; guardarCfg(); pintarAjustes(); toast('Este celular registra como ' + b.dataset.q); });
  $('#btnConectar').onclick = async () => { guardarCfg(); $('#aEstado').textContent = 'Conectando…'; await cargar(); pintarAjustes(); enviarPendientes(); };
  $('#btnRecargar').onclick = () => cargar();
  $('#btnAddPersona').onclick = async () => {
    const n = $('#aNuevaPersona').value.trim(); if (!n) return;
    try { const r = await api('addPersona', { nombre: n }); state.datos.personas = r.personas; guardarCache(); $('#aNuevaPersona').value = ''; pintarTodo(); pintarAjustes(); toast('Persona agregada'); }
    catch (e) { toast(e.message || 'Sin conexión'); }
  };
  $('#btnAddTarjeta').onclick = async () => {
    const n = $('#aNuevaTarjeta').value.trim(); if (!n) return;
    try { const r = await api('addTarjeta', { nombre: n, banco: $('#aNuevoBanco').value.trim() }); state.datos.tarjetas = r.tarjetas; guardarCache(); $('#aNuevaTarjeta').value = ''; $('#aNuevoBanco').value = ''; pintarTodo(); pintarAjustes(); toast('Tarjeta agregada'); }
    catch (e) { toast(e.message || 'Sin conexión'); }
  };
  window.addEventListener('online', () => { actualizarModo(); enviarPendientes(); });
  window.addEventListener('offline', actualizarModo);

  $('#btnInstalar').onclick = instalar; $('#btnInstalarTop').onclick = instalar;
  $('#btnInstalarCerrar').onclick = () => { LS.set('ocultarInstalar', true); pintarInstalar(); };
  pintarInstalar();
  aplicarTipo(); pintarUltimos(); actualizarModo();

  if (!cfg().yo || (!esDemo() && !cfg().clave)) { irA('ajustes'); toast('Elige quién usa este celular' + (esDemo() ? '' : ' y pon la clave')); }
  if (esDemo() || cfg().clave) cargar(true).then(enviarPendientes);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}

iniciar();
