// ===== Análisis: KPIs, gráficas y top de lugares =====
const AN = { per: '3m', ambito: 'todo' };
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function tasaCambio() { return Number(LS.get('tasa', 36.62)) || 36.62; }
function aCordobas(m) { return (Number(m.monto) || 0) * (m.moneda === 'USD' ? tasaCambio() : 1); }
function cs(n) { return 'C$ ' + Math.round(n).toLocaleString('en-US'); }
function csCorto(n) { return n >= 1e6 ? 'C$' + (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? 'C$' + Math.round(n / 1e3) + 'k' : n >= 1e3 ? 'C$' + (n / 1e3).toFixed(1) + 'k' : 'C$' + Math.round(n); }
function normLugar(s) { return lugarCanon(s); }

function rangoAnalisis(per, off) {
  const h = new Date(), y = h.getFullYear(), mo = h.getMonth();
  const n = { mes: 1, '3m': 3, '6m': 6, ano: 12 }[per] || 3;
  if (per === 'ano') return [isoDe(new Date(y - off, 0, 1)), isoDe(new Date(y - off, 11, 31)), 12];
  const ini = new Date(y, mo - n + 1 - off * n, 1), fin = new Date(y, mo + 1 - off * n, 0);
  return [isoDe(ini), isoDe(fin), n];
}

function gastosAnalisis() {
  const yo = new Set(state.datos.personas.filter(p => p.yo).map(p => p.nombre));
  return state.datos.movs.filter(m => m.tipo === 'gasto' &&
    (AN.ambito === 'todo' || (AN.ambito === 'familia' ? !yo.has(m.persona) : yo.has(m.persona))));
}

function agrupar(lista, clave) {
  const g = {};
  lista.forEach(m => {
    const k = clave(m); if (!g[k]) g[k] = { k, total: 0, n: 0 };
    g[k].total += aCordobas(m); g[k].n++;
  });
  return Object.values(g).sort((a, b) => b.total - a.total);
}

// barras horizontales: etiqueta · barra · valor (se leen como tabla)
function barrasH(items, opts) {
  opts = opts || {};
  if (!items.length) return '<div class="an-vacio">Sin datos en este periodo</div>';
  const max = Math.max(...items.map(i => i.total)) || 1, tot = opts.total || items.reduce((a, i) => a + i.total, 0) || 1;
  return '<div class="hbars">' + items.map((i, ix) => {
    const pct = Math.round(i.total / tot * 100);
    const tip = `${esc(i.k)}<br><b>${cs(i.total)}</b> · ${i.n} gasto${i.n === 1 ? '' : 's'} · ${pct}% del total`;
    return `<div class="hbar" data-tip="${esc(tip)}">
      <div class="hb-top"><span class="hb-lbl">${opts.rank ? `<i class="rk">${ix + 1}</i>` : ''}${opts.punto ? `<i class="pt ${opts.punto(i)}"></i>` : ''}${esc(i.k)}</span>
      <span class="hb-val">${cs(i.total)} <small>${pct}%</small></span></div>
      <div class="hb-track"><div class="hb-fill" style="width:${Math.max(2, i.total / max * 100)}%"></div></div></div>`;
  }).join('') + '</div>';
}

// columnas por mes, la del mes actual resaltada
function columnas(cols) {
  const max = Math.max(...cols.map(c => c.total)) || 1;
  const prom = cols.reduce((a, c) => a + c.total, 0) / (cols.length || 1);
  const guias = [1, 0.5].map(f => `<div class="vc-guia" style="bottom:${f * 100}%"><span>${csCorto(max * f)}</span></div>`).join('');
  return `<div class="vcols"><div class="vc-area">${guias}
    <div class="vc-prom" style="bottom:${prom / max * 100}%"><span>prom. ${csCorto(prom)}</span></div>
    ${cols.map(c => `<div class="vc" data-tip="${esc(c.nombre)}<br><b>${cs(c.total)}</b> · ${c.n} gastos">
      <div class="vc-bar ${c.actual ? 'act' : ''}" style="height:${c.total ? Math.max(2, c.total / max * 100) : 0}%"></div></div>`).join('')}</div>
    <div class="vc-lbls">${cols.map(c => `<span class="${c.actual ? 'act' : ''}">${c.corto}</span>`).join('')}</div></div>`;
}

function pintarAnalisis() {
  $$('#anPer button').forEach(b => b.classList.toggle('on', b.dataset.v === AN.per));
  $$('#anAmb button').forEach(b => b.classList.toggle('on', b.dataset.v === AN.ambito));
  const todos = gastosAnalisis();
  const [d, h, n] = rangoAnalisis(AN.per, 0), [d0, h0] = rangoAnalisis(AN.per, 1);
  const act = todos.filter(m => m.fecha >= d && m.fecha <= h);
  const ant = todos.filter(m => m.fecha >= d0 && m.fecha <= h0);
  const total = act.reduce((a, m) => a + aCordobas(m), 0), totalAnt = ant.reduce((a, m) => a + aCordobas(m), 0);
  const dias = Math.max(1, Math.round((Math.min(new Date(), new Date(h + 'T12:00')) - new Date(d + 'T12:00')) / 864e5) + 1);
  const varPct = totalAnt ? Math.round((total - totalAnt) / totalAnt * 100) : null;
  const porCobrar = state.datos.personas.filter(p => !p.yo)
    .reduce((a, p) => a + state.datos.movs.filter(m => m.persona === p.nombre).reduce((s, m) => s + (m.tipo === 'abono' ? -1 : 1) * aCordobas(m), 0), 0);

  $('#anPeriodo').textContent = 'Del ' + fechaLarga(d) + ' al ' + fechaLarga(h);
  $('#anKpis').innerHTML = `
    <div class="kpi hero"><div class="k-l">Total gastado</div><div class="k-v">${cs(total)}</div>
      <div class="k-s">${varPct === null ? 'sin datos del periodo anterior' : `<b class="${varPct > 0 ? 'sube' : 'baja'}">${varPct > 0 ? '▲' : '▼'} ${Math.abs(varPct)}%</b> vs periodo anterior (${cs(totalAnt)})`}</div></div>
    <div class="kpi"><div class="k-l">Gastos</div><div class="k-v">${act.length}</div><div class="k-s">registrados</div></div>
    <div class="kpi"><div class="k-l">Promedio</div><div class="k-v">${cs(act.length ? total / act.length : 0)}</div><div class="k-s">por gasto</div></div>
    <div class="kpi"><div class="k-l">Por día</div><div class="k-v">${cs(total / dias)}</div><div class="k-s">en promedio</div></div>
    <div class="kpi"><div class="k-l">Por cobrar</div><div class="k-v">${cs(Math.max(0, porCobrar))}</div><div class="k-s">a la familia, hoy</div></div>`;

  // meses: siempre 6 (o 12 en "año") para ver tendencia
  const nm = AN.per === 'ano' ? 12 : 6, hoy = new Date(), cols = [];
  for (let i = nm - 1; i >= 0; i--) {
    const f = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1), key = isoDe(f).slice(0, 7);
    const ms = todos.filter(m => String(m.fecha).slice(0, 7) === key);
    cols.push({ nombre: MESES[f.getMonth()] + ' ' + f.getFullYear(), corto: MESES[f.getMonth()], total: ms.reduce((a, m) => a + aCordobas(m), 0), n: ms.length, actual: i === 0 });
  }
  $('#anMeses').innerHTML = columnas(cols);
  $('#anMesesTabla').innerHTML = '<table class="an-tabla"><tr><th>Mes</th><th>Gastos</th><th>Total</th></tr>' +
    cols.map(c => `<tr><td>${c.nombre}</td><td>${c.n}</td><td>${cs(c.total)}</td></tr>`).join('') + '</table>';

  const lugares = agrupar(act, m => normLugar(m.descripcion));
  const personas = agrupar(act, m => m.persona || '—');
  const mapa = bancosMapa();
  const tarjetas = agrupar(act, m => m.tarjeta || 'Sin tarjeta');
  const semana = DIAS.map((nombre, i) => {
    const ms = act.filter(m => new Date(m.fecha + 'T12:00').getDay() === i);
    return { k: nombre, total: ms.reduce((a, m) => a + aCordobas(m), 0), n: ms.length };
  });
  const quien = agrupar(act, m => m.registradoPor || 'Sin dato');

  $('#anLugares').innerHTML = barrasH(lugares.slice(0, 8), { rank: true, total }) +
    (lugares.length > 8 ? `<div class="hint">+ ${lugares.length - 8} lugares más</div>` : '');
  pintarParecidos();
  $('#anPersonas').innerHTML = barrasH(personas.slice(0, 10), { total });
  $('#anTarjetas').innerHTML = barrasH(tarjetas, { punto: i => claseBanco(mapa[i.k] || '') });
  $('#anQuien').innerHTML = barrasH(quien);
  const maxS = Math.max(...semana.map(s => s.total)) || 1;
  $('#anSemana').innerHTML = '<div class="semana">' + semana.map(s =>
    `<div class="sd" data-tip="${s.k}<br><b>${cs(s.total)}</b> · ${s.n} gastos"><div class="sd-c" style="opacity:${s.total ? .18 + .82 * s.total / maxS : .06}"></div><span>${s.k}</span></div>`).join('') + '</div>';

  // hallazgos en palabras
  const ins = [];
  if (lugares[0]) ins.push(`🏆 Donde más gastan: <b>${esc(lugares[0].k)}</b>, ${cs(lugares[0].total)} (${Math.round(lugares[0].total / total * 100)}% del total, ${lugares[0].n} veces).`);
  const famTot = personas.filter(p => !state.datos.personas.some(x => x.yo && x.nombre === p.k));
  if (AN.ambito === 'todo' && famTot.length) { const t = famTot.reduce((a, p) => a + p.total, 0); ins.push(`🤝 Ayuda a la familia: <b>${cs(t)}</b> (${Math.round(t / total * 100)}% de todo lo gastado).`); }
  if (personas[0] && AN.ambito !== 'hogar') ins.push(`👤 Quien más gasto generó: <b>${esc(personas[0].k)}</b> con ${cs(personas[0].total)}.`);
  if (tarjetas[0]) ins.push(`💳 Tarjeta más usada: <b>${esc(tarjetas[0].k)}</b> (${tarjetas[0].n} gastos, ${cs(tarjetas[0].total)}).`);
  const top = semana.slice().sort((a, b) => b.total - a.total)[0];
  if (top && top.total) ins.push(`📅 El día que más gastan es el <b>${['domingo','lunes','martes','miércoles','jueves','viernes','sábado'][DIAS.indexOf(top.k)]}</b>.`);
  const grande = act.slice().sort((a, b) => aCordobas(b) - aCordobas(a))[0];
  if (grande) ins.push(`💸 Gasto más grande: <b>${esc(normLugar(grande.descripcion))}</b> ${money(grande.monto, grande.moneda)} el ${fechaCorta(grande.fecha)}${grande.persona ? ' (' + esc(grande.persona) + ')' : ''}.`);
  if (varPct !== null) ins.push(varPct > 10 ? `⚠️ Gastaron <b>${varPct}% más</b> que el periodo anterior.` : varPct < -10 ? `✅ Gastaron <b>${-varPct}% menos</b> que el periodo anterior. ¡Bien!` : '➖ El gasto está parecido al periodo anterior.');
  $('#anInsights').innerHTML = ins.length ? ins.map(t => `<li>${t}</li>`).join('') : '<li>Registra algunos gastos y aquí verás el análisis.</li>';
  $('#anTasa').value = tasaCambio();
}

