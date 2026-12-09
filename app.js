/* DIT AI Tool Manager — data is cached in this browser (localStorage) and synced to Supabase by cloud.js. */
const STORE_KEY = "dit-tool-manager-v1";
const CATEGORIES = ["Writing & Chat", "Image", "Video", "Audio & Voice", "Design", "Coding", "Productivity", "Automation", "Research", "Other"];

let state = load();
let currentView = "dashboard";

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const daysUntil = (d) => (d ? Math.round((new Date(d + "T00:00:00") - new Date(today() + "T00:00:00")) / 86400000) : null);
const safeUrl = (u) => {
  if (!u) return "";
  const s = String(u).trim();
  return /^https?:\/\//i.test(s) ? s : "https://" + s;
};

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { console.error(e); }
  return { tools: [] };
}
function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify(state));
  render();
  if (window.Cloud) Cloud.queuePush();
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- derived values ---------- */
function stats(tool) {
  const qty = tool.purchases.reduce((s, p) => s + (Number(p.qty) || 0), 0);
  const spent = tool.purchases.reduce((s, p) => s + (Number(p.qty) || 0) * (Number(p.unitPrice) || 0), 0);
  const assigned = tool.assignments.length;
  return { qty, spent, assigned, available: Math.max(qty - assigned, 0) };
}
function status(tool) {
  if (tool.status === "cancelled") return "cancelled";
  const d = daysUntil(tool.renewalDate);
  if (d !== null && d < 0) return "expired";
  if (d !== null && d <= 30) return "expiring";
  return "active";
}
const statusLabel = { active: "Active", expiring: "Expiring soon", expired: "Expired", cancelled: "Cancelled" };
const billingLabel = { "one-time": "One-time", monthly: "Monthly", quarterly: "Quarterly", yearly: "Yearly" };
const findTool = (id) => state.tools.find((t) => t.id === id);

/* ---------- navigation ---------- */
function go(view) {
  currentView = view;
  $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$("#tabs").addEventListener("click", (e) => { if (e.target.dataset.view) go(e.target.dataset.view); });
document.addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) go(g.dataset.goto); });

/* ---------- render ---------- */
function render() {
  renderDashboard();
  renderTools();
  renderPurchases();
}

function renderDashboard() {
  $("#todayLabel").textContent = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const all = state.tools.map((t) => ({ t, s: stats(t), st: status(t) }));
  const totalSpent = all.reduce((a, x) => a + x.s.spent, 0);
  const totalSeats = all.reduce((a, x) => a + x.s.qty, 0);
  const assigned = all.reduce((a, x) => a + x.s.assigned, 0);
  const active = all.filter((x) => x.st === "active" || x.st === "expiring").length;
  const monthKey = today().slice(0, 7);
  const monthSpent = state.tools.flatMap((t) => t.purchases).filter((p) => (p.date || "").startsWith(monthKey))
    .reduce((a, p) => a + p.qty * p.unitPrice, 0);

  $("#stats").innerHTML = [
    ["AI tools", state.tools.length, `${active} active`, "blue"],
    ["Total spent", money(totalSpent), `${money(monthSpent)} this month`, ""],
    ["Licences bought", totalSeats, "total quantity", ""],
    ["Given to students", assigned, `${Math.max(totalSeats - assigned, 0)} still available`, ""],
  ].map(([l, v, s, c]) => `<div class="stat"><div class="stat-label">${l}</div><div class="stat-value ${c}">${v}</div><div class="stat-sub">${s}</div></div>`).join("");

  const soon = all.filter((x) => x.t.renewalDate && x.t.status !== "cancelled" && daysUntil(x.t.renewalDate) <= 30)
    .sort((a, b) => a.t.renewalDate.localeCompare(b.t.renewalDate));
  $("#renewals").innerHTML = soon.length
    ? soon.map(({ t }) => {
        const d = daysUntil(t.renewalDate);
        const when = d < 0 ? `expired ${-d} day${d === -1 ? "" : "s"} ago` : d === 0 ? "today" : `in ${d} day${d === 1 ? "" : "s"}`;
        return `<div class="list-row"><div><strong class="link-btn" data-open="${t.id}">${esc(t.name)}</strong><div class="muted">${fmtDate(t.renewalDate)} · ${when}</div></div><span class="chip ${d < 0 ? "expired" : "expiring"}">${d < 0 ? "Expired" : "Renew"}</span></div>`;
      }).join("")
    : `<div class="empty">Nothing to renew in the next 30 days 🎉</div>`;

  const byCat = {};
  all.forEach(({ t, s }) => (byCat[t.category || "Other"] = (byCat[t.category || "Other"] || 0) + s.spent));
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...cats.map((c) => c[1]), 1);
  $("#byCategory").innerHTML = cats.length
    ? cats.map(([c, v]) => `<div class="bar-row"><div class="bar-label"><span>${esc(c)}</span><strong>${money(v)}</strong></div><div class="bar"><div style="width:${(v / max) * 100}%"></div></div></div>`).join("")
    : `<div class="empty">No purchases yet</div>`;

  const recent = allPurchases().slice(0, 6);
  $("#recentPurchases").innerHTML = recent.length
    ? `<div class="table-wrap"><table class="table"><tr><th>Date</th><th>Tool</th><th class="num">Qty</th><th class="num">Amount</th><th>Bought by</th></tr>${recent.map((p) =>
        `<tr><td>${fmtDate(p.date)}</td><td><span class="link-btn" data-open="${p.toolId}">${esc(p.toolName)}</span></td><td class="num">${p.qty}</td><td class="num">${money(p.qty * p.unitPrice)}</td><td>${esc(p.boughtBy) || "—"}</td></tr>`).join("")}</table></div>`
    : `<div class="empty">No purchases yet. Click <b>Add Tool</b> to record your first one.</div>`;
}

