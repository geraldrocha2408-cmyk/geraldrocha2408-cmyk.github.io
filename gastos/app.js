// Gastos Familia — lógica de la app.

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

const state = {
  datos: LS.get('cache', { personas: [], tarjetas: [], movs: [] }),
  tipo: 'gasto', moneda: 'NIO', tarjeta: LS.get('ultTarjeta', ''), personas: [], split: 'iguales',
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
    state.datos = { personas: d.personas || [], tarjetas: d.tarjetas || [], movs: d.movs || [] };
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
const TITULOS = { registrar: 'Registrar', movs: 'Movimientos', resumen: 'Resumen', ajustes: 'Ajustes' };
function irA(v) {
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'v-' + v));
  $$('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#titulo').textContent = TITULOS[v];
  if (v === 'movs') pintarMovs();
  if (v === 'resumen') pintarResumen();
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
  const desc = $('#fDesc').value.trim();
  const com = $('#fCom').value.trim();
  let items;

  if (state.tipo === 'abono') {
    items = [{ id: uid(), fecha, tipo: 'abono', descripcion: 'Abono', monto: total, moneda: state.moneda, tarjeta: '',
      persona: state.personas[0], grupo: '', comentario: com, registradoPor: yo }];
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

  // Lo mostramos de inmediato y lo enviamos.
  state.datos.movs = state.datos.movs.concat(items.map(i => Object.assign({ creado: new Date().toISOString(), _pend: true }, i)));
  guardarCache();
  LS.set('ultTarjeta', state.tarjeta);
  limpiarForm();
  pintarUltimos();

  const btn = $('#btnGuardar'); btn.disabled = true;
  try {
    await api('add', { items });
    items.forEach(i => { const m = state.datos.movs.find(x => x.id === i.id); if (m) delete m._pend; });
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

function limpiarForm() {
  $('#fMonto').value = ''; $('#fDesc').value = ''; $('#fCom').value = '';
  $('#fFecha').value = hoyISO();
  state.personas = [];
  pintarChips();
}

function filaMov(m, conPersona, conFecha) {
  const s = [];
  if (conPersona) s.push(esc(m.persona));
  if (m.tarjeta) s.push(esc(m.tarjeta));
  if (m.comentario) s.push(esc(m.comentario));
  if (m.registradoPor) s.push('por ' + esc(m.registradoPor));
  const t = (conFecha ? fechaCorta(m.fecha) + ' · ' : '') + (m.tipo === 'abono' ? 'Abono' : (m.descripcion || 'Gasto'));
  return `<li data-id="${esc(m.id)}">
    <div class="main"><div class="t">${esc(t)}${m.grupo ? '<span class="badge">compartido</span>' : ''}${m._pend ? '<span class="badge">enviando…</span>' : ''}</div>
    <div class="s">${s.join(' · ')}</div></div>
    <div class="amt ${m.tipo === 'abono' ? 'abono' : ''}">${m.tipo === 'abono' ? '−' : ''}${money(m.monto, m.moneda)}</div></li>`;
}

function pintarUltimos() {
  const ult = state.datos.movs.slice().sort((a, b) => String(b.creado || '').localeCompare(String(a.creado || ''))).slice(0, 6);
  $('#ultimos').innerHTML = ult.length ? ult.map(m => filaMov(m, true)).join('') : '<li class="empty" style="display:block">Todavía no hay movimientos.</li>';
  const descs = [...new Set(state.datos.movs.map(m => m.descripcion).filter(d => d && d !== 'Abono'))].slice(-80);
  $('#sugDesc').innerHTML = descs.map(d => `<option value="${esc(d)}">`).join('');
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
    html += filaMov(m, true);
  });
  html += '</ul></div>';
  html += '<div class="hint" style="text-align:center">Toca un movimiento para borrarlo.</div>';
  $('#movsLista').innerHTML = html;
  $$('#movsLista li[data-id]').forEach(li => li.onclick = () => borrarMov(li.dataset.id));
}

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
    await api('delete', m.grupo ? { grupo: m.grupo } : { id: m.id });
    state.datos.movs = state.datos.movs.filter(x => m.grupo ? x.grupo !== m.grupo : x.id !== m.id);
    LS.set('pend', LS.get('pend', []).filter(p => !p.some(i => partes.some(x => x.id === i.id))));
    guardarCache(); pintarMovs(); pintarUltimos(); actualizarModo();
    toast('Borrado');
  } catch (e) { toast(e.servidor ? e.message : 'Sin conexión: no se pudo borrar'); }
}

