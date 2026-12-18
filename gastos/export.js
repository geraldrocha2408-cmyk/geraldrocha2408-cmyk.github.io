// Exportar resúmenes: imagen JPG, Excel y archivos para compartir.

// ---------- utilidades ----------
function descargarBlob(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function compartirArchivo(blob, nombre, texto) {
  const file = new File([blob], nombre, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: nombre, text: texto }); return 'compartido'; }
    catch (e) { if (e && e.name === 'AbortError') return 'cancelado'; }
  }
  descargarBlob(blob, nombre);
  return 'descargado';
}

function nombreArchivo(s) { return String(s).replace(/[\\/:*?"<>|]+/g, '').trim(); }

function textoPeriodo(desde, hasta) {
  if (!desde && !hasta) return 'Todos los movimientos';
  return 'Del ' + (fechaLarga(desde) || 'inicio') + ' al ' + (fechaLarga(hasta) || 'hoy');
}

// ---------- imagen JPG ----------
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function recortar(ctx, txt, max) {
  txt = String(txt || '');
  if (ctx.measureText(txt).width <= max) return txt;
  while (txt.length > 1 && ctx.measureText(txt + '…').width > max) txt = txt.slice(0, -1);
  return txt + '…';
}

function dibujarResumen(nombre, ec, desde, hasta, etq) {
  const W = 1080, P = 56, F = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const filas = ec.periodo;
  const kv = [];
  if (ec.anterior.NIO || ec.anterior.USD) kv.push(['Saldo anterior', textoMontos(ec.anterior), '#5d6784']);
  kv.push(['Gastos del periodo', textoMontos(ec.gastos), '#1a2f7a']);
  if (ec.abonos.NIO || ec.abonos.USD) kv.push(['Abonos recibidos', '− ' + textoMontos(ec.abonos), '#0f9d68']);
  const HEAD = 330, SALDO = 250 + kv.length * 58, ROW = 104;
  const LIST = 110 + Math.max(1, filas.length) * ROW;
  const H = HEAD + SALDO + LIST + 170;

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');

  // fondo
  x.fillStyle = '#eef2fb'; x.fillRect(0, 0, W, H);

  // encabezado
  const g = x.createLinearGradient(0, 0, W, HEAD + 80);
  g.addColorStop(0, '#16296e'); g.addColorStop(.6, '#2f5bea'); g.addColorStop(1, '#5b3fd6');
  x.fillStyle = g; x.fillRect(0, 0, W, HEAD + 90);
  const brillo = x.createRadialGradient(W - 120, 60, 10, W - 120, 60, 320);
  brillo.addColorStop(0, 'rgba(255,211,107,.35)'); brillo.addColorStop(1, 'rgba(255,211,107,0)');
  x.fillStyle = brillo; x.fillRect(0, 0, W, HEAD + 90);
  const gl = x.createLinearGradient(0, 0, W, 0);
  gl.addColorStop(0, '#f0b429'); gl.addColorStop(.5, '#ffd36b'); gl.addColorStop(1, '#f0b429');
  x.fillStyle = gl; x.fillRect(0, HEAD + 84, W, 6);

  x.textBaseline = 'alphabetic';
  x.fillStyle = '#ffd36b'; x.font = `800 26px ${F}`;
  x.fillText('FAMILIA ROCHA SALINAS', P, 92);
  x.fillStyle = 'rgba(255,255,255,.85)'; x.font = `600 34px ${F}`;
  x.fillText('Resumen de gastos', P, 152);
  x.fillStyle = '#ffffff'; x.font = `900 76px ${F}`;
  x.fillText(recortar(x, nombre, W - 2 * P), P, 240);
  x.fillStyle = 'rgba(255,255,255,.9)'; x.font = `600 30px ${F}`;
  x.fillText((etq ? etq + '  ·  ' : '') + textoPeriodo(desde, hasta), P, 296);

  // tarjeta saldo
  let y = HEAD + 20;
  x.save(); x.shadowColor = 'rgba(26,47,122,.22)'; x.shadowBlur = 40; x.shadowOffsetY = 14;
  x.fillStyle = '#fff'; rr(x, P - 16, y, W - 2 * P + 32, SALDO - 40, 36); x.fill(); x.restore();
  x.fillStyle = '#5d6784'; x.font = `800 24px ${F}`;
  x.fillText('SALDO PENDIENTE', P + 20, y + 62);
  const debe = (ec.final.NIO > 0.004 || ec.final.USD > 0.004);
  x.fillStyle = debe ? '#e02d4f' : '#0f9d68'; x.font = `900 72px ${F}`;
  x.fillText(recortar(x, debe ? textoMontos(ec.final) : '¡Al día! ✓', W - 2 * P - 40), P + 20, y + 146);
  let ky = y + 200;
  x.strokeStyle = '#e3e8f4'; x.lineWidth = 2; x.setLineDash([10, 8]);
  x.beginPath(); x.moveTo(P + 20, ky - 30); x.lineTo(W - P - 20, ky - 30); x.stroke(); x.setLineDash([]);
  kv.forEach(k => {
    x.fillStyle = '#5d6784'; x.font = `600 30px ${F}`; x.textAlign = 'left';
    x.fillText(k[0], P + 20, ky + 12);
    x.fillStyle = k[2]; x.font = `800 30px ${F}`; x.textAlign = 'right';
    x.fillText(k[1], W - P - 20, ky + 12);
    x.textAlign = 'left'; ky += 58;
  });

  // detalle
  y = HEAD + SALDO + 10;
  x.save(); x.shadowColor = 'rgba(26,47,122,.10)'; x.shadowBlur = 30; x.shadowOffsetY = 8;
  x.fillStyle = '#fff'; rr(x, P - 16, y, W - 2 * P + 32, LIST, 36); x.fill(); x.restore();
  x.fillStyle = '#f0b429'; rr(x, P + 16, y + 42, 10, 40, 5); x.fill();
  x.fillStyle = '#1a2f7a'; x.font = `900 36px ${F}`;
  x.fillText('Detalle', P + 42, y + 74);
  let ry = y + 110;
  if (!filas.length) {
    x.fillStyle = '#5d6784'; x.font = `500 30px ${F}`;
    x.fillText('Sin movimientos en este periodo.', P + 20, ry + 56);
  }
  filas.forEach((m, i) => {
    if (i) { x.fillStyle = '#e3e8f4'; x.fillRect(P + 16, ry, W - 2 * P - 32, 2); }
    const ab = m.tipo === 'abono';
    // fecha
    x.fillStyle = ab ? '#e0f7ee' : '#e6ecff'; rr(x, P + 16, ry + 22, 120, 60, 16); x.fill();
    x.fillStyle = ab ? '#0f9d68' : '#2f5bea'; x.font = `800 28px ${F}`; x.textAlign = 'center';
    x.fillText(fechaCorta(m.fecha), P + 76, ry + 62); x.textAlign = 'left';
    // monto
    const monto = (ab ? '− ' : '') + money(m.monto, m.moneda);
    x.font = `900 34px ${F}`; const mw = x.measureText(monto).width;
    x.fillStyle = ab ? '#0f9d68' : '#121a33'; x.textAlign = 'right';
    x.fillText(monto, W - P - 20, ry + 58); x.textAlign = 'left';
    // texto
    const maxT = W - 2 * P - 200 - mw;
    x.fillStyle = '#121a33'; x.font = `700 32px ${F}`;
    x.fillText(recortar(x, ab ? 'Abono recibido' : (m.descripcion || 'Gasto'), maxT), P + 160, ry + 50);
    const sub = [m.tarjeta, m.grupo ? 'compartido' : '', m.comentario].filter(Boolean).join(' · ');
    if (sub) { x.fillStyle = '#5d6784'; x.font = `500 24px ${F}`; x.fillText(recortar(x, sub, maxT), P + 160, ry + 84); }
    ry += ROW;
  });

  // pie
  x.fillStyle = '#5d6784'; x.font = `600 24px ${F}`; x.textAlign = 'center';
  x.fillText('Generado el ' + fechaLarga(hoyISO()) + ' · Control de Gastos Familia Rocha Salinas', W / 2, H - 60);
  x.textAlign = 'left';

  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.92));
}

async function compartirImagen(nombre, ec, desde, hasta, etq) {
  const blob = await dibujarResumen(nombre, ec, desde, hasta, etq);
  return compartirArchivo(blob, nombreArchivo('Resumen ' + nombre + '.jpg'), 'Resumen de gastos – ' + nombre);
}

// ---------- Excel ----------
let _xlsx = null;
function cargarXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (_xlsx) return _xlsx;
  _xlsx = new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js';
    s.onload = () => ok(window.XLSX);
    s.onerror = () => { _xlsx = null; mal(new Error('No se pudo cargar Excel (revisa tu internet)')); };
    document.head.appendChild(s);
  });
  return _xlsx;
}

