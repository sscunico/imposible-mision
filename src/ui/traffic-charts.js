// Los gráficos de la página Tráfico (src/ui/traffic-page.js), en SVG y sin bibliotecas: la gente al mismo tiempo a lo
// largo de un día (líneas) y un valor por día para la historia (columnas, apiladas si son partes de un total). Marcas
// finas (líneas de 2 px, columnas de 24 px como mucho con la punta redondeada), una sola escala, la grilla apagada, un
// cartel al pasar el mouse (o con las flechas del teclado) y, debajo de cada gráfico, la tabla con los mismos datos.
// Los colores salen de las variables de styles.css (.trafico-page): --tr-s1, --tr-s2, --tr-surface...

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, parent = null) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
export const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid.nodeType ? kid : String(kid));
  return e;
};

// Marcas de la escala (números enteros, 5 como mucho) y su máximo.
export function niceScale(max) {
  const m = Math.max(1, max);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000].find(s => m / s <= 4) || Math.ceil(m / 4);
  const top = Math.ceil(m / step) * step;
  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  return { max: top, ticks };
}

const fmtN = n => n.toLocaleString('es-AR');
export const hhmm = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

// El cartel (uno por gráfico): el valor fuerte primero y el nombre de la serie después, con su rayita de color.
function makeTooltip(box) {
  const tip = h('div', { class: 'tr-tip', role: 'status', 'aria-live': 'polite', hidden: true });
  box.appendChild(tip);
  return {
    show(x, y, title, rows) {
      tip.replaceChildren(h('div', { class: 'tr-tip-title', text: title }),
        ...rows.map(r => h('div', { class: 'tr-tip-row' }, h('span', { class: `tr-key ${r.shape || 'line'}`, style: `--c:${r.color}` }),
          h('strong', { text: r.value }), h('span', { text: r.name }))));
      tip.hidden = false;
      const bw = box.clientWidth, tw = tip.offsetWidth;
      tip.style.left = `${Math.min(Math.max(x - tw / 2, 4), bw - tw - 4)}px`;
      tip.style.top = `${Math.max(y - tip.offsetHeight - 12, 4)}px`;
    },
    hide() { tip.hidden = true; },
  };
}

function legend(items) {
  return h('div', { class: 'tr-legend' }, items.map(i => h('span', { class: 'tr-legend-item' },
    h('span', { class: `tr-key ${i.shape || 'line'}`, style: `--c:${i.color}` }), h('span', { text: i.name }))));
}

