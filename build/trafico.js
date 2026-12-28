// Impossible Mission (C64) — build/trafico.js generado por tools/build-web.mjs desde src/ui/traffic-page.js. No editar.
(() => {
  // src/ui/account.js
  var GSI_SRC = "https://accounts.google.com/gsi/client";
  var ACCOUNT_KEY = "impossible-mission-c64.account.v1";
  function decodeJwt(token) {
    const part = String(token || "").split(".")[1];
    if (!part) throw new Error("no es un token");
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function profileFromToken(token, clientId, now = Date.now()) {
    const p = decodeJwt(token);
    if (!p || !p.sub) throw new Error("el token no trae la cuenta");
    if (clientId && p.aud !== clientId) throw new Error("el token es de otra aplicación");
    if (!/^(https:\/\/)?accounts\.google\.com$/.test(p.iss || "")) throw new Error("el token no es de Google");
    if (p.exp && p.exp * 1e3 < now - 6e4) throw new Error("el token está vencido");
    const name = String(p.name || p.given_name || "Agente");
    return { sub: String(p.sub), name, first: String(p.given_name || name.split(" ")[0]), picture: p.picture ? String(p.picture) : null };
  }
  function localhostUrl(loc) {
    if (!/^https?:$/.test(loc.protocol) || !/^(127\.0\.0\.1|\[::1\])$/.test(loc.hostname)) return null;
    return `${loc.protocol}//localhost${loc.port ? ":" + loc.port : ""}${loc.pathname}${loc.search}${loc.hash}`;
  }
  function loadProfile() {
    try {
      const p = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null");
      return p && typeof p.sub === "string" ? p : null;
    } catch {
      return null;
    }
  }
  function storeProfile(p) {
    try {
      if (p) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(p));
      else localStorage.removeItem(ACCOUNT_KEY);
    } catch {
    }
  }
  function loadScript(src, timeout = 15e3) {
    return new Promise((ok, fail) => {
      if (window.google?.accounts?.id) {
        ok();
        return;
      }
      const s = document.createElement("script");
      const timer = setTimeout(() => fail(new Error("Google no respondió")), timeout);
      s.src = src;
      s.async = true;
      s.defer = true;
      s.onload = () => {
        clearTimeout(timer);
        ok();
      };
      s.onerror = () => {
        clearTimeout(timer);
        fail(new Error("no se pudo cargar el acceso de Google (¿un bloqueador de anuncios?)"));
      };
      document.head.appendChild(s);
    });
  }
  async function findClientId() {
    const meta = document.querySelector('meta[name="google-client-id"]')?.content?.trim();
    if (meta) return meta;
    try {
      const r = await fetch("api/config", { cache: "no-store" });
      if (!r.ok) return null;
      const cfg = await r.json();
      return typeof cfg.googleClientId === "string" && cfg.googleClientId.trim() ? cfg.googleClientId.trim() : null;
    } catch {
      return null;
    }
  }
  var Account = class {
    constructor({ onChange = () => {
    } } = {}) {
      this.onChange = onChange;
      this.profile = loadProfile();
      this.clientId = null;
      this.ready = false;
      this.reason = null;
      this.error = null;
      this.redirect = null;
      this.admin = false;
      this.onSession = null;
    }
    changed() {
      try {
        this.onChange(this);
      } catch {
      }
    }
    async init() {
      const server = this.profile ? this.checkServer() : null;
      if (!/^https?:$/.test(location.protocol)) {
        this.reason = "Para entrar con Google, abrí el juego desde el sitio o con npm start (no desde el archivo).";
        this.changed();
        return this;
      }
      this.clientId = await findClientId();
      if (!this.clientId) {
        this.reason = "Falta configurar el acceso con Google en el servidor (GOOGLE_CLIENT_ID, ver .env.example).";
        this.changed();
        return this;
      }
      this.redirect = localhostUrl(location);
      if (this.redirect) {
        this.reason = "Google acepta esta página en localhost: abrila ahí para entrar.";
        this.changed();
        return this;
      }
      try {
        await loadScript(GSI_SRC);
        window.google.accounts.id.initialize({
          client_id: this.clientId,
          callback: (r) => this.signedIn(r && r.credential),
          // Quien ya había entrado vuelve a entrar solo (Google no pregunta), para abrir la sesión del servidor.
          auto_select: !!this.profile,
          cancel_on_tap_outside: true,
          context: "signin",
          use_fedcm_for_prompt: true
        });
        this.ready = true;
        this.reason = null;
        if (server && await server === "none" && this.profile) {
          try {
            window.google.accounts.id.prompt();
          } catch {
          }
        }
      } catch (err) {
        this.reason = `No se pudo conectar con Google: ${err.message}.`;
      }
      this.changed();
      return this;
    }
    signedIn(token) {
      try {
        this.profile = profileFromToken(token, this.clientId);
        this.error = null;
        storeProfile(this.profile);
        this.enterServer(token);
      } catch (err) {
        this.error = `No se pudo entrar: ${err.message}.`;
      }
      this.changed();
    }
    // La sesión del servidor del juego (tools/trafico/index.mjs). Sin servidor, o sin el tráfico, no pasa nada.
    async server(path, body) {
      if (!/^https?:$/.test(location.protocol)) return null;
      try {
        const r = await fetch(path, body === void 0 ? { cache: "no-store", credentials: "same-origin" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
        return r.ok ? await r.json() : null;
      } catch {
        return null;
      }
    }
    async enterServer(token) {
      const yo = await this.server("api/entrar", { credential: token });
      if (!yo || !this.profile) return;
      this.admin = !!yo.admin;
      this.onSession?.();
      this.changed();
    }
    // Al volver: si el servidor todavía tiene la sesión de esta misma cuenta (y si es la del administrador).
    // 'ok' (la tiene), 'none' (no la tiene: hay que volver a entrar) o null (un servidor sin sesiones).
    async checkServer() {
      const yo = await this.server("api/yo");
      const admin = !!(yo && yo.admin && this.profile && yo.sub === this.profile.sub);
      if (admin !== this.admin) {
        this.admin = admin;
        this.changed();
      }
      if (!yo) return null;
      return yo.sesion && this.profile && yo.sub === this.profile.sub ? "ok" : "none";
    }
    // El botón oficial de Google, dibujado por Google en el elemento: el de "Acceder con Google" o, icon, sólo la G
    // (para el celular). En el tema oscuro de Google (filled_black), que va con la página.
    renderButton(el, { size = "medium", icon = false } = {}) {
      if (!el || !this.ready || !window.google?.accounts?.id) return false;
      el.innerHTML = "";
      window.google.accounts.id.renderButton(el, icon ? { type: "icon", theme: "filled_black", size, shape: "circle" } : { type: "standard", theme: "filled_black", size, text: "signin_with", shape: "pill", logo_alignment: "left", locale: "es-419" });
      return true;
    }
    signOut() {
      try {
        window.google?.accounts?.id?.disableAutoSelect();
      } catch {
      }
      this.server("api/salir", {});
      this.profile = null;
      this.admin = false;
      this.error = null;
      storeProfile(null);
      this.changed();
    }
  };

  // src/ui/account-view.js
  var escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var avatarHtml = (p) => {
    const initial = `<span class="account-initial" aria-hidden="true">${escapeHtml((p.first || p.name || "?").trim().charAt(0).toUpperCase() || "?")}</span>`;
    if (!p.picture) return `<span class="account-avatar">${initial}</span>`;
    return `<span class="account-avatar"><img src="${escapeHtml(p.picture)}" alt="" referrerpolicy="no-referrer"
    onerror="this.remove()">${initial}</span>`;
  };
  function createAccountView(account2, { openSaves = null } = {}) {
    const view2 = { account: account2, openSaves, onChange: null };
    let drawn = null;
    view2.render = () => {
      for (const el of document.querySelectorAll("[data-admin]")) el.classList.toggle("d-none", !account2.admin);
      const box = document.getElementById("account-area"), mini = document.getElementById("account-mini");
      const p = account2.profile;
      const key = p ? `cuenta:${p.sub}:${p.name}:${p.picture}` : account2.ready ? "google" : "nada";
      if (key === drawn) return;
      drawn = key;
      if (box) {
        if (p) {
          box.innerHTML = `<span class="account-chip" title="${escapeHtml(p.name)}">${avatarHtml(p)}<span class="account-name">${escapeHtml(p.name)}</span></span>
          <button type="button" class="btn btn-sm btn-outline-light account-out" data-signout>Salir</button>`;
        } else if (account2.ready) {
          box.innerHTML = '<div class="account-google"></div>';
          account2.renderButton(box.firstElementChild, { size: "medium" });
        } else box.innerHTML = "";
      }
      if (mini) {
        if (p) {
          mini.innerHTML = `<button type="button" class="account-mini" data-open-saves aria-label="${escapeHtml(p.name)}: tus partidas">
          ${avatarHtml(p)}<span class="account-mini-name">${escapeHtml(p.first)}</span></button>`;
        } else if (account2.ready) {
          mini.innerHTML = '<div class="account-google-icon"></div>';
          account2.renderButton(mini.firstElementChild, { size: "medium", icon: true });
        } else mini.innerHTML = "";
      }
    };
    document.addEventListener("click", (e) => {
      const t = e.target.closest?.("[data-signout], [data-open-saves]");
      if (!t) return;
      if (t.matches("[data-signout]")) account2.signOut();
      else view2.openSaves?.();
    });
    account2.onChange = () => {
      view2.render();
      view2.onChange?.();
    };
    view2.render();
    return view2;
  }

  // src/ui/traffic-charts.js
  var NS = "http://www.w3.org/2000/svg";
  var svg = (tag, attrs = {}, parent = null) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== void 0 && v !== null) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };
  var h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === void 0 || v === null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== void 0 && kid !== false) e.append(kid.nodeType ? kid : String(kid));
    return e;
  };
  function niceScale(max) {
    const m = Math.max(1, max);
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1e3, 2e3, 2500, 5e3, 1e4].find((s) => m / s <= 4) || Math.ceil(m / 4);
    const top = Math.ceil(m / step) * step;
    const ticks = [];
    for (let v = 0; v <= top; v += step) ticks.push(v);
    return { max: top, ticks };
  }
  var fmtN = (n) => n.toLocaleString("es-AR");
  var hhmm = (minute) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  function makeTooltip(box) {
    const tip = h("div", { class: "tr-tip", role: "status", "aria-live": "polite", hidden: true });
    box.appendChild(tip);
    return {
      show(x, y, title, rows) {
        tip.replaceChildren(
          h("div", { class: "tr-tip-title", text: title }),
          ...rows.map((r) => h(
            "div",
            { class: "tr-tip-row" },
            h("span", { class: `tr-key ${r.shape || "line"}`, style: `--c:${r.color}` }),
            h("strong", { text: r.value }),
            h("span", { text: r.name })
          ))
        );
        tip.hidden = false;
        const bw = box.clientWidth, tw = tip.offsetWidth;
        tip.style.left = `${Math.min(Math.max(x - tw / 2, 4), bw - tw - 4)}px`;
        tip.style.top = `${Math.max(y - tip.offsetHeight - 12, 4)}px`;
      },
      hide() {
        tip.hidden = true;
      }
    };
  }
  function legend(items) {
    return h("div", { class: "tr-legend" }, items.map((i) => h(
      "span",
      { class: "tr-legend-item" },
      h("span", { class: `tr-key ${i.shape || "line"}`, style: `--c:${i.color}` }),
      h("span", { text: i.name })
    )));
  }
  function tableView(caption, head, rows, { open = false } = {}) {
    return h(
      "details",
      { class: "tr-tabla", open },
      h("summary", { text: "Ver tabla" }),
      h("div", { class: "table-responsive" }, h(
        "table",
        { class: "table table-sm table-dark tr-table mb-0", "aria-label": caption },
        h("thead", {}, h("tr", {}, head.map((c) => h("th", { scope: "col", text: c })))),
        h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c, i) => h(i ? "td" : "th", i ? { text: c } : { scope: "row", text: c })))))
      ))
    );
  }
  var BUCKET = 5;
  function dayChart(box, { serie, until = 1440, series, title }) {
    box.replaceChildren();
    const buckets = Math.ceil(until / BUCKET);
    const values = series.map(() => new Array(Math.max(buckets, 1)).fill(0));
    for (const row of serie) {
      const b = Math.floor(row[0] / BUCKET);
      if (b >= buckets) continue;
      series.forEach((s2, i) => {
        values[i][b] = Math.max(values[i][b], row[s2.index] || 0);
      });
    }
    const W = Math.max(box.clientWidth || 600, 280), H = 230, L = 34, R = 14, T = 22, B = 26;
    const pw = W - L - R, ph = H - T - B;
    const peakV = Math.max(0, ...values[0]);
    const scale = niceScale(Math.max(...values.map((v) => Math.max(0, ...v))));
    const x = (b) => L + (b * BUCKET + BUCKET / 2) / 1440 * pw;
    const y = (v) => T + ph - v / scale.max * ph;
    const peakB = values[0].indexOf(peakV);
    const desc = peakV ? `${title}: pico de ${fmtN(peakV)} a las ${hhmm(peakB * BUCKET)}.` : `${title}: no hubo nadie.`;
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "tr-svg", role: "img", tabindex: 0, "aria-label": desc });
    for (const v of scale.ticks) {
      svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? "tr-grid" : "tr-axis" }, s);
      svg("text", { x: L - 6, y: y(v) + 4, class: "tr-tick", "text-anchor": "end" }, s).textContent = fmtN(v);
    }
    const every = pw < 360 ? 6 : 3;
    for (let hr = 0; hr <= 24; hr += every) {
      svg("text", { x: L + hr / 24 * pw, y: H - 8, class: "tr-tick", "text-anchor": hr === 0 ? "start" : hr === 24 ? "end" : "middle" }, s).textContent = `${hr} h`;
    }
    const path = (v) => v.map((val, b) => `${b ? "L" : "M"}${x(b).toFixed(1)},${y(val).toFixed(1)}`).join("");
    series.forEach((ser, i) => {
      if (ser.area && values[i].length > 1) {
        svg("path", { d: `${path(values[i])}L${x(values[i].length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`, fill: ser.color, "fill-opacity": 0.1, stroke: "none" }, s);
      }
    });
    series.forEach((ser, i) => {
      if (values[i].length === 1) svg("circle", { cx: x(0), cy: y(values[i][0]), r: 4, fill: ser.color, class: "tr-dot" }, s);
      else svg("path", { d: path(values[i]), fill: "none", stroke: ser.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, s);
    });
    if (peakV) {
      const px = x(peakB), py = y(peakV);
      svg("circle", { cx: px, cy: py, r: 4, fill: series[0].color, class: "tr-dot" }, s);
      const anchor = px < L + 40 ? "start" : px > W - R - 40 ? "end" : "middle";
      svg("text", { x: px, y: py - 9, class: "tr-label", "text-anchor": anchor }, s).textContent = `Pico ${fmtN(peakV)}`;
    }
    const cross = svg("line", { y1: T, y2: T + ph, class: "tr-cross", visibility: "hidden" }, s);
    const dots = series.map((ser) => svg("circle", { r: 4, fill: ser.color, class: "tr-dot", visibility: "hidden" }, s));
    const hit = svg("rect", { x: L, y: T, width: pw, height: ph, fill: "transparent" }, s);
    box.appendChild(s);
    const tip = makeTooltip(box);
    let at = null;
    const show = (b) => {
      at = Math.max(0, Math.min(values[0].length - 1, b));
      const cx = x(at);
      cross.setAttribute("x1", cx);
      cross.setAttribute("x2", cx);
      cross.setAttribute("visibility", "visible");
      dots.forEach((d, i) => {
        d.setAttribute("cx", cx);
        d.setAttribute("cy", y(values[i][at]));
        d.setAttribute("visibility", "visible");
      });
      const from = at * BUCKET;
      tip.show(
        cx,
        Math.min(...series.map((_, i) => y(values[i][at]))),
        `${hhmm(from)} a ${hhmm(Math.min(from + BUCKET, 1440))}`,
        series.map((ser, i) => ({ color: ser.color, name: ser.name, value: fmtN(values[i][at]) }))
      );
    };
    const hide = () => {
      at = null;
      cross.setAttribute("visibility", "hidden");
      dots.forEach((d) => d.setAttribute("visibility", "hidden"));
      tip.hide();
    };
    const toBucket = (e) => {
      const r = s.getBoundingClientRect();
      const px = (e.clientX - r.left) * (W / r.width);
      return Math.round((px - L) / pw * 1440 / BUCKET - 0.5);
    };
    hit.addEventListener("pointermove", (e) => show(toBucket(e)));
    hit.addEventListener("pointerdown", (e) => show(toBucket(e)));
    hit.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "touch") hide();
    });
    s.addEventListener("focus", () => show(peakV ? peakB : values[0].length - 1));
    s.addEventListener("blur", hide);
    s.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -12, PageDown: 12 }[e.key];
      if (step) {
        e.preventDefault();
        show((at ?? 0) + step);
      } else if (e.key === "Home") {
        e.preventDefault();
        show(0);
      } else if (e.key === "End") {
        e.preventDefault();
        show(values[0].length - 1);
      }
    });
    box.appendChild(legend(series.map((ser) => ({ name: ser.name, color: ser.color }))));
    const hours = Math.ceil(until / 60);
    const rows = [];
    for (let hr = 0; hr < hours; hr++) {
      const vals = series.map((ser, i) => Math.max(0, ...values[i].slice(hr * 12, hr * 12 + 12)));
      rows.push([`${hhmm(hr * 60)} a ${hhmm(Math.min(hr * 60 + 60, 1440))}`, ...vals.map(fmtN)]);
    }
    box.appendChild(tableView(title, ["Hora", ...series.map((ser) => `${ser.name} (máximo)`)], rows));
  }
  function columnsChart(box, { days, stacks, title, unit = "", dateLabel, extraRows = null }) {
    box.replaceChildren();
    const W = Math.max(box.clientWidth || 600, 280), H = 210, L = 34, R = 10, T = 22, B = 26;
    const pw = W - L - R, ph = H - T - B;
    const totals = days.map((d) => stacks.reduce((a, st) => a + (d[st.key] || 0), 0));
    const scale = niceScale(Math.max(0, ...totals));
    const n = Math.max(days.length, 1), slot = pw / n;
    const bw = Math.max(1, Math.min(24, slot * 0.62));
    const y = (v) => T + ph - v / scale.max * ph;
    const top = totals.indexOf(Math.max(0, ...totals));
    const s = svg("svg", {
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      class: "tr-svg",
      role: "img",
      tabindex: 0,
      "aria-label": `${title}: ${days.length} días; el máximo, ${fmtN(totals[top] || 0)}${unit} (${days[top] ? dateLabel(days[top].dia) : "—"}).`
    });
    for (const v of scale.ticks) {
      svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? "tr-grid" : "tr-axis" }, s);
      svg("text", { x: L - 6, y: y(v) + 4, class: "tr-tick", "text-anchor": "end" }, s).textContent = fmtN(v);
    }
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 70))));
    days.forEach((d, i) => {
      if (i % every && i !== n - 1) return;
      if (i !== n - 1 && n - 1 - i < every / 2 && i !== 0) return;
      const cx = L + slot * (i + 0.5);
      svg("text", { x: cx, y: H - 8, class: "tr-tick", "text-anchor": i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle" }, s).textContent = dateLabel(d.dia, true);
    });
    const cols = days.map((d, i) => {
      const g = svg("g", { class: "tr-col" }, s);
      const cx = L + slot * (i + 0.5), x0 = cx - bw / 2;
      let base = y(0);
      const parts = stacks.map((st) => d[st.key] || 0);
      const lastNonZero = parts.reduce((a, v, j) => v > 0 ? j : a, -1);
      parts.forEach((v, j) => {
        if (!v) return;
        const hgt = v / scale.max * ph;
        const gap = j > 0 && parts.slice(0, j).some(Boolean) ? 2 : 0;
        const yTop = base - hgt, yBot = base - gap;
        if (yBot - yTop < 0.5) {
          base = yTop;
          return;
        }
        const r = j === lastNonZero ? Math.min(4, bw / 2, yBot - yTop) : 0;
        svg("path", { d: `M${x0},${yBot}L${x0},${yTop + r}Q${x0},${yTop} ${x0 + r},${yTop}L${x0 + bw - r},${yTop}Q${x0 + bw},${yTop} ${x0 + bw},${yTop + r}L${x0 + bw},${yBot}Z`, fill: stacks[j].color }, g);
        base = yTop;
      });
      return { g, cx, yTop: y(totals[i]) };
    });
    if (totals[top] > 0) {
      const c = cols[top];
      const anchor = c.cx < L + 30 ? "start" : c.cx > W - R - 30 ? "end" : "middle";
      svg("text", { x: c.cx, y: c.yTop - 7, class: "tr-label", "text-anchor": anchor }, s).textContent = fmtN(totals[top]);
    }
    const hit = svg("rect", { x: L, y: T, width: pw, height: ph, fill: "transparent" }, s);
    box.appendChild(s);
    const tip = makeTooltip(box);
    let at = null;
    const show = (i) => {
      at = Math.max(0, Math.min(n - 1, i));
      cols.forEach((c, j) => c.g.classList.toggle("is-on", j === at));
      const d = days[at];
      const rows = stacks.length > 1 ? [{ color: "transparent", shape: "none", name: "en total", value: `${fmtN(totals[at])}${unit}` }, ...stacks.map((st) => ({ color: st.color, shape: "rect", name: st.name, value: `${fmtN(d[st.key] || 0)}${unit}` }))] : [{ color: stacks[0].color, shape: "rect", name: stacks[0].name, value: `${fmtN(totals[at])}${unit}` }];
      tip.show(cols[at].cx, cols[at].yTop, dateLabel(d.dia), rows.concat(extraRows ? extraRows(d) : []));
    };
    const hide = () => {
      at = null;
      cols.forEach((c) => c.g.classList.remove("is-on"));
      tip.hide();
    };
    const toCol = (e) => {
      const r = s.getBoundingClientRect();
      return Math.floor(((e.clientX - r.left) * (W / r.width) - L) / slot);
    };
    hit.addEventListener("pointermove", (e) => show(toCol(e)));
    hit.addEventListener("pointerdown", (e) => show(toCol(e)));
    hit.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "touch") hide();
    });
    s.addEventListener("focus", () => show(n - 1));
    s.addEventListener("blur", hide);
    s.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }[e.key];
      if (step) {
        e.preventDefault();
        show((at ?? n - 1) + step);
      } else if (e.key === "Home") {
        e.preventDefault();
        show(0);
      } else if (e.key === "End") {
        e.preventDefault();
        show(n - 1);
      }
    });
    if (stacks.length > 1) box.appendChild(legend(stacks.map((st) => ({ name: st.name, color: st.color, shape: "rect" }))));
  }

  // src/ui/traffic-page.js
  var $ = (id) => document.getElementById(id);
  var cssVar = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();
  var colors = () => ({ s1: cssVar("--tr-s1") || "#338ced", s2: cssVar("--tr-s2") || "#e76624", ctx: cssVar("--tr-context") || "#9c9c9c", surface: cssVar("--tr-surface") || "#121828" });
  var REFRESH = 15e3;
  var state = { dia: null, periodo: "30", data: null, loading: false, map: null, layers: null, fitted: false, denied: false };
  var fmtN2 = (n) => (n || 0).toLocaleString("es-AR");
  var dur = (sec) => {
    const s = Math.round(sec || 0);
    if (s < 60) return `${s} s`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")} min` : ""}`;
  };
  var WEEK = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  var fecha = (dia, short = false) => {
    const [y, m, d] = dia.split("-").map(Number);
    return short ? `${d}/${m}` : `${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}/${m}/${y}`;
  };
  var zona = () => state.data?.zona;
  var cuando = (t) => new Date(t).toLocaleString("es-AR", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zona() });
  var minutoAhora = (d) => {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: d.zona, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(d.ahora));
    const g = (k) => Number(p.find((x) => x.type === k)?.value || 0);
    return g("hour") * 60 + g("minute") + 1;
  };
  var lugarBase = (l) => {
    if (!l) return "Sin ubicación";
    return [l.ciudad, l.region && l.region !== l.ciudad ? l.region : null, l.pais && l.pais !== l.ciudad ? l.pais : null].filter(Boolean).join(", ");
  };
  var lugarTxt = (l) => lugarBase(l) + (l && l.fuente === "zona" ? " (por la zona horaria)" : "");
  var lugarCell = (l) => h(
    "span",
    { class: "tr-place" },
    lugarBase(l),
    l && l.fuente === "zona" ? h("span", { class: "tr-place-how", text: "por la zona horaria" }) : null
  );
  var addDays = (dia, n) => {
    const [y, m, d] = dia.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  };
  function personCell(p) {
    const el = h("span", { class: "tr-person" });
    if (p && p.nombre) {
      el.innerHTML = avatarHtml({ name: p.nombre, first: p.nombre, picture: p.foto });
      el.append(h("span", { class: "tr-person-name", text: p.nombre }));
    } else {
      el.append(h("span", { class: "tr-anon", "aria-hidden": "true" }), h(
        "span",
        { class: "tr-person-anon" },
        h("span", { class: "text-secondary", text: "Sin cuenta" }),
        p && p.ip ? h("span", { class: "tr-ip", text: p.ip }) : null
      ));
    }
    return el;
  }
  function tile(label, value, sub = null, hero = false) {
    return h(
      "div",
      { class: `tr-tile${hero ? " tr-hero" : ""}` },
      h("div", { class: "tr-tile-label", text: label }),
      h("div", { class: "tr-tile-value", text: value }),
      sub ? h("div", { class: "tr-tile-sub", text: sub }) : null
    );
  }
  function table(caption, head, rows, empty) {
    if (!rows.length) return h("p", { class: "tr-empty", text: empty });
    return h("div", { class: "table-responsive" }, h(
      "table",
      { class: "table table-sm table-dark tr-table align-middle mb-0", "aria-label": caption },
      h("thead", {}, h("tr", {}, head.map((c) => h("th", { scope: "col", text: c })))),
      h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, c)))))
    ));
  }
  function renderAhora(v) {
    $("tr-ahora-kpis").replaceChildren(
      tile("Jugando ahora", fmtN2(v.jugando), `de ${fmtN2(v.enLaPagina)} en la página`, true),
      tile("En la página", fmtN2(v.enLaPagina)),
      tile("Con cuenta de Google", fmtN2(v.conCuenta)),
      tile("En el celular", fmtN2(v.celular)),
      tile("Lugares", fmtN2(v.lugares.length))
    );
    const estado = (s) => s.jugando ? "Jugando" : s.visible ? "En la página" : "En otra pestaña";
    $("tr-ahora-tabla").replaceChildren(table(
      "Quiénes están ahora",
      ["Persona", "Lugar", "Estado", "Desde hace", "Dispositivo", "Idioma"],
      v.sesiones.map((s) => [
        personCell(s),
        lugarCell(s.lugar),
        h("span", { class: `tr-state${s.jugando ? " is-on" : ""}`, text: estado(s) }),
        dur(s.segundos),
        s.celular ? "Celular" : "Computadora",
        s.idioma || "—"
      ]),
      "Ahora no hay nadie en la página."
    ));
  }
  function renderMapa(d) {
    const box = $("tr-mapa"), c = colors();
    const byKey = /* @__PURE__ */ new Map();
    for (const l of d.historia.lugares) byKey.set(l.clave, { ...l, ahora: 0, nombres: [] });
    for (const s of d.vivo.sesiones) {
      if (!s.lugar) continue;
      const e = byKey.get(s.lugar.clave) || { ...s.lugar, visitantes: 0, ahora: 0, nombres: [] };
      e.ahora++;
      if (s.nombre) e.nombres.push(s.nombre);
      byKey.set(s.lugar.clave, e);
    }
    const places = [...byKey.values()].sort((a, b) => b.ahora - a.ahora || b.visitantes - a.visitantes);
    if (!window.L) {
      box.replaceChildren(h("p", { class: "tr-empty", text: "No se pudo cargar el mapa (Leaflet, de unpkg.com). Los lugares están en la tabla de abajo." }));
    } else {
      const L = window.L;
      if (!state.map) {
        state.map = L.map(box, { worldCopyJump: true, minZoom: 1, maxZoom: 12, scrollWheelZoom: false }).setView([-20, -40], 2);
        state.map.on("click focus", () => state.map.scrollWheelZoom.enable());
        state.map.on("mouseout blur", () => state.map.scrollWheelZoom.disable());
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          className: "tr-tiles",
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        }).addTo(state.map);
        state.layers = { antes: L.layerGroup().addTo(state.map), ahora: L.layerGroup().addTo(state.map) };
        new ResizeObserver(() => state.map.invalidateSize()).observe(box);
      }
      state.layers.antes.clearLayers();
      state.layers.ahora.clearLayers();
      const r = (n) => Math.min(22, 4 + 3 * Math.sqrt(n));
      for (const p of [...places].reverse()) {
        const live = p.ahora > 0;
        const m = L.circleMarker([p.lat, p.lon], { radius: r(live ? p.ahora : p.visitantes), color: c.surface, weight: 2, fillColor: live ? c.s1 : c.ctx, fillOpacity: live ? 0.95 : 0.7 });
        const tip = h(
          "div",
          { class: "tr-map-tip" },
          h("strong", { text: lugarTxt(p) }),
          h("div", { text: `${live ? `Ahora: ${fmtN2(p.ahora)} · ` : ""}Alguna vez: ${fmtN2(p.visitantes)} ${p.visitantes === 1 ? "navegador" : "navegadores"}` }),
          p.nombres.length ? h("div", { text: p.nombres.join(", ") }) : null
        );
        m.bindTooltip(tip, { direction: "top", offset: [0, -4] });
        (live ? state.layers.ahora : state.layers.antes).addLayer(m);
      }
      if (!state.fitted && places.length) {
        state.fitted = true;
        state.map.fitBounds(L.latLngBounds(places.map((p) => [p.lat, p.lon])).pad(0.3), { maxZoom: 5 });
      }
    }
    $("tr-mapa-tabla").replaceChildren(tableView(
      "Lugares",
      ["Lugar", "Ahora", "Alguna vez (navegadores)", "Cómo se ubicó"],
      places.map((p) => [lugarBase(p), fmtN2(p.ahora), fmtN2(p.visitantes), p.fuente === "ip" ? "Por la IP" : "Por la zona horaria"])
    ));
  }
  function renderDia(d, data) {
    const c = colors();
    $("tr-dia-titulo").textContent = `${fecha(d.dia)}${d.esHoy ? " (hoy)" : ""}`;
    $("tr-dia-kpis").replaceChildren(
      tile("Visitantes", fmtN2(d.visitantes), d.celular ? `${fmtN2(d.celular)} en el celular` : null),
      tile("Con cuenta de Google", fmtN2(d.conCuenta)),
      tile("Pico al mismo tiempo", fmtN2(d.pico.n), d.pico.n ? `a las ${hhmm(d.pico.minuto)}` : null),
      tile("Sesiones", fmtN2(d.sesiones)),
      tile("Tiempo en el sitio", dur(d.segundos))
    );
    dayChart($("tr-dia-grafico"), {
      serie: d.serie,
      until: d.esHoy ? minutoAhora(data) : 1440,
      title: `Personas al mismo tiempo, ${fecha(d.dia)}`,
      series: [{ name: "En la página", color: c.s1, index: 1, area: true }, { name: "Jugando", color: c.s2, index: 2 }]
    });
    $("tr-dia-usuarios").replaceChildren(table(
      "Quiénes entraron con Google ese día",
      ["Persona", "Lugar", "Sesiones", "Tiempo", "Última vez"],
      d.usuarios.map((u) => [personCell(u), lugarCell(u.lugar), fmtN2(u.sesiones), dur(u.segundos), u.ultima ? cuando(u.ultima) : "—"]),
      "Ese día nadie entró con Google."
    ));
    $("tr-dia-sincuenta").replaceChildren(table(
      "Los que no entraron con Google ese día",
      ["IP", "Lugar", "Dispositivo", "Sesiones", "Tiempo", "Última vez"],
      (d.sinCuenta || []).map((v) => [
        h("span", { class: "tr-ip-cell", text: v.ip || "—" }),
        lugarCell(v.lugar),
        v.celular ? "Celular" : "Computadora",
        fmtN2(v.sesiones),
        dur(v.segundos),
        v.ultima ? cuando(v.ultima) : "—"
      ]),
      "Ese día no vino nadie sin cuenta."
    ));
    $("tr-dia-lugares").replaceChildren(table(
      "De dónde vinieron ese día",
      ["Lugar", "Navegadores"],
      d.lugares.slice(0, 12).map((l) => [lugarCell(l), fmtN2(l.visitantes)]),
      "Sin lugares ese día."
    ));
  }
  function renderPeriodo(data) {
    const c = colors(), key = state.periodo, p = data.periodos[key];
    const nombre = { 7: "Los últimos 7 días", 30: "Los últimos 30 días", 90: "Los últimos 90 días", todo: "Desde el principio" }[key];
    $("tr-periodo-titulo").textContent = `${nombre} (${fecha(p.desde, true)} al ${fecha(p.hasta, true)})`;
    $("tr-periodo-kpis").replaceChildren(
      tile("Visitantes", fmtN2(p.visitantes), "navegadores distintos"),
      tile("Con cuenta de Google", fmtN2(p.conCuenta)),
      tile("Días con visitas", fmtN2(p.dias)),
      tile("Sesiones", fmtN2(p.sesiones)),
      tile("Tiempo en el sitio", dur(p.segundos)),
      tile("Pico al mismo tiempo", fmtN2(p.pico?.n || 0), p.pico ? `${fecha(p.pico.dia, true)} a las ${hhmm(p.pico.minuto ?? 0)}` : null)
    );
    const byDay = new Map(data.dias.map((x) => [x.dia, x]));
    const days = [];
    for (let k = p.desde; k <= p.hasta && days.length < 4e3; k = addDays(k, 1)) {
      const x = byDay.get(k) || { visitantes: 0, conCuenta: 0, sesiones: 0, segundos: 0, pico: 0, picoMinuto: null };
      days.push({ dia: k, conCuenta: x.conCuenta, sinCuenta: Math.max(0, x.visitantes - x.conCuenta), visitantes: x.visitantes, pico: x.pico, picoMinuto: x.picoMinuto, sesiones: x.sesiones, segundos: x.segundos });
    }
    const visBox = $("tr-periodo-visitantes"), picoBox = $("tr-periodo-pico");
    columnsChart(visBox, {
      days,
      title: "Visitantes por día",
      dateLabel: fecha,
      stacks: [{ key: "conCuenta", name: "Con cuenta de Google", color: c.s2 }, { key: "sinCuenta", name: "Sin cuenta", color: c.s1 }]
    });
    visBox.appendChild(tableView(
      "Visitantes por día",
      ["Día", "Visitantes", "Con cuenta", "Sin cuenta", "Sesiones", "Tiempo en el sitio"],
      [...days].reverse().map((x) => [fecha(x.dia), fmtN2(x.visitantes), fmtN2(x.conCuenta), fmtN2(x.sinCuenta), fmtN2(x.sesiones), dur(x.segundos)])
    ));
    columnsChart(picoBox, {
      days,
      title: "Pico al mismo tiempo, por día",
      dateLabel: fecha,
      stacks: [{ key: "pico", name: "al mismo tiempo", color: c.s1 }],
      extraRows: (x) => x.pico ? [{ color: "transparent", shape: "none", name: "la hora", value: hhmm(x.picoMinuto ?? 0) }] : []
    });
    picoBox.appendChild(tableView(
      "Pico al mismo tiempo, por día",
      ["Día", "Pico", "A las"],
      [...days].reverse().map((x) => [fecha(x.dia), fmtN2(x.pico), x.pico ? hhmm(x.picoMinuto ?? 0) : "—"])
    ));
    const users = data.historia.usuarios.filter((u) => key === "todo" || u.ultimaDia >= p.desde);
    $("tr-periodo-usuarios").replaceChildren(table(
      "Quiénes entraron con Google",
      ["Persona", "Lugar", "Primera vez", "Última vez", "Sesiones", "Tiempo"],
      users.map((u) => [personCell(u), lugarCell(u.lugar), cuando(u.primera), cuando(u.ultima), fmtN2(u.sesiones), dur(u.segundos)]),
      "Nadie entró con Google en este período."
    ));
  }
  function renderFiltros(data) {
    const input = $("f-dia");
    input.min = data.primerDia;
    input.max = data.hoy;
    input.value = data.dia.dia;
    $("f-dia-ant").disabled = data.dia.dia <= data.primerDia;
    $("f-dia-sig").disabled = data.dia.dia >= data.hoy;
    for (const b of document.querySelectorAll("[data-periodo]")) b.setAttribute("aria-pressed", String(b.dataset.periodo === state.periodo));
    for (const b of document.querySelectorAll("[data-dia]")) {
      const want = b.dataset.dia === "hoy" ? data.hoy : addDays(data.hoy, -1);
      b.setAttribute("aria-pressed", String(data.dia.dia === want));
    }
  }
  function render(data) {
    state.data = data;
    $("tr-aviso").classList.add("d-none");
    $("tr-contenido").classList.remove("d-none");
    renderAhora(data.vivo);
    renderMapa(data);
    renderFiltros(data);
    renderDia(data.dia, data);
    renderPeriodo(data);
    $("tr-estado").textContent = `Actualizado a las ${new Date(data.ahora).toLocaleTimeString("es-AR", { hourCycle: "h23", timeZone: data.zona })}; se actualiza cada 15 segundos. Horas de ${data.zona.replace(/_/g, " ")}.`;
  }
  function aviso(text, { hide = true } = {}) {
    const el = $("tr-aviso");
    el.textContent = text;
    el.classList.remove("d-none");
    if (hide) {
      $("tr-contenido").classList.add("d-none");
      state.data = null;
    }
  }
  async function load() {
    if (state.loading) return;
    state.loading = true;
    document.body.classList.add("tr-cargando");
    try {
      const r = await fetch(`api/trafico${state.dia ? `?dia=${encodeURIComponent(state.dia)}` : ""}`, { cache: "no-store", credentials: "same-origin" });
      if (r.status === 404 || r.status === 401 || r.status === 403) aviso("Página no encontrada: la sesión del administrador se cerró. Volvé a entrar con Google desde el juego.");
      else if (!r.ok) aviso(`El servidor respondió ${r.status}; se vuelve a probar en un rato.`, { hide: !state.data });
      else render(await r.json());
    } catch {
      aviso(/^https?:$/.test(location.protocol) ? "No se pudo conectar con el servidor; se vuelve a probar en un rato." : "Abrí la página desde el sitio o con npm start.", { hide: !state.data });
    } finally {
      state.loading = false;
      document.body.classList.remove("tr-cargando");
    }
  }
  $("f-dia").addEventListener("change", (e) => {
    if (e.target.value) {
      state.dia = e.target.value;
      load();
    }
  });
  $("f-dia-ant").addEventListener("click", () => {
    if (state.data) {
      state.dia = addDays(state.data.dia.dia, -1);
      load();
    }
  });
  $("f-dia-sig").addEventListener("click", () => {
    if (state.data) {
      state.dia = addDays(state.data.dia.dia, 1);
      load();
    }
  });
  for (const b of document.querySelectorAll("[data-dia]")) b.addEventListener("click", () => {
    if (!state.data) return;
    state.dia = b.dataset.dia === "hoy" ? null : addDays(state.data.hoy, -1);
    load();
  });
  for (const b of document.querySelectorAll("[data-periodo]")) b.addEventListener("click", () => {
    state.periodo = b.dataset.periodo;
    if (state.data) {
      renderFiltros(state.data);
      renderPeriodo(state.data);
    }
  });
  var resizeTimer = 0;
  var lastWidth = 0;
  new ResizeObserver((entries) => {
    const w = Math.round(entries[0].contentRect.width);
    if (w === lastWidth) return;
    lastWidth = w;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (state.data) {
        renderDia(state.data.dia, state.data);
        renderPeriodo(state.data);
      }
    }, 150);
  }).observe($("tr-contenido"));
  var account = new Account();
  var view = createAccountView(account, { openSaves: () => {
    location.href = "index.html";
  } });
  view.onChange = () => load();
  account.init().catch(() => {
  });
  load();
  setInterval(() => {
    if (document.visibilityState === "visible") load();
  }, REFRESH);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") load();
  });
})();
