/* ════════════════════════════════════════════════════════════
   app.js — головний модуль
   ════════════════════════════════════════════════════════════ */

// ── API ───────────────────────────────────────────────────
const api = {
  async req(method, url, body) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
      });
    } catch {
      throw new Error("Сервер недоступний — запусти node server.js");
    }
    const j = await res
      .json()
      .catch(() => ({ success: false, error: `HTTP ${res.status}` }));
    if (!j.success) throw new Error(j.error || `HTTP ${res.status}`);
    return j.data;
  },
  get: (u) => api.req("GET", u),
  post: (u, b) => api.req("POST", u, b),
  put: (u, b) => api.req("PUT", u, b),
  del: (u) => api.req("DELETE", u),
};

// ── Services ──────────────────────────────────────────────
const svc = {
  alts: {
    all: () => api.get("/api/alternatives"),
    add: (n, d) => api.post("/api/alternatives", { name: n, description: d }),
    upd: (id, n, d) =>
      api.put(`/api/alternatives/${id}`, { name: n, description: d }),
    del: (id) => api.del(`/api/alternatives/${id}`),
  },
  crits: {
    all: () => api.get("/api/criteria"),
    add: (n, t, u, d) =>
      api.post("/api/criteria", { name: n, type: t, unit: u, description: d }),
    upd: (id, n, t, u, d) =>
      api.put(`/api/criteria/${id}`, {
        name: n,
        type: t,
        unit: u,
        description: d,
      }),
    del: (id) => api.del(`/api/criteria/${id}`),
  },
  evals: {
    all: () => api.get("/api/evaluations"),
    bulk: (cells) => api.put("/api/evaluations/bulk", { cells }),
  },
};

// ── Helpers ───────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const fmt = (n) => (typeof n === "number" ? n.toFixed(4) : n);

function toast(msg, type = "ok") {
  const el = Object.assign(document.createElement("div"), {
    className: `toast ${type}`,
    textContent: `${type === "ok" ? "● " : "✗ "}${msg}`,
  });
  $("toasts").appendChild(el);
  setTimeout(() => {
    el.style.cssText = "transition:opacity .3s;opacity:0";
    setTimeout(() => el.remove(), 300);
  }, 3000);
}
function loading(id, txt = "Запит до MySQL...") {
  $(id).innerHTML =
    `<div class="empty"><div class="spin"></div><div>${txt}</div></div>`;
}
function errBanner(id, msg) {
  $(id).innerHTML =
    `<div class="errbanner">✗ &nbsp;MySQL: ${esc(msg)} &nbsp;·&nbsp; Запусти <code>node server.js</code></div>`;
}
function dbStatus(state, txt) {
  $("db-dot").className = `dot ${state}`;
  Object.assign($("db-l"), { className: `db-l ${state}`, textContent: txt });
}

async function refreshStats() {
  try {
    const [a, c, e] = await Promise.all([
      svc.alts.all(),
      svc.crits.all(),
      svc.evals.all(),
    ]);
    const filled = e.filter((x) => x.value !== null && x.value !== "").length;
    $("k-alt").textContent = $("t-alt").textContent = a.length;
    $("k-crit").textContent = $("t-crit").textContent = c.length;
    $("k-eval").textContent = filled;
    $("k-sub").textContent = `of ${a.length * c.length} cells`;
    $("t-eval").textContent = `${filled}/${a.length * c.length}`;
  } catch {}
}

// ── Tabs ──────────────────────────────────────────────────
const TABS = ["banks", "criteria", "matrix", "analytics"];
function go(tab) {
  TABS.forEach((t) => {
    $(`pane-${t}`).style.display = t === tab ? "" : "none";
    $(`nb-${t}`).classList.toggle("on", t === tab);
  });
  if (tab === "matrix") renderMatrix();
  if (tab === "analytics") renderAnalytics();
}

// ── Modal ─────────────────────────────────────────────────
let _editId = null;
function closeModal() {
  $("overlay").style.display = "none";
  _editId = null;
}
document.addEventListener("keydown", (e) => e.key === "Escape" && closeModal());