function allPurchases() {
  return state.tools.flatMap((t) => t.purchases.map((p) => ({ ...p, toolId: t.id, toolName: t.name })))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

function renderTools() {
  const catSel = $("#filterCategory");
  const used = [...new Set([...CATEGORIES, ...state.tools.map((t) => t.category).filter(Boolean)])];
  const cur = catSel.value;
  catSel.innerHTML = `<option value="">All categories</option>` + used.map((c) => `<option ${c === cur ? "selected" : ""}>${esc(c)}</option>`).join("");

  const q = $("#search").value.trim().toLowerCase();
  const fc = catSel.value, fs = $("#filterStatus").value;
  const list = state.tools.filter((t) => {
    if (fc && t.category !== fc) return false;
    if (fs && status(t) !== fs) return false;
    if (!q) return true;
    return [t.name, t.vendor, t.plan, t.loginEmail, t.notes, t.category].join(" ").toLowerCase().includes(q);
  }).sort((a, b) => a.name.localeCompare(b.name));

  $("#toolGrid").innerHTML = list.map((t) => {
    const s = stats(t), st = status(t);
    const pct = s.qty ? (s.assigned / s.qty) * 100 : 0;
    return `<div class="tool-card" data-open="${t.id}">
      <div class="tool-top"><div class="avatar">${esc(t.name[0]?.toUpperCase() || "?")}</div>
        <div style="flex:1;min-width:0"><div class="tool-name">${esc(t.name)}</div><div class="tool-vendor">${esc(t.plan || t.vendor || "")}</div></div>
        <span class="chip ${st}">${statusLabel[st]}</span></div>
      <div class="tool-meta">
        <div class="meta-box"><div class="k">Bought</div><div class="v">${s.qty}</div></div>
        <div class="meta-box"><div class="k">Given</div><div class="v">${s.assigned}</div></div>
        <div class="meta-box"><div class="k">Spent</div><div class="v">${money(s.spent)}</div></div>
      </div>
      <div class="seat-bar"><div style="width:${Math.min(pct, 100)}%"></div></div>
      <div class="tool-foot"><span class="chip cat">${esc(t.category || "Other")}</span><span>${t.renewalDate ? "Renews " + fmtDate(t.renewalDate) : billingLabel[t.billing] || ""}</span></div>
    </div>`;
  }).join("") + `<div class="tool-card add-card" id="addCard">+ Add a new AI tool</div>`;
}
["#search", "#filterCategory", "#filterStatus"].forEach((s) => $(s).addEventListener("input", renderTools));

function renderPurchases() {
  const rows = allPurchases();
  const total = rows.reduce((a, p) => a + p.qty * p.unitPrice, 0);
  $("#purchaseTable").innerHTML = rows.length
    ? `<tr><th>Date</th><th>Tool</th><th class="num">Qty</th><th class="num">Price / unit</th><th class="num">Total</th><th>Invoice / Order ID</th><th>Paid via</th><th>Bought by</th><th></th></tr>` +
      rows.map((p) => `<tr><td>${fmtDate(p.date)}</td><td><span class="link-btn" data-open="${p.toolId}">${esc(p.toolName)}</span></td><td class="num">${p.qty}</td><td class="num">${money(p.unitPrice)}</td><td class="num"><strong>${money(p.qty * p.unitPrice)}</strong></td><td>${esc(p.invoice) || "—"}</td><td>${esc(p.paidVia) || "—"}</td><td>${esc(p.boughtBy) || "—"}</td><td>${rowActions(`data-editp="${p.id}" data-tool="${p.toolId}"`, `data-delp="${p.id}" data-tool="${p.toolId}"`)}</td></tr>`).join("") +
      `<tr><td colspan="4"><strong>Total</strong></td><td class="num"><strong>${money(total)}</strong></td><td colspan="4"></td></tr>`
    : `<tr><td><div class="empty">No purchases recorded yet.</div></td></tr>`;
}

/* small Edit / Delete buttons used in every table */
function rowActions(editAttrs, delAttrs) {
  return `<div class="row-actions"><button class="act-btn" ${editAttrs} title="Edit">✎ Edit</button><button class="act-btn danger" ${delAttrs} title="Delete">🗑 Delete</button></div>`;
}

/* edit / delete purchases from anywhere (Purchases page or a tool's popup) */
function deletePurchase(toolId, purchaseId, after) {
  const t = findTool(toolId); const p = t?.purchases.find((x) => x.id === purchaseId);
  if (!p) return;
  if (!confirm(`Delete this purchase?\n\n${t.name} · ${fmtDate(p.date)} · ${p.qty} × ${money(p.unitPrice)} = ${money(p.qty * p.unitPrice)}`)) return;
  t.purchases = t.purchases.filter((x) => x.id !== purchaseId);
  save(); toast("Purchase deleted");
  if (after) after();
}
function openPurchaseForm(toolId, purchaseId, backToTool) {
  const t = findTool(toolId); const p = t?.purchases.find((x) => x.id === purchaseId);
  if (!p) return;
  openModal(`
    <h2>Edit purchase</h2>
    <div class="muted">${esc(t.name)} · fix the price, quantity or anything else that was entered wrong.</div>
    <form id="editPurchaseForm" class="form-grid">
      <div class="field"><label>Date</label><input type="date" name="date" value="${esc(p.date)}" required /></div>
      <div class="field"><label>Quantity (licences / seats)</label><input type="number" name="qty" min="1" value="${esc(p.qty)}" required /></div>
      <div class="field"><label>Price per unit (₹)</label><input type="number" name="unitPrice" min="0" step="0.01" value="${esc(p.unitPrice)}" /></div>
      <div class="field"><label>Total</label><input id="epTotal" disabled value="${money(p.qty * p.unitPrice)}" /></div>
      <div class="field"><label>Invoice / order ID</label><input name="invoice" value="${esc(p.invoice)}" /></div>
      <div class="field"><label>Paid via</label><input name="paidVia" value="${esc(p.paidVia)}" /></div>
      <div class="field"><label>Bought by</label><input name="boughtBy" value="${esc(p.boughtBy)}" /></div>
      <div class="modal-actions full">
        <button type="button" class="btn btn-danger" id="epDelete">🗑 Delete purchase</button><span style="flex:1"></span>
        <button type="button" class="btn btn-ghost" id="epCancel">Cancel</button>
        <button class="btn btn-green">Save changes →</button>
      </div>
    </form>`);
  const f = $("#editPurchaseForm");
  const back = () => (backToTool ? openDetail(toolId, "purchases") : closeModal());
  f.oninput = () => ($("#epTotal").value = money((Number(f.qty.value) || 0) * (Number(f.unitPrice.value) || 0)));
  $("#epCancel").onclick = back;
  $("#epDelete").onclick = () => deletePurchase(toolId, purchaseId, back);
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    Object.assign(p, { date: v.date, qty: Number(v.qty), unitPrice: Number(v.unitPrice) || 0, invoice: v.invoice, paidVia: v.paidVia, boughtBy: v.boughtBy });
    save(); back(); toast("Purchase updated");
  };
}