function filasPersona(nombre, ec, desde, hasta, etq) {
  const r = [];
  r.push(['Resumen de gastos – ' + nombre]);
  r.push(['Familia Rocha Salinas · ' + (etq ? etq + ' · ' : '') + textoPeriodo(desde, hasta)]);
  r.push([]);
  r.push(['Fecha', 'Descripción', 'Tarjeta', 'Comentario', 'Gasto C$', 'Gasto US$', 'Abono C$', 'Abono US$']);
  ec.periodo.forEach(m => {
    const ab = m.tipo === 'abono', usd = m.moneda === 'USD', v = Number(m.monto) || 0;
    r.push([fechaLarga(m.fecha), ab ? 'Abono' : (m.descripcion || 'Gasto'), m.tarjeta || '', [m.grupo ? 'Compartido' : '', m.comentario].filter(Boolean).join(' · '),
      !ab && !usd ? v : '', !ab && usd ? v : '', ab && !usd ? v : '', ab && usd ? v : '']);
  });
  r.push(['', 'Totales del periodo', '', '', ec.gastos.NIO, ec.gastos.USD, ec.abonos.NIO, ec.abonos.USD]);
  r.push([]);
  r.push(['', '', '', '', 'C$', 'US$']);
  r.push(['', 'Saldo anterior', '', '', ec.anterior.NIO, ec.anterior.USD]);
  r.push(['', '+ Gastos del periodo', '', '', ec.gastos.NIO, ec.gastos.USD]);
  r.push(['', '− Abonos del periodo', '', '', ec.abonos.NIO, ec.abonos.USD]);
  r.push(['', 'SALDO PENDIENTE', '', '', ec.final.NIO, ec.final.USD]);
  return r;
}