async function submit(fn, msg, rerender) {
  const btn = $("msave");
  btn.disabled = true;
  btn.innerHTML = '<div class="spin"></div>';
  try {
    await fn();
    toast(`${msg} · MySQL OK`);
    closeModal();
    rerender();
  } catch (e) {
    toast(e.message, "err");
    btn.disabled = false;
    btn.innerHTML = "SAVE → MySQL";
  }
}

function renderCards(id, items, buildCard) {
  $(id).innerHTML = items.length
    ? `<div class="cards">${items.map(buildCard).join("")}</div>`
    : `<div class="empty"><div class="eg">—</div><div>Порожньо</div></div>`;
}

// ── Banks ─────────────────────────────────────────────────
async function renderBanks() {
  loading("bank-wrap");
  try {
    const items = await svc.alts.all();
    renderCards(
      "bank-wrap",
      items,
      (a, i) => `
      <div class="card">
        <div class="ch">
          <div>
            <div class="cidx">id:${a.id} · ALT-${String(i + 1).padStart(3, "0")}</div>
            <div class="cname">${esc(a.name)}</div>
          </div>
          <div class="cact">
            <button class="btn bgh sm" onclick="bankModal(${a.id})">EDIT</button>
            <button class="btn bdr sm" onclick="delBank(${a.id})">DEL</button>
          </div>
        </div>
        <div class="cdesc">${esc(a.description || "—")}</div>
      </div>`,
    );
    refreshStats();
  } catch (e) {
    errBanner("bank-wrap", e.message);
  }
}

function bankModal(id = null) {
  _editId = id;
  $("overlay").style.display = "flex";
  $("mtitle").textContent = id ? "EDIT BANK — UPDATE" : "NEW BANK — INSERT";
  $("mbody").innerHTML = `
    <div class="fg">
      <div class="fld ff"><label>Назва *</label><input id="fn" placeholder="ПриватБанк" autofocus></div>
      <div class="fld ff"><label>Опис</label><textarea id="fd" rows="3"></textarea></div>
    </div>
    <div class="fr">
      <button class="btn bgh" onclick="closeModal()">CANCEL</button>
      <button class="btn bgold" id="msave" onclick="saveBank()">SAVE → MySQL</button>
    </div>`;
  if (id)
    api.get(`/api/alternatives/${id}`).then((r) => {
      $("fn").value = r.name;
      $("fd").value = r.description || "";
    });
}
async function saveBank() {
  const n = $("fn").value.trim(),
    d = $("fd").value.trim();
  if (!n) return toast("Введіть назву", "err");
  await submit(
    () => (_editId ? svc.alts.upd(_editId, n, d) : svc.alts.add(n, d)),
    _editId ? "Банк оновлено" : "Банк додано",
    renderBanks,
  );
}
async function delBank(id) {
  if (!confirm("Видалити банк? (CASCADE)")) return;
  try {
    await svc.alts.del(id);
    toast("Банк видалено");
    renderBanks();
  } catch (e) {
    toast(e.message, "err");
  }
}

// ── Criteria ──────────────────────────────────────────────
async function renderCriteria() {
  loading("crit-wrap");
  try {
    const items = await svc.crits.all();
    renderCards(
      "crit-wrap",
      items,
      (c, i) => `
      <div class="card">
        <div class="ch">
          <div>
            <div class="cidx">id:${c.id} · CR-${String(i + 1).padStart(3, "0")}</div>
            <div class="cname">${esc(c.name)}
              <span class="bx ${c.type === "maximize" ? "bmax" : "bmin"}">${c.type === "maximize" ? "▲ MAX" : "▼ MIN"}</span>
            </div>
          </div>
          <div class="cact">
            <button class="btn bgh sm" onclick="critModal(${c.id})">EDIT</button>
            <button class="btn bdr sm" onclick="delCrit(${c.id})">DEL</button>
          </div>
        </div>
        <div class="cdesc">${esc(c.description || "—")}</div>
        <div class="cf">${c.unit ? `<span class="utag">${esc(c.unit)}</span>` : ""}</div>
      </div>`,
    );
    refreshStats();
  } catch (e) {
    errBanner("crit-wrap", e.message);
  }
}