/* edit a student / person a tool was given to */
function openAssignmentForm(toolId, assignId) {
  const t = findTool(toolId); const a = t?.assignments.find((x) => x.id === assignId);
  if (!a) return;
  openModal(`
    <h2>Edit access</h2>
    <div class="muted">${esc(t.name)}</div>
    <form id="editAssignForm" class="form-grid">
      <div class="field"><label>Name</label><input name="name" value="${esc(a.name)}" required /></div>
      <div class="field"><label>Batch / course</label><input name="batch" value="${esc(a.batch)}" /></div>
      <div class="field"><label>Email / account given</label><input name="access" value="${esc(a.access)}" /></div>
      <div class="field"><label>Date</label><input type="date" name="date" value="${esc(a.date)}" /></div>
      <div class="modal-actions full">
        <button type="button" class="btn btn-ghost" id="eaCancel">Cancel</button>
        <button class="btn btn-green">Save changes →</button>
      </div>
    </form>`);
  const f = $("#editAssignForm");
  $("#eaCancel").onclick = () => openDetail(toolId, "assigned");
  f.onsubmit = (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    Object.assign(a, { name: v.name.trim(), batch: v.batch, access: v.access, date: v.date });
    save(); openDetail(toolId, "assigned"); toast("Updated");
  };
}