// La tabla con los datos del gráfico (para leerlos sin mouse, o con un lector de pantalla).
export function tableView(caption, head, rows, { open = false } = {}) {
  return h('details', { class: 'tr-tabla', open },
    h('summary', { text: 'Ver tabla' }),
    h('div', { class: 'table-responsive' }, h('table', { class: 'table table-sm table-dark tr-table mb-0', 'aria-label': caption },
      h('thead', {}, h('tr', {}, head.map(c => h('th', { scope: 'col', text: c })))),
      h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', i ? { text: c } : { scope: 'row', text: c }))))))));
}

const BUCKET = 5;               // minutos por punto (el máximo de esos minutos)

// La gente al mismo tiempo durante un día: serie [[minuto, en la página, jugando], ...] (sólo los minutos con gente).
// until: hasta qué minuto dibujar (hoy: ahora). series: [{ name, color, index (1 o 2), area }].
export function dayChart(box, { serie, until = 1440, series, title }) {
  box.replaceChildren();
  const buckets = Math.ceil(until / BUCKET);
  const values = series.map(() => new Array(Math.max(buckets, 1)).fill(0));
  for (const row of serie) {
    const b = Math.floor(row[0] / BUCKET);
    if (b >= buckets) continue;
    series.forEach((s, i) => { values[i][b] = Math.max(values[i][b], row[s.index] || 0); });
  }
  const W = Math.max(box.clientWidth || 600, 280), H = 230, L = 34, R = 14, T = 22, B = 26;
  const pw = W - L - R, ph = H - T - B;
  const peakV = Math.max(0, ...values[0]);
  const scale = niceScale(Math.max(...values.map(v => Math.max(0, ...v))));
  const x = b => L + ((b * BUCKET + BUCKET / 2) / 1440) * pw;
  const y = v => T + ph - (v / scale.max) * ph;
  const peakB = values[0].indexOf(peakV);
  const desc = peakV ? `${title}: pico de ${fmtN(peakV)} a las ${hhmm(peakB * BUCKET)}.` : `${title}: no hubo nadie.`;
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'tr-svg', role: 'img', tabindex: 0, 'aria-label': desc });
  for (const v of scale.ticks) {
    svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'tr-grid' : 'tr-axis' }, s);
    svg('text', { x: L - 6, y: y(v) + 4, class: 'tr-tick', 'text-anchor': 'end' }, s).textContent = fmtN(v);
  }
  const every = pw < 360 ? 6 : 3;          // (en el celular, cada 6 horas: si no, se pisan)
  for (let hr = 0; hr <= 24; hr += every) {
    svg('text', { x: L + (hr / 24) * pw, y: H - 8, class: 'tr-tick', 'text-anchor': hr === 0 ? 'start' : hr === 24 ? 'end' : 'middle' }, s).textContent = `${hr} h`;
  }
  const path = v => v.map((val, b) => `${b ? 'L' : 'M'}${x(b).toFixed(1)},${y(val).toFixed(1)}`).join('');
  series.forEach((ser, i) => {
    if (ser.area && values[i].length > 1) {
      svg('path', { d: `${path(values[i])}L${x(values[i].length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`, fill: ser.color, 'fill-opacity': 0.1, stroke: 'none' }, s);
    }
  });
  series.forEach((ser, i) => {
    if (values[i].length === 1) svg('circle', { cx: x(0), cy: y(values[i][0]), r: 4, fill: ser.color, class: 'tr-dot' }, s);
    else svg('path', { d: path(values[i]), fill: 'none', stroke: ser.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, s);
  });
  // El pico, con su número (la única etiqueta sobre el dibujo).
  if (peakV) {
    const px = x(peakB), py = y(peakV);
    svg('circle', { cx: px, cy: py, r: 4, fill: series[0].color, class: 'tr-dot' }, s);
    const anchor = px < L + 40 ? 'start' : px > W - R - 40 ? 'end' : 'middle';
    svg('text', { x: px, y: py - 9, class: 'tr-label', 'text-anchor': anchor }, s).textContent = `Pico ${fmtN(peakV)}`;
  }
  // La línea que sigue al mouse (o a las flechas), con los valores de las dos series en ese momento.
  const cross = svg('line', { y1: T, y2: T + ph, class: 'tr-cross', visibility: 'hidden' }, s);
  const dots = series.map(ser => svg('circle', { r: 4, fill: ser.color, class: 'tr-dot', visibility: 'hidden' }, s));
  const hit = svg('rect', { x: L, y: T, width: pw, height: ph, fill: 'transparent' }, s);
  box.appendChild(s);
  const tip = makeTooltip(box);
  let at = null;
  const show = b => {
    at = Math.max(0, Math.min(values[0].length - 1, b));
    const cx = x(at);
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
    dots.forEach((d, i) => { d.setAttribute('cx', cx); d.setAttribute('cy', y(values[i][at])); d.setAttribute('visibility', 'visible'); });
    const from = at * BUCKET;
    tip.show(cx, Math.min(...series.map((_, i) => y(values[i][at]))), `${hhmm(from)} a ${hhmm(Math.min(from + BUCKET, 1440))}`,
      series.map((ser, i) => ({ color: ser.color, name: ser.name, value: fmtN(values[i][at]) })));
  };
  const hide = () => { at = null; cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); tip.hide(); };
  const toBucket = e => { const r = s.getBoundingClientRect(); const px = (e.clientX - r.left) * (W / r.width); return Math.round(((px - L) / pw) * 1440 / BUCKET - 0.5); };
  // Con el dedo: tocar (o arrastrar de costado) muestra el cartel, y queda al levantarlo para poder leerlo.
  hit.addEventListener('pointermove', e => show(toBucket(e)));
  hit.addEventListener('pointerdown', e => show(toBucket(e)));
  hit.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hide(); });
  s.addEventListener('focus', () => show(peakV ? peakB : values[0].length - 1));
  s.addEventListener('blur', hide);
  s.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key];
    if (step) { e.preventDefault(); show((at ?? 0) + step); }
    else if (e.key === 'Home') { e.preventDefault(); show(0); }
    else if (e.key === 'End') { e.preventDefault(); show(values[0].length - 1); }
  });
  box.appendChild(legend(series.map(ser => ({ name: ser.name, color: ser.color }))));
  // La tabla: el máximo de cada hora.
  const hours = Math.ceil(until / 60);
  const rows = [];
  for (let hr = 0; hr < hours; hr++) {
    const vals = series.map((ser, i) => Math.max(0, ...values[i].slice(hr * 12, hr * 12 + 12)));
    rows.push([`${hhmm(hr * 60)} a ${hhmm(Math.min(hr * 60 + 60, 1440))}`, ...vals.map(fmtN)]);
  }
  box.appendChild(tableView(title, ['Hora', ...series.map(ser => `${ser.name} (máximo)`)], rows));
}