function critModal(id = null) {
  _editId = id;
  $("overlay").style.display = "flex";
  $("mtitle").textContent = id
    ? "EDIT CRITERION — UPDATE"
    : "NEW CRITERION — INSERT";
  $("mbody").innerHTML = `
    <div class="fg">
      <div class="fld"><label>Назва *</label><input id="fn" placeholder="Річна ставка" autofocus></div>
      <div class="fld"><label>Тип</label>
        <select id="ft"><option value="maximize">▲ MAXIMIZE</option><option value="minimize">▼ MINIMIZE</option></select></div>
      <div class="fld"><label>Одиниця</label><input id="fu" placeholder="%, бали..."></div>
      <div class="fld ff"><label>Опис</label><textarea id="fd" rows="2"></textarea></div>
    </div>
    <div class="fr">
      <button class="btn bgh" onclick="closeModal()">CANCEL</button>
      <button class="btn bgold" id="msave" onclick="saveCrit()">SAVE → MySQL</button>
    </div>`;
  if (id)
    api.get(`/api/criteria/${id}`).then((r) => {
      $("fn").value = r.name;
      $("ft").value = r.type;
      $("fu").value = r.unit || "";
      $("fd").value = r.description || "";
    });
}
async function saveCrit() {
  const n = $("fn").value.trim(),
    t = $("ft").value,
    u = $("fu").value.trim(),
    d = $("fd").value.trim();
  if (!n) return toast("Введіть назву", "err");
  await submit(
    () =>
      _editId ? svc.crits.upd(_editId, n, t, u, d) : svc.crits.add(n, t, u, d),
    _editId ? "Критерій оновлено" : "Критерій додано",
    renderCriteria,
  );
}
async function delCrit(id) {
  if (!confirm("Видалити критерій? (CASCADE)")) return;
  try {
    await svc.crits.del(id);
    toast("Критерій видалено");
    renderCriteria();
  } catch (e) {
    toast(e.message, "err");
  }
}

// ── Matrix ────────────────────────────────────────────────
async function renderMatrix() {
  $("matrix-area").innerHTML =
    `<div class="empty"><div class="spin"></div><div>Завантаження...</div></div>`;
  try {
    const [alts, crits, evs] = await Promise.all([
      svc.alts.all(),
      svc.crits.all(),
      svc.evals.all(),
    ]);
    if (!alts.length || !crits.length) {
      $("matrix-area").innerHTML =
        `<div class="empty"><div class="eg">📊</div><div>Додайте банки та критерії</div></div>`;
      return;
    }
    const map = Object.fromEntries(
      evs.map((e) => [`${e.alternative_id}|${e.criterion_id}`, e.value]),
    );
    $("matrix-area").innerHTML = `
      <div class="mscroll"><table class="mt">
        <thead><tr><th class="rh">BANK / ALTERNATIVE</th>
          ${crits
            .map(
              (c) => `<th><div class="crh"><div class="crn">${esc(c.name)}</div>
            <span class="bx ${c.type === "maximize" ? "bmax" : "bmin"}" style="font-size:.58rem">${c.type === "maximize" ? "▲" : "▼"}</span>
            ${c.unit ? `<div class="cru">${esc(c.unit)}</div>` : ""}</div></th>`,
            )
            .join("")}
        </tr></thead>
        <tbody>${alts
          .map(
            (a) => `<tr><td class="nc">${esc(a.name)}</td>
          ${crits
            .map(
              (c) => `<td><input class="ci" data-a="${a.id}" data-c="${c.id}"
            type="number" step="0.01" value="${map[`${a.id}|${c.id}`] ?? ""}" placeholder="—"></td>`,
            )
            .join("")}
        </tr>`,
          )
          .join("")}</tbody>
      </table></div>`;
  } catch (e) {
    $("matrix-area").innerHTML =
      `<div class="errbanner">✗ ${esc(e.message)}</div>`;
  }
}

async function saveMatrix() {
  const btn = $("save-btn");
  btn.disabled = true;
  btn.innerHTML = '<div class="spin"></div> Збереження...';
  const cells = [...document.querySelectorAll(".ci")]
    .filter((i) => i.value.trim())
    .map((i) => ({
      alt_id: +i.dataset.a,
      crit_id: +i.dataset.c,
      val: +i.value,
    }));
  try {
    const r = await svc.evals.bulk(cells);
    toast(`Збережено ${r.saved} записів · MySQL OK`);
    refreshStats();
  } catch (e) {
    toast(e.message, "err");
  } finally {
    btn.disabled = false;
    btn.innerHTML = "▶ Зберегти матрицю";
  }
}