// ---------- resumen ----------
function rango(p) {
  const h = new Date();
  if (p === 'mes') return [isoDe(new Date(h.getFullYear(), h.getMonth(), 1)), isoDe(new Date(h.getFullYear(), h.getMonth() + 1, 0))];
  if (p === 'mesAnt') return [isoDe(new Date(h.getFullYear(), h.getMonth() - 1, 1)), isoDe(new Date(h.getFullYear(), h.getMonth(), 0))];
  if (p === '30') { const d = new Date(h); d.setDate(d.getDate() - 30); return [isoDe(d), isoDe(h)]; }
  return ['', ''];
}

function pintarResumen() {
  if (!$('#rDesde').value && !$('#rHasta').value && !pintarResumen._init) {
    const r = rango('mes'); $('#rDesde').value = r[0]; $('#rHasta').value = r[1]; pintarResumen._init = true;
  }
  const desde = $('#rDesde').value, hasta = $('#rHasta').value;
  $$('#presets .chip').forEach(c => { const r = rango(c.dataset.p); c.classList.toggle('on', r[0] === desde && r[1] === hasta); });
  if (state.detalle) return pintarDetalle();
  $('#resLista').classList.remove('hidden'); $('#resDetalle').classList.add('hidden');

  const filas = state.datos.personas.filter(p => !p.yo).map(p => {
    const ec = estadoCuenta(state.datos.movs.filter(m => m.persona === p.nombre), desde, hasta);
    return { p, ec };
  }).filter(x => x.ec.periodo.length || x.ec.final.NIO || x.ec.final.USD)
    .sort((a, b) => (b.ec.final.NIO + b.ec.final.USD * 37) - (a.ec.final.NIO + a.ec.final.USD * 37));

  $('#resPersonas').innerHTML = filas.length ? filas.map(x => `
    <div class="person" data-p="${esc(x.p.nombre)}"><div class="ini">${esc(x.p.nombre.replace(/^(Doña|Don)\s+/i, '').charAt(0).toUpperCase())}</div><div class="n">${esc(x.p.nombre)}</div>
    <div class="v">${textoMontos(x.ec.final)}<small>periodo: ${textoMontos(x.ec.gastos)}${(x.ec.abonos.NIO || x.ec.abonos.USD) ? ' · abonó ' + textoMontos(x.ec.abonos) : ''}</small></div><div>›</div></div>`).join('')
    : '<div class="empty">Nadie te debe nada en este periodo.</div>';
  $$('#resPersonas .person').forEach(d => d.onclick = () => { state.detalle = d.dataset.p; pintarDetalle(); window.scrollTo(0, 0); });

  const enRango = state.datos.movs.filter(m => m.tipo === 'gasto' && (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta));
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

  const todosRango = state.datos.movs.filter(m => (!desde || m.fecha >= desde) && (!hasta || m.fecha <= hasta));
  const quienes = {};
  todosRango.forEach(m => { const k = m.registradoPor || 'Sin nombre'; (quienes[k] = quienes[k] || []).push(m); });
  $('#resQuien').innerHTML = Object.keys(quienes).length ? Object.keys(quienes).sort().map(k => {
    const g = quienes[k].filter(m => m.tipo === 'gasto'), a = quienes[k].filter(m => m.tipo === 'abono');
    return `<div class="person" data-q="${esc(k)}"><div class="ini">${esc(k.charAt(0).toUpperCase())}</div><div class="n">${esc(k)}<div class="hint" style="margin:0">${g.length} gastos${a.length ? ' · ' + a.length + ' abonos' : ''}</div></div>
      <div class="v" style="color:var(--brand)">${textoMontos(saldo(g))}</div><div>›</div></div>`;
  }).join('') : '<div class="empty">Sin registros en este periodo.</div>';
  $$('#resQuien .person').forEach(d => d.onclick = () => { irA('movs'); $('#mQuien').value = d.dataset.q; pintarMovs(); });
}

function linkPublico(p, desde, hasta) {
  const base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  let u = base + 'resumen.html?t=' + encodeURIComponent(p.token);
  if (desde) u += '&d=' + desde;
  if (hasta) u += '&h=' + hasta;
  if (!window.APP_CONFIG.url && cfg().url) u += '&u=' + encodeURIComponent(cfg().url);
  return u;
}