// Un valor por día (columnas): days [{ dia, ... }], stacks [{ key, name, color }] (apiladas: partes de un total, de abajo
// hacia arriba). La columna más alta lleva su número; el resto, en el cartel y en la tabla.
export function columnsChart(box, { days, stacks, title, unit = '', dateLabel, extraRows = null }) {
  box.replaceChildren();
  const W = Math.max(box.clientWidth || 600, 280), H = 210, L = 34, R = 10, T = 22, B = 26;
  const pw = W - L - R, ph = H - T - B;
  const totals = days.map(d => stacks.reduce((a, st) => a + (d[st.key] || 0), 0));
  const scale = niceScale(Math.max(0, ...totals));
  const n = Math.max(days.length, 1), slot = pw / n;
  const bw = Math.max(1, Math.min(24, slot * 0.62));
  const y = v => T + ph - (v / scale.max) * ph;
  const top = totals.indexOf(Math.max(0, ...totals));
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'tr-svg', role: 'img', tabindex: 0,
    'aria-label': `${title}: ${days.length} días; el máximo, ${fmtN(totals[top] || 0)}${unit} (${days[top] ? dateLabel(days[top].dia) : '—'}).` });
  for (const v of scale.ticks) {
    svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'tr-grid' : 'tr-axis' }, s);
    svg('text', { x: L - 6, y: y(v) + 4, class: 'tr-tick', 'text-anchor': 'end' }, s).textContent = fmtN(v);
  }
  // Fechas: la primera, la última y algunas en el medio (que no se pisen).
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 70))));
  days.forEach((d, i) => {
    if (i % every && i !== n - 1) return;
    if (i !== n - 1 && n - 1 - i < every / 2 && i !== 0) return;
    const cx = L + slot * (i + 0.5);
    svg('text', { x: cx, y: H - 8, class: 'tr-tick', 'text-anchor': i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle' }, s).textContent = dateLabel(d.dia, true);
  });
  const cols = days.map((d, i) => {
    const g = svg('g', { class: 'tr-col' }, s);
    const cx = L + slot * (i + 0.5), x0 = cx - bw / 2;
    let base = y(0);
    const parts = stacks.map(st => d[st.key] || 0);
    const lastNonZero = parts.reduce((a, v, j) => (v > 0 ? j : a), -1);
    parts.forEach((v, j) => {
      if (!v) return;
      const hgt = (v / scale.max) * ph;
      const gap = j > 0 && parts.slice(0, j).some(Boolean) ? 2 : 0;       // 2 px del color del fondo entre partes
      const yTop = base - hgt, yBot = base - gap;
      if (yBot - yTop < 0.5) { base = yTop; return; }
      const r = j === lastNonZero ? Math.min(4, bw / 2, yBot - yTop) : 0;  // la punta redondeada; la base, recta
      svg('path', { d: `M${x0},${yBot}L${x0},${yTop + r}Q${x0},${yTop} ${x0 + r},${yTop}L${x0 + bw - r},${yTop}Q${x0 + bw},${yTop} ${x0 + bw},${yTop + r}L${x0 + bw},${yBot}Z`, fill: stacks[j].color }, g);
      base = yTop;
    });
    return { g, cx, yTop: y(totals[i]) };
  });
  if (totals[top] > 0) {
    const c = cols[top];
    const anchor = c.cx < L + 30 ? 'start' : c.cx > W - R - 30 ? 'end' : 'middle';
    svg('text', { x: c.cx, y: c.yTop - 7, class: 'tr-label', 'text-anchor': anchor }, s).textContent = fmtN(totals[top]);
  }
  const hit = svg('rect', { x: L, y: T, width: pw, height: ph, fill: 'transparent' }, s);
  box.appendChild(s);
  const tip = makeTooltip(box);
  let at = null;
  const show = i => {
    at = Math.max(0, Math.min(n - 1, i));
    cols.forEach((c, j) => c.g.classList.toggle('is-on', j === at));
    const d = days[at];
    const rows = stacks.length > 1
      ? [{ color: 'transparent', shape: 'none', name: 'en total', value: `${fmtN(totals[at])}${unit}` }, ...stacks.map(st => ({ color: st.color, shape: 'rect', name: st.name, value: `${fmtN(d[st.key] || 0)}${unit}` }))]
      : [{ color: stacks[0].color, shape: 'rect', name: stacks[0].name, value: `${fmtN(totals[at])}${unit}` }];
    tip.show(cols[at].cx, cols[at].yTop, dateLabel(d.dia), rows.concat(extraRows ? extraRows(d) : []));
  };
  const hide = () => { at = null; cols.forEach(c => c.g.classList.remove('is-on')); tip.hide(); };
  const toCol = e => { const r = s.getBoundingClientRect(); return Math.floor(((e.clientX - r.left) * (W / r.width) - L) / slot); };
  hit.addEventListener('pointermove', e => show(toCol(e)));
  hit.addEventListener('pointerdown', e => show(toCol(e)));
  hit.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hide(); });
  s.addEventListener('focus', () => show(n - 1));
  s.addEventListener('blur', hide);
  s.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }[e.key];
    if (step) { e.preventDefault(); show((at ?? n - 1) + step); }
    else if (e.key === 'Home') { e.preventDefault(); show(0); }
    else if (e.key === 'End') { e.preventDefault(); show(n - 1); }
  });
  if (stacks.length > 1) box.appendChild(legend(stacks.map(st => ({ name: st.name, color: st.color, shape: 'rect' }))));
}