// ════════════════════════════════════════════════════════════
// ── ANALYTICS TAB ────────────────────────────────────────
// ════════════════════════════════════════════════════════════

// Збереження ваг між рендерами
let _weights = {};
let _method = "saw";

async function renderAnalytics() {
  const el = $("analytics-body");
  loading("analytics-body", "Завантаження даних...");

  let alts, crits, evs;
  try {
    [alts, crits, evs] = await Promise.all([
      svc.alts.all(),
      svc.crits.all(),
      svc.evals.all(),
    ]);
  } catch (e) {
    errBanner("analytics-body", e.message);
    return;
  }

  if (!alts.length || !crits.length) {
    el.innerHTML = `<div class="empty"><div class="eg">📊</div><div>Додайте банки, критерії та заповніть матрицю</div></div>`;
    return;
  }

  // Ініціалізація ваг (рівні, якщо не задані)
  crits.forEach((c) => {
    if (!_weights[c.id]) _weights[c.id] = 1;
  });

  // Побудова матриці
  const matrix = {};
  alts.forEach((a) => {
    matrix[a.id] = {};
    crits.forEach((c) => {
      matrix[a.id][c.id] = 0;
    });
  });
  evs.forEach((e) => {
    if (matrix[e.alternative_id])
      matrix[e.alternative_id][e.criterion_id] = Number(e.value);
  });

  // Обчислення
  const sawRes = Analytics.saw(alts, crits, matrix, _weights);
  const topsisRes = Analytics.topsis(alts, crits, matrix, _weights);
  const active = _method === "saw" ? sawRes : topsisRes;
  const winner = active[0];
  const explain = winner
    ? Analytics.explain(winner, active, crits, matrix, _weights)
    : "";

  el.innerHTML = `
    <!-- Метод + ваги -->
    <div class="a-config">
      <div class="a-section-title">Метод згортки</div>
      <div class="method-tabs">
        <button class="mbtn ${_method === "saw" ? "mon" : ""}" onclick="setMethod('saw')">SAW</button>
        <button class="mbtn ${_method === "topsis" ? "mon" : ""}" onclick="setMethod('topsis')">TOPSIS</button>
      </div>
      <div class="a-section-title" style="margin-top:1.5rem">Ваги критеріїв</div>
      <div class="weights-grid">
        ${crits
          .map(
            (c) => `
          <div class="w-row">
            <div class="w-name">${esc(c.name)}</div>
            <input class="w-inp" type="range" min="1" max="10" value="${_weights[c.id] || 1}"
              oninput="updateWeight(${c.id},+this.value,this)" data-cid="${c.id}">
            <div class="w-val" id="wv-${c.id}">${_weights[c.id] || 1}</div>
          </div>`,
          )
          .join("")}
      </div>
      <button class="btn bgold" style="margin-top:1rem" onclick="renderAnalytics()">▶ Перерахувати</button>
    </div>

    <!-- Результати -->
    <div class="a-results">

      <!-- Рейтинг -->
      <div class="a-section-title">Ранжування альтернатив
        <span class="method-label">${_method.toUpperCase()}</span>
      </div>
      <div class="ranking">
        ${active
          .map(
            (r, i) => `
          <div class="rank-row ${i === 0 ? "rank-winner" : ""}">
            <div class="rank-pos">${i === 0 ? "🏆" : i + 1}</div>
            <div class="rank-name">${esc(r.name)}</div>
            <div class="rank-bar-wrap">
              <div class="rank-bar" style="width:${(r.score * 100).toFixed(1)}%"></div>
            </div>
            <div class="rank-score">${r.score.toFixed(4)}</div>
          </div>`,
          )
          .join("")}
      </div>

      <!-- Візуалізація (бар-чарт SVG) -->
      <div class="a-section-title" style="margin-top:2rem">Діаграма оцінок</div>
      ${buildChart(active)}

      <!-- TOPSIS: деталі відстаней -->
      ${
        _method === "topsis"
          ? `
      <div class="a-section-title" style="margin-top:2rem">TOPSIS — відстані до ідеальних точок</div>
      <div class="mscroll"><table class="mt">
        <thead><tr><th class="rh">Банк</th><th>d⁺ (до A+)</th><th>d⁻ (до A−)</th><th>Оцінка C*</th></tr></thead>
        <tbody>${topsisRes
          .map(
            (r, i) => `<tr>
          <td class="nc">${i === 0 ? "🏆 " : ""} ${esc(r.name)}</td>
          <td style="text-align:center;font-family:var(--mono);font-size:.8rem">${r.dPlus}</td>
          <td style="text-align:center;font-family:var(--mono);font-size:.8rem">${r.dMinus}</td>
          <td style="text-align:center;font-family:var(--mono);font-size:.8rem;color:var(--g2)">${r.score}</td>
        </tr>`,
          )
          .join("")}</tbody>
      </table></div>`
          : ""
      }

      <!-- Порівняння SAW vs TOPSIS -->
      <div class="a-section-title" style="margin-top:2rem">Порівняння методів</div>
      <div class="mscroll"><table class="mt">
        <thead><tr><th class="rh">Банк</th><th>SAW оцінка</th><th>SAW ранг</th><th>TOPSIS оцінка</th><th>TOPSIS ранг</th></tr></thead>
        <tbody>${alts
          .map((a) => {
            const s = sawRes.find((r) => r.id === a.id);
            const t = topsisRes.find((r) => r.id === a.id);
            const sr = sawRes.findIndex((r) => r.id === a.id) + 1;
            const tr = topsisRes.findIndex((r) => r.id === a.id) + 1;
            return `<tr>
            <td class="nc">${esc(a.name)}</td>
            <td style="text-align:center;font-family:var(--mono);font-size:.8rem">${s?.score ?? "—"}</td>
            <td style="text-align:center;font-family:var(--mono);font-size:.8rem">#${sr}</td>
            <td style="text-align:center;font-family:var(--mono);font-size:.8rem">${t?.score ?? "—"}</td>
            <td style="text-align:center;font-family:var(--mono);font-size:.8rem">#${tr}</td>
          </tr>`;
          })
          .join("")}</tbody>
      </table></div>

      <!-- Пояснення -->
      <div class="a-section-title" style="margin-top:2rem">Пояснення рішення</div>
      <div class="explain-box">${esc(explain).replace(/\n/g, "<br>")}</div>

    </div>`;
}

