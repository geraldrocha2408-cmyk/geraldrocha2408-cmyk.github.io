// Utilidades compartidas entre la app y la página de resumen.

const LS = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
};

function cfg() {
  const c = LS.get('cfg', {});
  return {
    url: c.url || (window.APP_CONFIG && window.APP_CONFIG.url) || '',
    clave: c.clave || '',
    admin: c.admin || '',
    yo: c.yo || ''
  };
}

function esDemo() { return !cfg().url; }

async function api(action, data) {
  const c = cfg();
  if (!c.url) return demoApi(action, data || {});
  const r = await fetch(c.url, {
    method: 'POST',
    body: JSON.stringify(Object.assign({ action: action, clave: c.clave }, data || {}))
  });
  const j = await r.json();
  if (j.error) { const e = new Error(j.error); e.servidor = true; throw e; }
  return j;
}

// ---------- modo demo (datos en el teléfono) ----------
function demoDb() {
  let db = LS.get('demo', null);
  if (!db) {
    db = {
      personas: [
        { nombre: 'Gerald', token: 'demoTokenYo00001', yo: true },
        { nombre: 'Betzayra', token: 'demoTokenBetz001', yo: true },
        { nombre: 'Mamá', token: 'demoTokenMama001', yo: false },
        { nombre: 'Suegra', token: 'demoTokenSueg001', yo: false },
        { nombre: 'Cuñado', token: 'demoTokenCuna001', yo: false }
      ],
      tarjetas: [
        { nombre: 'Amex', banco: 'BAC' }, { nombre: 'La Colonia', banco: 'BAC' },
        { nombre: 'Uno', banco: 'Banpro' }, { nombre: 'Gold', banco: 'Banpro' },
        { nombre: 'Walmart', banco: 'Banpro' }, { nombre: 'Efectivo', banco: '' }
      ],
      movs: []
    };
    LS.set('demo', db);
  }
  return db;
}

function demoApi(action, d) {
  const db = demoDb();
  const save = () => LS.set('demo', db);
  switch (action) {
    case 'init': return Promise.resolve({ personas: db.personas, tarjetas: db.tarjetas, movs: db.movs, alias: db.alias || {} });
    case 'addAlias': {
      db.alias = db.alias || {};
      (d.pares || []).forEach(p => { if (p.de && p.a) db.alias[claveLugar(p.de)] = p.a; });
      save(); return Promise.resolve({ ok: true, alias: db.alias });
    }
    case 'list': return Promise.resolve({ movs: db.movs });
    case 'add': {
      const ids = new Set(db.movs.map(m => m.id));
      const comp = {};
      (d.items || []).forEach(it => {
        if (ids.has(it.id)) return;
        const m = Object.assign({}, it, { creado: new Date().toISOString() });
        if (m.foto) { delete m.foto; m.comprobante = comp[m.id] = '#demo-comprobante'; }
        db.movs.push(m);
      });
      save(); return Promise.resolve({ ok: true, comprobantes: comp });
    }
    case 'delete':
      db.movs = db.movs.filter(m => d.grupo ? m.grupo !== d.grupo : m.id !== d.id);
      save(); return Promise.resolve({ ok: true });
    case 'addPersona':
      if (db.personas.some(p => p.nombre.toLowerCase() === d.nombre.toLowerCase())) return Promise.reject(new Error('Ya existe'));
      db.personas.push({ nombre: d.nombre, token: uid() + uid(), yo: false });
      save(); return Promise.resolve({ ok: true, personas: db.personas });
    case 'addTarjeta':
      if (db.tarjetas.some(t => t.nombre.toLowerCase() === d.nombre.toLowerCase())) return Promise.reject(new Error('Ya existe'));
      db.tarjetas.push({ nombre: d.nombre, banco: d.banco || '' });
      save(); return Promise.resolve({ ok: true, tarjetas: db.tarjetas });
    case 'resumen': {
      const p = db.personas.find(x => x.token === d.token);
      if (!p) return Promise.reject(new Error('Link inválido'));
      const mapa = {}; db.tarjetas.forEach(t => mapa[t.nombre] = t.banco);
      return Promise.resolve({ persona: p.nombre, movs: db.movs.filter(m => m.persona === p.nombre).map(m => Object.assign({ banco: bancoDe(m, mapa) }, m)) });
    }
  }
  return Promise.reject(new Error('Acción desconocida'));
}