function hojaXLSX(X, filas) {
  const ws = X.utils.aoa_to_sheet(filas);
  ws['!cols'] = [{ wch: 12 }, { wch: 32 }, { wch: 13 }, { wch: 30 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];
  return ws;
}

function nombreHoja(n, usados) {
  let b = String(n).replace(/[\[\]:*?\/\\]/g, '').slice(0, 28) || 'Hoja';
  let s = b, i = 2;
  while (usados.has(s)) s = b.slice(0, 25) + ' ' + (i++);
  usados.add(s);
  return s;
}

async function excelPersona(nombre, ec, desde, hasta, etq) {
  const X = await cargarXLSX();
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, hojaXLSX(X, filasPersona(nombre, ec, desde, hasta, etq)), nombreHoja(nombre, new Set()));
  const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  descargarBlob(blob, nombreArchivo('Resumen ' + nombre + (etq ? ' ' + etq.replace(' · ', ' ') : '') + ' ' + (desde || '') + (hasta ? ' a ' + hasta : '') + '.xlsx'));
}

async function excelTodos(lista, desde, hasta, etq) {
  // lista: [{nombre, ec}]
  const X = await cargarXLSX();
  const wb = X.utils.book_new();
  const res = [['Resumen general – Familia Rocha Salinas'], [(etq ? etq + ' · ' : '') + textoPeriodo(desde, hasta)], [],
    ['Persona', 'Saldo anterior C$', 'Saldo anterior US$', 'Gastos C$', 'Gastos US$', 'Abonos C$', 'Abonos US$', 'Saldo pendiente C$', 'Saldo pendiente US$']];
  const t = [0, 0, 0, 0, 0, 0, 0, 0];
  lista.forEach(p => {
    const v = [p.ec.anterior.NIO, p.ec.anterior.USD, p.ec.gastos.NIO, p.ec.gastos.USD, p.ec.abonos.NIO, p.ec.abonos.USD, p.ec.final.NIO, p.ec.final.USD];
    v.forEach((n, i) => t[i] += n);
    res.push([p.nombre].concat(v));
  });
  res.push(['TOTAL'].concat(t.map(n => Math.round(n * 100) / 100)));
  const ws = X.utils.aoa_to_sheet(res);
  ws['!cols'] = [{ wch: 20 }].concat(Array(8).fill({ wch: 15 }));
  const usados = new Set(['Resumen']);
  X.utils.book_append_sheet(wb, ws, 'Resumen');
  lista.forEach(p => X.utils.book_append_sheet(wb, hojaXLSX(X, filasPersona(p.nombre, p.ec, desde, hasta, etq)), nombreHoja(p.nombre, usados)));
  const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  descargarBlob(blob, nombreArchivo('Resumen general ' + (etq ? etq.replace(' · ', ' ') + ' ' : '') + (desde || '') + (hasta ? ' a ' + hasta : '') + '.xlsx'));
}