function deleteTool(t) {
  if (!confirm(`Delete "${t.name}" and all its purchases and assignments?\n\nThis cannot be undone.`)) return;
  state.tools = state.tools.filter((x) => x.id !== t.id);
  save(); closeModal(); toast("Tool deleted");
}

/* Purchases page buttons */
$("#purchaseTable").addEventListener("click", (e) => {
  const ed = e.target.closest("[data-editp]");
  if (ed) return openPurchaseForm(ed.dataset.tool, ed.dataset.editp, false);
  const del = e.target.closest("[data-delp]");
  if (del) return deletePurchase(del.dataset.tool, del.dataset.delp);
});

/* ---------- modal ---------- */
const modal = $("#modal");
function openModal(html) { $("#modalBody").innerHTML = html; modal.classList.add("open"); document.body.style.overflow = "hidden"; }
function closeModal() {
  modal.classList.remove("open");
  document.body.style.overflow = "";
  if (window.Cloud) Cloud.applyDeferred();
}
$("#modalClose").onclick = closeModal;
modal.addEventListener("mousedown", (e) => { if (e.target === modal) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

document.addEventListener("click", (e) => {
  const o = e.target.closest("[data-open]");
  if (o) return openDetail(o.dataset.open);
  if (e.target.closest("#addCard") || e.target.closest("#addToolBtn")) return openToolForm();
});

/* ----- add / edit tool ----- */
function linkLine(l = {}) {
  return `<div class="link-line"><input placeholder="Label (e.g. Login page)" class="ll-label" value="${esc(l.label)}" /><input placeholder="https://…" class="ll-url" value="${esc(l.url)}" /><button type="button" class="icon-btn" onclick="this.parentElement.remove()">✕</button></div>`;
}
function openToolForm(id) {
  const t = id ? findTool(id) : null;
  const v = (k, d = "") => esc(t ? t[k] ?? d : d);
  openModal(`
    <h2>${t ? "Edit " + esc(t.name) : "Add a new AI tool"}</h2>
    <div class="muted">${t ? "Update the tool's details." : "Record the tool and its first purchase."}</div>
    <form id="toolForm" class="form-grid">
      <div class="section-title">Tool details</div>
      <div class="field"><label>Tool name *</label><input name="name" required value="${v("name")}" placeholder="e.g. ChatGPT Plus" /></div>
      <div class="field"><label>Category</label><select name="category">${CATEGORIES.map((c) => `<option ${t?.category === c ? "selected" : ""}>${c}</option>`).join("")}</select></div>
      <div class="field"><label>Vendor / company</label><input name="vendor" value="${v("vendor")}" placeholder="e.g. OpenAI" /></div>
      <div class="field"><label>Plan</label><input name="plan" value="${v("plan")}" placeholder="e.g. Team plan" /></div>
      <div class="field"><label>Billing</label><select name="billing">${Object.entries(billingLabel).map(([k, l]) => `<option value="${k}" ${(t?.billing || "monthly") === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="field"><label>Renewal / expiry date</label><input type="date" name="renewalDate" value="${v("renewalDate")}" /></div>
      <div class="field"><label>Status</label><select name="status"><option value="active" ${t?.status !== "cancelled" ? "selected" : ""}>Active</option><option value="cancelled" ${t?.status === "cancelled" ? "selected" : ""}>Cancelled</option></select></div>
      <div class="field"><label>Website</label><input name="website" value="${v("website")}" placeholder="chat.openai.com" /></div>

      <div class="section-title">Account access</div>
      <div class="field"><label>Login email / username</label><input name="loginEmail" value="${v("loginEmail")}" placeholder="tools@dit.in" /></div>
      <div class="field"><label>Account owner</label><input name="owner" value="${v("owner")}" placeholder="Who controls this account" /></div>
      <div class="field full"><label>Links (login pages, invite links, licence keys page, dashboards…)</label>
        <div id="linkList">${(t?.links?.length ? t.links : [{}]).map(linkLine).join("")}</div>
        <button type="button" class="btn btn-ghost btn-sm" id="addLink">+ Add another link</button></div>

      ${t ? "" : `
      <div class="section-title">First purchase</div>
      <div class="field"><label>Purchase date</label><input type="date" name="p_date" value="${today()}" /></div>
      <div class="field"><label>Quantity (licences / seats)</label><input type="number" min="0" name="p_qty" value="1" /></div>
      <div class="field"><label>Price per unit (₹)</label><input type="number" min="0" step="0.01" name="p_unitPrice" value="0" /></div>
      <div class="field"><label>Invoice / order ID</label><input name="p_invoice" /></div>
      <div class="field"><label>Paid via</label><input name="p_paidVia" placeholder="UPI, company card…" /></div>
      <div class="field"><label>Bought by</label><input name="p_boughtBy" /></div>`}

      <div class="field full"><label>Notes</label><textarea name="notes" rows="3" placeholder="Anything else to remember…">${v("notes")}</textarea></div>
      <div class="modal-actions full">
        ${t ? `<button type="button" class="btn btn-danger" id="deleteTool">Delete tool</button><span style="flex:1"></span>` : ""}
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-green">${t ? "Save changes" : "Save tool"} →</button>
      </div>
    </form>`);

  $("#addLink").onclick = () => $("#linkList").insertAdjacentHTML("beforeend", linkLine());
  if (t) $("#deleteTool").onclick = () => deleteTool(t);
  $("#toolForm").onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const links = $$(".link-line").map((l) => ({ label: $(".ll-label", l).value.trim(), url: $(".ll-url", l).value.trim() })).filter((l) => l.url);
    const base = { name: f.name.trim(), category: f.category, vendor: f.vendor, plan: f.plan, billing: f.billing, renewalDate: f.renewalDate,
      status: f.status, website: f.website, loginEmail: f.loginEmail, owner: f.owner, links, notes: f.notes };
    if (t) {
      Object.assign(t, base);
      save(); openDetail(t.id); toast("Saved");
    } else {
      const tool = { id: uid(), createdAt: today(), purchases: [], assignments: [], ...base };
      if (Number(f.p_qty) > 0) tool.purchases.push({ id: uid(), date: f.p_date, qty: Number(f.p_qty), unitPrice: Number(f.p_unitPrice) || 0, invoice: f.p_invoice, paidVia: f.p_paidVia, boughtBy: f.p_boughtBy });
      state.tools.push(tool);
      save(); closeModal(); toast(`${tool.name} added`);
    }
  };
}

/* ----- tool detail ----- */
let detailTab = "overview";
function openDetail(id, tab) {
  const t = findTool(id);
  if (!t) return;
  if (tab) detailTab = tab; else if (!modal.classList.contains("open")) detailTab = "overview";
  const s = stats(t), st = status(t);
  const tabs = [["overview", "Overview"], ["links", `Links (${t.links?.length || 0})`], ["purchases", `Purchases (${t.purchases.length})`], ["assigned", `Given to (${t.assignments.length})`]];
  openModal(`
    <div class="detail-head"><div class="avatar">${esc(t.name[0]?.toUpperCase())}</div>
      <div style="flex:1"><h2>${esc(t.name)}</h2><div class="muted">${esc([t.vendor, t.plan].filter(Boolean).join(" · "))}</div></div>
      <span class="chip ${st}">${statusLabel[st]}</span></div>
    <div class="tool-meta" style="margin-bottom:18px">
      <div class="meta-box"><div class="k">Bought</div><div class="v">${s.qty}</div></div>
      <div class="meta-box"><div class="k">Given / Left</div><div class="v">${s.assigned} / ${s.available}</div></div>
      <div class="meta-box"><div class="k">Total spent</div><div class="v">${money(s.spent)}</div></div>
    </div>
    <div class="sub-tabs">${tabs.map(([k, l]) => `<button class="sub-tab ${detailTab === k ? "active" : ""}" data-dt="${k}">${l}</button>`).join("")}</div>
    <div id="detailBody">${detailBody(t)}</div>`);
  $$(".sub-tab").forEach((b) => (b.onclick = () => openDetail(id, b.dataset.dt)));
  bindDetail(t);
}

function detailBody(t) {
  if (detailTab === "overview") {
    const row = (k, v) => `<div class="k">${k}</div><div>${v || "—"}</div>`;
    return `<div class="kv">
      ${row("Category", esc(t.category))}
      ${row("Billing", billingLabel[t.billing])}
      ${row("Renewal / expiry", t.renewalDate ? `${fmtDate(t.renewalDate)} (${daysUntil(t.renewalDate) < 0 ? "expired" : daysUntil(t.renewalDate) + " days left"})` : "")}
      ${row("Website", t.website ? `<a href="${esc(safeUrl(t.website))}" target="_blank" rel="noopener">${esc(t.website)}</a>` : "")}
      ${row("Login email", t.loginEmail ? `${esc(t.loginEmail)}<span class="copy" data-copy="${esc(t.loginEmail)}">copy</span>` : "")}
      ${row("Account owner", esc(t.owner))}
      ${row("Added on", fmtDate(t.createdAt))}
      ${row("Notes", esc(t.notes).replace(/\n/g, "<br>"))}
    </div>
    <div class="modal-actions"><button class="btn btn-danger" id="deleteToolBtn">🗑 Delete tool</button><span style="flex:1"></span><button class="btn btn-ghost" id="editTool">✎ Edit tool</button></div>`;
  }
  if (detailTab === "links") {
    return (t.links?.length
      ? t.links.map((l) => `<div class="list-row"><div style="min-width:0"><strong>${esc(l.label || "Link")}</strong><div><a href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener">${esc(l.url)}</a></div></div><span class="copy" data-copy="${esc(l.url)}">copy</span></div>`).join("")
      : `<div class="empty">No links saved yet.</div>`) +
      `<div class="modal-actions"><button class="btn btn-ghost" id="editTool">Add / edit links</button></div>`;
  }
  if (detailTab === "purchases") {
    return `${t.purchases.length ? `<div class="table-wrap"><table class="table"><tr><th>Date</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th><th>Invoice</th><th>Paid via</th><th>By</th><th></th></tr>
      ${[...t.purchases].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((p) => `<tr><td>${fmtDate(p.date)}</td><td class="num">${p.qty}</td><td class="num">${money(p.unitPrice)}</td><td class="num"><strong>${money(p.qty * p.unitPrice)}</strong></td><td>${esc(p.invoice) || "—"}</td><td>${esc(p.paidVia) || "—"}</td><td>${esc(p.boughtBy) || "—"}</td><td>${rowActions(`data-editp="${p.id}"`, `data-delp="${p.id}"`)}</td></tr>`).join("")}
      </table></div>` : `<div class="empty">No purchases yet.</div>`}
      <div class="section-title" style="margin-top:20px">Record a new purchase / top-up</div>
      <form id="purchaseForm" class="inline-form">
        <div class="field"><label>Date</label><input type="date" name="date" value="${today()}" required /></div>
        <div class="field"><label>Quantity</label><input type="number" name="qty" min="1" value="1" required /></div>
        <div class="field"><label>₹ per unit</label><input type="number" name="unitPrice" min="0" step="0.01" value="0" /></div>
        <div class="field"><label>Invoice / order</label><input name="invoice" /></div>
        <div class="field"><label>Paid via</label><input name="paidVia" /></div>
        <div class="field"><label>Bought by</label><input name="boughtBy" /></div>
        <button class="btn btn-green">Add purchase</button>
      </form>`;
  }
  // assigned
  const s = stats(t);
  return `${t.assignments.length ? `<div class="table-wrap"><table class="table"><tr><th>Student / person</th><th>Batch / course</th><th>Email / ID given</th><th>Date</th><th></th></tr>
    ${t.assignments.map((a) => `<tr><td><strong>${esc(a.name)}</strong></td><td>${esc(a.batch) || "—"}</td><td>${esc(a.access) || "—"}</td><td>${fmtDate(a.date)}</td><td>${rowActions(`data-edita="${a.id}"`, `data-dela="${a.id}"`)}</td></tr>`).join("")}
    </table></div>` : `<div class="empty">This tool hasn't been given to anyone yet.</div>`}
    <div class="section-title" style="margin-top:20px">Give access to a student (${s.available} left)</div>
    <form id="assignForm" class="inline-form">
      <div class="field"><label>Name</label><input name="name" required /></div>
      <div class="field"><label>Batch / course</label><input name="batch" /></div>
      <div class="field"><label>Email / account given</label><input name="access" /></div>
      <div class="field"><label>Date</label><input type="date" name="date" value="${today()}" /></div>
      <button class="btn btn-green">Assign</button>
    </form>`;
}

function bindDetail(t) {
  const edit = $("#editTool");
  if (edit) edit.onclick = () => openToolForm(t.id);
  $$("[data-copy]").forEach((c) => (c.onclick = () => navigator.clipboard.writeText(c.dataset.copy).then(() => toast("Copied"))));
  const pf = $("#purchaseForm");
  if (pf) pf.onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(pf));
    t.purchases.push({ id: uid(), date: f.date, qty: Number(f.qty), unitPrice: Number(f.unitPrice) || 0, invoice: f.invoice, paidVia: f.paidVia, boughtBy: f.boughtBy });
    save(); openDetail(t.id, "purchases"); toast("Purchase added");
  };
  const dt = $("#deleteToolBtn");
  if (dt) dt.onclick = () => deleteTool(t);
  $$("#detailBody [data-editp]").forEach((b) => (b.onclick = () => openPurchaseForm(t.id, b.dataset.editp, true)));
  $$("#detailBody [data-delp]").forEach((b) => (b.onclick = () => deletePurchase(t.id, b.dataset.delp, () => openDetail(t.id, "purchases"))));
  $$("#detailBody [data-edita]").forEach((b) => (b.onclick = () => openAssignmentForm(t.id, b.dataset.edita)));
  const af = $("#assignForm");
  if (af) af.onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(af));
    if (stats(t).available <= 0 && !confirm("All licences are already given out. Assign anyway?")) return;
    t.assignments.push({ id: uid(), name: f.name.trim(), batch: f.batch, access: f.access, date: f.date });
    save(); openDetail(t.id, "assigned"); toast(`Given to ${f.name}`);
  };
  $$("[data-dela]").forEach((b) => (b.onclick = () => {
    if (!confirm("Remove this person from the tool?")) return;
    t.assignments = t.assignments.filter((a) => a.id !== b.dataset.dela);
    save(); openDetail(t.id, "assigned");
  }));
}

/* ---------- backup ---------- */
async function download(name, content, type) {
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.()) {
    // Inside the Android app: save the file, then open the share sheet (WhatsApp, Drive, Gmail, Files…)
    try {
      const { Filesystem, Share } = cap.Plugins;
      const res = await Filesystem.writeFile({ path: name, data: content, directory: "CACHE", encoding: "utf8" });
      await Share.share({ title: name, url: res.uri, dialogTitle: "Save or send " + name });
    } catch (e) {
      if (!String(e?.message || e).toLowerCase().includes("cancel")) alert("Could not save file: " + (e?.message || e));
    }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$("#exportJsonBtn").onclick = () => { download(`dit-tools-backup-${today()}.json`, JSON.stringify(state, null, 2), "application/json"); toast("Backup downloaded"); };
function exportCsv() {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["Date", "Tool", "Category", "Quantity", "Price per unit", "Total", "Invoice", "Paid via", "Bought by"].join(",")];
  allPurchases().forEach((p) => {
    const t = findTool(p.toolId);
    lines.push([p.date, p.toolName, t.category, p.qty, p.unitPrice, p.qty * p.unitPrice, p.invoice, p.paidVia, p.boughtBy].map(q).join(","));
  });
  download(`dit-purchases-${today()}.csv`, "﻿" + lines.join("\n"), "text/csv");
}
$("#exportCsvBtn").onclick = exportCsv;
$("#exportCsvBtn2").onclick = exportCsv;
$("#importJson").onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  file.text().then((txt) => {
    try {
      const data = JSON.parse(txt);
      if (!Array.isArray(data.tools)) throw new Error("bad file");
      if (!confirm(`Replace current data with ${data.tools.length} tools from this backup?`)) return;
      state = data; save(); toast("Backup restored");
    } catch { alert("That file isn't a valid Tool Manager backup."); }
    e.target.value = "";
  });
};
$("#clearBtn").onclick = () => {
  if (!confirm("Delete ALL tools, purchases and assignments? Download a backup first. This cannot be undone.")) return;
  state = { tools: [] }; save(); toast("All data deleted");
};
$("#loadSampleBtn").onclick = () => {
  if (state.tools.length && !confirm("This adds 3 sample tools to your data. Continue?")) return;
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  state.tools.push(
    { id: uid(), name: "ChatGPT Plus", category: "Writing & Chat", vendor: "OpenAI", plan: "Plus", billing: "monthly", renewalDate: d(12), status: "active", website: "chat.openai.com", loginEmail: "ai-tools@example.com", owner: "Admin", links: [{ label: "Login", url: "https://chat.openai.com" }], notes: "Shared accounts for the AI 101 batch.", createdAt: d(-40),
      purchases: [{ id: uid(), date: d(-40), qty: 10, unitPrice: 1950, invoice: "INV-1001", paidVia: "Company card", boughtBy: "Admin" }, { id: uid(), date: d(-10), qty: 5, unitPrice: 1950, invoice: "INV-1042", paidVia: "UPI", boughtBy: "Admin" }],
      assignments: [{ id: uid(), name: "Aisha Khan", batch: "AI 101 – Nov", access: "seat-01", date: d(-38) }, { id: uid(), name: "Rohan Mehta", batch: "AI 101 – Nov", access: "seat-02", date: d(-38) }] },
    { id: uid(), name: "Midjourney", category: "Image", vendor: "Midjourney", plan: "Standard", billing: "yearly", renewalDate: d(200), status: "active", website: "midjourney.com", loginEmail: "design@example.com", owner: "Admin", links: [{ label: "Web app", url: "https://www.midjourney.com" }], notes: "", createdAt: d(-160),
      purchases: [{ id: uid(), date: d(-160), qty: 3, unitPrice: 25000, invoice: "MJ-77", paidVia: "Company card", boughtBy: "Admin" }], assignments: [] },
    { id: uid(), name: "ElevenLabs", category: "Audio & Voice", vendor: "ElevenLabs", plan: "Creator", billing: "monthly", renewalDate: d(-3), status: "active", website: "elevenlabs.io", loginEmail: "voice@example.com", owner: "Admin", links: [], notes: "Check if still needed.", createdAt: d(-90),
      purchases: [{ id: uid(), date: d(-90), qty: 2, unitPrice: 1800, invoice: "", paidVia: "UPI", boughtBy: "Admin" }], assignments: [] }
  );
  save(); go("dashboard"); toast("Sample data loaded");
};

render();

/* hide the "download Android app" card when already inside the Android app */
if (window.Capacitor?.isNativePlatform?.()) { const c = document.getElementById("androidCard"); if (c) c.hidden = true; }

/* ---------- save history / undo ---------- */
if (window.Cloud?.enabled) $("#historyCard").hidden = false;
$("#historyBtn").onclick = async () => {
  openModal(`<h2>Save history</h2><div class="muted">Loading…</div>`);
  let rows;
  try { rows = await Cloud.history(); }
  catch (e) {
    $("#modalBody").innerHTML = `<h2>Save history</h2><p class="muted">Couldn't load the history. Make sure <b>supabase/history.sql</b> has been run in Supabase.<br><br>${esc(e?.message || e)}</p>`;
    return;
  }
  const when = (iso) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const list = rows.map((r, i) => {
    const tools = r.data?.tools || [];
    const spent = tools.reduce((a, t) => a + stats(t).spent, 0);
    const names = tools.map((t) => t.name).slice(0, 4).join(", ") + (tools.length > 4 ? ` +${tools.length - 4} more` : "");
    return `<div class="list-row">
      <div style="min-width:0"><strong>${when(r.saved_at)}</strong> · <span class="muted">${esc(r.data?.savedBy || "Unknown device")}</span>
        <div class="muted">${tools.length} tool${tools.length === 1 ? "" : "s"} · ${money(spent)}${names ? " · " + esc(names) : ""}</div></div>
      ${i === 0 ? `<span class="chip active">Current</span>` : `<button class="act-btn" data-restore="${r.id}">↺ Restore</button>`}
    </div>`;
  }).join("");
  $("#modalBody").innerHTML = `<h2>Save history</h2><div class="muted" style="margin-bottom:12px">Newest first. Restoring makes that version the current one on every device (the current version stays in this list, so you can undo the restore too).</div>${list || `<div class="empty">No saves yet.</div>`}`;
  $$("[data-restore]").forEach((b) => (b.onclick = () => {
    const r = rows.find((x) => String(x.id) === b.dataset.restore);
    const n = r.data?.tools?.length || 0;
    if (!confirm(`Restore the version from ${when(r.saved_at)} (${n} tool${n === 1 ? "" : "s"})?`)) return;
    closeModal(); // first, so no waiting cloud update lands on top of the restored data
    state = JSON.parse(JSON.stringify(r.data));
    if (!Array.isArray(state.tools)) state.tools = [];
    save(); toast("Earlier version restored");
  }));
};