// ---------- formato y cálculos ----------
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function hoyISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function isoDe(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function fechaCorta(iso) { if (!iso) return ''; const p = iso.split('-'); return p[2] + '/' + p[1]; }
function fechaLarga(iso) { if (!iso) return ''; const p = iso.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

function money(n, mon) {
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? '-' : '') + (mon === 'USD' ? 'US$ ' : 'C$ ') + s;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Suma por moneda. signo: gasto suma, abono resta.
function saldo(movs) {
  const t = { NIO: 0, USD: 0 };
  movs.forEach(m => { t[m.moneda === 'USD' ? 'USD' : 'NIO'] += (m.tipo === 'abono' ? -1 : 1) * Number(m.monto || 0); });
  t.NIO = Math.round(t.NIO * 100) / 100; t.USD = Math.round(t.USD * 100) / 100;
  return t;
}

function sumar(movs, tipo) {
  return saldo(movs.filter(m => m.tipo === tipo).map(m => Object.assign({}, m, { tipo: 'gasto' })));
}

function textoMontos(t) {
  const partes = [];
  if (t.NIO) partes.push(money(t.NIO, 'NIO'));
  if (t.USD) partes.push(money(t.USD, 'USD'));
  return partes.length ? partes.join('  +  ') : 'C$ 0.00';
}

// Calcula el estado de cuenta de una persona para un rango de fechas.
// campo: 'fecha' (por fechas) o '_c' (por estado de cuenta, ej. "BAC 2026-12")
function estadoCuenta(movsPersona, desde, hasta, campo) {
  campo = campo || 'fecha';
  const v = m => String(m[campo] || '');
  const ord = movsPersona.slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || String(a.creado || '').localeCompare(String(b.creado || '')));
  // Cada periodo/corte se cobra solo: sus gastos menos sus abonos (sin arrastrar saldo anterior,
  // porque no todos los abonos se registran).
  const periodo = ord.filter(m => (!desde || v(m) >= desde) && (!hasta || v(m) <= hasta));
  return {
    anterior: { NIO: 0, USD: 0 },
    periodo: periodo,
    gastos: sumar(periodo, 'gasto'),
    abonos: sumar(periodo, 'abono'),
    final: saldo(periodo)
  };
}

// ---------- nombres de lugares ----------
// "PEDIDOS YA", "pedidosya", "Pedidos-Ya" → misma clave "pedidosya".
function claveLugar(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}
// Abreviaturas y formas comunes (se pueden agregar más desde Análisis → "¿Son el mismo lugar?").
const ALIAS_BASE = {
  peya: 'PedidosYa', pedidosya: 'PedidosYa', pedidoya: 'PedidosYa', pya: 'PedidosYa',
  ubereats: 'Uber Eats', ubereat: 'Uber Eats', uber: 'Uber',
  maxipali: 'Maxi Palí', maxi: 'Maxi Palí', pali: 'Palí',
  lacolonia: 'La Colonia', colonia: 'La Colonia', walmart: 'Walmart', walmat: 'Walmart', wallmart: 'Walmart',
  pricesmart: 'PriceSmart', price: 'PriceSmart', pricemart: 'PriceSmart',
  farmaciakielsa: 'Farmacia Kielsa', kielsa: 'Farmacia Kielsa', farmaciasaba: 'Farmacias Saba', saba: 'Farmacias Saba',
  farmavalue: 'Farmavalue', amazon: 'Amazon', netflix: 'Netflix', spotify: 'Spotify', claro: 'Claro', tigo: 'Tigo',
  puma: 'Puma', uno: 'Gasolinera Uno', texaco: 'Texaco', mcdonalds: "McDonald's", mcdonald: "McDonald's",
  burgerking: 'Burger King', bk: 'Burger King', pizzahut: 'Pizza Hut', kfc: 'KFC', tiptop: 'Tip Top', pollostiptop: 'Tip Top'
};
let _lugCache = null, _lugFirma = '';
// Nombre con el que se agrupa un lugar en el análisis.
function lugarCanon(desc) {
  const k = claveLugar(desc);
  if (!k) return 'Sin descripción';
  const datos = (typeof state !== 'undefined' && state.datos) || { movs: [], alias: {} };
  const firma = datos.movs.length + '|' + JSON.stringify(datos.alias || {});
  if (firma !== _lugFirma) { _lugCache = mapaLugares(datos); _lugFirma = firma; }
  return _lugCache[k] || limpiarTexto(desc);
}
function limpiarTexto(s) { s = String(s || '').trim().replace(/\s+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }
function mapaLugares(datos) {
  const alias = Object.assign({}, ALIAS_BASE, datos.alias || {});
  // Por cada clave, la forma más usada (ej. "La Colonia" le gana a "la colonia").
  const cuenta = {};
  datos.movs.forEach(m => { if (m.tipo !== 'gasto') return; const k = claveLugar(m.descripcion); if (!k) return;
    const t = limpiarTexto(m.descripcion); (cuenta[k] = cuenta[k] || {})[t] = (cuenta[k][t] || 0) + 1; });
  const mapa = {};
  Object.keys(cuenta).forEach(k => { mapa[k] = Object.entries(cuenta[k]).sort((a, b) => b[1] - a[1])[0][0]; });
  // Los alias mandan; y si el destino también tiene alias, se sigue la cadena.
  const resolver = (n, vueltas) => { const k2 = claveLugar(n); return vueltas < 5 && alias[k2] && alias[k2] !== n ? resolver(alias[k2], vueltas + 1) : n; };
  Object.keys(alias).forEach(k => { mapa[k] = resolver(alias[k], 0); });
  Object.keys(mapa).forEach(k => { mapa[k] = resolver(mapa[k], 0); });
  return mapa;
}
// ¿Parecen el mismo lugar? (abreviatura, error de dedo o uno contiene al otro)
function parecidos(a, b) {
  if (a === b || a.length < 3 || b.length < 3) return false;
  const [c, l] = a.length <= b.length ? [a, b] : [b, a];
  if (l.startsWith(c) && c.length >= 4) return true;
  if (c.length >= 5 && distancia(c, l) <= (c.length >= 8 ? 2 : 1)) return true;
  // abreviatura: las letras de la corta aparecen en orden en la larga y empiezan igual (peya → pedidosya)
  if (c[0] === l[0] && c.length >= 3 && l.length <= c.length * 4) {
    let i = 0; for (const ch of l) if (ch === c[i]) i++;
    if (i === c.length && c.slice(-2) === l.slice(-2)) return true;
  }
  return false;
}
function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// ---------- estados de cuenta ----------
// Cada grupo de tarjetas tiene su estado de cuenta: día de corte y día de pago.
// Clave de un estado: "BAC 2026-12" = el estado de BAC que se paga en dic 2026.
const ESTADOS_BASE = [
  { id: 'BAC', nombre: 'BAC', banco: 'BAC', tarjetas: ['Amex', 'La Colonia'], corte: 3, pago: 24 },
  { id: 'Walmart', nombre: 'Walmart', banco: 'Banpro', tarjetas: ['Walmart'], corte: 10, pago: 4 },
  { id: 'UnoGold', nombre: 'Uno y Gold', banco: 'Banpro', tarjetas: ['Uno', 'Gold'], corte: 13, pago: 7 }
];
function estados() {
  const cfgE = (typeof LS !== 'undefined' && LS.get('estadosCfg', {})) || {};
  return ESTADOS_BASE.map(e => Object.assign({}, e, cfgE[e.id] || {}));
}
function estadoPorId(id) { return estados().find(e => e.id === id) || null; }
// Grupo de una tarjeta (una tarjeta nueva de BAC entra con BAC; una nueva de Banpro, con Uno y Gold).
function grupoDeTarjeta(nombre, banco) {
  const e = estados().find(x => x.tarjetas.includes(nombre));
  if (e) return e.id;
  const b = String(banco || '').toLowerCase();
  return b.includes('bac') ? 'BAC' : b.includes('banpro') ? 'UnoGold' : '';
}
// Las claves viejas "Banpro 2026-11" (se pagaban el 30) pasan al grupo de la tarjeta y al mes siguiente.
function normCorte(key, m) {
  const r = /^Banpro (\d{4})-(\d{2})$/.exec(key || '');
  if (!r) return key || '';
  let y = +r[1], mo = +r[2] + 1; if (mo > 12) { mo = 1; y++; }
  const g = (m && m.tipo !== 'abono' && grupoDeTarjeta(m.tarjeta, 'banpro')) || 'UnoGold';
  return g + ' ' + y + '-' + String(mo).padStart(2, '0');
}
// Grupo (estado de cuenta) de un movimiento.
function grupoDe(m, mapa) {
  if (m.corte) return normCorte(m.corte, m).split(' ')[0];
  if (m.tipo === 'abono') { if (estadoPorId(m.tarjeta)) return m.tarjeta; return grupoDeTarjeta('', m.tarjeta); }
  return grupoDeTarjeta(m.tarjeta, (mapa || {})[m.tarjeta] || m.banco);
}
// Mes en que se paga una compra hecha en "fecha" para un estado.
function clavePorFecha(e, fecha) {
  let [y, mo, d] = String(fecha).split('-').map(Number);
  if (d > e.corte) mo++;            // pasó el corte: entra al siguiente
  if (e.pago <= e.corte) mo++;      // se paga el mes después del corte
  while (mo > 12) { mo -= 12; y++; }
  return e.id + ' ' + y + '-' + String(mo).padStart(2, '0');
}
// Estado de cuenta al que pertenece un movimiento.
function corteDe(m, mapa) {
  if (m.corte) return normCorte(m.corte, m);
  const g = grupoDe(m, mapa), e = estadoPorId(g);
  return e && m.fecha ? clavePorFecha(e, m.fecha) : '';
}
const MESES3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fechaPagoDe(key) {
  const r = /^(\S+) (\d{4})-(\d{2})$/.exec(key || ''); if (!r) return null;
  const e = estadoPorId(r[1]); if (!e) return null;
  const y = +r[2], mo = +r[3] - 1;
  return new Date(y, mo, Math.min(e.pago, new Date(y, mo + 1, 0).getDate()));
}
// Fechas de compras que entran en un estado (corte anterior + 1 hasta el corte).
function comprasDe(key) {
  const r = /^(\S+) (\d{4})-(\d{2})$/.exec(key || ''); if (!r) return null;
  const e = estadoPorId(r[1]); if (!e) return null;
  const mc = +r[3] - 1 - (e.pago <= e.corte ? 1 : 0); // mes del corte
  return [isoDe(new Date(+r[2], mc - 1, e.corte + 1)), isoDe(new Date(+r[2], mc, e.corte))];
}
function etqPago(key, corto) {
  const r = /^(\S+) (\d{4})-(\d{2})$/.exec(key || ''); if (!r) return '';
  const e = estadoPorId(r[1]); const f = fechaPagoDe(key); if (!e || !f) return key;
  const t = 'Pago ' + f.getDate() + ' ' + MESES3[f.getMonth()] + (corto ? '' : ' ' + f.getFullYear());
  return corto ? t : e.nombre + ' · ' + t;
}

function bancoDe(m, mapa) {
  const n = s => { s = String(s || '').toLowerCase(); return s.includes('bac') ? 'BAC' : s.includes('banpro') ? 'Banpro' : ''; };
  return m.tipo === 'abono' ? n(m.tarjeta) : n((mapa || {})[m.tarjeta]);
}

function textoWhatsApp(nombre, ec, desde, hasta, link, etiqueta) {
  const l = [];
  l.push('*Resumen de gastos – ' + nombre + '*');
  if (etiqueta) l.push('_' + etiqueta + '_');
  if (desde || hasta) l.push('Del ' + fechaLarga(desde) + ' al ' + fechaLarga(hasta));
  l.push('');
  if (ec.anterior.NIO || ec.anterior.USD) { l.push('Saldo anterior: ' + textoMontos(ec.anterior)); l.push(''); }
  const g = ec.periodo.filter(m => m.tipo === 'gasto');
  const a = ec.periodo.filter(m => m.tipo === 'abono');
  if (g.length) {
    g.forEach(m => l.push('• ' + fechaCorta(m.fecha) + ' ' + (m.descripcion || 'Gasto') + ' – ' + money(m.monto, m.moneda) + (m.grupo ? ' (compartido)' : '')));
    l.push('Total gastos: ' + textoMontos(ec.gastos));
    l.push('');
  }
  if (a.length) {
    a.forEach(m => l.push('✓ ' + fechaCorta(m.fecha) + ' Abono – ' + money(m.monto, m.moneda)));
    l.push('Total abonos: ' + textoMontos(ec.abonos));
    l.push('');
  }
  if (!g.length && !a.length) { l.push('Sin movimientos en este periodo.'); l.push(''); }
  l.push('*Total a pagar: ' + textoMontos(ec.final) + '*');
  if (link) { l.push(''); l.push('Detalle: ' + link); }
  return l.join('\n');
}
