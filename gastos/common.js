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
    case 'init': return Promise.resolve({ personas: db.personas, tarjetas: db.tarjetas, movs: db.movs });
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
  const antes = ord.filter(m => desde && v(m) < desde);
  const periodo = ord.filter(m => (!desde || v(m) >= desde) && (!hasta || v(m) <= hasta));
  const hastaFin = ord.filter(m => !hasta || v(m) <= hasta);
  return {
    anterior: saldo(antes),
    periodo: periodo,
    gastos: sumar(periodo, 'gasto'),
    abonos: sumar(periodo, 'abono'),
    final: saldo(hastaFin)
  };
}

// Estado de cuenta al que pertenece un movimiento: "BAC 2026-12" = el que se paga en dic 2026.
function corteDe(m, mapa, dias) {
  if (m.corte) return String(m.corte);
  const b = m.banco || bancoDe(m, mapa); if (!b || !m.fecha) return '';
  const d = (m.tipo !== 'abono' && (dias || {})['t:' + m.tarjeta]) || (dias || {})[b] || (b === 'BAC' ? 3 : 13);
  let [y, mo, da] = String(m.fecha).split('-').map(Number);
  if (da > d) { mo++; if (mo > 12) { mo = 1; y++; } }
  return b + ' ' + y + '-' + String(mo).padStart(2, '0');
}
function etqPago(key) {
  const m = /^(BAC|Banpro) (\d{4})-(\d{2})$/.exec(key || ''); if (!m) return '';
  const y = +m[2], mo = +m[3] - 1, ult = new Date(y, mo + 1, 0).getDate();
  return m[1] + ' · Pago ' + Math.min(m[1] === 'BAC' ? 15 : 30, ult) + ' ' + ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][mo] + ' ' + y;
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
  l.push('*Saldo pendiente: ' + textoMontos(ec.final) + '*');
  if (link) { l.push(''); l.push('Detalle: ' + link); }
  return l.join('\n');
}
