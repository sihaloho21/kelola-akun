"use strict";
/* Kelola Akun — versi aman, data lokal di localStorage.
   Aturan keras: tidak menyimpan password, secret 2FA, cookie, token,
   atau password proxy. Tidak ada auto-login/auto-posting. */

const STORE_KEY = "kelolaAkunV1";
const PLATFORMS = ["Gmail", "Facebook", "TikTok"];
const SESSION_STATUSES = ["Belum Login", "Aktif", "Checkpoint", "Salah Password", "2FA Gagal", "Proxy Gagal", "Ditutup"];
const BROWSERS = ["HP", "Chrome", "Edge", "Normal"];
const QUEUE_STATUSES = ["Draft", "Siap", "Terposting"];

let state = load();
let view = "kontrol";
let editingProfileId = null;
let editingProxyId = null;
let editingQueueId = null;
let selected = new Set();
let bulkPreview = null;
let proxyBulkPreview = null;
const filters = { q: "", platform: "Semua", status: "Semua", group: "Semua", proxy: "Semua" };

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return {
        profiles: s.profiles || [], proxies: s.proxies || [],
        queue: s.queue || [], logs: s.logs || [],
        settings: Object.assign({ theme: "gelap", defaultBrowser: "HP", defaultGroup: "" }, s.settings || {}),
      };
    }
  } catch (e) { /* data rusak: mulai kosong */ }
  return { profiles: [], proxies: [], queue: [], logs: [], settings: { theme: "gelap", defaultBrowser: "HP", defaultGroup: "" } };
}
function save() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 3200);
}
function log(action, detail) {
  state.logs.unshift({ id: uid(), time: new Date().toISOString(), action, detail: detail || "" });
  state.logs = state.logs.slice(0, 500);
}
function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return isNaN(d) ? esc(iso) : d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}
function proxyById(id) { return state.proxies.find(p => p.id === id) || null; }
function profileById(id) { return state.profiles.find(p => p.id === id) || null; }
function platformBadge(p) {
  const cls = p === "Facebook" ? "fb" : p === "TikTok" ? "tt" : "gm";
  return `<span class="badge ${cls}">${esc(p)}</span>`;
}
function statusBadge(s) {
  const cls = s === "Aktif" ? "ok" : (s === "Checkpoint" || s === "Proxy Gagal" || s === "2FA Gagal" || s === "Salah Password") ? "bad" : "warn";
  return `<span class="badge ${cls}">${esc(s)}</span>`;
}
function normalizeUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : "https://" + u;
}
function download(name, content, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: type || "text/plain;charset=utf-8" }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function copyText(text, label) {
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast((label || "Teks") + " disalin."));
  else toast("Clipboard tidak tersedia di browser ini.");
}

/* ---------- Parsing impor (rahasia selalu dibuang) ---------- */
function parseBulkProfiles(text) {
  const rows = [], seen = new Set(state.profiles.map(p => (p.uid || p.email || "").toLowerCase()).filter(Boolean));
  let secrets = 0, dup = 0, invalid = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t) continue;
    const parts = t.split("|").map(x => x.trim());
    let prof = null;
    if (parts.length >= 3 && PLATFORMS.some(p => p.toLowerCase() === parts[1].toLowerCase())) {
      // Format aman: Nama | Platform | Email/Username | URL
      const platform = PLATFORMS.find(p => p.toLowerCase() === parts[1].toLowerCase());
      prof = { name: parts[0], platform, uid: platform === "Gmail" ? "" : parts[2],
               email: platform === "Gmail" ? parts[2] : "", url: normalizeUrl(parts[3] || "") };
    } else if (parts.length >= 4 && parts[3].includes("@")) {
      // Format FBMAM: UID|PASSWORD|2FA|EMAIL[|proxy][|browser] — password & secret DIBUANG
      if (parts[1]) secrets++;
      if (parts[2]) secrets++;
      prof = { name: parts[0], platform: "Facebook", uid: parts[0], email: parts[3],
               url: "https://www.facebook.com/" + encodeURIComponent(parts[0]) };
      if (parts[5] && BROWSERS.some(b => b.toLowerCase() === parts[5].toLowerCase()))
        prof.browser = BROWSERS.find(b => b.toLowerCase() === parts[5].toLowerCase());
      if (parts[4]) {
        const px = parseProxyString(parts[4]);
        if (px) { if (px.hadPassword) secrets++; prof._proxy = px; }
      }
    }
    if (!prof || !prof.name) { invalid++; continue; }
    const key = (prof.uid || prof.email || "").toLowerCase();
    if (key && seen.has(key)) { dup++; continue; }
    if (key) seen.add(key);
    rows.push(prof);
  }
  return { rows, secrets, dup, invalid };
}
function parseProxyString(s) {
  s = (s || "").trim(); if (!s) return null;
  let type = "HTTP", hadPassword = false, username = "", host = "", port = "";
  const scheme = s.match(/^(https?|socks5):\/\/(.+)$/i);
  if (scheme) { type = scheme[1].toUpperCase() === "SOCKS5" ? "SOCKS5" : scheme[1].toUpperCase(); s = scheme[2]; }
  if (s.includes("@")) {
    const [cred, rest] = s.split("@");
    const c = cred.split(":");
    username = c[0] || ""; if (c[1]) hadPassword = true;
    s = rest;
  }
  const parts = s.split(":");
  if (parts.length >= 4 && !username) { // host:port:username:password
    host = parts[0]; port = parts[1]; username = parts[2]; hadPassword = true;
  } else { host = parts[0] || ""; port = parts[1] || ""; }
  if (!host || !/^\d+$/.test(port)) return null;
  return { type, host, port, username, hadPassword };
}
function parseBulkProxies(text) {
  const rows = [], seen = new Set(state.proxies.map(p => (p.host + ":" + p.port).toLowerCase()));
  let secrets = 0, dup = 0, invalid = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t) continue;
    const px = parseProxyString(t);
    if (!px) { invalid++; continue; }
    if (px.hadPassword) secrets++;
    const key = (px.host + ":" + px.port).toLowerCase();
    if (seen.has(key)) { dup++; continue; }
    seen.add(key); rows.push(px);
  }
  return { rows, secrets, dup, invalid };
}
function newProfile(base) {
  return Object.assign({
    id: uid(), name: "", platform: "Facebook", uid: "", email: "", group: state.settings.defaultGroup || "",
    category: "", browser: state.settings.defaultBrowser || "HP", sessionStatus: "Belum Login",
    url: "", note: "", twofaReminder: "Belum dicatat", proxyId: "", favorite: false,
    lastOpened: "", openCount: 0, photoFolder: "", coverFolder: "", firstName: "", lastName: "",
    bio: "", syncCheck: { foto: false, sampul: false, nama: false, bio: false }, lastSync: "",
    createdAt: new Date().toISOString(),
  }, base || {});
}