// tooltip compartido (toque o mouse)
(function () {
  let tip;
  function mostrar(el, x, y) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; document.body.appendChild(tip); }
    tip.innerHTML = el.dataset.tip; tip.style.display = 'block';
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + 'px';
    tip.style.top = Math.max(8, y - r.height - 14) + 'px';
  }
  function ocultar() { if (tip) tip.style.display = 'none'; }
  document.addEventListener('pointerover', e => { const el = e.target.closest('[data-tip]'); if (el && e.pointerType === 'mouse') mostrar(el, e.clientX, e.clientY); });
  document.addEventListener('pointermove', e => { const el = e.target.closest('[data-tip]'); if (el && e.pointerType === 'mouse') mostrar(el, e.clientX, e.clientY); else if (e.pointerType === 'mouse') ocultar(); });
  document.addEventListener('click', e => { const el = e.target.closest('[data-tip]'); if (el) mostrar(el, e.clientX, e.clientY); else ocultar(); });
  window.addEventListener('scroll', ocultar, { passive: true });
})();

// ---------- unir nombres del mismo lugar ----------
function pintarParecidos() {
  const usos = {};
  state.datos.movs.forEach(m => { if (m.tipo === 'gasto' && m.descripcion) { const n = lugarCanon(m.descripcion); usos[n] = (usos[n] || 0) + 1; } });
  const nombres = Object.keys(usos).filter(n => n !== 'Sin descripción');
  const ign = new Set(LS.get('noUnir', []));
  const pares = [];
  for (let i = 0; i < nombres.length; i++) for (let j = i + 1; j < nombres.length; j++) {
    const a = nombres[i], b = nombres[j];
    if (!parecidos(claveLugar(a), claveLugar(b))) continue;
    const [de, aa] = usos[a] < usos[b] || (usos[a] === usos[b] && a.length < b.length) ? [a, b] : [b, a];
    if (!ign.has(de + '→' + aa)) pares.push({ de, a: aa });
  }
  pares.sort((x, y) => usos[y.de] + usos[y.a] - usos[x.de] - usos[x.a]);
  $('#anParecidos').innerHTML = pares.length ? '<div class="lbl" style="margin-top:4px">¿Son el mismo lugar?</div>' + pares.slice(0, 6).map((p, i) => `
    <div class="unir"><div><b>${esc(p.de)}</b> <span class="hint">(${usos[p.de]})</span> → <b>${esc(p.a)}</b> <span class="hint">(${usos[p.a]})</span></div>
    <div class="unir-btns"><button class="chip on" data-si="${i}">Unir</button><button class="chip" data-no="${i}">No</button></div></div>`).join('') : '';
  $$('#anParecidos [data-si]').forEach(b => b.onclick = () => unirLugares([pares[+b.dataset.si]]));
  $$('#anParecidos [data-no]').forEach(b => b.onclick = () => { const p = pares[+b.dataset.no]; LS.set('noUnir', LS.get('noUnir', []).concat(p.de + '→' + p.a)); pintarParecidos(); });
  const ops = nombres.sort((x, y) => x.localeCompare(y, 'es')).map(n => `<option value="${esc(n)}">${esc(n)} (${usos[n]})</option>`).join('');
  $('#unirDe').innerHTML = '<option value="">Escrito como…</option>' + ops;
  $('#unirA').innerHTML = '<option value="">Es el mismo que…</option>' + ops;
}
async function unirLugares(pares) {
  // Todas las formas que hoy se agrupan en "de" pasan a "a".
  const lista = [];
  pares.forEach(p => {
    const formas = new Set([p.de]);
    state.datos.movs.forEach(m => { if (m.descripcion && lugarCanon(m.descripcion) === p.de) formas.add(m.descripcion); });
    formas.forEach(f => lista.push({ de: f, a: p.a }));
  });
  try {
    const r = await api('addAlias', { pares: lista });
    state.datos.alias = r.alias || state.datos.alias; guardarCache();
    toast('Listo: ' + pares.map(p => p.de + ' → ' + p.a).join(', ')); pintarAnalisis();
  } catch (e) { toast(e.message || 'No se pudo unir'); }
}

function iniciarAnalisis() {
  $('#btnUnir').onclick = () => {
    const de = $('#unirDe').value, a = $('#unirA').value;
    if (!de || !a || de === a) return toast('Elige dos nombres distintos');
    unirLugares([{ de, a }]);
  };
  segmento('#anPer', v => { AN.per = v; pintarAnalisis(); });
  segmento('#anAmb', v => { AN.ambito = v; pintarAnalisis(); });
  $('#anTasa').onchange = () => { const v = Number($('#anTasa').value); if (v > 0) { LS.set('tasa', v); pintarAnalisis(); } };
}