// SVG бар-чарт
function buildChart(rankings) {
  const W = 560,
    H = 30,
    gap = 8,
    colors = ["#f0bf52", "#5ac87d", "#7fa897", "#4d7060", "#2e4d3a"];
  const rows = rankings
    .map((r, i) => {
      const y = i * (H + gap),
        w = Math.round(r.score * W);
      return `
      <g transform="translate(0,${y})">
        <rect x="0" y="0" width="${w}" height="${H}" rx="3" fill="${colors[i % colors.length]}" opacity="${1 - i * 0.12}"/>
        <text x="${w + 8}" y="${H / 2 + 5}" fill="var(--t2)" font-family="IBM Plex Mono,monospace" font-size="11">${r.score.toFixed(4)} ${esc(r.name)}</text>
      </g>`;
    })
    .join("");
  const totalH = rankings.length * (H + gap);
  return `<div class="chart-wrap"><svg width="100%" viewBox="0 0 800 ${totalH}" xmlns="http://www.w3.org/2000/svg">${rows}</svg></div>`;
}

function setMethod(m) {
  _method = m;
  renderAnalytics();
}
function updateWeight(id, val, inp) {
  _weights[id] = val;
  const el = $(`wv-${id}`);
  if (el) el.textContent = val;
}

// ── Init ──────────────────────────────────────────────────
async function init() {
  setInterval(() => {
    $("clk").textContent = new Date().toTimeString().slice(0, 8);
  }, 1000);
  dbStatus("wait", "MySQL...");
  try {
    await api.get("/api/alternatives");
    dbStatus("ok", "MySQL · OK");
  } catch {
    dbStatus("err", "MySQL · OFFLINE");
  }
  renderBanks();
  renderCriteria();
  refreshStats();
}

init();