function pintarDetalle() {
  const p = state.datos.personas.find(x => x.nombre === state.detalle);
  if (!p) { state.detalle = null; return pintarResumen(); }
  $('#resLista').classList.add('hidden'); $('#resDetalle').classList.remove('hidden');
  const desde = $('#rDesde').value, hasta = $('#rHasta').value;
  const ec = estadoCuenta(state.datos.movs.filter(m => m.persona === p.nombre), desde, hasta);
  $('#detNombre').textContent = p.nombre;
  const kv = [];
  if (ec.anterior.NIO || ec.anterior.USD) kv.push(['Saldo anterior', textoMontos(ec.anterior)]);
  kv.push(['Gastos del periodo', textoMontos(ec.gastos)]);
  if (ec.abonos.NIO || ec.abonos.USD) kv.push(['Abonos del periodo', '− ' + textoMontos(ec.abonos)]);
  $('#detTotales').innerHTML = kv.map(k => `<div class="kv"><span>${k[0]}</span><span>${k[1]}</span></div>`).join('')
    + `<div class="kv total"><span>Saldo pendiente</span><span>${textoMontos(ec.final)}</span></div>`;
  $('#detLista').innerHTML = ec.periodo.length ? ec.periodo.slice().reverse().map(m => filaMov(m, false, true)).join('')
    : '<li class="empty" style="display:block">Sin movimientos en este periodo.</li>';
  const link = esDemo() ? '' : linkPublico(p, desde, hasta);
  const texto = textoWhatsApp(p.nombre, ec, desde, hasta, link);
  $('#detTexto').textContent = texto;
  $('#btnWa').onclick = () => window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank');
  $('#btnCopiar').onclick = () => copiar(texto, 'Texto copiado');
  $('#btnLink').onclick = () => esDemo() ? toast('En modo demo no hay link público') : copiar(linkPublico(p, desde, hasta), 'Link copiado');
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
  $('#aYo').value = c.yo; $('#aClave').value = c.clave;
  $$('#quienChips .chip').forEach(b => b.classList.toggle('on', b.dataset.q === c.yo));
  $('#aUrl').value = LS.get('cfg', {}).url || '';
  $('#bloqueUrl').classList.toggle('hidden', !!(window.APP_CONFIG && window.APP_CONFIG.url));
  $('#aUrl').placeholder = (window.APP_CONFIG && window.APP_CONFIG.url) ? 'Usando la de config.js' : 'https://script.google.com/macros/s/…/exec';
  $('#aPersonas').innerHTML = state.datos.personas.map(p => `<span class="chip">${esc(p.nombre)}${p.yo ? '<small>gasto propio</small>' : ''}</span>`).join('');
  $('#aTarjetas').innerHTML = state.datos.tarjetas.map(t => `<span class="chip">${esc(t.nombre)}${t.banco ? `<small>${esc(t.banco)}</small>` : ''}</span>`).join('');
  $('#aEstado').textContent = esDemo() ? 'Modo demo: los datos se guardan solo en este celular.' : (cfg().clave ? 'Conectado al Google Sheet ✓' : 'Escribe la clave y toca Guardar y conectar.');
}

function guardarCfg() {
  const c = LS.get('cfg', {});
  c.yo = $('#aYo').value.trim();
  c.clave = $('#aClave').value.trim();
  c.url = $('#aUrl').value.trim();
  LS.set('cfg', c);
}

function pintarTodo() {
  pintarChips(); pintarUltimos();
  const v = ($$('nav.tabs button.on')[0] || {}).dataset;
  if (v && v.v === 'movs') pintarMovs();
  if (v && v.v === 'resumen') pintarResumen();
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
  segmento('#tipoSeg', v => { state.tipo = v; aplicarTipo(); });
  segmento('#monSeg', v => { state.moneda = v; revisarSplit(); });
  segmento('#splitSeg', v => { state.split = v; pintarSplit(); });
  $('#fMonto').addEventListener('input', () => { if (state.split === 'iguales') pintarSplit(); else revisarSplit(); });
  $('#btnGuardar').onclick = guardar;
  $$('nav.tabs button').forEach(b => b.onclick = () => { if (b.dataset.v === 'resumen') state.detalle = null; irA(b.dataset.v); });
  ['#mPersona', '#mTarjeta', '#mQuien', '#mBuscar'].forEach(s => $(s).addEventListener('input', pintarMovs));
  $$('#presets .chip').forEach(c => c.onclick = () => { const r = rango(c.dataset.p); $('#rDesde').value = r[0]; $('#rHasta').value = r[1]; pintarResumen(); });
  ['#rDesde', '#rHasta'].forEach(s => $(s).addEventListener('change', pintarResumen));
  $('#resVolver').onclick = () => { state.detalle = null; pintarResumen(); };
  $('#aYo').addEventListener('change', () => { guardarCfg(); pintarAjustes(); });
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