/* ---------- Render ---------- */
const TITLES = {
  kontrol: ["Pusat Kontrol", "Kelola profil Gmail, Facebook, dan TikTok dari satu meja kontrol."],
  akun: ["Data Akun", "Daftar profil tanpa password, secret 2FA, cookie, atau token."],
  browser: ["Profil Browser", "Buka sesi manual per profil; cookie tetap di browser kamu."],
  foto: ["Foto & Info Profil", "Catat folder foto/sampul, nama, bio, dan checklist sinkron manual."],
  antrean: ["Antrean & Log", "Rencanakan konten dan lihat riwayat aktivitas."],
  proxy: ["Proxy", "Pool proxy dan penugasannya. Password proxy tidak disimpan."],
  pengaturan: ["Pengaturan", "Tema, bawaan, backup, dan ekspor/impor."],
  runner: ["Runner & Installer", "Kenapa versi aman ini tidak punya runner/auto-login."],
};
function render() {
  document.body.classList.toggle("theme-hijau", state.settings.theme === "hijau");
  document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  document.getElementById("pageTitle").textContent = TITLES[view][0];
  document.getElementById("pageSub").textContent = TITLES[view][1];
  document.getElementById("sideStat").textContent =
    `Total ${state.profiles.length} profil · FB ${state.profiles.filter(p => p.platform === "Facebook").length}` +
    ` · TikTok ${state.profiles.filter(p => p.platform === "TikTok").length}` +
    ` · Gmail ${state.profiles.filter(p => p.platform === "Gmail").length}`;
  const app = document.getElementById("app");
  app.innerHTML = { kontrol: viewKontrol, akun: viewAkun, browser: viewBrowser, foto: viewFoto,
                    antrean: viewAntrean, proxy: viewProxy, pengaturan: viewPengaturan, runner: viewRunner }[view]();
  bind();
}
function warnings() {
  const w = [];
  const noUrl = state.profiles.filter(p => !p.url).length;
  const noProxy = state.profiles.filter(p => !p.proxyId).length;
  const twofa = state.profiles.filter(p => /belum/i.test(p.twofaReminder || "")).length;
  const manual = state.profiles.filter(p => ["Checkpoint", "2FA Gagal", "Proxy Gagal", "Salah Password"].includes(p.sessionStatus)).length;
  const soon = Date.now() + 7 * 864e5;
  const expiring = state.proxies.filter(p => p.expiry && new Date(p.expiry).getTime() <= soon).length;
  const overdue = state.queue.filter(q => q.status !== "Terposting" && q.schedule && new Date(q.schedule).getTime() < Date.now()).length;
  if (noUrl) w.push(`${noUrl} profil tanpa URL`);
  if (noProxy) w.push(`${noProxy} profil tanpa proxy`);
  if (twofa) w.push(`${twofa} profil 2FA belum aktif/belum dicatat`);
  if (manual) w.push(`${manual} profil perlu aksi manual (checkpoint/gagal)`);
  if (expiring) w.push(`${expiring} proxy kedaluwarsa atau ≤7 hari lagi`);
  if (overdue) w.push(`${overdue} antrean konten terlambat`);
  return w;
}
function viewKontrol() {
  const aktif = state.profiles.filter(p => p.sessionStatus === "Aktif").length;
  const manual = state.profiles.filter(p => ["Checkpoint", "2FA Gagal", "Proxy Gagal", "Salah Password"].includes(p.sessionStatus)).length;
  const antrean = state.queue.filter(q => q.status !== "Terposting").length;
  const proxyAktif = state.proxies.filter(p => p.status === "Aktif").length;
  const w = warnings();
  return `
  <div class="cards">
    <div class="card"><div class="num">${state.profiles.length}</div><div class="lbl">Total Akun</div></div>
    <div class="card"><div class="num">${aktif}</div><div class="lbl">Sesi Aktif</div></div>
    <div class="card"><div class="num">${manual}</div><div class="lbl">Perlu Aksi Manual</div></div>
    <div class="card"><div class="num">${antrean}</div><div class="lbl">Antrean Konten</div></div>
    <div class="card"><div class="num">${proxyAktif}/${state.proxies.length}</div><div class="lbl">Proxy Aktif / Total</div></div>
  </div>
  <div class="panel"><h2>Peringatan</h2>
    ${w.length ? `<ul class="tight">${w.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Tidak ada peringatan. Semua profil terlihat rapi.</p>`}
  </div>
  <div class="panel"><h2>Batasan Keselamatan</h2>
    <ul class="tight">
      <li>CAPTCHA dan checkpoint diselesaikan manual oleh pemilik akun.</li>
      <li>Tidak ada komentar massal, auto-like, auto-nonton Reels, atau auto-follow.</li>
      <li>Ganti/hapus email akun dilakukan manual di sesi akun masing-masing.</li>
      <li>Password, secret 2FA, cookie, token, dan password proxy tidak pernah disimpan.</li>
    </ul>
  </div>
  <div class="panel"><h2>Aktivitas Terbaru</h2>
    ${state.logs.length ? `<ul class="tight">${state.logs.slice(0, 10).map(l =>
      `<li><span class="muted small">${fmtDate(l.time)}</span> — <strong>${esc(l.action)}</strong> ${esc(l.detail)}</li>`).join("")}</ul>`
      : `<p class="muted">Belum ada aktivitas tercatat. Mulai dari menu Data Akun untuk menambah profil.</p>`}
  </div>`;
}
function filteredProfiles() {
  return state.profiles.filter(p => {
    if (filters.platform !== "Semua" && p.platform !== filters.platform) return false;
    if (filters.status !== "Semua" && p.sessionStatus !== filters.status) return false;
    if (filters.group !== "Semua" && (p.group || "") !== filters.group) return false;
    if (filters.proxy === "Tanpa Proxy" && p.proxyId) return false;
    if (filters.proxy !== "Semua" && filters.proxy !== "Tanpa Proxy" && p.proxyId !== filters.proxy) return false;
    if (filters.q) {
      const hay = [p.name, p.uid, p.email, p.group, p.category, p.note].join(" ").toLowerCase();
      if (!hay.includes(filters.q.toLowerCase())) return false;
    }
    return true;
  });
}
function profileForm(p) {
  const v = p || newProfile();
  const opts = (arr, cur) => arr.map(x => `<option ${x === cur ? "selected" : ""}>${esc(x)}</option>`).join("");
  return `<form id="profileForm" class="panel">
    <h2>${p ? "Edit Profil" : "Tambah Profil"}</h2>
    <div class="form-grid">
      <label>Nama/Label*<input name="name" required value="${esc(v.name)}" placeholder="Contoh: Akun Utama"></label>
      <label>Platform<select name="platform">${opts(PLATFORMS, v.platform)}</select></label>
      <label>UID / Username<input name="uid" value="${esc(v.uid)}" placeholder="@username atau UID"></label>
      <label>Email terkait<input name="email" type="email" value="${esc(v.email)}" placeholder="nama@contoh.com"></label>
      <label>Grup<input name="group" value="${esc(v.group)}" placeholder="Utama / Cadangan"></label>
      <label>Kategori<input name="category" value="${esc(v.category)}" placeholder="Fanspage / Pribadi"></label>
      <label>Browser<select name="browser">${opts(BROWSERS, v.browser)}</select></label>
      <label>Status Sesi<select name="sessionStatus">${opts(SESSION_STATUSES, v.sessionStatus)}</select></label>
      <label>URL Profil<input name="url" value="${esc(v.url)}" placeholder="facebook.com/namahalaman"></label>
      <label>2FA (pengingat status saja)<input name="twofaReminder" value="${esc(v.twofaReminder)}" placeholder="Aktif · HP / Belum aktif"></label>
      <label>Proxy<select name="proxyId"><option value="">Tanpa proxy</option>
        ${state.proxies.map(x => `<option value="${x.id}" ${x.id === v.proxyId ? "selected" : ""}>${esc(x.label || x.host + ":" + x.port)}</option>`).join("")}</select></label>
      <label>Catatan<input name="note" value="${esc(v.note)}"></label>
    </div>
    <p class="small muted">Jangan isi password atau secret 2FA di kolom mana pun — aplikasi ini memang tidak menyimpannya.</p>
    <div class="toolbar"><button class="btn primary" type="submit">Simpan Profil</button>
    ${p ? `<button class="btn" type="button" id="cancelEdit">Batal</button>` : ""}</div>
  </form>`;
}
function viewAkun() {
  const groups = [...new Set(state.profiles.map(p => p.group).filter(Boolean))];
  const rows = filteredProfiles();
  const editing = editingProfileId ? profileById(editingProfileId) : null;
  return `
  ${profileForm(editing)}
  <div class="panel"><h2>Tambah Banyak Profil</h2>
    <p class="small muted">Satu per baris. Format aman: <code>Nama | Platform | Email/Username | URL</code><br>
    Format FBMAM juga diterima: <code>UID|PASSWORD|2FA|EMAIL</code> — password dan secret 2FA akan <strong>dibuang</strong>, tidak disimpan.</p>
    <textarea id="bulkText" placeholder="Akun Contoh | TikTok | @akuncontoh | https://www.tiktok.com/@akuncontoh"></textarea>
    <div class="toolbar"><button class="btn" id="bulkPreviewBtn">Pratinjau</button>
    <button class="btn primary" id="bulkApplyBtn" ${bulkPreview && bulkPreview.rows.length ? "" : "disabled"}>Tambahkan ${bulkPreview ? bulkPreview.rows.length : 0} Profil</button></div>
    ${bulkPreview ? `<div class="${bulkPreview.secrets ? "warn-box" : "ok-box"}">
      ${bulkPreview.rows.length} valid · ${bulkPreview.dup} duplikat · ${bulkPreview.invalid} tidak valid
      ${bulkPreview.secrets ? `<br><strong>${bulkPreview.secrets} password/secret 2FA akan DIBUANG dan tidak disimpan.</strong>` : ""}
    </div>` : ""}
  </div>
  <div class="panel"><h2>Data Akun (${rows.length} dari ${state.profiles.length})</h2>
    <div class="toolbar">
      <input id="fQ" placeholder="Cari nama, UID, email, grup…" value="${esc(filters.q)}">
      <select id="fPlatform"><option>Semua</option>${PLATFORMS.map(x => `<option ${filters.platform === x ? "selected" : ""}>${x}</option>`).join("")}</select>
      <select id="fStatus"><option>Semua</option>${SESSION_STATUSES.map(x => `<option ${filters.status === x ? "selected" : ""}>${x}</option>`).join("")}</select>
      <select id="fGroup"><option>Semua</option>${groups.map(x => `<option ${filters.group === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
      <select id="fProxy"><option>Semua</option><option ${filters.proxy === "Tanpa Proxy" ? "selected" : ""}>Tanpa Proxy</option>
        ${state.proxies.map(x => `<option value="${x.id}" ${filters.proxy === x.id ? "selected" : ""}>${esc(x.label || x.host + ":" + x.port)}</option>`).join("")}</select>
      <span class="small muted">Terpilih: ${selected.size}</span>
      <select id="bulkStatus">${SESSION_STATUSES.map(x => `<option>${x}</option>`).join("")}</select>
      <button class="btn small" id="bulkStatusBtn">Tandai Status</button>
      <button class="btn small danger" id="bulkDeleteBtn">Hapus Terpilih</button>
    </div>
    <div class="table-wrap"><table><thead><tr>
      <th><input type="checkbox" id="checkAll"></th><th>★</th><th>Platform</th><th>Nama</th><th>UID / Email</th>
      <th>Grup</th><th>Browser</th><th>Status Sesi</th><th>Proxy</th><th>2FA</th><th>Terakhir Dibuka</th><th>Aksi</th>
    </tr></thead><tbody>
    ${rows.map(p => { const px = proxyById(p.proxyId); return `<tr>
      <td><input type="checkbox" class="rowCheck" data-id="${p.id}" ${selected.has(p.id) ? "checked" : ""}></td>
      <td><button class="btn small" data-act="fav" data-id="${p.id}">${p.favorite ? "★" : "☆"}</button></td>
      <td>${platformBadge(p.platform)}</td>
      <td><strong>${esc(p.name)}</strong>${p.category ? `<div class="small muted">${esc(p.category)}</div>` : ""}</td>
      <td>${esc(p.uid || "—")}<div class="small muted">${esc(p.email || "")}</div></td>
      <td>${esc(p.group || "—")}</td><td>${esc(p.browser)}</td><td>${statusBadge(p.sessionStatus)}</td>
      <td>${px ? esc(px.label || px.host + ":" + px.port) : '<span class="muted">Tanpa proxy</span>'}</td>
      <td class="small">${esc(p.twofaReminder || "—")}</td>
      <td class="small">${fmtDate(p.lastOpened)}${p.openCount ? ` (${p.openCount}×)` : ""}</td>
      <td><div class="row-actions">
        <button class="btn small" data-act="open" data-id="${p.id}">Buka</button>
        <button class="btn small" data-act="edit" data-id="${p.id}">Edit</button>
        <button class="btn small" data-act="copy" data-id="${p.id}">Salin ID</button>
        <button class="btn small danger" data-act="del" data-id="${p.id}">Hapus</button>
      </div></td></tr>`; }).join("") || `<tr><td colspan="12" class="muted">Belum ada profil. Tambah lewat formulir atau Tambah Banyak di atas.</td></tr>`}
    </tbody></table></div>
  </div>`;
}

function viewBrowser() {
  return `<div class="panel"><h2>Profil Browser</h2>
    <p class="small muted">Website tidak bisa membuka profil Chrome terpisah atau memasang proxy otomatis.
    Tombol Buka Sesi membuka URL profil di tab baru dan menandai statusnya; login dan pemasangan proxy tetap manual.
    Cookie sesi tetap di browser kamu dan tidak pernah diunggah ke mana pun oleh aplikasi ini.</p>
    <div class="toolbar">
      <button class="btn" id="openAllBtn">Buka Semua Terpilih (${selected.size})</button>
      <button class="btn" id="closeAllBtn">Tandai Semua Ditutup</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Akun</th><th>Platform</th><th>Browser</th><th>Proxy</th>
      <th>Status Sesi</th><th>Terakhir Dibuka</th><th>Aksi</th></tr></thead><tbody>
    ${state.profiles.map(p => { const px = proxyById(p.proxyId); return `<tr>
      <td><strong>${esc(p.name)}</strong><div class="small muted">${esc(p.uid || p.email || "")}</div></td>
      <td>${platformBadge(p.platform)}</td><td>${esc(p.browser)}</td>
      <td>${px ? esc(px.type + " " + px.host + ":" + px.port) : '<span class="muted">Tanpa proxy</span>'}</td>
      <td>${statusBadge(p.sessionStatus)}</td><td class="small">${fmtDate(p.lastOpened)}</td>
      <td><div class="row-actions">
        <button class="btn small primary" data-act="open" data-id="${p.id}">Buka Sesi</button>
        <button class="btn small" data-act="close" data-id="${p.id}">Tutup</button>
        ${px ? `<button class="btn small" data-act="copyProxy" data-id="${px.id}">Salin Proxy</button>` : ""}
      </div></td></tr>`; }).join("") || `<tr><td colspan="7" class="muted">Belum ada profil.</td></tr>`}
    </tbody></table></div></div>`;
}
function viewFoto() {
  return `<div class="panel"><h2>Foto &amp; Info Profil</h2>
    <p class="small muted">Catat folder foto/sampul di PC/HP kamu, nama dan bio bawaan, lalu tandai checklist setelah
    kamu memperbaruinya manual di platform. Aplikasi ini tidak mengunggah foto atau mengubah profil otomatis.</p>
    ${state.profiles.map(p => `<form class="panel infoForm" data-id="${p.id}">
      <h3>${esc(p.name)} ${platformBadge(p.platform)}</h3>
      <div class="form-grid">
        <label>Folder Foto Profil<input name="photoFolder" value="${esc(p.photoFolder)}" placeholder="C:\\FotoProfil\\akun1"></label>
        <label>Folder Sampul<input name="coverFolder" value="${esc(p.coverFolder)}" placeholder="C:\\Sampul\\akun1"></label>
        <label>Nama Depan<input name="firstName" value="${esc(p.firstName)}"></label>
        <label>Nama Belakang<input name="lastName" value="${esc(p.lastName)}"></label>
        <label>Bio Bawaan<input name="bio" value="${esc(p.bio)}"></label>
      </div>
      <div class="toolbar" style="margin-top:10px">
        ${["foto", "sampul", "nama", "bio"].map(k =>
          `<label style="flex-direction:row;align-items:center;gap:6px">
             <input type="checkbox" name="sync_${k}" ${p.syncCheck && p.syncCheck[k] ? "checked" : ""}> ${k} sudah dicek</label>`).join("")}
        <span class="small muted">Terakhir sinkron: ${fmtDate(p.lastSync)}</span>
      </div>
      <div class="toolbar">
        <button class="btn primary small" type="submit">Simpan Info</button>
        <button class="btn small" type="button" data-act="open" data-id="${p.id}">Buka Profil untuk Update Manual</button>
      </div>
    </form>`).join("") || `<p class="muted">Belum ada profil.</p>`}
  </div>`;
}
function viewAntrean() {
  const editing = editingQueueId ? state.queue.find(q => q.id === editingQueueId) : null;
  const v = editing || { profileId: "", title: "", caption: "", hashtags: "", schedule: "", status: "Draft", note: "" };
  const sorted = [...state.queue].sort((a, b) => (a.schedule || "9999") < (b.schedule || "9999") ? -1 : 1);
  return `
  <form id="queueForm" class="panel"><h2>${editing ? "Edit" : "Tambah"} Antrean Konten</h2>
    <div class="form-grid">
      <label>Profil<select name="profileId"><option value="">— pilih profil —</option>
        ${state.profiles.map(p => `<option value="${p.id}" ${v.profileId === p.id ? "selected" : ""}>${esc(p.name)} (${esc(p.platform)})</option>`).join("")}</select></label>
      <label>Judul Video*<input name="title" required value="${esc(v.title)}"></label>
      <label>Jadwal<input name="schedule" type="datetime-local" value="${esc((v.schedule || "").slice(0, 16))}"></label>
      <label>Status<select name="status">${QUEUE_STATUSES.map(x => `<option ${v.status === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Hashtag<input name="hashtags" value="${esc(v.hashtags)}" placeholder="#desa #cerita"></label>
      <label>Catatan File<input name="note" value="${esc(v.note)}" placeholder="episode-001.mp4"></label>
    </div>
    <label style="margin-top:10px">Caption<textarea name="caption">${esc(v.caption)}</textarea></label>
    <div class="toolbar" style="margin-top:10px"><button class="btn primary" type="submit">Simpan Antrean</button>
    ${editing ? `<button class="btn" type="button" id="cancelQueue">Batal</button>` : ""}</div>
    <p class="small muted">Perencana saja — upload tetap manual oleh pemilik akun.</p>
  </form>
  <div class="panel"><h2>Antrean Konten (${state.queue.length})</h2>
    <div class="table-wrap"><table><thead><tr><th>Judul</th><th>Profil</th><th>Jadwal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
    ${sorted.map(q => { const p = profileById(q.profileId); const late = q.status !== "Terposting" && q.schedule && new Date(q.schedule) < new Date();
      return `<tr><td><strong>${esc(q.title)}</strong><div class="small muted">${esc(q.note || "")}</div></td>
      <td>${p ? esc(p.name) : "—"}</td>
      <td class="small">${fmtDate(q.schedule)}${late ? ' <span class="badge bad">Terlambat</span>' : ""}</td>
      <td><span class="badge ${q.status === "Terposting" ? "ok" : q.status === "Siap" ? "warn" : ""}">${esc(q.status)}</span></td>
      <td><div class="row-actions">
        <button class="btn small" data-qact="copy" data-id="${q.id}">Salin Caption</button>
        <button class="btn small" data-qact="done" data-id="${q.id}">Tandai Terposting</button>
        <button class="btn small" data-qact="edit" data-id="${q.id}">Edit</button>
        <button class="btn small danger" data-qact="del" data-id="${q.id}">Hapus</button>
      </div></td></tr>`; }).join("") || `<tr><td colspan="5" class="muted">Antrean kosong.</td></tr>`}
    </tbody></table></div>
  </div>
  <div class="panel"><h2>Log Aktivitas</h2>
    <div class="toolbar"><input id="logQ" placeholder="Cari log…">
      <button class="btn small danger" id="clearLogBtn">Bersihkan Log</button></div>
    <div id="logList">${logListHtml("")}</div>
  </div>`;
}
function logListHtml(q) {
  const rows = state.logs.filter(l => !q || (l.action + " " + l.detail).toLowerCase().includes(q.toLowerCase()));
  return rows.length ? `<ul class="tight">${rows.slice(0, 100).map(l =>
    `<li><span class="muted small">${fmtDate(l.time)}</span> — <strong>${esc(l.action)}</strong> ${esc(l.detail)}</li>`).join("")}</ul>`
    : `<p class="muted">Tidak ada log.</p>`;
}
function viewProxy() {
  const editing = editingProxyId ? proxyById(editingProxyId) : null;
  const v = editing || { label: "", type: "HTTP", host: "", port: "", username: "", country: "", provider: "", expiry: "", status: "Belum Dicek", note: "" };
  return `
  <form id="proxyForm" class="panel"><h2>${editing ? "Edit" : "Tambah"} Proxy</h2>
    <div class="form-grid">
      <label>Label<input name="label" value="${esc(v.label)}" placeholder="Proxy Utama"></label>
      <label>Tipe<select name="type">${["HTTP", "HTTPS", "SOCKS5"].map(x => `<option ${v.type === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Host*<input name="host" required value="${esc(v.host)}" placeholder="1.2.3.4"></label>
      <label>Port*<input name="port" required inputmode="numeric" value="${esc(v.port)}" placeholder="8080"></label>
      <label>Username<input name="username" value="${esc(v.username)}"></label>
      <label>Negara/Kota<input name="country" value="${esc(v.country)}"></label>
      <label>Penyedia<input name="provider" value="${esc(v.provider)}"></label>
      <label>Kedaluwarsa<input name="expiry" type="date" value="${esc(v.expiry || "")}"></label>
      <label>Status<select name="status">${["Aktif", "Mati", "Belum Dicek"].map(x => `<option ${v.status === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Catatan<input name="note" value="${esc(v.note)}"></label>
    </div>
    <p class="small muted">Password proxy tidak disimpan. Proxy dipasang manual di Chrome/HP.</p>
    <div class="toolbar"><button class="btn primary" type="submit">Simpan Proxy</button>
    ${editing ? `<button class="btn" type="button" id="cancelProxy">Batal</button>` : ""}</div>
  </form>
  <div class="panel"><h2>Tambah Banyak Proxy</h2>
    <p class="small muted">Satu per baris: <code>host:port</code>, <code>host:port:username:password</code>,
    <code>username:password@host:port</code>, atau <code>socks5://host:port</code>. Password selalu dibuang.</p>
    <textarea id="proxyBulkText" placeholder="1.2.3.4:8080"></textarea>
    <div class="toolbar"><button class="btn" id="proxyBulkPreviewBtn">Pratinjau</button>
    <button class="btn primary" id="proxyBulkApplyBtn" ${proxyBulkPreview && proxyBulkPreview.rows.length ? "" : "disabled"}>Tambahkan ${proxyBulkPreview ? proxyBulkPreview.rows.length : 0} Proxy</button></div>
    ${proxyBulkPreview ? `<div class="${proxyBulkPreview.secrets ? "warn-box" : "ok-box"}">
      ${proxyBulkPreview.rows.length} valid · ${proxyBulkPreview.dup} duplikat · ${proxyBulkPreview.invalid} tidak valid
      ${proxyBulkPreview.secrets ? `<br><strong>${proxyBulkPreview.secrets} password proxy akan DIBUANG dan tidak disimpan.</strong>` : ""}
    </div>` : ""}
  </div>
  <div class="panel"><h2>Pool Proxy (${state.proxies.length})</h2>
    <div class="table-wrap"><table><thead><tr><th>Label</th><th>Tipe</th><th>Host:Port</th><th>Username</th>
      <th>Status</th><th>Kedaluwarsa</th><th>Dipakai Oleh</th><th>Terakhir Dicek</th><th>Aksi</th></tr></thead><tbody>
    ${state.proxies.map(p => { const used = state.profiles.filter(x => x.proxyId === p.id);
      return `<tr><td><strong>${esc(p.label || "—")}</strong>${p.needsPassword ? '<div class="small muted">butuh password (tidak disimpan)</div>' : ""}</td>
      <td>${esc(p.type)}</td><td>${esc(p.host)}:${esc(p.port)}</td><td>${esc(p.username || "—")}</td>
      <td><span class="badge ${p.status === "Aktif" ? "ok" : p.status === "Mati" ? "bad" : "warn"}">${esc(p.status)}</span></td>
      <td class="small">${esc(p.expiry || "—")}</td>
      <td class="small">${used.length ? used.map(x => esc(x.name)).join(", ") : "—"}</td>
      <td class="small">${fmtDate(p.lastChecked)}</td>
      <td><div class="row-actions">
        <button class="btn small" data-pact="copy" data-id="${p.id}">Salin</button>
        <button class="btn small" data-pact="checkOk" data-id="${p.id}">Dicek Aktif</button>
        <button class="btn small" data-pact="checkBad" data-id="${p.id}">Dicek Mati</button>
        <button class="btn small" data-pact="edit" data-id="${p.id}">Edit</button>
        <button class="btn small danger" data-pact="del" data-id="${p.id}">Hapus</button>
      </div></td></tr>`; }).join("") || `<tr><td colspan="9" class="muted">Pool proxy kosong.</td></tr>`}
    </tbody></table></div>
    <p class="small muted">Website tidak bisa menguji proxy secara langsung; status dicek manual setelah kamu memasangnya di Chrome/HP.</p>
  </div>`;
}
function viewPengaturan() {
  const s = state.settings;
  return `<div class="panel"><h2>Pengaturan</h2>
    <div class="form-grid">
      <label>Tema<select id="setTheme">
        <option value="gelap" ${s.theme === "gelap" ? "selected" : ""}>Gelap (navy-cyan)</option>
        <option value="hijau" ${s.theme === "hijau" ? "selected" : ""}>Hijau</option></select></label>
      <label>Browser Bawaan<select id="setBrowser">${BROWSERS.map(x => `<option ${s.defaultBrowser === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Grup Bawaan<input id="setGroup" value="${esc(s.defaultGroup)}"></label>
    </div>
    <div class="toolbar" style="margin-top:12px"><button class="btn primary" id="saveSettingsBtn">Simpan Pengaturan</button></div>
  </div>
  <div class="panel"><h2>Backup &amp; Ekspor</h2>
    <div class="toolbar">
      <button class="btn" id="exportJsonBtn">Backup JSON</button>
      <button class="btn" id="exportCsvBtn">Ekspor CSV Profil</button>
      <label class="btn" style="flex-direction:row;cursor:pointer">Impor JSON<input type="file" id="importJsonFile" accept=".json" hidden></label>
      <label class="btn" style="flex-direction:row;cursor:pointer">Impor CSV<input type="file" id="importCsvFile" accept=".csv" hidden></label>
    </div>
    <p class="small muted">Backup hanya berisi data aman (tanpa password/secret/cookie/token). Simpan file backup di tempat aman.</p>
  </div>
  <div class="panel"><h2>Zona Berbahaya</h2>
    <button class="btn danger" id="clearAllBtn">Hapus Semua Data Lokal</button>
  </div>`;
}
function viewRunner() {
  return `<div class="panel"><h2>Runner &amp; Installer — Sengaja Tidak Ada</h2>
    <p>Versi aman ini <strong>tidak punya runner .exe, Runner Key, atau auto-login</strong>. Alasannya:</p>
    <ul class="tight">
      <li>Auto-login membutuhkan penyimpanan password dan secret 2FA — bahan pengambilalihan akun penuh.</li>
      <li>Program .exe yang tidak terverifikasi berisiko membawa malware atau mencuri sesi.</li>
      <li>CAPTCHA/checkpoint adalah perlindungan platform; melewatinya otomatis melanggar aturan platform.</li>
      <li>Komentar massal, auto-like, dan auto-nonton adalah engagement palsu yang bisa membuat akun dibatasi/dihapus.</li>
    </ul>
    <h3>Alur kerja manual yang aman</h3>
    <ul class="tight">
      <li>Catat profil, grup, proxy, dan status sesi di aplikasi ini.</li>
      <li>Pasang proxy manual di Chrome/HP, lalu login manual sekali per profil.</li>
      <li>Siapkan caption dan jadwal di Antrean Konten, upload manual, lalu tandai Terposting.</li>
      <li>Backup JSON secara berkala dari menu Pengaturan.</li>
    </ul>
  </div>`;
}

/* ---------- Aksi ---------- */
function openProfile(p) {
  if (!p) return;
  p.lastOpened = new Date().toISOString();
  p.openCount = (p.openCount || 0) + 1;
  if (p.sessionStatus === "Belum Login" || p.sessionStatus === "Ditutup") p.sessionStatus = "Aktif";
  log("Buka sesi", p.name); save();
  if (p.url) window.open(normalizeUrl(p.url), "_blank", "noopener");
  else toast("Profil ini belum punya URL.");
  render();
}
function formData(form) {
  const o = {};
  new FormData(form).forEach((v, k) => { o[k] = typeof v === "string" ? v.trim() : v; });
  return o;
}
function csvEscape(v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; }
function exportCsv() {
  const head = ["Nama", "Platform", "UID", "Email", "Grup", "Kategori", "Browser", "Status Sesi", "URL", "2FA Pengingat", "Proxy", "Catatan"];
  const lines = [head.join(",")];
  for (const p of state.profiles) {
    const px = proxyById(p.proxyId);
    lines.push([p.name, p.platform, p.uid, p.email, p.group, p.category, p.browser, p.sessionStatus,
      p.url, p.twofaReminder, px ? px.host + ":" + px.port : "", p.note].map(csvEscape).join(","));
  }
  download("kelola-akun-profil.csv", lines.join("\n"), "text/csv;charset=utf-8");
  log("Ekspor CSV", state.profiles.length + " profil"); save();
}
function parseCsv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function bind() {
  const $ = id => document.getElementById(id);
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };

  on("profileForm", "submit", e => {
    e.preventDefault();
    const d = formData(e.target);
    d.url = normalizeUrl(d.url);
    if (editingProfileId) {
      Object.assign(profileById(editingProfileId), d);
      log("Edit profil", d.name); editingProfileId = null;
    } else {
      state.profiles.push(newProfile(d));
      log("Tambah profil", d.name);
    }
    save(); toast("Profil disimpan."); render();
  });
  on("cancelEdit", "click", () => { editingProfileId = null; render(); });
  on("bulkPreviewBtn", "click", () => { bulkPreview = parseBulkProfiles($("bulkText").value); render(); });
  on("bulkApplyBtn", "click", () => {
    if (!bulkPreview) return;
    for (const r of bulkPreview.rows) {
      const p = newProfile(r);
      if (r._proxy) {
        let px = state.proxies.find(x => x.host === r._proxy.host && x.port === r._proxy.port);
        if (!px) {
          px = Object.assign({ id: uid(), label: "", country: "", provider: "", expiry: "",
            status: "Belum Dicek", note: "", needsPassword: !!r._proxy.hadPassword, lastChecked: "" }, r._proxy);
          delete px.hadPassword; state.proxies.push(px);
        }
        p.proxyId = px.id;
      }
      delete p._proxy;
      state.profiles.push(p);
    }
    log("Impor massal profil", bulkPreview.rows.length + " profil, " + bulkPreview.secrets + " rahasia dibuang");
    bulkPreview = null; save(); toast("Profil ditambahkan."); render();
  });
  const bindFilter = (id, key) => on(id, "input", e => { filters[key] = e.target.value; render(); restoreFocus(id); });
  bindFilter("fQ", "q"); bindFilter("fPlatform", "platform"); bindFilter("fStatus", "status");
  bindFilter("fGroup", "group"); bindFilter("fProxy", "proxy");
  on("checkAll", "change", e => {
    filteredProfiles().forEach(p => e.target.checked ? selected.add(p.id) : selected.delete(p.id));
    render();
  });
  document.querySelectorAll(".rowCheck").forEach(c => c.addEventListener("change", e => {
    e.target.checked ? selected.add(e.target.dataset.id) : selected.delete(e.target.dataset.id);
    render();
  }));
  on("bulkStatusBtn", "click", () => {
    const s = $("bulkStatus").value;
    state.profiles.forEach(p => { if (selected.has(p.id)) p.sessionStatus = s; });
    log("Tandai status massal", selected.size + " profil → " + s); save(); render();
  });
  on("bulkDeleteBtn", "click", () => {
    if (!selected.size || !confirm("Hapus " + selected.size + " profil terpilih?")) return;
    state.profiles = state.profiles.filter(p => !selected.has(p.id));
    log("Hapus profil massal", selected.size + " profil"); selected.clear(); save(); render();
  });
  document.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", () => {
    const p = profileById(b.dataset.id);
    if (b.dataset.act === "open") openProfile(p);
    else if (b.dataset.act === "close" && p) { p.sessionStatus = "Ditutup"; log("Tutup sesi", p.name); save(); render(); }
    else if (b.dataset.act === "fav" && p) { p.favorite = !p.favorite; save(); render(); }
    else if (b.dataset.act === "edit") { editingProfileId = b.dataset.id; view = "akun"; render(); window.scrollTo(0, 0); }
    else if (b.dataset.act === "copy" && p) copyText(p.uid || p.email || p.name, "ID");
    else if (b.dataset.act === "copyProxy") { const px = proxyById(b.dataset.id); if (px) copyText(px.host + ":" + px.port, "Proxy"); }
    else if (b.dataset.act === "del" && p && confirm("Hapus profil " + p.name + "?")) {
      state.profiles = state.profiles.filter(x => x.id !== p.id);
      log("Hapus profil", p.name); save(); render();
    }
  }));
  on("openAllBtn", "click", () => {
    const list = state.profiles.filter(p => selected.has(p.id) && p.url);
    if (!list.length) { toast("Pilih profil dulu di menu Data Akun."); return; }
    list.forEach(p => openProfile(p));
  });
  on("closeAllBtn", "click", () => {
    state.profiles.forEach(p => { p.sessionStatus = "Ditutup"; });
    log("Tandai semua ditutup", ""); save(); render();
  });
  document.querySelectorAll(".infoForm").forEach(f => f.addEventListener("submit", e => {
    e.preventDefault();
    const p = profileById(f.dataset.id); if (!p) return;
    const d = formData(f);
    p.photoFolder = d.photoFolder; p.coverFolder = d.coverFolder;
    p.firstName = d.firstName; p.lastName = d.lastName; p.bio = d.bio;
    p.syncCheck = { foto: !!d.sync_foto, sampul: !!d.sync_sampul, nama: !!d.sync_nama, bio: !!d.sync_bio };
    if (Object.values(p.syncCheck).every(Boolean)) p.lastSync = new Date().toISOString();
    log("Simpan info profil", p.name); save(); toast("Info profil disimpan."); render();
  }));
  on("queueForm", "submit", e => {
    e.preventDefault();
    const d = formData(e.target);
    if (editingQueueId) {
      Object.assign(state.queue.find(q => q.id === editingQueueId), d);
      log("Edit antrean", d.title); editingQueueId = null;
    } else {
      state.queue.push(Object.assign({ id: uid() }, d));
      log("Tambah antrean", d.title);
    }
    save(); toast("Antrean disimpan."); render();
  });
  on("cancelQueue", "click", () => { editingQueueId = null; render(); });
  document.querySelectorAll("[data-qact]").forEach(b => b.addEventListener("click", () => {
    const q = state.queue.find(x => x.id === b.dataset.id); if (!q) return;
    if (b.dataset.qact === "copy") copyText([q.caption, q.hashtags].filter(Boolean).join("\n"), "Caption");
    else if (b.dataset.qact === "done") { q.status = "Terposting"; log("Antrean terposting", q.title); save(); render(); }
    else if (b.dataset.qact === "edit") { editingQueueId = q.id; render(); window.scrollTo(0, 0); }
    else if (b.dataset.qact === "del" && confirm("Hapus antrean " + q.title + "?")) {
      state.queue = state.queue.filter(x => x.id !== q.id); log("Hapus antrean", q.title); save(); render();
    }
  }));
  on("logQ", "input", e => { $("logList").innerHTML = logListHtml(e.target.value); });
  on("clearLogBtn", "click", () => {
    if (!confirm("Bersihkan semua log?")) return;
    state.logs = []; save(); render();
  });
  on("proxyForm", "submit", e => {
    e.preventDefault();
    const d = formData(e.target);
    if (!/^\d+$/.test(d.port)) { toast("Port harus angka."); return; }
    if (editingProxyId) {
      Object.assign(proxyById(editingProxyId), d);
      log("Edit proxy", d.host + ":" + d.port); editingProxyId = null;
    } else {
      state.proxies.push(Object.assign({ id: uid(), needsPassword: false, lastChecked: "" }, d));
      log("Tambah proxy", d.host + ":" + d.port);
    }
    save(); toast("Proxy disimpan."); render();
  });
  on("cancelProxy", "click", () => { editingProxyId = null; render(); });
  on("proxyBulkPreviewBtn", "click", () => { proxyBulkPreview = parseBulkProxies($("proxyBulkText").value); render(); });
  on("proxyBulkApplyBtn", "click", () => {
    if (!proxyBulkPreview) return;
    for (const r of proxyBulkPreview.rows) {
      state.proxies.push({ id: uid(), label: "", type: r.type, host: r.host, port: r.port,
        username: r.username, country: "", provider: "", expiry: "", status: "Belum Dicek",
        note: "", needsPassword: !!r.hadPassword, lastChecked: "" });
    }
    log("Impor massal proxy", proxyBulkPreview.rows.length + " proxy, " + proxyBulkPreview.secrets + " password dibuang");
    proxyBulkPreview = null; save(); toast("Proxy ditambahkan."); render();
  });
  document.querySelectorAll("[data-pact]").forEach(b => b.addEventListener("click", () => {
    const p = proxyById(b.dataset.id); if (!p) return;
    if (b.dataset.pact === "copy") copyText(p.host + ":" + p.port, "Proxy");
    else if (b.dataset.pact === "checkOk" || b.dataset.pact === "checkBad") {
      p.status = b.dataset.pact === "checkOk" ? "Aktif" : "Mati";
      p.lastChecked = new Date().toISOString();
      log("Tandai proxy dicek", p.host + ":" + p.port + " " + p.status); save(); render();
    }
    else if (b.dataset.pact === "edit") { editingProxyId = p.id; render(); window.scrollTo(0, 0); }
    else if (b.dataset.pact === "del" && confirm("Hapus proxy " + p.host + ":" + p.port + "?")) {
      state.profiles.forEach(x => { if (x.proxyId === p.id) x.proxyId = ""; });
      state.proxies = state.proxies.filter(x => x.id !== p.id);
      log("Hapus proxy", p.host + ":" + p.port); save(); render();
    }
  }));
  on("saveSettingsBtn", "click", () => {
    state.settings.theme = $("setTheme").value;
    state.settings.defaultBrowser = $("setBrowser").value;
    state.settings.defaultGroup = $("setGroup").value.trim();
    log("Simpan pengaturan", "tema " + state.settings.theme); save(); toast("Pengaturan disimpan."); render();
  });
  on("exportJsonBtn", "click", () => {
    download("kelola-akun-backup.json", JSON.stringify(state, null, 2), "application/json");
    log("Backup JSON", ""); save();
  });
  on("exportCsvBtn", "click", exportCsv);
  on("importJsonFile", "change", e => readFile(e.target, text => {
    try {
      const s = JSON.parse(text);
      if (!Array.isArray(s.profiles)) throw new Error("format");
      if (!confirm("Pulihkan backup? Data lokal saat ini akan diganti.")) return;
      state = { profiles: s.profiles || [], proxies: s.proxies || [], queue: s.queue || [],
                logs: s.logs || [], settings: Object.assign(state.settings, s.settings || {}) };
      log("Pulihkan backup JSON", state.profiles.length + " profil");
      save(); toast("Backup dipulihkan."); render();
    } catch (err) { toast("File JSON tidak valid."); }
  }));
  on("importCsvFile", "change", e => readFile(e.target, text => {
    const rows = parseCsv(text);
    if (rows.length < 2) { toast("CSV kosong."); return; }
    let added = 0;
    for (const r of rows.slice(1)) {
      if (!r[0]) continue;
      const platform = PLATFORMS.includes(r[1]) ? r[1] : "Facebook";
      state.profiles.push(newProfile({ name: r[0], platform, uid: r[2] || "", email: r[3] || "",
        group: r[4] || "", category: r[5] || "", browser: BROWSERS.includes(r[6]) ? r[6] : "HP",
        sessionStatus: SESSION_STATUSES.includes(r[7]) ? r[7] : "Belum Login",
        url: normalizeUrl(r[8] || ""), twofaReminder: r[9] || "Belum dicatat", note: r[11] || "" }));
      added++;
    }
    log("Impor CSV", added + " profil"); save(); toast(added + " profil diimpor."); render();
  }));
  on("clearAllBtn", "click", () => {
    if (!confirm("Hapus SEMUA data lokal Kelola Akun di browser ini?")) return;
    state = { profiles: [], proxies: [], queue: [], logs: [], settings: state.settings };
    selected.clear(); save(); toast("Semua data dihapus."); render();
  });
}
function readFile(input, fn) {
  const f = input.files && input.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => fn(String(r.result || ""));
  r.readAsText(f, "UTF-8");
}
function restoreFocus(id) {
  const el = document.getElementById(id);
  if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); }
}
document.getElementById("nav").addEventListener("click", e => {
  const b = e.target.closest("button[data-view]");
  if (!b) return;
  view = b.dataset.view;
  document.getElementById("sidebar").classList.remove("open");
  render();
});
document.getElementById("hamburger").addEventListener("click", () =>
  document.getElementById("sidebar").classList.toggle("open"));
document.addEventListener("keydown", e => {
  if (e.target.matches("input,textarea,select")) return;
  if (e.key === "/") { e.preventDefault(); view = "akun"; render(); restoreFocus("fQ"); }
  if (e.key === "n") { view = "akun"; editingProfileId = null; render(); window.scrollTo(0, 0); }
});
render();
