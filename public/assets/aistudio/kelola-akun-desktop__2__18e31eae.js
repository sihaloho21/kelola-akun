#!/usr/bin/env node
"use strict";
/* Kelola Akun — Runner Desktop Lokal (Node.js built-in, tanpa dependency tambahan)
   Jalankan di PC Anda: node kelola-runner.js
   Mendengarkan hanya di 127.0.0.1:4789 untuk meluncurkan profil Chrome terpisah
   (--user-data-dir, --proxy-server, --window-size, --lang) dan mengecek koneksi proxy. */

const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const net = require("net");
const crypto = require("crypto");
const { spawn } = require("child_process");

const HOST = "127.0.0.1";
const PORT = Number(process.env.RUNNER_PORT) || 4789;
const DEFAULT_BASE_DIR = path.join(os.homedir(), "KelolaAkunProfiles");
const KEY_FILE = path.join(os.homedir(), ".kelola-akun-runner-key");
const EMBEDDED_FILES = {"index.html":"<!DOCTYPE html>\n<html lang=\"id\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<title>Kelola Akun — Manajer Profil Aman</title>\n<meta name=\"description\" content=\"Manajer profil Gmail, Facebook, dan TikTok dengan brankas lokal terenkripsi untuk menyimpan password, secret 2FA TOTP, cookie sesi, token akses, dan password proxy.\">\n<link rel=\"stylesheet\" href=\"styles.css\">\n</head>\n<body>\n<div class=\"layout\">\n  <aside class=\"sidebar\" id=\"sidebar\">\n    <div class=\"brand\">\n      <div class=\"brand-mark\">KA</div>\n      <div>\n        <div class=\"brand-name\">KELOLA AKUN</div>\n        <div class=\"brand-sub\">Manajer Profil &amp; Brankas</div>\n      </div>\n    </div>\n    <nav class=\"nav\" id=\"nav\">\n      <button data-view=\"kontrol\" class=\"active\">Pusat Kontrol</button>\n      <button data-view=\"akun\">Data Akun</button>\n      <button data-view=\"browser\">Profil Browser</button>\n      <button data-view=\"foto\">Foto &amp; Info Profil</button>\n      <button data-view=\"antrean\">Antrean &amp; Log</button>\n      <button data-view=\"proxy\">Proxy</button>\n      <button data-view=\"pengaturan\">Pengaturan</button>\n      <button data-view=\"runner\">Runner Lokal</button>\n    </nav>\n    <div id=\"vaultSide\"></div>\n    <div class=\"side-note\">\n      Rahasia akun (password, secret 2FA, cookie, token, password proxy) hanya disimpan\n      <strong>lokal di browser ini</strong> dan dapat dikunci dengan Master Password AES-GCM.\n    </div>\n    <div class=\"side-stat\" id=\"sideStat\"></div>\n  </aside>\n  <div class=\"main-wrap\">\n    <header class=\"topbar\">\n      <button class=\"hamburger\" id=\"hamburger\" aria-label=\"Menu\">☰</button>\n      <div>\n        <h1 id=\"pageTitle\">Pusat Kontrol</h1>\n        <p id=\"pageSub\">Kelola profil Gmail, Facebook, dan TikTok dari satu meja kontrol.</p>\n      </div>\n    </header>\n    <main id=\"app\"></main>\n    <footer class=\"footer\">\n      Kelola Akun — manajer profil, brankas rahasia lokal, dan Auto-Login via Runner Desktop Lokal. Tidak ada bot komentar massal,\n      auto-like, auto-nonton, atau auto-posting. Data tersimpan lokal di browser ini (localStorage).\n    </footer>\n  </div>\n</div>\n<div id=\"modalRoot\"></div>\n<div class=\"toast\" id=\"toast\" role=\"status\"></div>\n<script src=\"app.js\"></script>\n</body>\n</html>\n","styles.css":":root{\n  --bg:#070d1a; --panel:#0d1626; --panel2:#111e33; --line:#1e2f4a;\n  --text:#e8f1fc; --muted:#93a7c4; --accent:#22d3ee; --accent-dark:#083344;\n  --green:#22c55e; --red:#f87171; --amber:#fbbf24;\n}\nbody.theme-hijau{\n  --bg:#eef6ee; --panel:#ffffff; --panel2:#e6f2e6; --line:#c8dec8;\n  --text:#14301a; --muted:#4c6b52; --accent:#16a34a; --accent-dark:#052e16;\n}\n*{box-sizing:border-box}\nbody{margin:0;font-family:system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;background:var(--bg);color:var(--text)}\n.layout{display:flex;min-height:100vh}\n.sidebar{width:250px;flex:0 0 250px;background:var(--panel);border-right:1px solid var(--line);padding:18px 14px;display:flex;flex-direction:column;gap:16px}\n.brand{display:flex;gap:12px;align-items:center}\n.brand-mark{width:44px;height:44px;border-radius:12px;background:var(--accent);color:var(--accent-dark);display:grid;place-items:center;font-weight:800}\n.brand-name{font-weight:800;letter-spacing:.06em}\n.brand-sub{color:var(--muted);font-size:12px}\n.nav{display:flex;flex-direction:column;gap:6px}\n.nav button{text-align:left;background:transparent;border:1px solid transparent;color:var(--text);padding:10px 12px;border-radius:10px;cursor:pointer;font-size:14px}\n.nav button:hover{background:var(--panel2)}\n.nav button.active{background:var(--panel2);border-color:var(--accent);color:var(--accent);font-weight:700}\n.side-note{font-size:12px;color:var(--muted);border:1px dashed var(--line);border-radius:10px;padding:10px;line-height:1.5}\n.side-stat{margin-top:auto;font-size:12px;color:var(--muted)}\n.main-wrap{flex:1;min-width:0;display:flex;flex-direction:column}\n.topbar{display:flex;gap:12px;align-items:center;padding:16px 22px;border-bottom:1px solid var(--line);background:var(--panel)}\n.topbar h1{margin:0;font-size:20px}\n.topbar p{margin:2px 0 0;color:var(--muted);font-size:13px}\n.hamburger{display:none;background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px 12px;cursor:pointer}\nmain{padding:20px 22px;flex:1}\n.footer{padding:14px 22px;color:var(--muted);font-size:12px;border-top:1px solid var(--line)}\n.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:16px}\n.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px}\n.card .num{font-size:28px;font-weight:800;color:var(--accent)}\n.card .lbl{color:var(--muted);font-size:13px;margin-top:4px}\n.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px;margin-bottom:16px}\n.panel h2{margin:0 0 12px;font-size:16px}\n.panel h3{margin:14px 0 8px;font-size:14px}\n.toolbar{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;align-items:center}\ninput,select,textarea{background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:14px;font-family:inherit}\ntextarea{width:100%;min-height:90px}\nlabel{font-size:12px;color:var(--muted);display:flex;flex-direction:column;gap:4px}\n.form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}\n.btn{background:var(--panel2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px 14px;cursor:pointer;font-size:14px}\n.btn:hover{border-color:var(--accent)}\n.btn.primary{background:var(--accent);color:var(--accent-dark);font-weight:700;border-color:var(--accent)}\n.btn.danger{border-color:var(--red);color:var(--red)}\n.btn.small{padding:4px 10px;font-size:12px}\n.btn:disabled{opacity:.45;cursor:not-allowed}\n.table-wrap{overflow-x:auto}\ntable{width:100%;border-collapse:collapse;font-size:13px;min-width:760px}\nth,td{text-align:left;padding:8px;border-bottom:1px solid var(--line);vertical-align:top}\nth{color:var(--muted);font-weight:600}\n.badge{display:inline-block;padding:2px 8px;border-radius:999px;border:1px solid var(--line);font-size:11px;background:var(--panel2)}\n.badge.fb{color:#60a5fa}.badge.tt{color:#f472b6}.badge.gm{color:#fbbf24}\n.badge.ok{color:var(--green)}.badge.warn{color:var(--amber)}.badge.bad{color:var(--red)}\n.muted{color:var(--muted)} .small{font-size:12px}\n.warn-box{border:1px solid var(--amber);border-radius:10px;padding:10px 12px;margin:10px 0;font-size:13px}\n.ok-box{border:1px solid var(--green);border-radius:10px;padding:10px 12px;margin:10px 0;font-size:13px}\nul.tight{margin:6px 0;padding-left:18px;line-height:1.7}\n.toast{position:fixed;bottom:18px;right:18px;background:var(--panel2);border:1px solid var(--accent);color:var(--text);padding:10px 16px;border-radius:10px;opacity:0;pointer-events:none;transition:opacity .25s;max-width:90vw;z-index:50}\n.toast.show{opacity:1}\n.row-actions{display:flex;gap:6px;flex-wrap:wrap}\n.secret-section{margin-top:12px;padding:12px;border:1px dashed var(--line);border-radius:10px;background:rgba(0,0,0,.12)}\nbody.theme-hijau .secret-section{background:rgba(0,0,0,.03)}\n.secret-section h3{margin:0 0 10px;font-size:13px;color:var(--accent)}\n.input-row{display:flex;gap:6px;align-items:center}\n.input-row input,.input-row textarea{flex:1;min-width:0}\n.masked-area{-webkit-text-security:disc}\n.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}\n.totp-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:8px;border:1px solid var(--accent);background:var(--panel2);color:var(--accent);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-weight:700;font-size:13px}\n.totp-sec{font-size:11px;color:var(--muted);font-weight:400}\n.secret-badges{display:flex;gap:4px;flex-wrap:wrap}\n.badge.sec{color:var(--accent);border-color:rgba(34,211,238,.35)}\n.vault-bar{border:1px solid var(--line);background:var(--panel2);border-radius:10px;padding:10px;font-size:12px;display:flex;flex-direction:column;gap:8px}\n.modal-backdrop{position:fixed;inset:0;background:rgba(3,7,18,.72);display:grid;place-items:center;padding:16px;z-index:45}\n.modal{width:100%;max-width:640px;max-height:90vh;overflow-y:auto;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.5)}\n.modal-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px}\n.modal-head h2{margin:0;font-size:17px}\n.secret-row{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:10px;background:var(--panel2)}\n.secret-row-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;font-size:12px;color:var(--muted)}\n.secret-val{word-break:break-all;font-size:13px;white-space:pre-wrap}\n.lock-wrap{max-width:440px;margin:40px auto}\n@media(max-width:820px){\n  .sidebar{position:fixed;z-index:40;height:100vh;transform:translateX(-100%);transition:transform .25s}\n  .sidebar.open{transform:none;box-shadow:0 0 40px rgba(0,0,0,.5)}\n  .hamburger{display:block}\n  main{padding:14px}\n}\n","app.js":"\"use strict\";\n/* Kelola Akun — Manajer Profil & Brankas Rahasia Lokal (localStorage + AES-GCM opsional).\n   Menyimpan data profil, proxy, antrean konten, serta rahasia akun secara lokal di browser:\n   password akun, secret/kunci 2FA TOTP, cookie sesi login, token akses, dan password proxy.\n   Tidak ada pengiriman data ke server luar dan tidak ada bot auto-login/auto-posting. */\n\nconst STORE_KEY = \"kelolaAkunV1\";\nconst PLATFORMS = [\"Gmail\", \"Facebook\", \"TikTok\"];\nconst SESSION_STATUSES = [\"Belum Login\", \"Aktif\", \"Checkpoint\", \"Salah Password\", \"2FA Gagal\", \"Proxy Gagal\", \"Ditutup\"];\nconst BROWSERS = [\"HP\", \"Chrome\", \"Edge\", \"Normal\"];\nconst QUEUE_STATUSES = [\"Draft\", \"Siap\", \"Terposting\"];\n\nlet vaultMeta = { enabled: false, locked: false, salt: \"\", iv: \"\", cipherText: \"\" };\nlet vaultKey = null;\nlet saveQueue = Promise.resolve();\nlet state = loadInitial();\nlet view = \"kontrol\";\nlet editingProfileId = null;\nlet editingProxyId = null;\nlet editingQueueId = null;\nlet editingTemplateId = null;\nlet modalProfileId = null;\nlet modalRevealed = new Set();\nlet selected = new Set();\nlet bulkPreview = null;\nlet proxyBulkPreview = null;\nlet includeSecretsExport = true;\nlet queueStatusFilter = \"Semua\";\nlet lastActivityAt = Date.now();\nlet randomAvatarFromFolder = true;\nconst pendingAvatarFiles = new Map(); // profileId -> { name, base64 }\nconst filters = { q: \"\", platform: \"Semua\", status: \"Semua\", group: \"Semua\", proxy: \"Semua\", health: \"Semua\", sort: \"terbaru\" };\nlet cloneDraft = null;\n\nlet runnerState = {\n  connected: false,\n  chromeFound: false,\n  chromePath: \"\",\n  platform: \"\",\n  defaultBaseDir: \"\",\n  activeIds: new Set(),\n  activeList: [],\n  diskProfiles: {},\n  liveSessions: {},\n  error: \"\",\n};\n\nfunction emptyState(settings) {\n  return {\n    profiles: [],\n    proxies: [],\n    queue: [],\n    templates: [],\n    logs: [],\n    settings: Object.assign({\n      theme: \"gelap\",\n      defaultBrowser: \"HP\",\n      defaultGroup: \"\",\n      chromeProfilesDir: \"C:\\\\ChromeProfiles\",\n      launcherOs: \"windows\",\n      chromeWindowSize: \"1280,800\",\n      chromeLang: \"id-ID\",\n      autoTileGrid: \"off\",\n      passwordMaxAgeDays: 90,\n      runnerUrl: (typeof window !== \"undefined\" && window.location && window.location.port === \"4789\")\n        ? window.location.origin\n        : \"http://127.0.0.1:4789\",\n      runnerKey: \"\",\n      vaultAutoLockMin: 0,\n      autoLoginUseCookie: true,\n      lastBackupAt: \"\",\n    }, settings || {}),\n  };\n}\n\nfunction normalizeState(s) {\n  const st = emptyState(s && s.settings);\n  st.profiles = Array.isArray(s && s.profiles) ? s.profiles.map(p => Object.assign({\n    password: \"\", twofaSecret: \"\", sessionCookie: \"\", accessToken: \"\",\n    recoveryEmail: \"\", phone: \"\", windowSize: \"\", extraUrls: \"\",\n    hometown: \"\", currentCity: \"\", work: \"\", website: \"\",\n    detectedCUser: \"\", sessionDetectedAt: \"\",\n    securityUpdatedAt: (p && p.createdAt) || \"\",\n    history: []\n  }, p, { history: Array.isArray(p && p.history) ? p.history : [] })) : [];\n  st.proxies = Array.isArray(s && s.proxies) ? s.proxies.map(px => Object.assign({\n    password: \"\", latencyMs: null, exitIp: \"\", authOk: null\n  }, px)) : [];\n  st.queue = Array.isArray(s && s.queue) ? s.queue.map(q => Object.assign({\n    mediaPath: \"\", uploadUrl: \"\"\n  }, q)) : [];\n  st.templates = Array.isArray(s && s.templates) ? s.templates : [];\n  st.logs = Array.isArray(s && s.logs) ? s.logs : [];\n  return st;\n}\n\nfunction loadInitial() {\n  try {\n    const raw = localStorage.getItem(STORE_KEY);\n    if (raw) {\n      const s = JSON.parse(raw);\n      if (s && s.encrypted && s.cipherText && s.salt && s.iv) {\n        vaultMeta = { enabled: true, locked: true, salt: s.salt, iv: s.iv, cipherText: s.cipherText };\n        return emptyState(s.settings);\n      }\n      vaultMeta = { enabled: false, locked: false, salt: \"\", iv: \"\", cipherText: \"\" };\n      return normalizeState(s);\n    }\n  } catch (e) { /* data rusak: mulai kosong */ }\n  return emptyState();\n}\n\nfunction hasWebCrypto() {\n  return typeof window !== \"undefined\" && !!(window.crypto && window.crypto.subtle);\n}\n\nfunction toB64(buf) {\n  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);\n  let bin = \"\";\n  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);\n  return btoa(bin);\n}\n\nfunction fromB64(str) {\n  const bin = atob(str);\n  const out = new Uint8Array(bin.length);\n  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);\n  return out;\n}\n\nasync function deriveVaultKey(passphrase, saltBytes) {\n  const enc = new TextEncoder();\n  const baseKey = await window.crypto.subtle.importKey(\n    \"raw\", enc.encode(passphrase), { name: \"PBKDF2\" }, false, [\"deriveKey\"]\n  );\n  return window.crypto.subtle.deriveKey(\n    { name: \"PBKDF2\", salt: saltBytes, iterations: 150000, hash: \"SHA-256\" },\n    baseKey,\n    { name: \"AES-GCM\", length: 256 },\n    false,\n    [\"encrypt\", \"decrypt\"]\n  );\n}\n\nasync function persistEncrypted() {\n  if (!vaultMeta.enabled || !vaultKey) return;\n  const iv = window.crypto.getRandomValues(new Uint8Array(12));\n  const payload = new TextEncoder().encode(JSON.stringify(state));\n  const cipher = await window.crypto.subtle.encrypt({ name: \"AES-GCM\", iv }, vaultKey, payload);\n  const wrapper = {\n    version: 2,\n    encrypted: true,\n    salt: vaultMeta.salt,\n    iv: toB64(iv),\n    cipherText: toB64(cipher),\n    settings: { theme: state.settings.theme },\n  };\n  vaultMeta.iv = wrapper.iv;\n  vaultMeta.cipherText = wrapper.cipherText;\n  localStorage.setItem(STORE_KEY, JSON.stringify(wrapper));\n}\n\nfunction save() {\n  if (vaultMeta.locked) return;\n  if (vaultMeta.enabled && vaultKey) {\n    saveQueue = saveQueue.then(() => persistEncrypted()).catch(() => toast(\"Gagal mengenkripsi data lokal.\"));\n    return;\n  }\n  localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign({ version: 2, encrypted: false }, state)));\n}\n\nfunction uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }\nfunction esc(s) {\n  return String(s == null ? \"\" : s).replace(/[&<>\"']/g, c =>\n    ({ \"&\": \"&amp;\", \"<\": \"&lt;\", \">\": \"&gt;\", '\"': \"&quot;\", \"'\": \"&#39;\" }[c]));\n}\nfunction toast(msg) {\n  const t = document.getElementById(\"toast\");\n  t.textContent = msg; t.classList.add(\"show\");\n  setTimeout(() => t.classList.remove(\"show\"), 3200);\n}\nfunction log(action, detail) {\n  state.logs.unshift({ id: uid(), time: new Date().toISOString(), action, detail: detail || \"\" });\n  state.logs = state.logs.slice(0, 500);\n}\nfunction fmtDate(iso) {\n  if (!iso) return \"—\";\n  const d = new Date(iso);\n  return isNaN(d) ? esc(iso) : d.toLocaleString(\"id-ID\", { dateStyle: \"medium\", timeStyle: \"short\" });\n}\nfunction proxyById(id) { return state.proxies.find(p => p.id === id) || null; }\nfunction profileById(id) { return state.profiles.find(p => p.id === id) || null; }\nfunction platformBadge(p) {\n  const cls = p === \"Facebook\" ? \"fb\" : p === \"TikTok\" ? \"tt\" : \"gm\";\n  return `<span class=\"badge ${cls}\">${esc(p)}</span>`;\n}\nfunction statusBadge(s) {\n  const cls = s === \"Aktif\" ? \"ok\" : (s === \"Checkpoint\" || s === \"Proxy Gagal\" || s === \"2FA Gagal\" || s === \"Salah Password\") ? \"bad\" : \"warn\";\n  return `<span class=\"badge ${cls}\">${esc(s)}</span>`;\n}\nfunction normalizeUrl(u) {\n  u = (u || \"\").trim();\n  if (!u) return \"\";\n  return /^https?:\\/\\//i.test(u) ? u : \"https://\" + u;\n}\nfunction download(name, content, type) {\n  const a = document.createElement(\"a\");\n  a.href = URL.createObjectURL(new Blob([content], { type: type || \"text/plain;charset=utf-8\" }));\n  a.download = name; a.click();\n  setTimeout(() => URL.revokeObjectURL(a.href), 2000);\n}\nfunction copyText(text, label) {\n  if (!text) { toast((label || \"Data\") + \" masih kosong.\"); return; }\n  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast((label || \"Teks\") + \" disalin.\"));\n  else toast(\"Clipboard tidak tersedia di browser ini.\");\n}\n\n/* ---------- TOTP 2FA Generator (RFC 6238) ---------- */\nfunction extractTotpSecret(raw) {\n  let s = (raw || \"\").trim();\n  if (!s) return \"\";\n  if (/^otpauth:\\/\\//i.test(s)) {\n    try {\n      const u = new URL(s);\n      s = u.searchParams.get(\"secret\") || \"\";\n    } catch (e) { /* fallback */ }\n  }\n  return s.replace(/[\\s-]+/g, \"\").replace(/=+$/, \"\").toUpperCase();\n}\n\nfunction decodeBase32(secret) {\n  const clean = extractTotpSecret(secret);\n  if (!clean) return null;\n  const alphabet = \"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567\";\n  let bits = 0, value = 0;\n  const out = [];\n  for (let i = 0; i < clean.length; i++) {\n    const idx = alphabet.indexOf(clean[i]);\n    if (idx === -1) return null;\n    value = (value << 5) | idx;\n    bits += 5;\n    if (bits >= 8) {\n      out.push((value >>> (bits - 8)) & 255);\n      bits -= 8;\n    }\n  }\n  return out.length ? new Uint8Array(out) : null;\n}\n\nasync function generateTotp(secret) {\n  const keyBytes = decodeBase32(secret);\n  if (!keyBytes || !hasWebCrypto()) return null;\n  const epoch = Math.floor(Date.now() / 1000);\n  const counter = Math.floor(epoch / 30);\n  const remaining = 30 - (epoch % 30);\n  const msg = new Uint8Array(8);\n  let c = counter;\n  for (let i = 7; i >= 0; i--) {\n    msg[i] = c & 0xff;\n    c = Math.floor(c / 256);\n  }\n  const cryptoKey = await window.crypto.subtle.importKey(\n    \"raw\", keyBytes, { name: \"HMAC\", hash: \"SHA-1\" }, false, [\"sign\"]\n  );\n  const sig = new Uint8Array(await window.crypto.subtle.sign(\"HMAC\", cryptoKey, msg));\n  const offset = sig[sig.length - 1] & 0x0f;\n  const bin = ((sig[offset] & 0x7f) << 24) |\n              ((sig[offset + 1] & 0xff) << 16) |\n              ((sig[offset + 2] & 0xff) << 8) |\n              (sig[offset + 3] & 0xff);\n  const code = String(bin % 1000000).padStart(6, \"0\");\n  return { code, remaining };\n}\n\nasync function refreshTotpWidgets() {\n  const nodes = document.querySelectorAll(\"[data-totp-secret]\");\n  if (!nodes.length) return;\n  for (const el of nodes) {\n    const raw = el.getAttribute(\"data-totp-secret\") || \"\";\n    if (!raw.trim()) {\n      el.innerHTML = '<span class=\"muted small\">Belum diisi</span>';\n      continue;\n    }\n    const res = await generateTotp(raw);\n    if (!res) {\n      el.innerHTML = '<span class=\"badge bad\">Secret Base32 tidak valid</span>';\n    } else {\n      el.innerHTML = `<span class=\"totp-chip\">${esc(res.code)} <span class=\"totp-sec\">${res.remaining}d</span></span>`;\n    }\n  }\n}\n\n/* ---------- Parsing impor (rahasia disimpan lokal) ---------- */\nfunction parseBulkProfiles(text) {\n  const rows = [], seen = new Set(state.profiles.map(p => (p.uid || p.email || \"\").toLowerCase()).filter(Boolean));\n  let passwords = 0, twofas = 0, cookies = 0, tokens = 0, proxyPasswords = 0, dup = 0, invalid = 0;\n  for (const line of text.split(/\\r?\\n/)) {\n    const t = line.trim(); if (!t) continue;\n    const parts = t.split(\"|\").map(x => x.trim());\n    let prof = null;\n    if (parts.length >= 3 && PLATFORMS.some(p => p.toLowerCase() === parts[1].toLowerCase())) {\n      // Format: Nama | Platform | Email/Username | URL [| Password | 2FA Secret | Cookie | Token]\n      const platform = PLATFORMS.find(p => p.toLowerCase() === parts[1].toLowerCase());\n      prof = {\n        name: parts[0], platform,\n        uid: platform === \"Gmail\" ? \"\" : parts[2],\n        email: platform === \"Gmail\" ? parts[2] : \"\",\n        url: normalizeUrl(parts[3] || \"\"),\n        password: parts[4] || \"\",\n        twofaSecret: parts[5] || \"\",\n        twofaReminder: parts[5] ? \"Aktif (secret tersimpan)\" : \"Belum dicatat\",\n        sessionCookie: parts[6] || \"\",\n        accessToken: parts[7] || \"\",\n      };\n    } else if (parts.length >= 4 && parts[3].includes(\"@\")) {\n      // Format FBMAM: UID|PASSWORD|2FA|EMAIL[|proxy][|browser][|cookie][|token]\n      prof = {\n        name: parts[0], platform: \"Facebook\", uid: parts[0], email: parts[3],\n        url: \"https://www.facebook.com/\" + encodeURIComponent(parts[0]),\n        password: parts[1] || \"\",\n        twofaSecret: parts[2] || \"\",\n        twofaReminder: parts[2] ? \"Aktif (secret tersimpan)\" : \"Belum dicatat\",\n        sessionCookie: parts[6] || \"\",\n        accessToken: parts[7] || \"\",\n      };\n      if (parts[5] && BROWSERS.some(b => b.toLowerCase() === parts[5].toLowerCase()))\n        prof.browser = BROWSERS.find(b => b.toLowerCase() === parts[5].toLowerCase());\n      if (parts[4]) {\n        const px = parseProxyString(parts[4]);\n        if (px) {\n          if (px.password) proxyPasswords++;\n          prof._proxy = px;\n        }\n      }\n    }\n    if (!prof || !prof.name) { invalid++; continue; }\n    const key = (prof.uid || prof.email || \"\").toLowerCase();\n    if (key && seen.has(key)) { dup++; continue; }\n    if (key) seen.add(key);\n    if (prof.password) passwords++;\n    if (prof.twofaSecret) twofas++;\n    if (prof.sessionCookie) cookies++;\n    if (prof.accessToken) tokens++;\n    rows.push(prof);\n  }\n  return { rows, passwords, twofas, cookies, tokens, proxyPasswords, dup, invalid };\n}\n\nfunction parseProxyString(s) {\n  s = (s || \"\").trim(); if (!s) return null;\n  let type = \"HTTP\", username = \"\", password = \"\", host = \"\", port = \"\";\n  const scheme = s.match(/^(https?|socks5):\\/\\/(.+)$/i);\n  if (scheme) { type = scheme[1].toUpperCase() === \"SOCKS5\" ? \"SOCKS5\" : scheme[1].toUpperCase(); s = scheme[2]; }\n  if (s.includes(\"@\")) {\n    const idx = s.lastIndexOf(\"@\");\n    const cred = s.slice(0, idx);\n    s = s.slice(idx + 1);\n    const cIdx = cred.indexOf(\":\");\n    if (cIdx !== -1) {\n      username = cred.slice(0, cIdx);\n      password = cred.slice(cIdx + 1);\n    } else {\n      username = cred;\n    }\n  }\n  const parts = s.split(\":\");\n  if (parts.length >= 4 && !username) { // host:port:username:password\n    host = parts[0]; port = parts[1]; username = parts[2]; password = parts.slice(3).join(\":\");\n  } else {\n    host = parts[0] || \"\"; port = parts[1] || \"\";\n  }\n  if (!host || !/^\\d+$/.test(port)) return null;\n  return { type, host, port, username, password };\n}\n\nfunction parseBulkProxies(text) {\n  const rows = [], seen = new Set(state.proxies.map(p => (p.host + \":\" + p.port).toLowerCase()));\n  let passwords = 0, dup = 0, invalid = 0;\n  for (const line of text.split(/\\r?\\n/)) {\n    const t = line.trim(); if (!t) continue;\n    const px = parseProxyString(t);\n    if (!px) { invalid++; continue; }\n    if (px.password) passwords++;\n    const key = (px.host + \":\" + px.port).toLowerCase();\n    if (seen.has(key)) { dup++; continue; }\n    seen.add(key); rows.push(px);\n  }\n  return { rows, passwords, dup, invalid };\n}\n\nfunction newProfile(base) {\n  const now = new Date().toISOString();\n  return Object.assign({\n    id: uid(), name: \"\", platform: \"Facebook\", uid: \"\", email: \"\", recoveryEmail: \"\", phone: \"\",\n    group: state.settings.defaultGroup || \"\",\n    category: \"\", browser: state.settings.defaultBrowser || \"HP\", windowSize: \"\", sessionStatus: \"Belum Login\",\n    url: \"\", extraUrls: \"\", note: \"\", twofaReminder: \"Belum dicatat\", proxyId: \"\", favorite: false,\n    password: \"\", twofaSecret: \"\", sessionCookie: \"\", accessToken: \"\",\n    lastOpened: \"\", openCount: 0, photoFolder: \"\", coverFolder: \"\", firstName: \"\", lastName: \"\",\n    bio: \"\", hometown: \"\", currentCity: \"\", work: \"\", website: \"\",\n    detectedCUser: \"\", sessionDetectedAt: \"\",\n    securityUpdatedAt: now, history: [],\n    syncCheck: { foto: false, sampul: false, nama: false, bio: false }, lastSync: \"\",\n    createdAt: now,\n  }, base || {});\n}\n\nfunction addProfileHistory(p, text) {\n  if (!p || !text) return;\n  if (!Array.isArray(p.history)) p.history = [];\n  p.history.unshift({ time: new Date().toISOString(), text: String(text) });\n  p.history = p.history.slice(0, 15);\n}\n\nfunction profileExtraUrls(p) {\n  const raw = String((p && p.extraUrls) || \"\").trim();\n  if (!raw) return [];\n  const seen = new Set();\n  const main = normalizeUrl(p && p.url);\n  if (main) seen.add(main);\n  const out = [];\n  for (const part of raw.split(/[\\r\\n,]+/)) {\n    const u = normalizeUrl(part.trim());\n    if (!u || seen.has(u)) continue;\n    seen.add(u);\n    out.push(u);\n  }\n  return out;\n}\n\nfunction computeTileLayout(index, gridMode) {\n  const mode = gridMode || state.settings.autoTileGrid || \"off\";\n  if (mode === \"off\") return { windowSize: \"\", windowPosition: \"\" };\n  const dims = mode === \"3x2\" ? [3, 2] : mode === \"2x1\" ? [2, 1] : [2, 2];\n  const cols = dims[0], rows = dims[1];\n  const availW = (typeof window !== \"undefined\" && window.screen && window.screen.availWidth) ? window.screen.availWidth : 1920;\n  const availH = (typeof window !== \"undefined\" && window.screen && window.screen.availHeight) ? window.screen.availHeight : 1040;\n  const w = Math.max(360, Math.floor(availW / cols));\n  const h = Math.max(420, Math.floor(availH / rows));\n  const slots = cols * rows;\n  const slot = index % slots;\n  const layer = Math.floor(index / slots);\n  const col = slot % cols;\n  const row = Math.floor(slot / cols);\n  const x = col * w + layer * 26;\n  const y = row * h + layer * 26;\n  return { windowSize: `${w},${h}`, windowPosition: `${x},${y}` };\n}\n\nfunction auditProfile(p) {\n  const issues = [];\n  if (!p.password) issues.push(\"Password kosong\");\n  if (!p.twofaSecret) issues.push(\"Belum ada 2FA\");\n  const px = proxyById(p.proxyId);\n  if (!p.proxyId) issues.push(\"Tanpa proxy\");\n  else if (px && px.status === \"Mati\") issues.push(\"Proxy mati\");\n  if (!p.recoveryEmail && !p.phone) issues.push(\"Tanpa pemulihan\");\n  if ([\"Checkpoint\", \"2FA Gagal\", \"Proxy Gagal\", \"Salah Password\"].includes(p.sessionStatus)) {\n    issues.push(p.sessionStatus);\n  }\n  if (p.lastOpened) {\n    const idleDays = Math.floor((Date.now() - new Date(p.lastOpened).getTime()) / 864e5);\n    if (idleDays > 14) issues.push(`Jarang dibuka (${idleDays}h)`);\n  }\n  const maxAge = Number(state.settings.passwordMaxAgeDays || 0);\n  if (maxAge > 0 && p.password) {\n    const ref = p.securityUpdatedAt || p.createdAt;\n    if (ref) {\n      const ageDays = Math.floor((Date.now() - new Date(ref).getTime()) / 864e5);\n      if (ageDays >= maxAge) issues.push(`PW berumur ${ageDays}h`);\n    }\n  }\n  return {\n    ready: issues.length === 0,\n    score: Math.max(0, 100 - issues.length * 15),\n    issues,\n  };\n}\n\nconst WINDOW_SIZE_PRESETS = [\n  [\"\", \"Ikuti Bawaan\"],\n  [\"1280,800\", \"Desktop (1280×800)\"],\n  [\"1366,768\", \"Laptop (1366×768)\"],\n  [\"1920,1080\", \"Full HD (1920×1080)\"],\n  [\"1024,768\", \"Ringkas (1024×768)\"],\n  [\"412,915\", \"Mobile (412×915)\"],\n  [\"390,844\", \"Mobile Kecil (390×844)\"],\n];\n\nfunction normalizeWindowSize(val) {\n  const m = String(val || \"\").trim().match(/^(\\d{3,4})\\s*[,xX×]\\s*(\\d{3,4})$/);\n  return m ? `${m[1]},${m[2]}` : \"\";\n}\n\nfunction resolveProfileWindowSize(p) {\n  const custom = normalizeWindowSize(p && p.windowSize);\n  if (custom) return custom;\n  return normalizeWindowSize(state.settings.chromeWindowSize);\n}\n\nfunction generateStrongPassword(len) {\n  const chars = \"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*_-\";\n  const length = len || 16;\n  const arr = new Uint32Array(length);\n  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);\n  else for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * chars.length);\n  let out = \"\";\n  for (let i = 0; i < length; i++) out += chars[arr[i] % chars.length];\n  return out;\n}\n\nfunction spinText(tpl) {\n  let out = String(tpl || \"\");\n  let guard = 0;\n  while (/\\{[^{}]+\\}/.test(out) && guard++ < 20) {\n    out = out.replace(/\\{([^{}]+)\\}/g, (_m, opts) => {\n      const choices = opts.split(\"|\");\n      return choices[Math.floor(Math.random() * choices.length)] || \"\";\n    });\n  }\n  return out.trim();\n}\n\nfunction secretBadges(p) {\n  const tags = [];\n  if (p.password) tags.push('<span class=\"badge sec\">PW</span>');\n  if (p.twofaSecret) tags.push('<span class=\"badge sec\">2FA</span>');\n  if (p.sessionCookie) tags.push('<span class=\"badge sec\">Cookie</span>');\n  if (p.accessToken) tags.push('<span class=\"badge sec\">Token</span>');\n  return tags.length ? `<div class=\"secret-badges\">${tags.join(\"\")}</div>` : '<span class=\"muted small\">—</span>';\n}\n\nfunction maskVal(val) {\n  if (!val) return \"\";\n  return \"•\".repeat(Math.min(18, Math.max(8, val.length)));\n}\n\nfunction proxyFullString(px) {\n  if (!px) return \"\";\n  if (px.username && px.password) return `${px.host}:${px.port}:${px.username}:${px.password}`;\n  if (px.username) return `${px.username}@${px.host}:${px.port}`;\n  return `${px.host}:${px.port}`;\n}\n\nfunction defaultLoginUrl(platform) {\n  if (platform === \"Gmail\") return \"https://accounts.google.com/\";\n  if (platform === \"TikTok\") return \"https://www.tiktok.com/login\";\n  return \"https://www.facebook.com/\";\n}\n\nfunction safeSlug(s, fallback) {\n  const out = String(s || \"\").toLowerCase().replace(/[^a-z0-9_-]+/g, \"-\").replace(/^-+|-+$/g, \"\");\n  return out || String(fallback || \"profil\");\n}\n\nfunction safeArg(s) {\n  return String(s || \"\").replace(/[\"'`$&|;<>%\\r\\n]/g, \"\");\n}\n\nfunction buildChromeCmd(p, osType) {\n  const os = osType || state.settings.launcherOs || \"windows\";\n  const baseDir = safeArg((state.settings.chromeProfilesDir || (os === \"windows\" ? \"C:\\\\ChromeProfiles\" : \"$HOME/ChromeProfiles\")).trim());\n  const sep = os === \"windows\" ? \"\\\\\" : \"/\";\n  const slug = safeSlug(p.name || p.uid, p.id);\n  const profileDir = baseDir.replace(/[\\\\/]+$/, \"\") + sep + slug;\n  const px = proxyById(p.proxyId);\n  const proxyArg = px\n    ? ` --proxy-server=\"${safeArg((px.type === \"SOCKS5\" ? \"socks5\" : px.type === \"HTTPS\" ? \"https\" : \"http\") + \"://\" + px.host + \":\" + px.port)}\"`\n    : \"\";\n  const winSize = safeArg(resolveProfileWindowSize(p)).replace(/[^0-9,]/g, \"\");\n  const winArg = /^\\d+,\\d+$/.test(winSize) ? ` --window-size=${winSize}` : \"\";\n  const lang = safeArg((state.settings.chromeLang || \"\").trim()).replace(/[^a-zA-Z0-9_-]/g, \"\");\n  const langArg = lang ? ` --lang=${lang}` : \"\";\n  const targetUrl = safeArg(normalizeUrl(p.url) || defaultLoginUrl(p.platform));\n  const extra = profileExtraUrls(p).map(u => `\"${safeArg(u)}\"`).join(\" \");\n  const flags = `--user-data-dir=\"${profileDir}\" --profile-directory=\"Default\" --no-first-run${winArg}${langArg}${proxyArg} \"${targetUrl}\"${extra ? \" \" + extra : \"\"}`;\n  if (os === \"windows\") return `start \"\" \"chrome.exe\" ${flags}`;\n  return `google-chrome ${flags} >/dev/null 2>&1 &`;\n}\n\nfunction buildChromeLauncherScript(list) {\n  const os = state.settings.launcherOs || \"windows\";\n  const lines = os === \"windows\"\n    ? [\"@echo off\", \"REM Kelola Akun - Peluncur Profil Chrome Terpisah\"]\n    : [\"#!/usr/bin/env bash\", \"# Kelola Akun - Peluncur Profil Chrome Terpisah\"];\n  for (const p of list) {\n    lines.push(buildChromeCmd(p, os));\n  }\n  return {\n    ext: os === \"windows\" ? \"bat\" : \"sh\",\n    content: lines.join(os === \"windows\" ? \"\\r\\n\" : \"\\n\") + \"\\n\",\n  };\n}\n\nasync function runnerRequest(endpoint, method, body) {\n  const base = (state.settings.runnerUrl || \"http://127.0.0.1:4789\").trim().replace(/\\/+$/, \"\");\n  const key = (state.settings.runnerKey || \"\").trim();\n  const headers = { \"X-Runner-Key\": key };\n  if (body) headers[\"Content-Type\"] = \"application/json\";\n  const res = await fetch(base + endpoint, {\n    method: method || \"GET\",\n    headers,\n    body: body ? JSON.stringify(body) : undefined,\n  });\n  const data = await res.json().catch(() => ({}));\n  if (!res.ok || !data.ok) {\n    throw new Error(data.error || (\"HTTP \" + res.status));\n  }\n  return data;\n}\n\nfunction applyDetectedSessions(activeProfiles) {\n  const liveMap = {};\n  let changed = false;\n  const newlyDetected = [];\n  for (const item of activeProfiles || []) {\n    if (!item || !item.profileId) continue;\n    if (item.authenticated) {\n      liveMap[item.profileId] = {\n        authenticated: true,\n        cUser: item.cUser || \"\",\n        detectedCookies: item.detectedCookies || [],\n      };\n      const p = profileById(item.profileId);\n      if (p) {\n        const hadStatus = p.sessionStatus === \"Aktif\";\n        const prevCUser = p.detectedCUser || \"\";\n        const newCUser = item.cUser || \"\";\n        if (!hadStatus || (newCUser && prevCUser !== newCUser) || !p.sessionDetectedAt) {\n          p.sessionStatus = \"Aktif\";\n          if (newCUser) p.detectedCUser = newCUser;\n          if (!p.uid && newCUser && p.platform === \"Facebook\") p.uid = newCUser;\n          p.sessionDetectedAt = new Date().toISOString();\n          log(\"Sesi Login Terdeteksi\", `${p.name}${newCUser ? \" (c_user: \" + newCUser + \")\" : \"\"}`);\n          newlyDetected.push(`${p.name}${newCUser ? \" (\" + newCUser + \")\" : \"\"}`);\n          changed = true;\n        }\n      }\n    }\n  }\n  runnerState.liveSessions = liveMap;\n  if (changed) save();\n  return { changed, newlyDetected };\n}\n\nasync function syncRunnerStatus(showToast, checkSessions, background, includeSizes) {\n  try {\n    const qBase = encodeURIComponent(state.settings.chromeProfilesDir || \"\");\n    const qSess = checkSessions ? \"&checkSessions=1\" : \"\";\n    const qSize = includeSizes ? \"&includeSizes=1\" : \"\";\n    const data = await runnerRequest(\"/api/status?baseDir=\" + qBase + qSess + qSize, \"GET\");\n    const prevIds = runnerState.activeIds;\n    const nextList = data.activeProfiles || [];\n    const nextIds = new Set(nextList.map(x => x.profileId));\n    const listChanged = prevIds.size !== nextIds.size || [...nextIds].some(id => !prevIds.has(id));\n    runnerState = {\n      connected: true,\n      chromeFound: !!data.chromeFound,\n      chromePath: data.chromePath || \"\",\n      platform: data.platform || \"\",\n      defaultBaseDir: data.defaultBaseDir || \"\",\n      activeIds: nextIds,\n      activeList: nextList,\n      diskProfiles: data.diskProfiles || {},\n      liveSessions: runnerState.liveSessions || {},\n      error: \"\",\n    };\n    const sessRes = checkSessions ? applyDetectedSessions(nextList) : { changed: false, newlyDetected: [] };\n    if (sessRes.newlyDetected.length) {\n      toast(\"Sesi login terdeteksi: \" + sessRes.newlyDetected.join(\", \"));\n    } else if (showToast) {\n      const authCount = Object.keys(runnerState.liveSessions).length;\n      toast(includeSizes\n        ? \"Ukuran folder disk profil diperbarui.\"\n        : (checkSessions\n          ? `Status Runner disegarkan (${authCount} sesi terdeteksi aktif).`\n          : \"Runner Lokal terhubung.\"));\n    }\n    if (!background || sessRes.changed || listChanged) render();\n  } catch (err) {\n    let msg = err.message || \"Gagal terhubung ke Runner Lokal.\";\n    const inIframe = typeof window !== \"undefined\" && window.self !== window.top;\n    if (/failed to fetch|load failed|networkerror/i.test(msg)) {\n      msg = inIframe\n        ? \"Browser memblokir koneksi ke http://127.0.0.1:4789 dari dalam iframe preview. Klik 'Unduh kelola-akun-desktop.js (1 File)', jalankan di Terminal, lalu buka http://127.0.0.1:4789 langsung di tab Chrome/Safari.\"\n        : \"Tidak dapat menjangkau Runner Lokal. Pastikan 'node kelola-akun-desktop.js' (atau 'node kelola-runner.js') sedang berjalan di Terminal.\";\n    }\n    runnerState = {\n      connected: false,\n      chromeFound: false,\n      chromePath: \"\",\n      platform: \"\",\n      defaultBaseDir: \"\",\n      activeIds: new Set(),\n      activeList: [],\n      diskProfiles: {},\n      liveSessions: {},\n      error: msg,\n    };\n    if (showToast) toast(\"Gagal terhubung ke Runner Lokal.\");\n    if (!background) render();\n  }\n}\n\nasync function launchProfileInRunner(p, tileOpts) {\n  if (!p) return;\n  const px = proxyById(p.proxyId);\n  try {\n    const slug = safeSlug(p.name || p.uid, p.id);\n    const res = await runnerRequest(\"/api/launch\", \"POST\", {\n      profileId: p.id,\n      slug,\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),\n      urls: profileExtraUrls(p),\n      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,\n      windowSize: (tileOpts && tileOpts.windowSize) || resolveProfileWindowSize(p),\n      windowPosition: (tileOpts && tileOpts.windowPosition) || \"\",\n      lang: state.settings.chromeLang || \"\",\n    });\n    runnerState.connected = true;\n    runnerState.activeIds.add(p.id);\n    runnerState.diskProfiles[slug] = { exists: true, hasSession: true, path: res.profileDir };\n    p.lastOpened = new Date().toISOString();\n    p.openCount = (p.openCount || 0) + 1;\n    if (p.sessionStatus === \"Belum Login\" || p.sessionStatus === \"Ditutup\") p.sessionStatus = \"Aktif\";\n    addProfileHistory(p, \"Jalankan Chrome di Runner\");\n    log(\"Jalankan di Runner Lokal\", `${p.name} (PID ${res.pid})`);\n    save();\n    toast(`Chrome terpisah dibuka untuk ${p.name} (PID ${res.pid}).`);\n    render();\n  } catch (err) {\n    toast(\"Runner gagal membuka profil: \" + err.message);\n  }\n}\n\nasync function autoLoginProfileInRunner(p, tileOpts) {\n  if (!p) return;\n  const px = proxyById(p.proxyId);\n  const slug = safeSlug(p.name || p.uid, p.id);\n  const identifier = (p.platform === \"Gmail\" ? (p.email || p.uid) : (p.uid || p.email)) || \"\";\n  if (!p.sessionCookie && !p.password && !identifier) {\n    toast(\"Isi minimal UID/Email + Password atau Cookie Sesi di profil sebelum Auto-Login.\");\n    return;\n  }\n  toast(`Memulai Auto-Login untuk ${p.name}…`);\n  try {\n    const res = await runnerRequest(\"/api/auto-login\", \"POST\", {\n      profileId: p.id,\n      slug,\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),\n      urls: profileExtraUrls(p),\n      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,\n      windowSize: (tileOpts && tileOpts.windowSize) || resolveProfileWindowSize(p),\n      windowPosition: (tileOpts && tileOpts.windowPosition) || \"\",\n      lang: state.settings.chromeLang || \"\",\n      useCookie: state.settings.autoLoginUseCookie !== false,\n      credentials: {\n        platform: p.platform,\n        identifier,\n        uid: p.uid || \"\",\n        email: p.email || \"\",\n        password: p.password || \"\",\n        twofaSecret: p.twofaSecret || \"\",\n        sessionCookie: p.sessionCookie || \"\",\n      },\n    });\n    runnerState.connected = true;\n    runnerState.activeIds.add(p.id);\n    runnerState.diskProfiles[slug] = { exists: true, hasSession: true, path: res.profileDir };\n    p.lastOpened = new Date().toISOString();\n    p.openCount = (p.openCount || 0) + 1;\n    if (res.authenticated) {\n      runnerState.liveSessions[p.id] = {\n        authenticated: true,\n        cUser: res.cUser || \"\",\n        detectedCookies: res.detectedCookies || [],\n      };\n      if (res.cUser) {\n        p.detectedCUser = res.cUser;\n        if (!p.uid && p.platform === \"Facebook\") p.uid = res.cUser;\n      }\n      p.sessionDetectedAt = new Date().toISOString();\n    }\n    if (res.status === \"logged_in\" || res.status === \"cookie_applied\" || res.status === \"submitted_login\") {\n      p.sessionStatus = \"Aktif\";\n    } else if (res.status === \"wrong_password\") {\n      p.sessionStatus = \"Salah Password\";\n    } else if (res.status === \"wrong_2fa\" || res.status === \"needs_2fa\") {\n      p.sessionStatus = \"2FA Gagal\";\n    } else if (res.status === \"needs_manual\") {\n      p.sessionStatus = \"Checkpoint\";\n    }\n    addProfileHistory(p, `Auto-Login: ${res.status || \"selesai\"}${res.cUser ? \" (\" + res.cUser + \")\" : \"\"}`);\n    log(\"Auto-Login Runner\", `${p.name} — ${res.status || \"selesai\"}${res.cUser ? \" (c_user: \" + res.cUser + \")\" : \"\"}`);\n    save();\n    toast(res.message || `Auto-Login dijalankan untuk ${p.name}.`);\n    render();\n  } catch (err) {\n    toast(\"Auto-Login gagal: \" + err.message);\n  }\n}\n\nasync function pullCookiesInRunner(p) {\n  if (!p) return;\n  const px = proxyById(p.proxyId);\n  const slug = safeSlug(p.name || p.uid, p.id);\n  toast(`Menarik cookie sesi Chrome untuk ${p.name}…`);\n  try {\n    const res = await runnerRequest(\"/api/pull-cookies\", \"POST\", {\n      profileId: p.id,\n      slug,\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n      platform: p.platform,\n      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),\n      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,\n      windowSize: resolveProfileWindowSize(p),\n      lang: state.settings.chromeLang || \"\",\n    });\n    runnerState.connected = true;\n    runnerState.activeIds.add(p.id);\n    if (res.count > 0 && res.cookiesJson) {\n      p.sessionCookie = res.cookiesJson;\n      if (res.authenticated) {\n        p.sessionStatus = \"Aktif\";\n        p.sessionDetectedAt = new Date().toISOString();\n        if (res.cUser) {\n          p.detectedCUser = res.cUser;\n          if (!p.uid && p.platform === \"Facebook\") p.uid = res.cUser;\n        }\n      }\n      addProfileHistory(p, `Tarik & backup ${res.count} cookie dari Chrome`);\n      log(\"Tarik Cookie Chrome\", `${p.name} (${res.count} cookie${res.cUser ? \", c_user: \" + res.cUser : \"\"})`);\n      save();\n    }\n    toast(res.message || \"Tarik cookie selesai.\");\n    render();\n  } catch (err) {\n    toast(\"Gagal menarik cookie: \" + err.message);\n  }\n}\n\nasync function prepareQueueUploadInRunner(q) {\n  if (!q) return;\n  const p = profileById(q.profileId);\n  if (!p) { toast(\"Pilih profil tujuan di item antrean ini terlebih dahulu.\"); return; }\n  if (!(q.mediaPath || \"\").trim()) { toast(\"Isi Path Media (video/gambar lokal) di antrean terlebih dahulu.\"); return; }\n  const px = proxyById(p.proxyId);\n  const slug = safeSlug(p.name || p.uid, p.id);\n  toast(`Menyiapkan upload \"${q.title}\" di Chrome (${p.name})…`);\n  try {\n    const res = await runnerRequest(\"/api/prepare-upload\", \"POST\", {\n      profileId: p.id,\n      slug,\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n      platform: p.platform,\n      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),\n      uploadUrl: q.uploadUrl ? normalizeUrl(q.uploadUrl) : \"\",\n      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,\n      windowSize: resolveProfileWindowSize(p),\n      lang: state.settings.chromeLang || \"\",\n      mediaPath: q.mediaPath.trim(),\n      captionText: [q.caption, q.hashtags].filter(Boolean).join(\"\\n\"),\n    });\n    runnerState.connected = true;\n    runnerState.activeIds.add(p.id);\n    addProfileHistory(p, `Siapkan upload antrean: ${q.title}`);\n    log(\"Siapkan Upload Konten\", `${q.title} → ${p.name}`);\n    save();\n    toast(res.message || \"Upload disiapkan di Chrome.\");\n    render();\n  } catch (err) {\n    toast(\"Gagal menyiapkan upload: \" + err.message);\n  }\n}\n\nasync function deleteDiskProfileInRunner(slug) {\n  if (!slug || !confirm(`Hapus permanen folder disk \"${slug}\" dari komputer Anda? Sesi Chrome di folder ini akan terhapus.`)) return;\n  try {\n    await runnerRequest(\"/api/delete-disk-profile\", \"POST\", {\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n      slug,\n    });\n    if (runnerState.diskProfiles) delete runnerState.diskProfiles[slug];\n    log(\"Hapus Folder Disk Profil\", slug);\n    save();\n    toast(`Folder \"${slug}\" dihapus dari disk.`);\n    render();\n  } catch (err) {\n    toast(\"Gagal menghapus folder disk: \" + err.message);\n  }\n}\n\nasync function fillProfileInfoInRunner(p, overrideInfo) {\n  if (!p) return;\n  const px = proxyById(p.proxyId);\n  const slug = safeSlug(p.name || p.uid, p.id);\n  const info = Object.assign({\n    firstName: p.firstName || \"\",\n    lastName: p.lastName || \"\",\n    bio: p.bio || \"\",\n    hometown: p.hometown || \"\",\n    currentCity: p.currentCity || \"\",\n    work: p.work || \"\",\n    website: p.website || \"\",\n  }, overrideInfo || {});\n  if (!Object.values(info).some(v => String(v || \"\").trim())) {\n    toast(`Isi minimal satu data info profil (nama/bio/kota/pekerjaan/web) untuk ${p.name}.`);\n    return;\n  }\n  toast(`Mengisi info profil untuk ${p.name}…`);\n  try {\n    const res = await runnerRequest(\"/api/fill-profile-info\", \"POST\", {\n      profileId: p.id,\n      slug,\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n      platform: p.platform,\n      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),\n      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,\n      windowSize: resolveProfileWindowSize(p),\n      lang: state.settings.chromeLang || \"\",\n      info,\n    });\n    runnerState.connected = true;\n    runnerState.activeIds.add(p.id);\n    if (res.authenticated) {\n      p.sessionStatus = \"Aktif\";\n      if (res.cUser) p.detectedCUser = res.cUser;\n      p.sessionDetectedAt = new Date().toISOString();\n    }\n    const ff = res.filledFields || [];\n    if (ff.length) {\n      const nextSync = Object.assign({ foto: false, sampul: false, nama: false, bio: false }, p.syncCheck || {});\n      if (ff.some(x => /nama/i.test(x))) nextSync.nama = true;\n      if (ff.some(x => /bio/i.test(x))) nextSync.bio = true;\n      p.syncCheck = nextSync;\n      if (Object.values(p.syncCheck).every(Boolean)) p.lastSync = new Date().toISOString();\n    }\n    log(\"Auto Isi Info Profil\", `${p.name}${ff.length ? \" (\" + ff.join(\", \") + \")\" : \"\"}`);\n    save();\n    toast(res.message || `Info profil diproses untuk ${p.name}.`);\n    render();\n  } catch (err) {\n    toast(\"Gagal mengisi info profil: \" + err.message);\n  }\n}\n\nasync function uploadAvatarInRunner(p, overridePath) {\n  if (!p) return;\n  const px = proxyById(p.proxyId);\n  const slug = safeSlug(p.name || p.uid, p.id);\n  const picked = pendingAvatarFiles.get(p.id);\n  const photoPath = typeof overridePath === \"string\" ? overridePath.trim() : (p.photoFolder || \"\").trim();\n  if (!picked && !photoPath) {\n    toast(`Isi Folder/File Foto Profil atau pilih gambar dari PC untuk ${p.name}.`);\n    return;\n  }\n  toast(`Memasang foto profil untuk ${p.name}…`);\n  try {\n    const res = await runnerRequest(\"/api/upload-avatar\", \"POST\", {\n      profileId: p.id,\n      slug,\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n      platform: p.platform,\n      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),\n      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,\n      windowSize: resolveProfileWindowSize(p),\n      lang: state.settings.chromeLang || \"\",\n      photoPath,\n      photoBase64: picked ? picked.base64 : \"\",\n      photoName: picked ? picked.name : \"\",\n      randomFromFolder: randomAvatarFromFolder,\n    });\n    runnerState.connected = true;\n    runnerState.activeIds.add(p.id);\n    runnerState.diskProfiles[slug] = { exists: true, hasSession: true, path: res.profileDir };\n    if (res.status === \"uploaded\") {\n      p.syncCheck = Object.assign({ foto: false, sampul: false, nama: false, bio: false }, p.syncCheck || {}, { foto: true });\n      if (Object.values(p.syncCheck).every(Boolean)) p.lastSync = new Date().toISOString();\n      pendingAvatarFiles.delete(p.id);\n    }\n    log(\"Auto Tambah Foto Profil\", `${p.name} (${res.fileName || res.status})`);\n    save();\n    toast(res.message || `Foto profil diproses untuk ${p.name}.`);\n    render();\n  } catch (err) {\n    toast(\"Gagal pasang foto profil: \" + err.message);\n  }\n}\n\nasync function stopProfileInRunner(p) {\n  if (!p) return;\n  try {\n    await runnerRequest(\"/api/stop\", \"POST\", { profileId: p.id });\n    runnerState.activeIds.delete(p.id);\n    p.sessionStatus = \"Ditutup\";\n    log(\"Tutup di Runner Lokal\", p.name);\n    save();\n    toast(`Profil ${p.name} ditutup.`);\n    render();\n  } catch (err) {\n    toast(\"Gagal menutup profil di Runner: \" + err.message);\n  }\n}\n\nasync function openProfileFolderInRunner(p) {\n  if (!p) return;\n  try {\n    const res = await runnerRequest(\"/api/open-folder\", \"POST\", {\n      profileId: p.id,\n      slug: safeSlug(p.name || p.uid, p.id),\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n    });\n    toast(\"Membuka folder: \" + res.profileDir);\n  } catch (err) {\n    toast(\"Gagal membuka folder: \" + err.message);\n  }\n}\n\nasync function clearProfileCacheInRunner(p) {\n  if (!p) return;\n  try {\n    const res = await runnerRequest(\"/api/clear-cache\", \"POST\", {\n      profileId: p.id,\n      slug: safeSlug(p.name || p.uid, p.id),\n      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || \"\",\n    });\n    log(\"Bersihkan cache Chrome\", `${p.name} (${res.freedMb || 0} MB)`);\n    save();\n    toast(`Cache dibersihkan (${res.freedMb || 0} MB). Cookie login tetap aman.`);\n    render();\n  } catch (err) {\n    toast(\"Gagal membersihkan cache: \" + err.message);\n  }\n}\n\n/* ---------- Render ---------- */\nconst TITLES = {\n  kontrol: [\"Pusat Kontrol\", \"Kelola profil Gmail, Facebook, TikTok, dan brankas rahasia lokal.\"],\n  akun: [\"Data Akun\", \"Daftar profil beserta brankas password, secret 2FA, cookie sesi, dan token akses.\"],\n  browser: [\"Profil Browser\", \"Jalankan profil Chrome terpisah via Runner Lokal atau salin cepat kredensial.\"],\n  foto: [\"Foto & Info Profil\", \"Catat folder foto/sampul, nama, bio, dan checklist sinkron manual.\"],\n  antrean: [\"Antrean & Log\", \"Rencanakan konten dan lihat riwayat aktivitas.\"],\n  proxy: [\"Proxy\", \"Pool proxy beserta username, password proxy lokal, dan uji koneksi via Runner.\"],\n  pengaturan: [\"Pengaturan\", \"Brankas enkripsi AES-GCM, tema, bawaan, backup, dan ekspor/impor.\"],\n  runner: [\"Runner Lokal\", \"Hubungkan atau unduh runner desktop lokal (kelola-runner.js) untuk membuka profil Chrome terpisah di PC Anda.\"],\n};\n\nfunction renderVaultSide() {\n  const el = document.getElementById(\"vaultSide\");\n  if (!el) return;\n  if (!vaultMeta.enabled) {\n    el.innerHTML = `<div class=\"vault-bar\">\n      <div><strong>Brankas:</strong> <span class=\"badge warn\">Belum Dikunci</span></div>\n      <div class=\"muted\">Aktifkan Master Password di Pengaturan untuk mengenkripsi semua rahasia di localStorage.</div>\n    </div>`;\n    return;\n  }\n  el.innerHTML = `<div class=\"vault-bar\">\n    <div><strong>Brankas AES-GCM:</strong> ${vaultMeta.locked\n      ? '<span class=\"badge bad\">Terkunci</span>'\n      : '<span class=\"badge ok\">Terbuka</span>'}</div>\n    ${vaultMeta.locked ? \"\" : `<button class=\"btn small\" id=\"lockNowBtn\" type=\"button\">Kunci Brankas</button>`}\n  </div>`;\n}\n\nfunction viewLockScreen() {\n  return `<div class=\"panel lock-wrap\">\n    <h2>Brankas Terkunci</h2>\n    <p class=\"small muted\">Data profil dan seluruh rahasia akun (password, secret 2FA, cookie, token, password proxy)\n    sedang terenkripsi AES-GCM di browser ini.</p>\n    <form id=\"unlockVaultForm\">\n      <label>Master Password\n        <input type=\"password\" id=\"unlockPass\" required autocomplete=\"current-password\" placeholder=\"Masukkan Master Password\">\n      </label>\n      <div class=\"toolbar\" style=\"margin-top:12px\">\n        <button class=\"btn primary\" type=\"submit\">Buka Brankas</button>\n      </div>\n    </form>\n    <div style=\"margin-top:16px;border-top:1px solid var(--line);padding-top:12px\">\n      <p class=\"small muted\">Lupa Master Password? Enkripsi AES-GCM tidak bisa dipulihkan tanpa password.</p>\n      <button class=\"btn small danger\" id=\"resetLockedBtn\" type=\"button\">Hapus Data Terkunci &amp; Mulai Ulang</button>\n    </div>\n  </div>`;\n}\n\nfunction renderModal() {\n  const root = document.getElementById(\"modalRoot\");\n  if (!root) return;\n  if (!modalProfileId || vaultMeta.locked) {\n    root.innerHTML = \"\";\n    return;\n  }\n  const p = profileById(modalProfileId);\n  if (!p) {\n    modalProfileId = null;\n    root.innerHTML = \"\";\n    return;\n  }\n  const px = proxyById(p.proxyId);\n  const row = (key, label, value, extraHtml) => {\n    const shown = modalRevealed.has(key);\n    const hasVal = !!value;\n    return `<div class=\"secret-row\">\n      <div class=\"secret-row-head\">\n        <strong>${esc(label)}</strong>\n        <div class=\"row-actions\">\n          ${hasVal ? `<button class=\"btn small\" type=\"button\" data-mact=\"toggle\" data-key=\"${key}\">${shown ? \"Sembunyikan\" : \"Tampilkan\"}</button>` : \"\"}\n          ${hasVal ? `<button class=\"btn small primary\" type=\"button\" data-mact=\"copy\" data-key=\"${key}\">Salin</button>` : \"\"}\n        </div>\n      </div>\n      <div class=\"secret-val mono\">${hasVal ? esc(shown ? value : maskVal(value)) : '<span class=\"muted\">Belum disimpan</span>'}</div>\n      ${extraHtml || \"\"}\n    </div>`;\n  };\n  const totpBlock = p.twofaSecret\n    ? `<div class=\"toolbar\" style=\"margin-top:8px;margin-bottom:0\">\n        <span class=\"small muted\">Kode 2FA Saat Ini:</span>\n        <span data-totp-secret=\"${esc(p.twofaSecret)}\"><span class=\"muted small\">Menghitung…</span></span>\n        <button class=\"btn small primary\" type=\"button\" data-mact=\"copyTotp\">Salin Kode 2FA</button>\n      </div>`\n    : \"\";\n  const proxyBlock = px ? `<div class=\"secret-row\">\n      <div class=\"secret-row-head\">\n        <strong>Proxy Terpasang (${esc(px.label || px.type)})</strong>\n        <div class=\"row-actions\">\n          ${px.password ? `<button class=\"btn small\" type=\"button\" data-mact=\"toggle\" data-key=\"proxyPw\">${modalRevealed.has(\"proxyPw\") ? \"Sembunyikan PW\" : \"Tampilkan PW\"}</button>` : \"\"}\n          <button class=\"btn small\" type=\"button\" data-mact=\"copyProxyHost\">Salin Host:Port</button>\n          ${(px.username || px.password) ? `<button class=\"btn small primary\" type=\"button\" data-mact=\"copyProxyFull\">Salin Lengkap</button>` : \"\"}\n        </div>\n      </div>\n      <div class=\"secret-val mono\">${esc(px.type)} ${esc(px.host)}:${esc(px.port)}${px.username ? ` · User: ${esc(px.username)}` : \"\"}${px.password ? ` · PW: ${esc(modalRevealed.has(\"proxyPw\") ? px.password : maskVal(px.password))}` : \"\"}</div>\n    </div>` : \"\";\n\n  root.innerHTML = `<div class=\"modal-backdrop\" id=\"modalBackdrop\">\n    <div class=\"modal\" role=\"dialog\" aria-modal=\"true\" aria-label=\"Rahasia Akun\">\n      <div class=\"modal-head\">\n        <div>\n          <h2>Rahasia Akun: ${esc(p.name)}</h2>\n          <div class=\"small muted\">${platformBadge(p.platform)} ${esc(p.uid || p.email || \"\")}</div>\n        </div>\n        <button class=\"btn small\" type=\"button\" id=\"closeModalBtn\">Tutup</button>\n      </div>\n      ${row(\"password\", \"Password Akun (\" + p.platform + \")\", p.password)}\n      ${row(\"twofaSecret\", \"Secret / Kunci 2FA TOTP\", p.twofaSecret, totpBlock)}\n      ${row(\"sessionCookie\", \"Cookie Sesi Login\", p.sessionCookie)}\n      ${row(\"accessToken\", \"Token Akses\", p.accessToken)}\n      ${(p.recoveryEmail || p.phone) ? `<div class=\"secret-row\">\n        <div class=\"secret-row-head\"><strong>Pemulihan Akun</strong></div>\n        <div class=\"secret-val small\">${p.recoveryEmail ? `Email Pemulihan: <span class=\"mono\">${esc(p.recoveryEmail)}</span>` : \"\"} ${p.phone ? `· HP: <span class=\"mono\">${esc(p.phone)}</span>` : \"\"}</div>\n      </div>` : \"\"}\n      ${proxyBlock}\n      ${Array.isArray(p.history) && p.history.length ? `<div class=\"secret-row\">\n        <div class=\"secret-row-head\"><strong>Riwayat Perubahan &amp; Aktivitas Akun (${p.history.length})</strong></div>\n        <ul class=\"tight small\" style=\"margin:4px 0 0;padding-left:16px\">\n          ${p.history.slice(0, 8).map(h => `<li><span class=\"muted\">${fmtDate(h.time)}</span> — ${esc(h.text)}</li>`).join(\"\")}\n        </ul>\n      </div>` : \"\"}\n      <div class=\"toolbar\" style=\"margin-top:12px;margin-bottom:0\">\n        <button class=\"btn\" type=\"button\" id=\"modalEditBtn\">Edit Profil &amp; Rahasia</button>\n        ${runnerState.connected ? `<button class=\"btn primary\" type=\"button\" id=\"modalAutoLoginBtn\">Auto-Login (Runner)</button>` : \"\"}\n        ${runnerState.connected ? `<button class=\"btn\" type=\"button\" id=\"modalPullCookiesBtn\">Tarik Cookie dari Chrome</button>` : \"\"}\n        ${runnerState.connected ? `<button class=\"btn\" type=\"button\" id=\"modalLaunchRunnerBtn\">Buka Chrome Saja</button>` : \"\"}\n        ${p.url ? `<button class=\"btn\" type=\"button\" id=\"modalOpenBtn\">Buka URL Profil</button>` : \"\"}\n      </div>\n    </div>\n  </div>`;\n  refreshTotpWidgets();\n}\n\nfunction render() {\n  document.body.classList.toggle(\"theme-hijau\", state.settings.theme === \"hijau\");\n  document.querySelectorAll(\"#nav button\").forEach(b => b.classList.toggle(\"active\", b.dataset.view === view));\n  document.getElementById(\"pageTitle\").textContent = vaultMeta.locked ? \"Brankas Terkunci\" : TITLES[view][0];\n  document.getElementById(\"pageSub\").textContent = vaultMeta.locked\n    ? \"Masukkan Master Password untuk mengakses profil dan rahasia akun.\"\n    : TITLES[view][1];\n  renderVaultSide();\n  document.getElementById(\"sideStat\").textContent = vaultMeta.locked\n    ? \"Brankas terkunci\"\n    : (`Total ${state.profiles.length} profil · FB ${state.profiles.filter(p => p.platform === \"Facebook\").length}` +\n      ` · TikTok ${state.profiles.filter(p => p.platform === \"TikTok\").length}` +\n      ` · Gmail ${state.profiles.filter(p => p.platform === \"Gmail\").length}`);\n  const app = document.getElementById(\"app\");\n  if (vaultMeta.locked) {\n    app.innerHTML = viewLockScreen();\n  } else {\n    app.innerHTML = { kontrol: viewKontrol, akun: viewAkun, browser: viewBrowser, foto: viewFoto,\n                      antrean: viewAntrean, proxy: viewProxy, pengaturan: viewPengaturan, runner: viewRunner }[view]();\n  }\n  renderModal();\n  bind();\n  refreshTotpWidgets();\n}\n\nfunction warnings() {\n  const w = [];\n  const noUrl = state.profiles.filter(p => !p.url).length;\n  const noProxy = state.profiles.filter(p => !p.proxyId).length;\n  const twofa = state.profiles.filter(p => !p.twofaSecret && /belum/i.test(p.twofaReminder || \"\")).length;\n  const manual = state.profiles.filter(p => [\"Checkpoint\", \"2FA Gagal\", \"Proxy Gagal\", \"Salah Password\"].includes(p.sessionStatus)).length;\n  const soon = Date.now() + 7 * 864e5;\n  const expiring = state.proxies.filter(p => p.expiry && new Date(p.expiry).getTime() <= soon).length;\n  const overdue = state.queue.filter(q => q.status !== \"Terposting\" && q.schedule && new Date(q.schedule).getTime() < Date.now()).length;\n  const noRecovery = state.profiles.filter(p => !p.recoveryEmail && !p.phone).length;\n  const maxAge = Number(state.settings.passwordMaxAgeDays || 0);\n  const oldPasswords = maxAge > 0 ? state.profiles.filter(p => {\n    if (!p.password) return false;\n    const ref = p.securityUpdatedAt || p.createdAt;\n    return ref && Math.floor((Date.now() - new Date(ref).getTime()) / 864e5) >= maxAge;\n  }).length : 0;\n  const hasSecrets = state.profiles.some(p => p.password || p.twofaSecret || p.sessionCookie || p.accessToken) ||\n                     state.proxies.some(px => px.password);\n  if (noUrl) w.push(`${noUrl} profil tanpa URL`);\n  if (noProxy) w.push(`${noProxy} profil tanpa proxy`);\n  if (twofa) w.push(`${twofa} profil 2FA belum aktif/belum dicatat`);\n  if (noRecovery) w.push(`${noRecovery} profil belum punya email pemulihan/nomor HP`);\n  if (oldPasswords) w.push(`${oldPasswords} profil perlu rotasi password (umur ≥ ${maxAge} hari)`);\n  if (manual) w.push(`${manual} profil perlu aksi manual (checkpoint/gagal)`);\n  if (expiring) w.push(`${expiring} proxy kedaluwarsa atau ≤7 hari lagi`);\n  if (overdue) w.push(`${overdue} antrean konten terlambat`);\n  if (hasSecrets && !vaultMeta.enabled) w.push(\"Ada rahasia akun tersimpan namun Brankas Master Password (AES-GCM) belum diaktifkan di Pengaturan\");\n  return w;\n}\n\nfunction viewKontrol() {\n  const aktif = state.profiles.filter(p => p.sessionStatus === \"Aktif\").length;\n  const manual = state.profiles.filter(p => [\"Checkpoint\", \"2FA Gagal\", \"Proxy Gagal\", \"Salah Password\"].includes(p.sessionStatus)).length;\n  const antrean = state.queue.filter(q => q.status !== \"Terposting\").length;\n  const proxyAktif = state.proxies.filter(p => p.status === \"Aktif\").length;\n  const withSecret = state.profiles.filter(p => p.password || p.twofaSecret || p.sessionCookie || p.accessToken).length;\n  const audited = state.profiles.map(p => ({ p, audit: auditProfile(p) }));\n  const readyAccounts = audited.filter(x => x.audit.ready).length;\n  const needFixAccounts = audited.length - readyAccounts;\n  const favs = state.profiles.filter(p => p.favorite);\n  const upcoming = state.queue.filter(q => q.status !== \"Terposting\")\n    .sort((a, b) => (a.schedule || \"9999\") < (b.schedule || \"9999\") ? -1 : 1).slice(0, 5);\n  const w = warnings();\n  const loggedCUsers = state.profiles.filter(p => p.detectedCUser || (runnerState.liveSessions && runnerState.liveSessions[p.id]));\n  return `\n  <div class=\"cards\">\n    <div class=\"card\"><div class=\"num\">${state.profiles.length}</div><div class=\"lbl\">Total Akun</div></div>\n    <div class=\"card\"><div class=\"num\">${aktif}</div><div class=\"lbl\">Sesi Aktif</div></div>\n    <div class=\"card\"><div class=\"num\">${readyAccounts}</div><div class=\"lbl\">Akun Siap Pakai</div></div>\n    <div class=\"card\"><div class=\"num\">${needFixAccounts}</div><div class=\"lbl\">Perlu Perbaikan</div></div>\n    <div class=\"card\"><div class=\"num\">${withSecret}</div><div class=\"lbl\">Punya Rahasia</div></div>\n    <div class=\"card\"><div class=\"num\">${antrean}</div><div class=\"lbl\">Antrean Konten</div></div>\n    <div class=\"card\"><div class=\"num\">${proxyAktif}/${state.proxies.length}</div><div class=\"lbl\">Proxy Aktif / Total</div></div>\n  </div>\n  <div class=\"panel\"><h2>Ringkasan Platform &amp; Audit Kesehatan</h2>\n    <div class=\"toolbar\" style=\"margin-bottom:0\">\n      <span class=\"badge fb\">Facebook: ${state.profiles.filter(p => p.platform === \"Facebook\").length}</span>\n      <span class=\"badge tt\">TikTok: ${state.profiles.filter(p => p.platform === \"TikTok\").length}</span>\n      <span class=\"badge gm\">Gmail: ${state.profiles.filter(p => p.platform === \"Gmail\").length}</span>\n      <span class=\"badge ${runnerState.connected ? \"ok\" : \"warn\"}\">Runner Lokal: ${runnerState.connected ? \"Terhubung (\" + runnerState.activeList.length + \" aktif)\" : \"Belum Terhubung\"}</span>\n      <span class=\"badge ${vaultMeta.enabled ? \"ok\" : \"warn\"}\">Brankas AES-GCM: ${vaultMeta.enabled ? \"Aktif\" : \"Belum Aktif\"}</span>\n      <button class=\"btn small\" id=\"filterReadyAccountsBtn\" type=\"button\">Lihat Siap Pakai (${readyAccounts})</button>\n      <button class=\"btn small\" id=\"filterNeedFixBtn\" type=\"button\">Lihat Perlu Perbaikan (${needFixAccounts})</button>\n      ${runnerState.connected ? `<button class=\"btn small primary\" id=\"checkSessionsBtn\" type=\"button\">Cek Sesi Aktif (c_user)</button>` : \"\"}\n    </div>\n  </div>\n  ${loggedCUsers.length ? `<div class=\"panel\"><h2>Sesi Login Terdeteksi (c_user / Cookie Auth)</h2>\n    <div class=\"table-wrap\"><table><thead><tr><th>Akun</th><th>Platform</th><th>Cookie c_user</th><th>Status</th><th>Terdeteksi</th></tr></thead><tbody>\n    ${loggedCUsers.slice(0, 10).map(p => {\n      const live = runnerState.liveSessions && runnerState.liveSessions[p.id];\n      const cUser = (live && live.cUser) || p.detectedCUser || \"\";\n      return `<tr>\n        <td><strong>${esc(p.name)}</strong><div class=\"small muted\">${esc(p.uid || p.email || \"\")}</div></td>\n        <td>${platformBadge(p.platform)}</td>\n        <td class=\"mono small\">${cUser ? esc(cUser) : '<span class=\"badge sec\">Cookie Auth Aktif</span>'}</td>\n        <td>${statusBadge(p.sessionStatus)}${live ? ' <span class=\"badge ok\">Live di Chrome</span>' : \"\"}</td>\n        <td class=\"small\">${fmtDate(p.sessionDetectedAt || p.lastOpened)}</td>\n      </tr>`;\n    }).join(\"\")}\n    </tbody></table></div>\n  </div>` : \"\"}\n  ${favs.length ? `<div class=\"panel\"><h2>Akses Cepat Akun Favorit (★)</h2>\n    <div class=\"table-wrap\"><table><thead><tr><th>Akun</th><th>Platform</th><th>2FA Live</th><th>Status</th><th>Aksi Cepat</th></tr></thead><tbody>\n    ${favs.slice(0, 8).map(p => `<tr>\n      <td><strong>${esc(p.name)}</strong><div class=\"small muted\">${esc(p.uid || p.email || \"\")}</div></td>\n      <td>${platformBadge(p.platform)}</td>\n      <td>${p.twofaSecret ? `<span data-totp-secret=\"${esc(p.twofaSecret)}\"><span class=\"muted small\">…</span></span>` : '<span class=\"muted small\">—</span>'}</td>\n      <td>${statusBadge(p.sessionStatus)}</td>\n      <td><div class=\"row-actions\">\n        ${runnerState.connected\n          ? `<button class=\"btn small primary\" data-act=\"autoLoginRunner\" data-id=\"${p.id}\">Auto-Login</button>\n             <button class=\"btn small\" data-act=\"launchRunner\" data-id=\"${p.id}\">Buka Chrome</button>`\n          : `<button class=\"btn small primary\" data-act=\"open\" data-id=\"${p.id}\">Buka Tab</button>`}\n        <button class=\"btn small\" data-act=\"secrets\" data-id=\"${p.id}\">Rahasia</button>\n        ${p.twofaSecret ? `<button class=\"btn small\" data-act=\"copy2fa\" data-id=\"${p.id}\">Salin 2FA</button>` : \"\"}\n      </div></td>\n    </tr>`).join(\"\")}\n    </tbody></table></div>\n  </div>` : \"\"}\n  ${upcoming.length ? `<div class=\"panel\"><h2>Jadwal Konten Terdekat</h2>\n    <ul class=\"tight\">${upcoming.map(q => {\n      const p = profileById(q.profileId);\n      return `<li><strong>${esc(q.title)}</strong> (${p ? esc(p.name) : \"Tanpa profil\"}) — <span class=\"small muted\">${fmtDate(q.schedule)}</span> <span class=\"badge ${q.status === \"Siap\" ? \"warn\" : \"\"}\">${esc(q.status)}</span></li>`;\n    }).join(\"\")}</ul>\n  </div>` : \"\"}\n  <div class=\"panel\"><h2>Peringatan</h2>\n    ${w.length ? `<ul class=\"tight\">${w.map(x => `<li>${esc(x)}</li>`).join(\"\")}</ul>` : `<p class=\"muted\">Tidak ada peringatan. Semua profil terlihat rapi.</p>`}\n  </div>\n  <div class=\"panel\"><h2>Aktivitas Terbaru</h2>\n    ${state.logs.length ? `<ul class=\"tight\">${state.logs.slice(0, 10).map(l =>\n      `<li><span class=\"muted small\">${fmtDate(l.time)}</span> — <strong>${esc(l.action)}</strong> ${esc(l.detail)}</li>`).join(\"\")}</ul>`\n      : `<p class=\"muted\">Belum ada aktivitas tercatat. Mulai dari menu Data Akun untuk menambah profil.</p>`}\n  </div>`;\n}\n\nfunction filteredProfiles() {\n  const list = state.profiles.filter(p => {\n    if (filters.platform !== \"Semua\" && p.platform !== filters.platform) return false;\n    if (filters.status !== \"Semua\" && p.sessionStatus !== filters.status) return false;\n    if (filters.group !== \"Semua\" && (p.group || \"\") !== filters.group) return false;\n    if (filters.proxy === \"Tanpa Proxy\" && p.proxyId) return false;\n    if (filters.proxy !== \"Semua\" && filters.proxy !== \"Tanpa Proxy\" && p.proxyId !== filters.proxy) return false;\n    if (filters.health && filters.health !== \"Semua\") {\n      const a = auditProfile(p);\n      if (filters.health === \"Siap Pakai\" && !a.ready) return false;\n      if (filters.health === \"Perlu Perbaikan\" && a.ready) return false;\n    }\n    if (filters.q) {\n      const hay = [p.name, p.uid, p.email, p.recoveryEmail, p.phone, p.group, p.category, p.note].join(\" \").toLowerCase();\n      if (!hay.includes(filters.q.toLowerCase())) return false;\n    }\n    return true;\n  });\n  const s = filters.sort || \"terbaru\";\n  if (s === \"nama\") return [...list].sort((a, b) => (a.name || \"\").localeCompare(b.name || \"\"));\n  if (s === \"fav\") return [...list].sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || (a.name || \"\").localeCompare(b.name || \"\"));\n  if (s === \"recent\") return [...list].sort((a, b) => (b.lastOpened || \"\").localeCompare(a.lastOpened || \"\"));\n  if (s === \"issue\") {\n    const bad = x => [\"Checkpoint\", \"2FA Gagal\", \"Proxy Gagal\", \"Salah Password\"].includes(x.sessionStatus) ? 1 : 0;\n    return [...list].sort((a, b) => bad(b) - bad(a));\n  }\n  return list;\n}\n\nfunction profileForm(p, draft) {\n  const v = p || draft || newProfile();\n  const isClone = !p && !!draft;\n  const opts = (arr, cur) => arr.map(x => `<option ${x === cur ? \"selected\" : \"\"}>${esc(x)}</option>`).join(\"\");\n  return `<form id=\"profileForm\" class=\"panel\">\n    <h2>${p ? \"Edit Profil &amp; Rahasia\" : (isClone ? \"Duplikat Profil (Salinan Konfigurasi)\" : \"Tambah Profil\")}</h2>\n    <div class=\"form-grid\">\n      <label>Nama/Label*<input name=\"name\" required value=\"${esc(v.name)}\" placeholder=\"Contoh: Akun Utama\"></label>\n      <label>Platform<select name=\"platform\">${opts(PLATFORMS, v.platform)}</select></label>\n      <label>UID / Username<input name=\"uid\" value=\"${esc(v.uid)}\" placeholder=\"@username atau UID\"></label>\n      <label>Email terkait<input name=\"email\" type=\"email\" value=\"${esc(v.email)}\" placeholder=\"nama@contoh.com\"></label>\n      <label>Email Pemulihan<input name=\"recoveryEmail\" type=\"email\" value=\"${esc(v.recoveryEmail || \"\")}\" placeholder=\"cadangan@contoh.com\"></label>\n      <label>Nomor HP<input name=\"phone\" value=\"${esc(v.phone || \"\")}\" placeholder=\"+628...\"></label>\n      <label>Grup<input name=\"group\" value=\"${esc(v.group)}\" placeholder=\"Utama / Cadangan\"></label>\n      <label>Kategori<input name=\"category\" value=\"${esc(v.category)}\" placeholder=\"Fanspage / Pribadi\"></label>\n      <label>Browser<select name=\"browser\">${opts(BROWSERS, v.browser)}</select></label>\n      <label>Ukuran Jendela Chrome (opsional)\n        <div class=\"input-row\">\n          <input id=\"pfWindowSize\" name=\"windowSize\" class=\"mono\" value=\"${esc(v.windowSize || \"\")}\" placeholder=\"${esc(\"Bawaan (\" + (state.settings.chromeWindowSize || \"otomatis\") + \")\")}\">\n          <select id=\"pfWinPreset\" aria-label=\"Preset ukuran jendela\">\n            ${WINDOW_SIZE_PRESETS.map(([val, lbl]) => `<option value=\"${val}\" ${(v.windowSize || \"\") === val ? \"selected\" : \"\"}>${esc(lbl)}</option>`).join(\"\")}\n          </select>\n        </div>\n      </label>\n      <label>Status Sesi<select name=\"sessionStatus\">${opts(SESSION_STATUSES, v.sessionStatus)}</select></label>\n      <label>URL Profil Utama<input name=\"url\" value=\"${esc(v.url)}\" placeholder=\"facebook.com/namahalaman\"></label>\n      <label>2FA (status pengingat)<input name=\"twofaReminder\" value=\"${esc(v.twofaReminder)}\" placeholder=\"Aktif · HP / Belum aktif\"></label>\n      <label>Proxy<select name=\"proxyId\"><option value=\"\">Tanpa proxy</option>\n        ${state.proxies.map(x => `<option value=\"${x.id}\" ${x.id === v.proxyId ? \"selected\" : \"\"}>${esc(x.label || x.host + \":\" + x.port)}</option>`).join(\"\")}</select></label>\n      <label>Catatan<input name=\"note\" value=\"${esc(v.note)}\"></label>\n      <label style=\"grid-column:1 / -1\">Tab Tambahan Otomatis (1 URL per baris, dibuka bersama Chrome)\n        <textarea name=\"extraUrls\" style=\"min-height:56px\" placeholder=\"https://business.facebook.com/&#10;https://www.tiktok.com/tiktokstudio\">${esc(v.extraUrls || \"\")}</textarea>\n      </label>\n    </div>\n    <div class=\"secret-section\">\n      <h3>Rahasia Akun (Disimpan Lokal)</h3>\n      <div class=\"form-grid\">\n        <label>Password Akun\n          <div class=\"input-row\">\n            <input id=\"pfPassword\" name=\"password\" type=\"password\" class=\"mono\" autocomplete=\"new-password\" value=\"${esc(v.password || \"\")}\" placeholder=\"Password Facebook/TikTok/Gmail\">\n            <button class=\"btn small\" type=\"button\" data-toggle-input=\"pfPassword\">Lihat</button>\n            <button class=\"btn small\" type=\"button\" id=\"genPwBtn\">Buat PW</button>\n          </div>\n        </label>\n        <label>Secret / Kunci 2FA TOTP (Base32 / otpauth://)\n          <div class=\"input-row\">\n            <input id=\"pfTwofa\" name=\"twofaSecret\" type=\"password\" class=\"mono\" autocomplete=\"off\" value=\"${esc(v.twofaSecret || \"\")}\" placeholder=\"JBSWY3DPEHPK3PXP\">\n            <button class=\"btn small\" type=\"button\" data-toggle-input=\"pfTwofa\">Lihat</button>\n          </div>\n          <span class=\"small muted\" id=\"pfTotpPreviewWrap\" ${v.twofaSecret ? \"\" : \"hidden\"}>Kode TOTP: <span id=\"pfTotpPreview\" data-totp-secret=\"${esc(v.twofaSecret || \"\")}\"></span> <button class=\"btn small\" type=\"button\" id=\"pfCopyTotpBtn\">Salin</button></span>\n        </label>\n        <label>Token Akses\n          <div class=\"input-row\">\n            <input id=\"pfToken\" name=\"accessToken\" type=\"password\" class=\"mono\" autocomplete=\"off\" value=\"${esc(v.accessToken || \"\")}\" placeholder=\"EAAB... / Bearer token\">\n            <button class=\"btn small\" type=\"button\" data-toggle-input=\"pfToken\">Lihat</button>\n          </div>\n        </label>\n      </div>\n      <label style=\"margin-top:10px\">Cookie Sesi Login\n        <div class=\"input-row\" style=\"align-items:flex-start\">\n          <textarea id=\"pfCookie\" name=\"sessionCookie\" class=\"mono masked-area\" placeholder=\"c_user=...; xs=...; atau JSON cookie\">${esc(v.sessionCookie || \"\")}</textarea>\n          <button class=\"btn small\" type=\"button\" data-toggle-area=\"pfCookie\">Lihat</button>\n        </div>\n      </label>\n    </div>\n    <div class=\"toolbar\" style=\"margin-top:12px\"><button class=\"btn primary\" type=\"submit\">Simpan Profil</button>\n    ${(p || isClone) ? `<button class=\"btn\" type=\"button\" id=\"cancelEdit\">Batal</button>` : \"\"}</div>\n  </form>`;\n}\n\nfunction viewAkun() {\n  const groups = [...new Set(state.profiles.map(p => p.group).filter(Boolean))];\n  const rows = filteredProfiles();\n  const editing = editingProfileId ? profileById(editingProfileId) : null;\n  return `\n  ${profileForm(editing, editing ? null : cloneDraft)}\n  <div class=\"panel\"><h2>Tambah Banyak Profil</h2>\n    <p class=\"small muted\">Satu per baris. Format standar: <code>Nama | Platform | Email/Username | URL [| Password | 2FA Secret | Cookie | Token]</code><br>\n    Format FBMAM juga diterima: <code>UID|PASSWORD|2FA|EMAIL[|proxy][|browser][|cookie][|token]</code> — password, secret 2FA, cookie, token, dan password proxy akan <strong>disimpan lokal</strong>.</p>\n    <textarea id=\"bulkText\" placeholder=\"Akun Contoh | TikTok | @akuncontoh | https://www.tiktok.com/@akuncontoh | rahasia123 | JBSWY3DPEHPK3PXP\"></textarea>\n    <div class=\"toolbar\"><button class=\"btn\" id=\"bulkPreviewBtn\">Pratinjau</button>\n    <button class=\"btn primary\" id=\"bulkApplyBtn\" ${bulkPreview && bulkPreview.rows.length ? \"\" : \"disabled\"}>Tambahkan ${bulkPreview ? bulkPreview.rows.length : 0} Profil</button></div>\n    ${bulkPreview ? `<div class=\"ok-box\">\n      ${bulkPreview.rows.length} valid · ${bulkPreview.dup} duplikat · ${bulkPreview.invalid} tidak valid\n      <br>Rahasia terdeteksi untuk disimpan: ${bulkPreview.passwords} password akun, ${bulkPreview.twofas} secret 2FA,\n      ${bulkPreview.cookies} cookie, ${bulkPreview.tokens} token, ${bulkPreview.proxyPasswords} password proxy.\n    </div>` : \"\"}\n  </div>\n  <div class=\"panel\"><h2>Data Akun (${rows.length} dari ${state.profiles.length})</h2>\n    <div class=\"toolbar\">\n      <input id=\"fQ\" placeholder=\"Cari nama, UID, email, HP, grup…\" value=\"${esc(filters.q)}\">\n      <select id=\"fPlatform\"><option>Semua</option>${PLATFORMS.map(x => `<option ${filters.platform === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}</select>\n      <select id=\"fStatus\"><option>Semua</option>${SESSION_STATUSES.map(x => `<option ${filters.status === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}</select>\n      <select id=\"fGroup\"><option>Semua</option>${groups.map(x => `<option ${filters.group === x ? \"selected\" : \"\"}>${esc(x)}</option>`).join(\"\")}</select>\n      <select id=\"fProxy\"><option>Semua</option><option ${filters.proxy === \"Tanpa Proxy\" ? \"selected\" : \"\"}>Tanpa Proxy</option>\n        ${state.proxies.map(x => `<option value=\"${x.id}\" ${filters.proxy === x.id ? \"selected\" : \"\"}>${esc(x.label || x.host + \":\" + x.port)}</option>`).join(\"\")}</select>\n      <select id=\"fHealth\">\n        <option ${filters.health === \"Semua\" ? \"selected\" : \"\"}>Semua</option>\n        <option ${filters.health === \"Siap Pakai\" ? \"selected\" : \"\"}>Siap Pakai</option>\n        <option ${filters.health === \"Perlu Perbaikan\" ? \"selected\" : \"\"}>Perlu Perbaikan</option>\n      </select>\n      <select id=\"fSort\">\n        <option value=\"terbaru\" ${filters.sort === \"terbaru\" ? \"selected\" : \"\"}>Urut: Bawaan</option>\n        <option value=\"nama\" ${filters.sort === \"nama\" ? \"selected\" : \"\"}>Urut: Nama A–Z</option>\n        <option value=\"fav\" ${filters.sort === \"fav\" ? \"selected\" : \"\"}>Urut: Favorit Dulu</option>\n        <option value=\"recent\" ${filters.sort === \"recent\" ? \"selected\" : \"\"}>Urut: Terakhir Dibuka</option>\n        <option value=\"issue\" ${filters.sort === \"issue\" ? \"selected\" : \"\"}>Urut: Bermasalah Dulu</option>\n      </select>\n    </div>\n    <div class=\"toolbar\">\n      <span class=\"small muted\">Terpilih: ${selected.size}</span>\n      <select id=\"bulkStatus\">${SESSION_STATUSES.map(x => `<option>${x}</option>`).join(\"\")}</select>\n      <button class=\"btn small\" id=\"bulkStatusBtn\">Tandai Status</button>\n      <select id=\"bulkProxyId\"><option value=\"\">— Tanpa proxy —</option>\n        ${state.proxies.map(x => `<option value=\"${x.id}\">${esc(x.label || x.host + \":\" + x.port)}</option>`).join(\"\")}</select>\n      <button class=\"btn small\" id=\"bulkProxyBtn\">Tugaskan Proxy</button>\n      <input id=\"bulkGroupVal\" placeholder=\"Grup baru…\" style=\"width:120px\">\n      <button class=\"btn small\" id=\"bulkGroupBtn\">Pindah Grup</button>\n      <input id=\"bulkWinSizeVal\" class=\"mono\" placeholder=\"Ukuran (mis. 412,915)\" style=\"width:155px\">\n      <button class=\"btn small\" id=\"bulkWinSizeBtn\">Set Jendela</button>\n      <button class=\"btn small danger\" id=\"bulkDeleteBtn\">Hapus Terpilih</button>\n    </div>\n    <div class=\"table-wrap\"><table><thead><tr>\n      <th><input type=\"checkbox\" id=\"checkAll\"></th><th>★</th><th>Platform</th><th>Nama</th><th>UID / Email</th>\n      <th>Grup</th><th>Browser</th><th>Status &amp; Kesehatan</th><th>Proxy</th><th>Rahasia</th><th>2FA Live</th><th>Terakhir Dibuka</th><th>Aksi</th>\n    </tr></thead><tbody>\n    ${rows.map(p => { const px = proxyById(p.proxyId); const aud = auditProfile(p); return `<tr>\n      <td><input type=\"checkbox\" class=\"rowCheck\" data-id=\"${p.id}\" ${selected.has(p.id) ? \"checked\" : \"\"}></td>\n      <td><button class=\"btn small\" data-act=\"fav\" data-id=\"${p.id}\">${p.favorite ? \"★\" : \"☆\"}</button></td>\n      <td>${platformBadge(p.platform)}</td>\n      <td><strong>${esc(p.name)}</strong>${p.category ? `<div class=\"small muted\">${esc(p.category)}</div>` : \"\"}</td>\n      <td>${esc(p.uid || \"—\")}<div class=\"small muted\">${esc(p.email || \"\")}</div></td>\n      <td>${esc(p.group || \"—\")}</td><td>${esc(p.browser)}${p.windowSize ? `<div class=\"small muted mono\">${esc(p.windowSize.replace(\",\", \"×\"))}</div>` : \"\"}${profileExtraUrls(p).length ? `<div class=\"small muted\">+${profileExtraUrls(p).length} tab</div>` : \"\"}</td>\n      <td>${statusBadge(p.sessionStatus)} <span class=\"badge ${aud.ready ? \"ok\" : \"warn\"}\" title=\"${esc(aud.issues.join(\", \"))}\">${aud.ready ? \"Siap Pakai\" : aud.issues.length + \" Catatan\"}</span>${aud.issues.length ? `<div class=\"small muted\">${esc(aud.issues.slice(0, 2).join(\", \"))}</div>` : \"\"}</td>\n      <td>${px ? esc(px.label || px.host + \":\" + px.port) : '<span class=\"muted\">Tanpa proxy</span>'}</td>\n      <td>${secretBadges(p)}</td>\n      <td class=\"small\">${p.twofaSecret\n        ? `<span data-totp-secret=\"${esc(p.twofaSecret)}\"><span class=\"muted\">…</span></span>`\n        : esc(p.twofaReminder || \"—\")}</td>\n      <td class=\"small\">${fmtDate(p.lastOpened)}${p.openCount ? ` (${p.openCount}×)` : \"\"}</td>\n      <td><div class=\"row-actions\">\n        <button class=\"btn small primary\" data-act=\"secrets\" data-id=\"${p.id}\">Rahasia</button>\n        ${runnerState.connected\n          ? `<button class=\"btn small\" data-act=\"autoLoginRunner\" data-id=\"${p.id}\">Auto-Login</button>\n             <button class=\"btn small\" data-act=\"launchRunner\" data-id=\"${p.id}\">Runner</button>`\n          : `<button class=\"btn small\" data-act=\"open\" data-id=\"${p.id}\">Buka</button>`}\n        <button class=\"btn small\" data-act=\"edit\" data-id=\"${p.id}\">Edit</button>\n        <button class=\"btn small\" data-act=\"clone\" data-id=\"${p.id}\">Duplikat</button>\n        <button class=\"btn small\" data-act=\"copy\" data-id=\"${p.id}\">Salin ID</button>\n        <button class=\"btn small danger\" data-act=\"del\" data-id=\"${p.id}\">Hapus</button>\n      </div></td></tr>`; }).join(\"\") || `<tr><td colspan=\"13\" class=\"muted\">Belum ada profil. Tambah lewat formulir atau Tambah Banyak di atas.</td></tr>`}\n    </tbody></table></div>\n  </div>`;\n}\n\nfunction viewBrowser() {\n  const os = state.settings.launcherOs || \"windows\";\n  const extLabel = os === \"windows\" ? \".bat\" : \".sh\";\n  const usedSlugs = new Set(state.profiles.map(p => safeSlug(p.name || p.uid, p.id)));\n  const diskEntries = Object.entries(runnerState.diskProfiles || {});\n  const orphanDisk = diskEntries.filter(([slug]) => !usedSlugs.has(slug));\n  return `<div class=\"panel\"><h2>Profil Browser &amp; Runner Desktop Lokal</h2>\n    <p class=\"small muted\">Status Runner Lokal: ${runnerState.connected\n      ? `<span class=\"badge ok\">Terhubung (${esc(runnerState.platform)})</span> · Mode Grid: <strong>${esc(state.settings.autoTileGrid === \"off\" ? \"Nonaktif\" : state.settings.autoTileGrid)}</strong>`\n      : `<span class=\"badge warn\">Belum Terhubung</span> — atur di menu <strong>Runner Lokal</strong> atau gunakan <strong>Unduh ${extLabel}</strong>`}.</p>\n    <div class=\"toolbar\">\n      ${runnerState.connected\n        ? `<button class=\"btn primary\" id=\"autoLoginSelectedRunnerBtn\">Auto-Login Terpilih (${selected.size})</button>\n           <button class=\"btn\" id=\"launchSelectedRunnerBtn\">Jalankan Terpilih (${selected.size})</button>\n           <button class=\"btn\" id=\"tileLaunchSelectedBtn\">Susun Grid Terpilih (2×2)</button>\n           <button class=\"btn\" id=\"pullCookiesSelectedBtn\">Tarik Cookie Terpilih (${selected.size})</button>\n           <button class=\"btn\" id=\"measureDiskBtn\">Hitung Ukuran Disk</button>`\n        : `<button class=\"btn primary\" id=\"downloadSelectedLauncherBtn\">Unduh Launcher Terpilih (${extLabel})</button>`}\n      ${runnerState.connected ? `<button class=\"btn\" id=\"refreshRunnerBtn\">Segarkan Status Runner</button>` : \"\"}\n      <button class=\"btn\" id=\"openAllBtn\">Buka Tab Terpilih (${selected.size})</button>\n      <button class=\"btn\" id=\"closeAllBtn\">Tandai Semua Ditutup</button>\n    </div>\n    <div class=\"table-wrap\"><table><thead><tr><th>Akun</th><th>Platform</th><th>Browser</th><th>Proxy</th>\n      <th>Kode 2FA Live</th><th>Status Sesi &amp; Disk</th><th>Terakhir Dibuka</th><th>Aksi</th></tr></thead><tbody>\n    ${state.profiles.map(p => {\n      const px = proxyById(p.proxyId);\n      const isRunning = runnerState.activeIds.has(p.id);\n      const slug = safeSlug(p.name || p.uid, p.id);\n      const diskInfo = runnerState.diskProfiles && runnerState.diskProfiles[slug];\n      const extraTabs = profileExtraUrls(p).length;\n      return `<tr>\n      <td><strong>${esc(p.name)}</strong><div class=\"small muted\">${esc(p.uid || p.email || \"\")}</div></td>\n      <td>${platformBadge(p.platform)}</td><td>${esc(p.browser)}${p.windowSize ? `<div class=\"small muted mono\">${esc(p.windowSize.replace(\",\", \"×\"))}</div>` : `<div class=\"small muted\">bawaan</div>`}${extraTabs ? `<div class=\"small muted\">+${extraTabs} tab</div>` : \"\"}</td>\n      <td>${px ? esc(px.type + \" \" + px.host + \":\" + px.port) : '<span class=\"muted\">Tanpa proxy</span>'}</td>\n      <td>${p.twofaSecret ? `<span data-totp-secret=\"${esc(p.twofaSecret)}\"><span class=\"muted small\">…</span></span>` : '<span class=\"muted small\">—</span>'}</td>\n      <td>${statusBadge(p.sessionStatus)}${isRunning ? ' <span class=\"badge ok\">Chrome Aktif</span>' : \"\"}${diskInfo && diskInfo.hasSession ? ' <span class=\"badge sec\">Sesi Disk</span>' : \"\"}${diskInfo && typeof diskInfo.sizeMb === \"number\" ? `<div class=\"small muted mono\">${diskInfo.sizeMb} MB</div>` : \"\"}</td>\n      <td class=\"small\">${fmtDate(p.lastOpened)}</td>\n      <td><div class=\"row-actions\">\n        ${runnerState.connected\n          ? `<button class=\"btn small primary\" data-act=\"autoLoginRunner\" data-id=\"${p.id}\">Auto-Login</button>` +\n            (isRunning\n              ? `<button class=\"btn small danger\" data-act=\"stopRunner\" data-id=\"${p.id}\">Tutup Chrome</button>`\n              : `<button class=\"btn small\" data-act=\"launchRunner\" data-id=\"${p.id}\">Buka Chrome</button>`) +\n            `<button class=\"btn small\" data-act=\"pullCookies\" data-id=\"${p.id}\">Tarik Cookie</button>`\n          : `<button class=\"btn small primary\" data-act=\"open\" data-id=\"${p.id}\">Buka Tab</button>`}\n        ${runnerState.connected ? `<button class=\"btn small\" data-act=\"openFolder\" data-id=\"${p.id}\">Buka Folder</button>` : \"\"}\n        ${runnerState.connected && diskInfo && diskInfo.exists ? `<button class=\"btn small\" data-act=\"clearCache\" data-id=\"${p.id}\">Bersihkan Cache</button>` : \"\"}\n        <button class=\"btn small\" data-act=\"dlChrome\" data-id=\"${p.id}\">Unduh ${extLabel}</button>\n        <button class=\"btn small\" data-act=\"copyChrome\" data-id=\"${p.id}\">Cmd Chrome</button>\n        <button class=\"btn small\" data-act=\"secrets\" data-id=\"${p.id}\">Rahasia</button>\n        ${(p.uid || p.email) ? `<button class=\"btn small\" data-act=\"copy\" data-id=\"${p.id}\">Salin UID</button>` : \"\"}\n        ${p.password ? `<button class=\"btn small\" data-act=\"copyPw\" data-id=\"${p.id}\">Salin PW</button>` : \"\"}\n        ${p.twofaSecret ? `<button class=\"btn small\" data-act=\"copy2fa\" data-id=\"${p.id}\">Salin 2FA</button>` : \"\"}\n        <button class=\"btn small\" data-act=\"close\" data-id=\"${p.id}\">Tutup</button>\n        ${px ? `<button class=\"btn small\" data-act=\"copyProxy\" data-id=\"${px.id}\">Salin Proxy</button>` : \"\"}\n        ${px && px.username ? `<button class=\"btn small\" data-act=\"copyProxyUser\" data-id=\"${px.id}\">User Proxy</button>` : \"\"}\n        ${px && px.password ? `<button class=\"btn small\" data-act=\"copyProxyPw\" data-id=\"${px.id}\">PW Proxy</button>` : \"\"}\n      </div></td></tr>`; }).join(\"\") || `<tr><td colspan=\"8\" class=\"muted\">Belum ada profil.</td></tr>`}\n    </tbody></table></div></div>\n  ${runnerState.connected ? `<div class=\"panel\"><h2>Manajer Folder Disk Profil (${diskEntries.length} folder · ${orphanDisk.length} yatim)</h2>\n    <p class=\"small muted\">Folder disk yatim adalah folder sisa di komputer Anda yang sudah tidak punya profil di dashboard ini.</p>\n    ${orphanDisk.length ? `<div class=\"table-wrap\"><table><thead><tr><th>Nama Folder</th><th>Status Sesi</th><th>Ukuran</th><th>Lokasi</th><th>Aksi</th></tr></thead><tbody>\n      ${orphanDisk.map(([slug, d]) => `<tr>\n        <td class=\"mono\"><strong>${esc(slug)}</strong></td>\n        <td>${d.hasSession ? '<span class=\"badge sec\">Ada Sesi</span>' : '<span class=\"muted small\">Kosong</span>'}</td>\n        <td class=\"mono small\">${typeof d.sizeMb === \"number\" ? `${d.sizeMb} MB` : \"—\"}</td>\n        <td class=\"mono small\">${esc(d.path)}</td>\n        <td><button class=\"btn small danger\" data-dact=\"delDisk\" data-slug=\"${esc(slug)}\">Hapus Folder</button></td>\n      </tr>`).join(\"\")}\n    </tbody></table></div>` : `<p class=\"small muted\">Tidak ada folder disk yatim saat ini. Klik <strong>Hitung Ukuran Disk</strong> di atas untuk memindai ukuran MB tiap folder.</p>`}\n  </div>` : \"\"}`;\n}\n\nfunction viewFoto() {\n  const readyCount = state.profiles.filter(p => (p.photoFolder || \"\").trim() || pendingAvatarFiles.has(p.id)).length;\n  const readyInfoCount = state.profiles.filter(p =>\n    [p.firstName, p.lastName, p.bio, p.hometown, p.currentCity, p.work, p.website].some(x => (x || \"\").trim())\n  ).length;\n  return `<div class=\"panel\"><h2>Foto &amp; Info Profil</h2>\n    <p class=\"small muted\">Catat atau isi otomatis foto profil, nama depan/belakang, bio, kota asal/tinggal, pekerjaan, dan situs web ke akun Anda melalui <strong>Runner Lokal</strong>.</p>\n    <div class=\"toolbar\">\n      <input id=\"bulkPhotoFolderInput\" placeholder=\"Set folder foto untuk semua akun (mis. ~/Pictures/avatars)\" style=\"min-width:240px;flex:1\">\n      <button class=\"btn small\" id=\"bulkPhotoFolderBtn\" type=\"button\">Terapkan ke Semua Akun</button>\n      <label style=\"flex-direction:row;align-items:center;gap:6px;font-size:13px;color:var(--text)\">\n        <input type=\"checkbox\" id=\"randomPhotoCheck\" ${randomAvatarFromFolder ? \"checked\" : \"\"}> Acak gambar dari folder\n      </label>\n      ${runnerState.connected\n        ? `<button class=\"btn primary small\" id=\"autoAvatarAllBtn\" type=\"button\">Auto Pasang Foto Semua (${readyCount})</button>\n           <button class=\"btn small\" id=\"autoFillInfoAllBtn\" type=\"button\">Auto Isi Info Semua (${readyInfoCount})</button>`\n        : `<span class=\"badge warn\">Hubungkan Runner Lokal untuk Auto Pasang Foto &amp; Info</span>`}\n    </div>\n    ${state.profiles.map(p => {\n      const picked = pendingAvatarFiles.get(p.id);\n      return `<form class=\"panel infoForm\" data-id=\"${p.id}\">\n      <h3>${esc(p.name)} ${platformBadge(p.platform)}</h3>\n      <div class=\"form-grid\">\n        <label>Folder / File Foto Profil\n          <input name=\"photoFolder\" value=\"${esc(p.photoFolder)}\" placeholder=\"/Users/nama/FotoProfil/akun1.jpg\">\n        </label>\n        <label>Folder Sampul<input name=\"coverFolder\" value=\"${esc(p.coverFolder)}\" placeholder=\"/Users/nama/Sampul/akun1\"></label>\n        <label>Nama Depan<input name=\"firstName\" value=\"${esc(p.firstName)}\" placeholder=\"Budi\"></label>\n        <label>Nama Belakang<input name=\"lastName\" value=\"${esc(p.lastName)}\" placeholder=\"Santoso\"></label>\n        <label>Kota Asal<input name=\"hometown\" value=\"${esc(p.hometown || \"\")}\" placeholder=\"Bandung\"></label>\n        <label>Kota Tinggal<input name=\"currentCity\" value=\"${esc(p.currentCity || \"\")}\" placeholder=\"Jakarta Selatan\"></label>\n        <label>Pekerjaan<input name=\"work\" value=\"${esc(p.work || \"\")}\" placeholder=\"Digital Creator\"></label>\n        <label>Situs Web<input name=\"website\" value=\"${esc(p.website || \"\")}\" placeholder=\"https://contoh.com\"></label>\n        <label style=\"grid-column:1 / -1\">Bio Bawaan<input name=\"bio\" value=\"${esc(p.bio)}\" placeholder=\"Deskripsi singkat profil…\"></label>\n      </div>\n      <div class=\"toolbar\" style=\"margin-top:10px\">\n        <label class=\"btn small\" style=\"flex-direction:row;cursor:pointer\">Pilih Gambar dari PC\n          <input type=\"file\" class=\"avatarFilePick\" data-id=\"${p.id}\" accept=\"image/png,image/jpeg,image/webp,image/gif\" hidden>\n        </label>\n        ${picked ? `<span class=\"badge ok\">Siap: ${esc(picked.name)}</span>` : \"\"}\n        ${[\"foto\", \"sampul\", \"nama\", \"bio\"].map(k =>\n          `<label style=\"flex-direction:row;align-items:center;gap:6px\">\n             <input type=\"checkbox\" name=\"sync_${k}\" ${p.syncCheck && p.syncCheck[k] ? \"checked\" : \"\"}> ${k} sudah dicek</label>`).join(\"\")}\n        <span class=\"small muted\">Terakhir sinkron: ${fmtDate(p.lastSync)}</span>\n      </div>\n      <div class=\"toolbar\" style=\"margin-bottom:0\">\n        <button class=\"btn primary small\" type=\"submit\">Simpan Info</button>\n        ${runnerState.connected\n          ? `<button class=\"btn primary small btnAutoAvatar\" type=\"button\" data-id=\"${p.id}\">Auto Pasang Foto (Runner)</button>\n             <button class=\"btn small btnAutoFillInfo\" type=\"button\" data-id=\"${p.id}\">Auto Isi Info Profil (Runner)</button>`\n          : \"\"}\n        <button class=\"btn small\" type=\"button\" data-act=\"open\" data-id=\"${p.id}\">Buka Profil untuk Update Manual</button>\n      </div>\n    </form>`;\n    }).join(\"\") || `<p class=\"muted\">Belum ada profil.</p>`}\n  </div>`;\n}\n\nfunction viewAntrean() {\n  const editing = editingQueueId ? state.queue.find(q => q.id === editingQueueId) : null;\n  const v = editing || { profileId: \"\", title: \"\", caption: \"\", hashtags: \"\", schedule: \"\", status: \"Draft\", note: \"\", mediaPath: \"\", uploadUrl: \"\" };\n  const editTpl = editingTemplateId ? state.templates.find(t => t.id === editingTemplateId) : null;\n  const tv = editTpl || { title: \"\", category: \"Komentar\", text: \"\" };\n  const sorted = [...state.queue]\n    .filter(q => queueStatusFilter === \"Semua\" || q.status === queueStatusFilter)\n    .sort((a, b) => (a.schedule || \"9999\") < (b.schedule || \"9999\") ? -1 : 1);\n  return `\n  <form id=\"queueForm\" class=\"panel\"><h2>${editing ? \"Edit\" : \"Tambah\"} Antrean Konten</h2>\n    <div class=\"form-grid\">\n      <label>Profil<select name=\"profileId\"><option value=\"\">— pilih profil —</option>\n        ${state.profiles.map(p => `<option value=\"${p.id}\" ${v.profileId === p.id ? \"selected\" : \"\"}>${esc(p.name)} (${esc(p.platform)})</option>`).join(\"\")}</select></label>\n      <label>Judul Video/Post*<input name=\"title\" required value=\"${esc(v.title)}\"></label>\n      <label>Jadwal<input name=\"schedule\" type=\"datetime-local\" value=\"${esc((v.schedule || \"\").slice(0, 16))}\"></label>\n      <label>Status<select name=\"status\">${QUEUE_STATUSES.map(x => `<option ${v.status === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}</select></label>\n      <label>Hashtag<input name=\"hashtags\" value=\"${esc(v.hashtags)}\" placeholder=\"#desa #cerita\"></label>\n      <label>Path Media Lokal (Siap-Upload)<input name=\"mediaPath\" value=\"${esc(v.mediaPath || \"\")}\" placeholder=\"/Users/nama/Videos/klip1.mp4\"></label>\n      <label>URL Halaman Upload (opsional)<input name=\"uploadUrl\" value=\"${esc(v.uploadUrl || \"\")}\" placeholder=\"https://www.tiktok.com/tiktokstudio/upload\"></label>\n      <label>Catatan File<input name=\"note\" value=\"${esc(v.note)}\" placeholder=\"episode-001.mp4\"></label>\n    </div>\n    <label style=\"margin-top:10px\">Caption<textarea name=\"caption\">${esc(v.caption)}</textarea></label>\n    <div class=\"toolbar\" style=\"margin-top:10px\"><button class=\"btn primary\" type=\"submit\">Simpan Antrean</button>\n    ${editing ? `<button class=\"btn\" type=\"button\" id=\"cancelQueue\">Batal</button>` : \"\"}</div>\n    <p class=\"small muted\">Gunakan tombol <strong>Siapkan Upload</strong> (saat Runner terhubung) untuk memasukkan file &amp; caption ke Chrome, lalu klik Posting secara manual.</p>\n  </form>\n  <div class=\"panel\"><h2>Antrean Konten (${sorted.length} dari ${state.queue.length})</h2>\n    <div class=\"toolbar\">\n      <select id=\"qStatusFilter\">\n        <option ${queueStatusFilter === \"Semua\" ? \"selected\" : \"\"}>Semua</option>\n        ${QUEUE_STATUSES.map(x => `<option ${queueStatusFilter === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}\n      </select>\n    </div>\n    <div class=\"table-wrap\"><table><thead><tr><th>Judul</th><th>Profil</th><th>Jadwal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>\n    ${sorted.map(q => { const p = profileById(q.profileId); const late = q.status !== \"Terposting\" && q.schedule && new Date(q.schedule) < new Date();\n      return `<tr><td><strong>${esc(q.title)}</strong>${q.mediaPath ? `<div class=\"small muted mono\">${esc(q.mediaPath)}</div>` : \"\"}${q.note ? `<div class=\"small muted\">${esc(q.note)}</div>` : \"\"}</td>\n      <td>${p ? esc(p.name) : \"—\"}</td>\n      <td class=\"small\">${fmtDate(q.schedule)}${late ? ' <span class=\"badge bad\">Terlambat</span>' : \"\"}</td>\n      <td><span class=\"badge ${q.status === \"Terposting\" ? \"ok\" : q.status === \"Siap\" ? \"warn\" : \"\"}\">${esc(q.status)}</span></td>\n      <td><div class=\"row-actions\">\n        ${runnerState.connected && p && q.mediaPath ? `<button class=\"btn small primary\" data-qact=\"prepUpload\" data-id=\"${q.id}\">Siapkan Upload</button>` : \"\"}\n        <button class=\"btn small\" data-qact=\"copy\" data-id=\"${q.id}\">Salin Caption</button>\n        <button class=\"btn small\" data-qact=\"done\" data-id=\"${q.id}\">Tandai Terposting</button>\n        <button class=\"btn small\" data-qact=\"edit\" data-id=\"${q.id}\">Edit</button>\n        <button class=\"btn small danger\" data-qact=\"del\" data-id=\"${q.id}\">Hapus</button>\n      </div></td></tr>`; }).join(\"\") || `<tr><td colspan=\"5\" class=\"muted\">Antrean kosong.</td></tr>`}\n    </tbody></table></div>\n  </div>\n  <div class=\"panel\"><h2>Bank Template Caption &amp; Komentar Manual (Spintax)</h2>\n    <p class=\"small muted\">Gunakan format <code>{opsi1|opsi2|opsi3}</code> untuk variasi otomatis setiap kali disalin manual.</p>\n    <form id=\"templateForm\" class=\"form-grid\">\n      <label>Nama Template*<input name=\"title\" required value=\"${esc(tv.title)}\" placeholder=\"Sapaan Komentar\"></label>\n      <label>Kategori<select name=\"category\">${[\"Komentar\", \"Caption\", \"Hashtag\", \"Bio\"].map(x => `<option ${tv.category === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}</select></label>\n      <label style=\"grid-column:1 / -1\">Isi Template*<textarea name=\"text\" required placeholder=\"{Halo|Hai|Keren banget} kak! {Semangat terus|Sukses selalu} yaa 🔥\">${esc(tv.text)}</textarea></label>\n      <div class=\"toolbar\" style=\"margin-bottom:0\">\n        <button class=\"btn primary\" type=\"submit\">${editTpl ? \"Update Template\" : \"Simpan Template\"}</button>\n        ${editTpl ? `<button class=\"btn\" type=\"button\" id=\"cancelTpl\">Batal</button>` : \"\"}\n      </div>\n    </form>\n    <div class=\"table-wrap\" style=\"margin-top:12px\"><table><thead><tr><th>Nama</th><th>Kategori</th><th>Pola</th><th>Aksi</th></tr></thead><tbody>\n    ${state.templates.map(t => `<tr>\n      <td><strong>${esc(t.title)}</strong></td>\n      <td><span class=\"badge\">${esc(t.category)}</span></td>\n      <td class=\"small\">${esc(t.text)}</td>\n      <td><div class=\"row-actions\">\n        <button class=\"btn small primary\" data-tact=\"spinCopy\" data-id=\"${t.id}\">Acak &amp; Salin</button>\n        <button class=\"btn small\" data-tact=\"edit\" data-id=\"${t.id}\">Edit</button>\n        <button class=\"btn small danger\" data-tact=\"del\" data-id=\"${t.id}\">Hapus</button>\n      </div></td>\n    </tr>`).join(\"\") || `<tr><td colspan=\"4\" class=\"muted\">Belum ada template tersimpan.</td></tr>`}\n    </tbody></table></div>\n  </div>\n  <div class=\"panel\"><h2>Log Aktivitas</h2>\n    <div class=\"toolbar\"><input id=\"logQ\" placeholder=\"Cari log…\">\n      <button class=\"btn small\" id=\"exportLogBtn\">Ekspor Log CSV</button>\n      <button class=\"btn small danger\" id=\"clearLogBtn\">Bersihkan Log</button></div>\n    <div id=\"logList\">${logListHtml(\"\")}</div>\n  </div>`;\n}\n\nfunction logListHtml(q) {\n  const rows = state.logs.filter(l => !q || (l.action + \" \" + l.detail).toLowerCase().includes(q.toLowerCase()));\n  return rows.length ? `<ul class=\"tight\">${rows.slice(0, 100).map(l =>\n    `<li><span class=\"muted small\">${fmtDate(l.time)}</span> — <strong>${esc(l.action)}</strong> ${esc(l.detail)}</li>`).join(\"\")}</ul>`\n    : `<p class=\"muted\">Tidak ada log.</p>`;\n}\n\nfunction viewProxy() {\n  const editing = editingProxyId ? proxyById(editingProxyId) : null;\n  const v = editing || { label: \"\", type: \"HTTP\", host: \"\", port: \"\", username: \"\", password: \"\", country: \"\", provider: \"\", expiry: \"\", status: \"Belum Dicek\", note: \"\" };\n  return `\n  <form id=\"proxyForm\" class=\"panel\"><h2>${editing ? \"Edit\" : \"Tambah\"} Proxy</h2>\n    <div class=\"form-grid\">\n      <label>Label<input name=\"label\" value=\"${esc(v.label)}\" placeholder=\"Proxy Utama\"></label>\n      <label>Tipe<select name=\"type\">${[\"HTTP\", \"HTTPS\", \"SOCKS5\"].map(x => `<option ${v.type === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}</select></label>\n      <label>Host*<input name=\"host\" required value=\"${esc(v.host)}\" placeholder=\"1.2.3.4\"></label>\n      <label>Port*<input name=\"port\" required inputmode=\"numeric\" value=\"${esc(v.port)}\" placeholder=\"8080\"></label>\n      <label>Username<input name=\"username\" value=\"${esc(v.username)}\"></label>\n      <label>Password Proxy\n        <div class=\"input-row\">\n          <input id=\"pxPassword\" name=\"password\" type=\"password\" class=\"mono\" autocomplete=\"new-password\" value=\"${esc(v.password || \"\")}\" placeholder=\"Opsional\">\n          <button class=\"btn small\" type=\"button\" data-toggle-input=\"pxPassword\">Lihat</button>\n        </div>\n      </label>\n      <label>Negara/Kota<input name=\"country\" value=\"${esc(v.country)}\"></label>\n      <label>Penyedia<input name=\"provider\" value=\"${esc(v.provider)}\"></label>\n      <label>Kedaluwarsa<input name=\"expiry\" type=\"date\" value=\"${esc(v.expiry || \"\")}\"></label>\n      <label>Status<select name=\"status\">${[\"Aktif\", \"Mati\", \"Belum Dicek\"].map(x => `<option ${v.status === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}</select></label>\n      <label>Catatan<input name=\"note\" value=\"${esc(v.note)}\"></label>\n    </div>\n    <p class=\"small muted\">Username &amp; password proxy disimpan lokal di browser. Proxy dipasang manual di Chrome/HP.</p>\n    <div class=\"toolbar\"><button class=\"btn primary\" type=\"submit\">Simpan Proxy</button>\n    ${editing ? `<button class=\"btn\" type=\"button\" id=\"cancelProxy\">Batal</button>` : \"\"}</div>\n  </form>\n  <div class=\"panel\"><h2>Tambah Banyak Proxy</h2>\n    <p class=\"small muted\">Satu per baris: <code>host:port</code>, <code>host:port:username:password</code>,\n    <code>username:password@host:port</code>, atau <code>socks5://user:pass@host:port</code>. Username &amp; password proxy akan ikut disimpan lokal.</p>\n    <textarea id=\"proxyBulkText\" placeholder=\"1.2.3.4:8080:user1:pass1\"></textarea>\n    <div class=\"toolbar\"><button class=\"btn\" id=\"proxyBulkPreviewBtn\">Pratinjau</button>\n    <button class=\"btn primary\" id=\"proxyBulkApplyBtn\" ${proxyBulkPreview && proxyBulkPreview.rows.length ? \"\" : \"disabled\"}>Tambahkan ${proxyBulkPreview ? proxyBulkPreview.rows.length : 0} Proxy</button></div>\n    ${proxyBulkPreview ? `<div class=\"ok-box\">\n      ${proxyBulkPreview.rows.length} valid · ${proxyBulkPreview.dup} duplikat · ${proxyBulkPreview.invalid} tidak valid\n      ${proxyBulkPreview.passwords ? `<br><strong>${proxyBulkPreview.passwords} password proxy siap disimpan lokal.</strong>` : \"\"}\n    </div>` : \"\"}\n  </div>\n  <div class=\"panel\"><h2>Pool Proxy (${state.proxies.length})</h2>\n    <div class=\"toolbar\">\n      ${runnerState.connected ? `<button class=\"btn primary\" id=\"testAllProxiesBtn\">Uji Semua Proxy (Runner)</button>` : \"\"}\n      <button class=\"btn\" id=\"autoAssignProxyBtn\">Bagi Proxy Merata ke Profil Tanpa Proxy</button>\n    </div>\n    <div class=\"table-wrap\"><table><thead><tr><th>Label</th><th>Tipe</th><th>Host:Port</th><th>Username</th><th>Password</th>\n      <th>Status</th><th>Kedaluwarsa</th><th>Dipakai Oleh</th><th>Terakhir Dicek</th><th>Aksi</th></tr></thead><tbody>\n    ${state.proxies.map(p => { const used = state.profiles.filter(x => x.proxyId === p.id);\n      return `<tr><td><strong>${esc(p.label || \"—\")}</strong></td>\n      <td>${esc(p.type)}</td><td>${esc(p.host)}:${esc(p.port)}</td><td>${esc(p.username || \"—\")}</td>\n      <td>${p.password ? '<span class=\"badge sec\">Tersimpan</span>' : '<span class=\"muted\">—</span>'}</td>\n      <td><span class=\"badge ${p.status === \"Aktif\" ? \"ok\" : p.status === \"Mati\" ? \"bad\" : \"warn\"}\">${esc(p.status)}</span>${typeof p.latencyMs === \"number\" ? ` <span class=\"small muted\">${p.latencyMs}ms</span>` : \"\"}${p.exitIp ? `<div class=\"small mono\">${esc(p.exitIp)}${p.country ? ` (${esc(p.country)})` : \"\"}</div>` : \"\"}${p.authOk === false ? '<div class=\"small badge bad\">Auth Ditolak</div>' : \"\"}</td>\n      <td class=\"small\">${esc(p.expiry || \"—\")}</td>\n      <td class=\"small\">${used.length ? used.map(x => esc(x.name)).join(\", \") : \"—\"}</td>\n      <td class=\"small\">${fmtDate(p.lastChecked)}</td>\n      <td><div class=\"row-actions\">\n        <button class=\"btn small\" data-pact=\"copy\" data-id=\"${p.id}\">Salin</button>\n        ${(p.username || p.password) ? `<button class=\"btn small primary\" data-pact=\"copyFull\" data-id=\"${p.id}\">Salin Auth</button>` : \"\"}\n        ${p.password ? `<button class=\"btn small\" data-pact=\"copyPw\" data-id=\"${p.id}\">Salin PW</button>` : \"\"}\n        ${runnerState.connected ? `<button class=\"btn small primary\" data-pact=\"testRunner\" data-id=\"${p.id}\">Uji Koneksi</button>` : \"\"}\n        <button class=\"btn small\" data-pact=\"checkOk\" data-id=\"${p.id}\">Dicek Aktif</button>\n        <button class=\"btn small\" data-pact=\"checkBad\" data-id=\"${p.id}\">Dicek Mati</button>\n        <button class=\"btn small\" data-pact=\"edit\" data-id=\"${p.id}\">Edit</button>\n        <button class=\"btn small danger\" data-pact=\"del\" data-id=\"${p.id}\">Hapus</button>\n      </div></td></tr>`; }).join(\"\") || `<tr><td colspan=\"10\" class=\"muted\">Pool proxy kosong.</td></tr>`}\n    </tbody></table></div>\n    <p class=\"small muted\">${runnerState.connected ? \"Runner Lokal terhubung: klik Uji Koneksi atau Uji Semua Proxy untuk mengecek latensi, autentikasi, serta IP keluar proxy HTTP/HTTPS.\" : \"Hubungkan Runner Lokal di menu Runner Lokal untuk menguji proxy langsung dari PC/Mac, atau tandai manual setelah memasangnya di Chrome/HP.\"}</p>\n  </div>`;\n}\n\nfunction viewPengaturan() {\n  const s = state.settings;\n  return `<div class=\"panel\"><h2>Keamanan Brankas (Enkripsi AES-GCM Lokal)</h2>\n    <p class=\"small muted\">Jika diaktifkan, seluruh profil, proxy, dan rahasia akun (password, secret 2FA, cookie, token, password proxy)\n    akan dienkripsi dengan AES-GCM 256-bit sebelum disimpan ke localStorage.</p>\n    ${!hasWebCrypto() ? `<div class=\"warn-box\">Web Crypto API tidak tersedia di origin ini; enkripsi brankas membutuhkan HTTPS atau localhost.</div>`\n    : `<form id=\"vaultSetForm\" class=\"form-grid\">\n        <label>${vaultMeta.enabled ? \"Master Password Baru\" : \"Buat Master Password\"}\n          <input id=\"vaultNewPass\" type=\"password\" autocomplete=\"new-password\" minlength=\"4\" placeholder=\"Minimal 4 karakter\">\n        </label>\n        <label>Konfirmasi Master Password\n          <input id=\"vaultConfirmPass\" type=\"password\" autocomplete=\"new-password\" placeholder=\"Ulangi Master Password\">\n        </label>\n        <div class=\"toolbar\" style=\"align-self:end;margin-bottom:0\">\n          <button class=\"btn primary\" type=\"submit\">${vaultMeta.enabled ? \"Ganti Master Password\" : \"Aktifkan Enkripsi Brankas\"}</button>\n          ${vaultMeta.enabled ? `<button class=\"btn\" type=\"button\" id=\"lockNowBtn2\">Kunci Sekarang</button>` : \"\"}\n          ${vaultMeta.enabled ? `<button class=\"btn danger\" type=\"button\" id=\"disableVaultBtn\">Matikan Enkripsi</button>` : \"\"}\n        </div>\n      </form>`}\n  </div>\n  <div class=\"panel\"><h2>Pengaturan</h2>\n    <div class=\"form-grid\">\n      <label>Tema<select id=\"setTheme\">\n        <option value=\"gelap\" ${s.theme === \"gelap\" ? \"selected\" : \"\"}>Gelap (navy-cyan)</option>\n        <option value=\"hijau\" ${s.theme === \"hijau\" ? \"selected\" : \"\"}>Hijau</option></select></label>\n      <label>Browser Bawaan<select id=\"setBrowser\">${BROWSERS.map(x => `<option ${s.defaultBrowser === x ? \"selected\" : \"\"}>${x}</option>`).join(\"\")}</select></label>\n      <label>Grup Bawaan<input id=\"setGroup\" value=\"${esc(s.defaultGroup)}\"></label>\n      <label>OS Launcher Chrome<select id=\"setLauncherOs\">\n        <option value=\"windows\" ${s.launcherOs !== \"unix\" ? \"selected\" : \"\"}>Windows (.bat)</option>\n        <option value=\"unix\" ${s.launcherOs === \"unix\" ? \"selected\" : \"\"}>Linux / macOS (.sh)</option></select></label>\n      <label>Folder Profil Chrome<input id=\"setChromeDir\" value=\"${esc(s.chromeProfilesDir || \"C:\\\\ChromeProfiles\")}\" placeholder=\"C:\\\\ChromeProfiles\"></label>\n      <label>Ukuran Jendela Chrome<input id=\"setChromeWin\" value=\"${esc(s.chromeWindowSize || \"\")}\" placeholder=\"1280,800\"></label>\n      <label>Penataan Grid Multi-Jendela<select id=\"setTileGrid\">\n        <option value=\"off\" ${!s.autoTileGrid || s.autoTileGrid === \"off\" ? \"selected\" : \"\"}>Nonaktif (buka normal)</option>\n        <option value=\"2x2\" ${s.autoTileGrid === \"2x2\" ? \"selected\" : \"\"}>Grid 2×2 (4 jendela)</option>\n        <option value=\"3x2\" ${s.autoTileGrid === \"3x2\" ? \"selected\" : \"\"}>Grid 3×2 (6 jendela)</option>\n        <option value=\"2x1\" ${s.autoTileGrid === \"2x1\" ? \"selected\" : \"\"}>Sebelah-menyebelah 2×1</option>\n      </select></label>\n      <label>Bahasa Chrome (--lang)<input id=\"setChromeLang\" value=\"${esc(s.chromeLang || \"\")}\" placeholder=\"id-ID\"></label>\n      <label>Pengingat Umur Password (hari)<input id=\"setPwMaxAge\" type=\"number\" min=\"0\" max=\"3650\" value=\"${Number(s.passwordMaxAgeDays != null ? s.passwordMaxAgeDays : 90)}\" placeholder=\"90 (0 = nonaktif)\"></label>\n      <label>Auto-Lock Brankas (menit)<select id=\"setAutoLock\">\n        <option value=\"0\" ${!s.vaultAutoLockMin ? \"selected\" : \"\"}>Nonaktif</option>\n        <option value=\"5\" ${Number(s.vaultAutoLockMin) === 5 ? \"selected\" : \"\"}>5 menit tidak aktif</option>\n        <option value=\"15\" ${Number(s.vaultAutoLockMin) === 15 ? \"selected\" : \"\"}>15 menit tidak aktif</option>\n        <option value=\"30\" ${Number(s.vaultAutoLockMin) === 30 ? \"selected\" : \"\"}>30 menit tidak aktif</option>\n      </select></label>\n    </div>\n    <div style=\"margin-top:10px\">\n      <label style=\"flex-direction:row;align-items:center;gap:8px;font-size:13px;color:var(--text)\">\n        <input type=\"checkbox\" id=\"setAutoLoginCookie\" ${s.autoLoginUseCookie !== false ? \"checked\" : \"\"}>\n        Suntik Cookie Sesi otomatis terlebih dahulu saat menjalankan Auto-Login di Runner Lokal\n      </label>\n    </div>\n    <div class=\"toolbar\" style=\"margin-top:12px\"><button class=\"btn primary\" id=\"saveSettingsBtn\">Simpan Pengaturan</button></div>\n  </div>\n  <div class=\"panel\"><h2>Backup &amp; Ekspor</h2>\n    <div style=\"margin-bottom:10px\">\n      <label style=\"flex-direction:row;align-items:center;gap:8px;font-size:13px;color:var(--text)\">\n        <input type=\"checkbox\" id=\"exportSecretsCheck\" ${includeSecretsExport ? \"checked\" : \"\"}>\n        Sertakan rahasia akun (password, secret 2FA, cookie sesi, token akses, password proxy) saat Backup JSON / Ekspor CSV\n      </label>\n    </div>\n    <div class=\"toolbar\">\n      <button class=\"btn\" id=\"exportJsonBtn\">Backup JSON</button>\n      <button class=\"btn\" id=\"exportCsvBtn\">Ekspor CSV Profil</button>\n      <label class=\"btn\" style=\"flex-direction:row;cursor:pointer\">Impor JSON<input type=\"file\" id=\"importJsonFile\" accept=\".json\" hidden></label>\n      <label class=\"btn\" style=\"flex-direction:row;cursor:pointer\">Impor CSV<input type=\"file\" id=\"importCsvFile\" accept=\".csv\" hidden></label>\n    </div>\n    <p class=\"small muted\">Terakhir backup: <strong>${fmtDate(s.lastBackupAt)}</strong>. Jika opsi sertakan rahasia dicentang, file backup memuat rahasia dalam bentuk teks — simpan di lokasi aman.</p>\n  </div>\n  <div class=\"panel\"><h2>Zona Berbahaya</h2>\n    <button class=\"btn danger\" id=\"clearAllBtn\">Hapus Semua Data Lokal</button>\n  </div>`;\n}\n\nfunction viewRunner() {\n  const s = state.settings;\n  return `<div class=\"panel\"><h2>Koneksi Runner Desktop Lokal (Node.js)</h2>\n    <p class=\"small muted\">Jalankan <code>kelola-runner.js</code> di komputer Anda sendiri untuk membuka jendela Chrome terpisah\n    (<code>--user-data-dir</code>, <code>--proxy-server</code>, <code>--window-size</code>, <code>--lang</code>) langsung dari tombol di web ini, serta menguji koneksi proxy langsung dari PC Anda.</p>\n    <form id=\"connectRunnerForm\" class=\"form-grid\">\n      <label>URL Runner Lokal\n        <input id=\"runnerUrlInput\" value=\"${esc(s.runnerUrl || \"http://127.0.0.1:4789\")}\" placeholder=\"http://127.0.0.1:4789\">\n      </label>\n      <label>Runner Key (dari terminal)\n        <div class=\"input-row\">\n          <input id=\"runnerKeyInput\" type=\"password\" class=\"mono\" value=\"${esc(s.runnerKey || \"\")}\" placeholder=\"Tempel Runner Key\">\n          <button class=\"btn small\" type=\"button\" data-toggle-input=\"runnerKeyInput\">Lihat</button>\n        </div>\n      </label>\n      <div class=\"toolbar\" style=\"align-self:end;margin-bottom:0\">\n        <button class=\"btn primary\" type=\"submit\">Hubungkan &amp; Cek Status</button>\n        <button class=\"btn\" type=\"button\" id=\"downloadDesktopBundleBtn\">Unduh kelola-akun-desktop.js (1 File)</button>\n        <button class=\"btn\" type=\"button\" id=\"downloadRunnerScriptBtn\">Unduh kelola-runner.js</button>\n        ${runnerState.connected ? `<button class=\"btn danger\" type=\"button\" id=\"disconnectRunnerBtn\">Putuskan</button>` : \"\"}\n      </div>\n    </form>\n    ${runnerState.connected ? `<div class=\"ok-box\" style=\"margin-top:12px\">\n      <strong>Runner Terhubung</strong> · OS: <code>${esc(runnerState.platform)}</code><br>\n      Browser: <code>${esc(runnerState.chromePath || \"Tidak ditemukan — set env CHROME_PATH\")}</code><br>\n      Folder Profil Default: <code>${esc(runnerState.defaultBaseDir)}</code> · Jendela aktif: <strong>${runnerState.activeList.length}</strong>\n    </div>` : (runnerState.error ? `<div class=\"warn-box\" style=\"margin-top:12px\">\n      Belum terhubung: ${esc(runnerState.error)}\n    </div>` : \"\")}\n  </div>\n  ${runnerState.connected && runnerState.activeList.length ? `<div class=\"panel\"><h2>Profil Chrome Sedang Berjalan (${runnerState.activeList.length})</h2>\n    <div class=\"table-wrap\"><table><thead><tr><th>Profil</th><th>PID</th><th>Folder Profil</th><th>Mulai</th><th>Aksi</th></tr></thead><tbody>\n    ${runnerState.activeList.map(a => { const p = profileById(a.profileId); return `<tr>\n      <td><strong>${esc(p ? p.name : a.profileId)}</strong></td>\n      <td class=\"mono small\">${esc(a.pid)}</td>\n      <td class=\"mono small\">${esc(a.profileDir)}</td>\n      <td class=\"small\">${fmtDate(a.startedAt)}</td>\n      <td><button class=\"btn small danger\" data-act=\"stopRunner\" data-id=\"${esc(a.profileId)}\">Tutup Chrome</button></td>\n    </tr>`; }).join(\"\")}\n    </tbody></table></div>\n  </div>` : \"\"}\n  <div class=\"panel\"><h2>Cara Menjalankan Runner Desktop Lokal &amp; Auto-Login di PC / Mac Anda</h2>\n    <ol class=\"tight\" style=\"padding-left:20px;line-height:1.8\">\n      <li>Pastikan <strong>Node.js</strong> (v18/v20+) dan <strong>Google Chrome / Microsoft Edge</strong> sudah terpasang.</li>\n      <li><strong>Disarankan (Bebas Blokir Iframe/Browser):</strong> Klik <strong>Unduh kelola-akun-desktop.js (1 File)</strong>, jalankan di Terminal: <code>node ~/Downloads/kelola-akun-desktop.js</code>, lalu buka <code>http://127.0.0.1:4789</code> langsung di browser Anda.</li>\n      <li>Salin <strong>Runner Key</strong> yang tampil di terminal, tempel ke kolom di atas, lalu klik <strong>Hubungkan &amp; Cek Status</strong>.</li>\n      <li>Buka menu <strong>Profil Browser</strong> atau <strong>Data Akun</strong>, lalu klik <strong>Auto-Login</strong> (untuk menyuntik Cookie Sesi bila ada, atau mengisi UID/Email, Password, dan 2FA TOTP secara otomatis via Chrome DevTools Lokal) atau <strong>Buka Chrome</strong> untuk menjalankan profil terpisah secara manual.</li>\n    </ol>\n  </div>`;\n}\n\n/* ---------- Aksi ---------- */\nfunction openProfile(p) {\n  if (!p) return;\n  p.lastOpened = new Date().toISOString();\n  p.openCount = (p.openCount || 0) + 1;\n  if (p.sessionStatus === \"Belum Login\" || p.sessionStatus === \"Ditutup\") p.sessionStatus = \"Aktif\";\n  log(\"Buka sesi\", p.name); save();\n  if (p.url) window.open(normalizeUrl(p.url), \"_blank\", \"noopener\");\n  else toast(\"Profil ini belum punya URL.\");\n  render();\n}\nfunction formData(form) {\n  const o = {};\n  new FormData(form).forEach((v, k) => { o[k] = typeof v === \"string\" ? v.trim() : v; });\n  return o;\n}\nfunction csvEscape(v) { return '\"' + String(v == null ? \"\" : v).replace(/\"/g, '\"\"') + '\"'; }\nfunction exportCsv() {\n  const inc = includeSecretsExport;\n  const head = [\"Nama\", \"Platform\", \"UID\", \"Email\", \"Grup\", \"Kategori\", \"Browser\", \"Status Sesi\", \"URL\", \"2FA Pengingat\", \"Proxy\", \"Catatan\"];\n  if (inc) head.push(\"Password\", \"Secret 2FA\", \"Cookie Sesi\", \"Token Akses\", \"Password Proxy\");\n  const lines = [head.join(\",\")];\n  for (const p of state.profiles) {\n    const px = proxyById(p.proxyId);\n    const cols = [p.name, p.platform, p.uid, p.email, p.group, p.category, p.browser, p.sessionStatus,\n      p.url, p.twofaReminder, px ? px.host + \":\" + px.port : \"\", p.note];\n    if (inc) cols.push(p.password || \"\", p.twofaSecret || \"\", p.sessionCookie || \"\", p.accessToken || \"\", px ? (px.password || \"\") : \"\");\n    lines.push(cols.map(csvEscape).join(\",\"));\n  }\n  download(\"kelola-akun-profil.csv\", lines.join(\"\\n\"), \"text/csv;charset=utf-8\");\n  log(\"Ekspor CSV\", state.profiles.length + \" profil\" + (inc ? \" (dengan rahasia)\" : \" (tanpa rahasia)\")); save();\n}\nfunction buildJsonBackup() {\n  if (includeSecretsExport) return state;\n  return {\n    profiles: state.profiles.map(p => Object.assign({}, p, { password: \"\", twofaSecret: \"\", sessionCookie: \"\", accessToken: \"\" })),\n    proxies: state.proxies.map(px => Object.assign({}, px, { password: \"\" })),\n    queue: state.queue,\n    templates: state.templates,\n    logs: state.logs,\n    settings: state.settings,\n  };\n}\nfunction parseCsv(text) {\n  const rows = []; let row = [], cell = \"\", quoted = false;\n  for (let i = 0; i < text.length; i++) {\n    const c = text[i];\n    if (quoted) {\n      if (c === '\"' && text[i + 1] === '\"') { cell += '\"'; i++; }\n      else if (c === '\"') quoted = false;\n      else cell += c;\n    } else if (c === '\"') quoted = true;\n    else if (c === \",\") { row.push(cell); cell = \"\"; }\n    else if (c === \"\\n\") { row.push(cell); rows.push(row); row = []; cell = \"\"; }\n    else if (c !== \"\\r\") cell += c;\n  }\n  if (cell || row.length) { row.push(cell); rows.push(row); }\n  return rows;\n}\n\nfunction lockVaultNow() {\n  if (!vaultMeta.enabled) return;\n  vaultKey = null;\n  vaultMeta.locked = true;\n  modalProfileId = null;\n  modalRevealed.clear();\n  state = emptyState({ theme: state.settings.theme });\n  render();\n  toast(\"Brankas dikunci.\");\n}\n\nfunction bind() {\n  const $ = id => document.getElementById(id);\n  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };\n\n  on(\"unlockVaultForm\", \"submit\", async e => {\n    e.preventDefault();\n    const pass = $(\"unlockPass\").value;\n    if (!pass) return;\n    try {\n      const key = await deriveVaultKey(pass, fromB64(vaultMeta.salt));\n      const plain = await window.crypto.subtle.decrypt(\n        { name: \"AES-GCM\", iv: fromB64(vaultMeta.iv) }, key, fromB64(vaultMeta.cipherText)\n      );\n      const decoded = JSON.parse(new TextDecoder().decode(plain));\n      vaultKey = key;\n      vaultMeta.locked = false;\n      lastActivityAt = Date.now();\n      state = normalizeState(decoded);\n      toast(\"Brankas terbuka.\");\n      render();\n    } catch (err) {\n      toast(\"Master Password salah.\");\n    }\n  });\n  on(\"resetLockedBtn\", \"click\", () => {\n    if (!confirm(\"Hapus SEMUA data terenkripsi lokal dan mulai ulang kosong?\")) return;\n    localStorage.removeItem(STORE_KEY);\n    vaultMeta = { enabled: false, locked: false, salt: \"\", iv: \"\", cipherText: \"\" };\n    vaultKey = null;\n    state = emptyState();\n    render();\n    toast(\"Data lokal direset.\");\n  });\n  on(\"lockNowBtn\", \"click\", lockVaultNow);\n  on(\"lockNowBtn2\", \"click\", lockVaultNow);\n\n  on(\"vaultSetForm\", \"submit\", async e => {\n    e.preventDefault();\n    const p1 = $(\"vaultNewPass\").value;\n    const p2 = $(\"vaultConfirmPass\").value;\n    if (p1.length < 4) { toast(\"Master Password minimal 4 karakter.\"); return; }\n    if (p1 !== p2) { toast(\"Konfirmasi Master Password tidak cocok.\"); return; }\n    const salt = window.crypto.getRandomValues(new Uint8Array(16));\n    const key = await deriveVaultKey(p1, salt);\n    vaultMeta.enabled = true;\n    vaultMeta.locked = false;\n    vaultMeta.salt = toB64(salt);\n    vaultKey = key;\n    log(\"Enkripsi brankas\", \"Master Password diaktifkan/diperbarui\");\n    await persistEncrypted();\n    toast(\"Enkripsi Brankas AES-GCM aktif.\");\n    render();\n  });\n  on(\"disableVaultBtn\", \"click\", () => {\n    if (!confirm(\"Matikan enkripsi AES-GCM? Rahasia tetap tersimpan lokal di browser tanpa enkripsi Master Password.\")) return;\n    vaultMeta = { enabled: false, locked: false, salt: \"\", iv: \"\", cipherText: \"\" };\n    vaultKey = null;\n    log(\"Enkripsi brankas\", \"Dinonaktifkan\");\n    save();\n    toast(\"Enkripsi brankas dimatikan.\");\n    render();\n  });\n\n  document.querySelectorAll(\"[data-toggle-input]\").forEach(b => b.addEventListener(\"click\", () => {\n    const inp = $(b.dataset.toggleInput);\n    if (!inp) return;\n    const isPw = inp.type === \"password\";\n    inp.type = isPw ? \"text\" : \"password\";\n    b.textContent = isPw ? \"Sembunyi\" : \"Lihat\";\n  }));\n  document.querySelectorAll(\"[data-toggle-area]\").forEach(b => b.addEventListener(\"click\", () => {\n    const area = $(b.dataset.toggleArea);\n    if (!area) return;\n    const masked = area.classList.toggle(\"masked-area\");\n    b.textContent = masked ? \"Lihat\" : \"Sembunyi\";\n  }));\n  on(\"pfTwofa\", \"input\", e => {\n    const wrap = $(\"pfTotpPreviewWrap\");\n    const prev = $(\"pfTotpPreview\");\n    if (!wrap || !prev) return;\n    const val = e.target.value.trim();\n    wrap.hidden = !val;\n    prev.setAttribute(\"data-totp-secret\", val);\n    refreshTotpWidgets();\n  });\n\n  on(\"genPwBtn\", \"click\", () => {\n    const inp = $(\"pfPassword\");\n    if (!inp) return;\n    inp.value = generateStrongPassword(16);\n    inp.type = \"text\";\n    const tBtn = document.querySelector('[data-toggle-input=\"pfPassword\"]');\n    if (tBtn) tBtn.textContent = \"Sembunyi\";\n    toast(\"Password acak dibuat.\");\n  });\n  on(\"pfCopyTotpBtn\", \"click\", async () => {\n    const raw = ($(\"pfTwofa\") && $(\"pfTwofa\").value) || \"\";\n    const res = await generateTotp(raw);\n    if (res) copyText(res.code, \"Kode 2FA (\" + res.remaining + \"d)\");\n    else toast(\"Secret 2FA tidak valid.\");\n  });\n\n  on(\"pfWinPreset\", \"change\", e => {\n    const inp = $(\"pfWindowSize\");\n    if (inp) inp.value = e.target.value;\n  });\n\n  on(\"profileForm\", \"submit\", e => {\n    e.preventDefault();\n    const d = formData(e.target);\n    if (d.windowSize) {\n      const normWin = normalizeWindowSize(d.windowSize);\n      if (!normWin) { toast(\"Format ukuran jendela harus Lebar,Tinggi (contoh: 1280,800 atau 412,915).\"); return; }\n      d.windowSize = normWin;\n    }\n    d.url = normalizeUrl(d.url);\n    if (d.twofaSecret && (!d.twofaReminder || d.twofaReminder === \"Belum dicatat\")) {\n      d.twofaReminder = \"Aktif (secret tersimpan)\";\n    }\n    if (editingProfileId) {\n      const cur = profileById(editingProfileId);\n      const changes = [];\n      if (d.password !== cur.password) {\n        changes.push(\"Password diubah\");\n        cur.securityUpdatedAt = new Date().toISOString();\n      }\n      if (d.twofaSecret !== cur.twofaSecret) {\n        changes.push(\"Secret 2FA diperbarui\");\n        cur.securityUpdatedAt = new Date().toISOString();\n      }\n      if (d.sessionCookie !== cur.sessionCookie) changes.push(\"Cookie Sesi diperbarui\");\n      if (d.proxyId !== cur.proxyId) changes.push(\"Proxy diganti\");\n      if (d.windowSize !== cur.windowSize) changes.push(\"Ukuran jendela diubah\");\n      if (d.sessionStatus !== cur.sessionStatus) changes.push(`Status → ${d.sessionStatus}`);\n      Object.assign(cur, d);\n      if (changes.length) addProfileHistory(cur, changes.join(\", \"));\n      log(\"Edit profil\", d.name); editingProfileId = null; cloneDraft = null;\n    } else {\n      const np = newProfile(d);\n      addProfileHistory(np, cloneDraft ? \"Dibuat dari kloning profil\" : \"Profil dibuat\");\n      state.profiles.push(np);\n      cloneDraft = null;\n      log(\"Tambah profil\", d.name);\n    }\n    save(); toast(\"Profil & rahasia disimpan.\"); render();\n  });\n  on(\"cancelEdit\", \"click\", () => { editingProfileId = null; cloneDraft = null; render(); });\n  on(\"bulkPreviewBtn\", \"click\", () => { bulkPreview = parseBulkProfiles($(\"bulkText\").value); render(); });\n  on(\"bulkApplyBtn\", \"click\", () => {\n    if (!bulkPreview) return;\n    for (const r of bulkPreview.rows) {\n      const p = newProfile(r);\n      if (r._proxy) {\n        let px = state.proxies.find(x => x.host === r._proxy.host && x.port === r._proxy.port);\n        if (!px) {\n          px = Object.assign({ id: uid(), label: \"\", country: \"\", provider: \"\", expiry: \"\",\n            status: \"Belum Dicek\", note: \"\", lastChecked: \"\", latencyMs: null, exitIp: \"\", authOk: null }, r._proxy);\n          state.proxies.push(px);\n        } else if (!px.password && r._proxy.password) {\n          px.password = r._proxy.password;\n          if (!px.username && r._proxy.username) px.username = r._proxy.username;\n        }\n        p.proxyId = px.id;\n      }\n      delete p._proxy;\n      state.profiles.push(p);\n    }\n    log(\"Impor massal profil\", bulkPreview.rows.length + \" profil (\" + bulkPreview.passwords + \" password, \" + bulkPreview.twofas + \" 2FA)\");\n    bulkPreview = null; save(); toast(\"Profil & rahasia ditambahkan.\"); render();\n  });\n  on(\"filterReadyAccountsBtn\", \"click\", () => { filters.health = \"Siap Pakai\"; view = \"akun\"; render(); });\n  on(\"filterNeedFixBtn\", \"click\", () => { filters.health = \"Perlu Perbaikan\"; view = \"akun\"; render(); });\n  const bindFilter = (id, key) => on(id, \"input\", e => { filters[key] = e.target.value; render(); restoreFocus(id); });\n  bindFilter(\"fQ\", \"q\"); bindFilter(\"fPlatform\", \"platform\"); bindFilter(\"fStatus\", \"status\");\n  bindFilter(\"fGroup\", \"group\"); bindFilter(\"fProxy\", \"proxy\"); bindFilter(\"fHealth\", \"health\"); bindFilter(\"fSort\", \"sort\");\n  on(\"checkAll\", \"change\", e => {\n    filteredProfiles().forEach(p => e.target.checked ? selected.add(p.id) : selected.delete(p.id));\n    render();\n  });\n  document.querySelectorAll(\".rowCheck\").forEach(c => c.addEventListener(\"change\", e => {\n    e.target.checked ? selected.add(e.target.dataset.id) : selected.delete(e.target.dataset.id);\n    render();\n  }));\n  on(\"bulkStatusBtn\", \"click\", () => {\n    const s = $(\"bulkStatus\").value;\n    state.profiles.forEach(p => { if (selected.has(p.id)) { p.sessionStatus = s; addProfileHistory(p, \"Status massal → \" + s); } });\n    log(\"Tandai status massal\", selected.size + \" profil → \" + s); save(); render();\n  });\n  on(\"bulkProxyBtn\", \"click\", () => {\n    if (!selected.size) { toast(\"Pilih profil dulu.\"); return; }\n    const pid = $(\"bulkProxyId\").value;\n    state.profiles.forEach(p => { if (selected.has(p.id)) { p.proxyId = pid; addProfileHistory(p, \"Proxy diubah (massal)\"); } });\n    log(\"Tugaskan proxy massal\", selected.size + \" profil\"); save(); toast(\"Proxy diterapkan.\"); render();\n  });\n  on(\"bulkGroupBtn\", \"click\", () => {\n    if (!selected.size) { toast(\"Pilih profil dulu.\"); return; }\n    const grp = ($(\"bulkGroupVal\").value || \"\").trim();\n    state.profiles.forEach(p => { if (selected.has(p.id)) p.group = grp; });\n    log(\"Pindah grup massal\", selected.size + \" profil → \" + (grp || \"(kosong)\")); save(); toast(\"Grup diperbarui.\"); render();\n  });\n  on(\"bulkWinSizeBtn\", \"click\", () => {\n    if (!selected.size) { toast(\"Pilih profil dulu.\"); return; }\n    const raw = ($(\"bulkWinSizeVal\").value || \"\").trim();\n    let norm = \"\";\n    if (raw) {\n      norm = normalizeWindowSize(raw);\n      if (!norm) { toast(\"Format ukuran jendela harus Lebar,Tinggi (contoh: 1280,800) atau kosongkan untuk bawaan.\"); return; }\n    }\n    state.profiles.forEach(p => { if (selected.has(p.id)) p.windowSize = norm; });\n    log(\"Set ukuran jendela massal\", selected.size + \" profil → \" + (norm || \"bawaan\"));\n    save(); toast(norm ? `Ukuran jendela diatur ke ${norm}.` : \"Ukuran jendela dikembalikan ke bawaan.\"); render();\n  });\n  on(\"bulkDeleteBtn\", \"click\", () => {\n    if (!selected.size || !confirm(\"Hapus \" + selected.size + \" profil terpilih?\")) return;\n    state.profiles = state.profiles.filter(p => !selected.has(p.id));\n    log(\"Hapus profil massal\", selected.size + \" profil\"); selected.clear(); save(); render();\n  });\n  on(\"connectRunnerForm\", \"submit\", async e => {\n    e.preventDefault();\n    state.settings.runnerUrl = ($(\"runnerUrlInput\").value || \"http://127.0.0.1:4789\").trim();\n    state.settings.runnerKey = ($(\"runnerKeyInput\").value || \"\").trim();\n    save();\n    await syncRunnerStatus(true, true);\n  });\n  on(\"disconnectRunnerBtn\", \"click\", () => {\n    runnerState = { connected: false, chromeFound: false, chromePath: \"\", platform: \"\", defaultBaseDir: \"\", activeIds: new Set(), activeList: [], diskProfiles: {}, liveSessions: {}, error: \"\" };\n    toast(\"Koneksi runner diputus.\");\n    render();\n  });\n  on(\"downloadDesktopBundleBtn\", \"click\", async () => {\n    try {\n      const res = await fetch(\"/kelola-akun-desktop.js\");\n      if (!res.ok) throw new Error(\"Gagal mengambil bundel desktop.\");\n      const code = await res.text();\n      download(\"kelola-akun-desktop.js\", code, \"application/javascript;charset=utf-8\");\n      log(\"Unduh kelola-akun-desktop.js\", \"\");\n      save();\n      toast(\"kelola-akun-desktop.js diunduh.\");\n    } catch (err) {\n      toast(\"Gagal mengunduh kelola-akun-desktop.js.\");\n    }\n  });\n  on(\"downloadRunnerScriptBtn\", \"click\", async () => {\n    try {\n      const res = await fetch(\"/kelola-runner.js\");\n      if (!res.ok) throw new Error(\"Gagal mengambil file runner.\");\n      const code = await res.text();\n      download(\"kelola-runner.js\", code, \"application/javascript;charset=utf-8\");\n      log(\"Unduh kelola-runner.js\", \"\");\n      save();\n      toast(\"kelola-runner.js diunduh.\");\n    } catch (err) {\n      toast(\"Gagal mengunduh kelola-runner.js.\");\n    }\n  });\n\n  document.querySelectorAll(\"[data-act]\").forEach(b => b.addEventListener(\"click\", async () => {\n    const p = profileById(b.dataset.id);\n    if (b.dataset.act === \"open\") openProfile(p);\n    else if (b.dataset.act === \"autoLoginRunner\" && p) await autoLoginProfileInRunner(p);\n    else if (b.dataset.act === \"launchRunner\" && p) await launchProfileInRunner(p);\n    else if (b.dataset.act === \"pullCookies\" && p) await pullCookiesInRunner(p);\n    else if (b.dataset.act === \"stopRunner\") await stopProfileInRunner(p || { id: b.dataset.id, name: b.dataset.id });\n    else if (b.dataset.act === \"openFolder\" && p) await openProfileFolderInRunner(p);\n    else if (b.dataset.act === \"clearCache\" && p) await clearProfileCacheInRunner(p);\n    else if (b.dataset.act === \"dlChrome\" && p) {\n      const sc = buildChromeLauncherScript([p]);\n      download(`chrome-${safeSlug(p.name, p.id)}.${sc.ext}`, sc.content, \"text/plain;charset=utf-8\");\n      log(\"Unduh launcher Chrome\", p.name); save();\n      toast(\"Script launcher Chrome diunduh.\");\n    }\n    else if (b.dataset.act === \"copyChrome\" && p) copyText(buildChromeCmd(p), \"Perintah Chrome\");\n    else if (b.dataset.act === \"secrets\" && p) { modalProfileId = p.id; modalRevealed.clear(); renderModal(); bindModal(); }\n    else if (b.dataset.act === \"copyPw\" && p) copyText(p.password, \"Password\");\n    else if (b.dataset.act === \"copy2fa\" && p) {\n      const res = await generateTotp(p.twofaSecret);\n      if (res) copyText(res.code, \"Kode 2FA (\" + res.remaining + \"d)\");\n      else toast(\"Secret 2FA TOTP belum ada atau tidak valid.\");\n    }\n    else if (b.dataset.act === \"close\" && p) { p.sessionStatus = \"Ditutup\"; log(\"Tutup sesi\", p.name); save(); render(); }\n    else if (b.dataset.act === \"fav\" && p) { p.favorite = !p.favorite; save(); render(); }\n    else if (b.dataset.act === \"edit\") { cloneDraft = null; editingProfileId = b.dataset.id; view = \"akun\"; render(); window.scrollTo(0, 0); }\n    else if (b.dataset.act === \"clone\" && p) {\n      editingProfileId = null;\n      cloneDraft = Object.assign({}, newProfile(), {\n        name: (p.name || \"Akun\") + \" (Salinan)\",\n        platform: p.platform,\n        group: p.group || \"\",\n        category: p.category || \"\",\n        browser: p.browser,\n        windowSize: p.windowSize || \"\",\n        url: defaultLoginUrl(p.platform),\n        extraUrls: p.extraUrls || \"\",\n        proxyId: p.proxyId || \"\",\n        photoFolder: p.photoFolder || \"\",\n        coverFolder: p.coverFolder || \"\",\n        bio: p.bio || \"\",\n        note: p.note || \"\",\n      });\n      view = \"akun\";\n      render();\n      window.scrollTo(0, 0);\n      toast(\"Formulir kloning siap. Isi nama/UID/email unik lalu Simpan.\");\n    }\n    else if (b.dataset.act === \"copy\" && p) copyText(p.uid || p.email || p.name, \"ID\");\n    else if (b.dataset.act === \"copyProxy\") { const px = proxyById(b.dataset.id); if (px) copyText(proxyFullString(px), \"Proxy\"); }\n    else if (b.dataset.act === \"copyProxyUser\") { const px = proxyById(b.dataset.id); if (px) copyText(px.username, \"Username Proxy\"); }\n    else if (b.dataset.act === \"copyProxyPw\") { const px = proxyById(b.dataset.id); if (px) copyText(px.password, \"Password Proxy\"); }\n    else if (b.dataset.act === \"del\" && p && confirm(\"Hapus profil \" + p.name + \"?\")) {\n      state.profiles = state.profiles.filter(x => x.id !== p.id);\n      log(\"Hapus profil\", p.name); save(); render();\n    }\n  }));\n  document.querySelectorAll('[data-dact=\"delDisk\"]').forEach(b => b.addEventListener(\"click\", async () => {\n    await deleteDiskProfileInRunner(b.dataset.slug);\n  }));\n  on(\"checkSessionsBtn\", \"click\", async () => { await syncRunnerStatus(true, true); });\n  on(\"refreshRunnerBtn\", \"click\", async () => { await syncRunnerStatus(true, true); });\n  on(\"measureDiskBtn\", \"click\", async () => { await syncRunnerStatus(true, true, false, true); });\n  on(\"autoLoginSelectedRunnerBtn\", \"click\", async () => {\n    const list = state.profiles.filter(p => selected.has(p.id));\n    if (!list.length) { toast(\"Pilih profil dulu di menu Data Akun.\"); return; }\n    const gridMode = state.settings.autoTileGrid || \"off\";\n    for (let i = 0; i < list.length; i++) {\n      await autoLoginProfileInRunner(list[i], gridMode !== \"off\" ? computeTileLayout(i, gridMode) : null);\n    }\n  });\n  on(\"launchSelectedRunnerBtn\", \"click\", async () => {\n    const list = state.profiles.filter(p => selected.has(p.id));\n    if (!list.length) { toast(\"Pilih profil dulu di menu Data Akun.\"); return; }\n    const gridMode = state.settings.autoTileGrid || \"off\";\n    for (let i = 0; i < list.length; i++) {\n      await launchProfileInRunner(list[i], gridMode !== \"off\" ? computeTileLayout(i, gridMode) : null);\n    }\n  });\n  on(\"tileLaunchSelectedBtn\", \"click\", async () => {\n    const list = state.profiles.filter(p => selected.has(p.id));\n    if (!list.length) { toast(\"Pilih profil dulu di menu Data Akun.\"); return; }\n    const gridMode = (state.settings.autoTileGrid && state.settings.autoTileGrid !== \"off\") ? state.settings.autoTileGrid : \"2x2\";\n    for (let i = 0; i < list.length; i++) {\n      await launchProfileInRunner(list[i], computeTileLayout(i, gridMode));\n    }\n  });\n  on(\"pullCookiesSelectedBtn\", \"click\", async () => {\n    const list = state.profiles.filter(p => selected.has(p.id));\n    if (!list.length) { toast(\"Pilih profil dulu di menu Data Akun.\"); return; }\n    for (const p of list) await pullCookiesInRunner(p);\n  });\n  on(\"openAllBtn\", \"click\", () => {\n    const list = state.profiles.filter(p => selected.has(p.id) && p.url);\n    if (!list.length) { toast(\"Pilih profil dulu di menu Data Akun.\"); return; }\n    list.forEach(p => openProfile(p));\n  });\n  on(\"downloadSelectedLauncherBtn\", \"click\", () => {\n    const list = state.profiles.filter(p => selected.has(p.id));\n    if (!list.length) { toast(\"Pilih profil dulu di menu Data Akun.\"); return; }\n    const sc = buildChromeLauncherScript(list);\n    download(`launch-chrome-terpilih.${sc.ext}`, sc.content, \"text/plain;charset=utf-8\");\n    log(\"Unduh launcher massal\", list.length + \" profil Chrome\"); save();\n    toast(`Script launcher untuk ${list.length} profil Chrome diunduh.`);\n  });\n  on(\"closeAllBtn\", \"click\", () => {\n    state.profiles.forEach(p => { p.sessionStatus = \"Ditutup\"; });\n    log(\"Tandai semua ditutup\", \"\"); save(); render();\n  });\n  on(\"randomPhotoCheck\", \"change\", e => { randomAvatarFromFolder = !!e.target.checked; });\n  on(\"bulkPhotoFolderBtn\", \"click\", () => {\n    const val = ($(\"bulkPhotoFolderInput\") && $(\"bulkPhotoFolderInput\").value || \"\").trim();\n    if (!val) { toast(\"Isi path folder foto terlebih dahulu.\"); return; }\n    state.profiles.forEach(p => { p.photoFolder = val; });\n    log(\"Set folder foto massal\", state.profiles.length + \" profil\");\n    save(); toast(\"Folder foto diterapkan ke semua akun.\"); render();\n  });\n  on(\"autoAvatarAllBtn\", \"click\", async () => {\n    const targets = state.profiles.filter(p => (p.photoFolder || \"\").trim() || pendingAvatarFiles.has(p.id));\n    if (!targets.length) { toast(\"Belum ada akun yang memiliki folder/file foto.\"); return; }\n    for (const p of targets) await uploadAvatarInRunner(p);\n  });\n  on(\"autoFillInfoAllBtn\", \"click\", async () => {\n    const targets = state.profiles.filter(p =>\n      [p.firstName, p.lastName, p.bio, p.hometown, p.currentCity, p.work, p.website].some(x => (x || \"\").trim())\n    );\n    if (!targets.length) { toast(\"Belum ada akun yang memiliki info profil terisi.\"); return; }\n    for (const p of targets) await fillProfileInfoInRunner(p);\n  });\n  document.querySelectorAll(\".avatarFilePick\").forEach(inp => inp.addEventListener(\"change\", () => {\n    const file = inp.files && inp.files[0];\n    const id = inp.dataset.id;\n    if (!file || !id) return;\n    if (file.size > 8 * 1024 * 1024) { toast(\"Ukuran gambar maksimal 8 MB.\"); return; }\n    const reader = new FileReader();\n    reader.onload = () => {\n      pendingAvatarFiles.set(id, { name: file.name, base64: String(reader.result || \"\") });\n      toast(\"Gambar dipilih: \" + file.name);\n      render();\n    };\n    reader.readAsDataURL(file);\n  }));\n  document.querySelectorAll(\".btnAutoAvatar\").forEach(btn => btn.addEventListener(\"click\", async () => {\n    const p = profileById(btn.dataset.id);\n    if (!p) return;\n    const form = btn.closest(\"form.infoForm\");\n    const folderInput = form && form.querySelector('input[name=\"photoFolder\"]');\n    const curPath = folderInput ? folderInput.value.trim() : p.photoFolder;\n    if (folderInput && curPath !== p.photoFolder) {\n      p.photoFolder = curPath;\n      save();\n    }\n    await uploadAvatarInRunner(p, curPath);\n  }));\n  document.querySelectorAll(\".btnAutoFillInfo\").forEach(btn => btn.addEventListener(\"click\", async () => {\n    const p = profileById(btn.dataset.id);\n    if (!p) return;\n    const form = btn.closest(\"form.infoForm\");\n    if (form) {\n      const d = formData(form);\n      p.firstName = d.firstName; p.lastName = d.lastName; p.bio = d.bio;\n      p.hometown = d.hometown; p.currentCity = d.currentCity; p.work = d.work; p.website = d.website;\n      save();\n    }\n    await fillProfileInfoInRunner(p);\n  }));\n  document.querySelectorAll(\".infoForm\").forEach(f => f.addEventListener(\"submit\", e => {\n    e.preventDefault();\n    const p = profileById(f.dataset.id); if (!p) return;\n    const d = formData(f);\n    p.photoFolder = d.photoFolder; p.coverFolder = d.coverFolder;\n    p.firstName = d.firstName; p.lastName = d.lastName; p.bio = d.bio;\n    p.hometown = d.hometown; p.currentCity = d.currentCity; p.work = d.work; p.website = d.website;\n    p.syncCheck = { foto: !!d.sync_foto, sampul: !!d.sync_sampul, nama: !!d.sync_nama, bio: !!d.sync_bio };\n    if (Object.values(p.syncCheck).every(Boolean)) p.lastSync = new Date().toISOString();\n    log(\"Simpan info profil\", p.name); save(); toast(\"Info profil disimpan.\"); render();\n  }));\n  on(\"queueForm\", \"submit\", e => {\n    e.preventDefault();\n    const d = formData(e.target);\n    if (editingQueueId) {\n      Object.assign(state.queue.find(q => q.id === editingQueueId), d);\n      log(\"Edit antrean\", d.title); editingQueueId = null;\n    } else {\n      state.queue.push(Object.assign({ id: uid() }, d));\n      log(\"Tambah antrean\", d.title);\n    }\n    save(); toast(\"Antrean disimpan.\"); render();\n  });\n  on(\"cancelQueue\", \"click\", () => { editingQueueId = null; render(); });\n  on(\"qStatusFilter\", \"change\", e => { queueStatusFilter = e.target.value; render(); });\n  document.querySelectorAll(\"[data-qact]\").forEach(b => b.addEventListener(\"click\", async () => {\n    const q = state.queue.find(x => x.id === b.dataset.id); if (!q) return;\n    if (b.dataset.qact === \"prepUpload\") await prepareQueueUploadInRunner(q);\n    else if (b.dataset.qact === \"copy\") copyText([q.caption, q.hashtags].filter(Boolean).join(\"\\n\"), \"Caption\");\n    else if (b.dataset.qact === \"done\") { q.status = \"Terposting\"; log(\"Antrean terposting\", q.title); save(); render(); }\n    else if (b.dataset.qact === \"edit\") { editingQueueId = q.id; render(); window.scrollTo(0, 0); }\n    else if (b.dataset.qact === \"del\" && confirm(\"Hapus antrean \" + q.title + \"?\")) {\n      state.queue = state.queue.filter(x => x.id !== q.id); log(\"Hapus antrean\", q.title); save(); render();\n    }\n  }));\n  on(\"templateForm\", \"submit\", e => {\n    e.preventDefault();\n    const d = formData(e.target);\n    if (editingTemplateId) {\n      Object.assign(state.templates.find(t => t.id === editingTemplateId), d);\n      log(\"Edit template\", d.title); editingTemplateId = null;\n    } else {\n      state.templates.push(Object.assign({ id: uid() }, d));\n      log(\"Tambah template\", d.title);\n    }\n    save(); toast(\"Template disimpan.\"); render();\n  });\n  on(\"cancelTpl\", \"click\", () => { editingTemplateId = null; render(); });\n  document.querySelectorAll(\"[data-tact]\").forEach(b => b.addEventListener(\"click\", () => {\n    const t = state.templates.find(x => x.id === b.dataset.id); if (!t) return;\n    if (b.dataset.tact === \"spinCopy\") copyText(spinText(t.text), \"Variasi template\");\n    else if (b.dataset.tact === \"edit\") { editingTemplateId = t.id; render(); }\n    else if (b.dataset.tact === \"del\" && confirm(\"Hapus template \" + t.title + \"?\")) {\n      state.templates = state.templates.filter(x => x.id !== t.id); log(\"Hapus template\", t.title); save(); render();\n    }\n  }));\n  on(\"logQ\", \"input\", e => { $(\"logList\").innerHTML = logListHtml(e.target.value); });\n  on(\"exportLogBtn\", \"click\", () => {\n    const lines = [\"Waktu,Aksi,Detail\", ...state.logs.map(l => [l.time, l.action, l.detail].map(csvEscape).join(\",\"))];\n    download(\"kelola-akun-log.csv\", lines.join(\"\\n\"), \"text/csv;charset=utf-8\");\n    toast(\"Log diekspor ke CSV.\");\n  });\n  on(\"clearLogBtn\", \"click\", () => {\n    if (!confirm(\"Bersihkan semua log?\")) return;\n    state.logs = []; save(); render();\n  });\n  on(\"proxyForm\", \"submit\", e => {\n    e.preventDefault();\n    const d = formData(e.target);\n    if (!/^\\d+$/.test(d.port)) { toast(\"Port harus angka.\"); return; }\n    if (editingProxyId) {\n      Object.assign(proxyById(editingProxyId), d);\n      log(\"Edit proxy\", d.host + \":\" + d.port); editingProxyId = null;\n    } else {\n      state.proxies.push(Object.assign({ id: uid(), lastChecked: \"\", latencyMs: null, exitIp: \"\", authOk: null }, d));\n      log(\"Tambah proxy\", d.host + \":\" + d.port);\n    }\n    save(); toast(\"Proxy disimpan.\"); render();\n  });\n  on(\"cancelProxy\", \"click\", () => { editingProxyId = null; render(); });\n  on(\"proxyBulkPreviewBtn\", \"click\", () => { proxyBulkPreview = parseBulkProxies($(\"proxyBulkText\").value); render(); });\n  on(\"proxyBulkApplyBtn\", \"click\", () => {\n    if (!proxyBulkPreview) return;\n    for (const r of proxyBulkPreview.rows) {\n      state.proxies.push({ id: uid(), label: \"\", type: r.type, host: r.host, port: r.port,\n        username: r.username, password: r.password || \"\", country: \"\", provider: \"\", expiry: \"\", status: \"Belum Dicek\",\n        note: \"\", lastChecked: \"\", latencyMs: null, exitIp: \"\", authOk: null });\n    }\n    log(\"Impor massal proxy\", proxyBulkPreview.rows.length + \" proxy (\" + proxyBulkPreview.passwords + \" password disimpan)\");\n    proxyBulkPreview = null; save(); toast(\"Proxy ditambahkan.\"); render();\n  });\n  on(\"testAllProxiesBtn\", \"click\", async () => {\n    if (!state.proxies.length) { toast(\"Pool proxy kosong.\"); return; }\n    toast(`Menguji ${state.proxies.length} proxy via Runner…`);\n    let okCount = 0;\n    for (const p of state.proxies) {\n      try {\n        const res = await runnerRequest(\"/api/check-proxy\", \"POST\", {\n          host: p.host, port: Number(p.port), type: p.type || \"HTTP\",\n          username: p.username || \"\", password: p.password || \"\",\n        });\n        p.status = res.reachable && res.authOk !== false ? \"Aktif\" : \"Mati\";\n        p.latencyMs = res.latencyMs;\n        p.exitIp = res.exitIp || \"\";\n        p.authOk = res.authOk !== undefined ? res.authOk : null;\n        if (res.country && !p.country) p.country = res.country;\n        p.lastChecked = new Date().toISOString();\n        if (p.status === \"Aktif\") okCount++;\n      } catch (err) {\n        p.status = \"Mati\";\n        p.latencyMs = null;\n        p.exitIp = \"\";\n        p.authOk = null;\n        p.lastChecked = new Date().toISOString();\n      }\n    }\n    log(\"Uji massal proxy\", `${okCount}/${state.proxies.length} aktif`);\n    save(); toast(`Selesai: ${okCount}/${state.proxies.length} proxy aktif.`); render();\n  });\n  on(\"autoAssignProxyBtn\", \"click\", () => {\n    const pool = state.proxies.filter(px => px.status !== \"Mati\");\n    if (!pool.length) { toast(\"Tidak ada proxy tersedia (non-Mati).\"); return; }\n    const targets = state.profiles.filter(p => !p.proxyId);\n    if (!targets.length) { toast(\"Semua profil sudah memiliki proxy.\"); return; }\n    targets.forEach((p, i) => { p.proxyId = pool[i % pool.length].id; addProfileHistory(p, \"Proxy otomatis ditugaskan\"); });\n    log(\"Bagi proxy merata\", `${targets.length} profil ditugaskan`);\n    save(); toast(`${targets.length} profil mendapat proxy.`); render();\n  });\n  document.querySelectorAll(\"[data-pact]\").forEach(b => b.addEventListener(\"click\", async () => {\n    const p = proxyById(b.dataset.id); if (!p) return;\n    if (b.dataset.pact === \"copy\") copyText(p.host + \":\" + p.port, \"Proxy\");\n    else if (b.dataset.pact === \"copyFull\") copyText(proxyFullString(p), \"Proxy + Auth\");\n    else if (b.dataset.pact === \"copyPw\") copyText(p.password, \"Password Proxy\");\n    else if (b.dataset.pact === \"testRunner\") {\n      try {\n        const res = await runnerRequest(\"/api/check-proxy\", \"POST\", {\n          host: p.host, port: Number(p.port), type: p.type || \"HTTP\",\n          username: p.username || \"\", password: p.password || \"\",\n        });\n        p.status = res.reachable && res.authOk !== false ? \"Aktif\" : \"Mati\";\n        p.latencyMs = res.reachable ? res.latencyMs : null;\n        p.exitIp = res.exitIp || \"\";\n        p.authOk = res.authOk !== undefined ? res.authOk : null;\n        if (res.country && !p.country) p.country = res.country;\n        p.lastChecked = new Date().toISOString();\n        log(\"Uji proxy via Runner\", `${p.host}:${p.port} → ${p.status} (${res.latencyMs}ms${res.exitIp ? \", IP \" + res.exitIp : \"\"})`);\n        save();\n        toast(p.status === \"Aktif\"\n          ? `Proxy aktif (${res.latencyMs}ms${res.exitIp ? \" · IP \" + res.exitIp : \"\"}).`\n          : (res.note || `Proxy gagal (${res.error || \"Auth ditolak\"}).`));\n        render();\n      } catch (err) {\n        toast(\"Gagal menguji proxy: \" + err.message);\n      }\n    }\n    else if (b.dataset.pact === \"checkOk\" || b.dataset.pact === \"checkBad\") {\n      p.status = b.dataset.pact === \"checkOk\" ? \"Aktif\" : \"Mati\";\n      p.lastChecked = new Date().toISOString();\n      log(\"Tandai proxy dicek\", p.host + \":\" + p.port + \" \" + p.status); save(); render();\n    }\n    else if (b.dataset.pact === \"edit\") { editingProxyId = p.id; render(); window.scrollTo(0, 0); }\n    else if (b.dataset.pact === \"del\" && confirm(\"Hapus proxy \" + p.host + \":\" + p.port + \"?\")) {\n      state.profiles.forEach(x => { if (x.proxyId === p.id) x.proxyId = \"\"; });\n      state.proxies = state.proxies.filter(x => x.id !== p.id);\n      log(\"Hapus proxy\", p.host + \":\" + p.port); save(); render();\n    }\n  }));\n  on(\"saveSettingsBtn\", \"click\", () => {\n    state.settings.theme = $(\"setTheme\").value;\n    state.settings.defaultBrowser = $(\"setBrowser\").value;\n    state.settings.defaultGroup = $(\"setGroup\").value.trim();\n    state.settings.launcherOs = $(\"setLauncherOs\").value;\n    state.settings.chromeProfilesDir = $(\"setChromeDir\").value.trim() || \"C:\\\\ChromeProfiles\";\n    state.settings.chromeWindowSize = $(\"setChromeWin\").value.trim();\n    state.settings.autoTileGrid = $(\"setTileGrid\").value || \"off\";\n    state.settings.chromeLang = $(\"setChromeLang\").value.trim();\n    state.settings.passwordMaxAgeDays = Math.max(0, Number($(\"setPwMaxAge\").value) || 0);\n    state.settings.vaultAutoLockMin = Number($(\"setAutoLock\").value) || 0;\n    state.settings.autoLoginUseCookie = !!$(\"setAutoLoginCookie\").checked;\n    log(\"Simpan pengaturan\", \"tema \" + state.settings.theme); save(); toast(\"Pengaturan disimpan.\"); render();\n  });\n  on(\"exportSecretsCheck\", \"change\", e => { includeSecretsExport = e.target.checked; });\n  on(\"exportJsonBtn\", \"click\", () => {\n    state.settings.lastBackupAt = new Date().toISOString();\n    download(\"kelola-akun-backup.json\", JSON.stringify(buildJsonBackup(), null, 2), \"application/json\");\n    log(\"Backup JSON\", includeSecretsExport ? \"dengan rahasia\" : \"tanpa rahasia\"); save(); render();\n  });\n  on(\"exportCsvBtn\", \"click\", exportCsv);\n  on(\"importJsonFile\", \"change\", e => readFile(e.target, text => {\n    try {\n      const s = JSON.parse(text);\n      if (!Array.isArray(s.profiles)) throw new Error(\"format\");\n      if (!confirm(\"Pulihkan backup? Data lokal saat ini akan diganti.\")) return;\n      state = normalizeState({\n        profiles: s.profiles || [],\n        proxies: s.proxies || [],\n        queue: s.queue || [],\n        templates: s.templates || [],\n        logs: s.logs || [],\n        settings: Object.assign({}, state.settings, s.settings || {}),\n      });\n      log(\"Pulihkan backup JSON\", state.profiles.length + \" profil\");\n      save(); toast(\"Backup dipulihkan.\"); render();\n    } catch (err) { toast(\"File JSON tidak valid.\"); }\n  }));\n  on(\"importCsvFile\", \"change\", e => readFile(e.target, text => {\n    const rows = parseCsv(text);\n    if (rows.length < 2) { toast(\"CSV kosong.\"); return; }\n    let added = 0;\n    for (const r of rows.slice(1)) {\n      if (!r[0]) continue;\n      const platform = PLATFORMS.includes(r[1]) ? r[1] : \"Facebook\";\n      state.profiles.push(newProfile({\n        name: r[0], platform, uid: r[2] || \"\", email: r[3] || \"\",\n        group: r[4] || \"\", category: r[5] || \"\", browser: BROWSERS.includes(r[6]) ? r[6] : \"HP\",\n        sessionStatus: SESSION_STATUSES.includes(r[7]) ? r[7] : \"Belum Login\",\n        url: normalizeUrl(r[8] || \"\"), twofaReminder: r[9] || \"Belum dicatat\", note: r[11] || \"\",\n        password: r[12] || \"\", twofaSecret: r[13] || \"\", sessionCookie: r[14] || \"\", accessToken: r[15] || \"\",\n      }));\n      added++;\n    }\n    log(\"Impor CSV\", added + \" profil\"); save(); toast(added + \" profil diimpor.\"); render();\n  }));\n  on(\"clearAllBtn\", \"click\", () => {\n    if (!confirm(\"Hapus SEMUA data lokal Kelola Akun di browser ini?\")) return;\n    vaultMeta = { enabled: false, locked: false, salt: \"\", iv: \"\", cipherText: \"\" };\n    vaultKey = null;\n    state = emptyState(state.settings);\n    selected.clear(); save(); toast(\"Semua data dihapus.\"); render();\n  });\n  bindModal();\n}\n\nfunction bindModal() {\n  const backdrop = document.getElementById(\"modalBackdrop\");\n  const closeBtn = document.getElementById(\"closeModalBtn\");\n  const editBtn = document.getElementById(\"modalEditBtn\");\n  const autoLoginBtn = document.getElementById(\"modalAutoLoginBtn\");\n  const pullCookiesBtn = document.getElementById(\"modalPullCookiesBtn\");\n  const launchRunnerBtn = document.getElementById(\"modalLaunchRunnerBtn\");\n  const openBtn = document.getElementById(\"modalOpenBtn\");\n  const p = modalProfileId ? profileById(modalProfileId) : null;\n  if (!backdrop || !p) return;\n  const closeModal = () => { modalProfileId = null; modalRevealed.clear(); renderModal(); };\n  backdrop.addEventListener(\"click\", e => { if (e.target === backdrop) closeModal(); });\n  if (closeBtn) closeBtn.addEventListener(\"click\", closeModal);\n  if (editBtn) editBtn.addEventListener(\"click\", () => {\n    cloneDraft = null;\n    editingProfileId = p.id;\n    closeModal();\n    view = \"akun\";\n    render();\n    window.scrollTo(0, 0);\n  });\n  if (autoLoginBtn) autoLoginBtn.addEventListener(\"click\", async () => { await autoLoginProfileInRunner(p); });\n  if (pullCookiesBtn) pullCookiesBtn.addEventListener(\"click\", async () => { await pullCookiesInRunner(p); });\n  if (launchRunnerBtn) launchRunnerBtn.addEventListener(\"click\", async () => { await launchProfileInRunner(p); });\n  if (openBtn) openBtn.addEventListener(\"click\", () => { openProfile(p); });\n  document.querySelectorAll(\"[data-mact]\").forEach(b => b.addEventListener(\"click\", async () => {\n    const act = b.dataset.mact;\n    const key = b.dataset.key;\n    const px = proxyById(p.proxyId);\n    if (act === \"toggle\") {\n      if (modalRevealed.has(key)) modalRevealed.delete(key);\n      else modalRevealed.add(key);\n      renderModal();\n      bindModal();\n    } else if (act === \"copy\") {\n      const labels = { password: \"Password\", twofaSecret: \"Secret 2FA\", sessionCookie: \"Cookie Sesi\", accessToken: \"Token Akses\" };\n      copyText(p[key] || \"\", labels[key] || \"Rahasia\");\n    } else if (act === \"copyTotp\") {\n      const res = await generateTotp(p.twofaSecret);\n      if (res) copyText(res.code, \"Kode 2FA (\" + res.remaining + \"d)\");\n      else toast(\"Secret 2FA tidak valid.\");\n    } else if (act === \"copyProxyHost\" && px) {\n      copyText(px.host + \":\" + px.port, \"Host:Port Proxy\");\n    } else if (act === \"copyProxyFull\" && px) {\n      copyText(proxyFullString(px), \"Proxy + Auth\");\n    }\n  }));\n}\n\nfunction readFile(input, fn) {\n  const f = input.files && input.files[0];\n  if (!f) return;\n  const r = new FileReader();\n  r.onload = () => fn(String(r.result || \"\"));\n  r.readAsText(f, \"UTF-8\");\n}\nfunction restoreFocus(id) {\n  const el = document.getElementById(id);\n  if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); }\n}\ndocument.getElementById(\"nav\").addEventListener(\"click\", e => {\n  if (vaultMeta.locked) { toast(\"Buka brankas terlebih dahulu.\"); return; }\n  const b = e.target.closest(\"button[data-view]\");\n  if (!b) return;\n  view = b.dataset.view;\n  document.getElementById(\"sidebar\").classList.remove(\"open\");\n  render();\n});\ndocument.getElementById(\"hamburger\").addEventListener(\"click\", () =>\n  document.getElementById(\"sidebar\").classList.toggle(\"open\"));\n[\"click\", \"keydown\"].forEach(ev => document.addEventListener(ev, () => { lastActivityAt = Date.now(); }));\ndocument.addEventListener(\"keydown\", e => {\n  if (e.key === \"Escape\" && modalProfileId) {\n    modalProfileId = null; modalRevealed.clear(); renderModal(); return;\n  }\n  if (vaultMeta.locked) return;\n  if (e.target.matches(\"input,textarea,select\")) return;\n  if (e.key === \"/\") { e.preventDefault(); view = \"akun\"; render(); restoreFocus(\"fQ\"); }\n  if (e.key === \"n\") { view = \"akun\"; editingProfileId = null; render(); window.scrollTo(0, 0); }\n});\nlet runnerPollTick = 0;\nsetInterval(() => {\n  refreshTotpWidgets();\n  const mins = Number(state.settings.vaultAutoLockMin || 0);\n  if (mins > 0 && vaultMeta.enabled && !vaultMeta.locked && (Date.now() - lastActivityAt) >= mins * 60000) {\n    lockVaultNow();\n  }\n  runnerPollTick++;\n  if (runnerPollTick % 5 === 0 && !vaultMeta.locked && runnerState.connected && runnerState.activeIds.size > 0) {\n    syncRunnerStatus(false, true, true);\n  }\n}, 1000);\nrender();\n"};
const STATIC_ROUTES = {
  "/": { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/app.js": { file: "app.js", type: "application/javascript; charset=utf-8" },
};

function loadOrCreateKey() {
  if (process.env.RUNNER_KEY && process.env.RUNNER_KEY.trim().length >= 8) {
    return process.env.RUNNER_KEY.trim();
  }
  try {
    if (fs.existsSync(KEY_FILE)) {
      const existing = fs.readFileSync(KEY_FILE, "utf8").trim();
      if (existing.length >= 16) return existing;
    }
  } catch (e) { /* buat baru */ }
  const generated = crypto.randomBytes(18).toString("hex");
  try { fs.writeFileSync(KEY_FILE, generated + "\n", { mode: 0o600 }); } catch (e) { /* abaikan */ }
  return generated;
}

const RUNNER_KEY = loadOrCreateKey();
const activeProcesses = new Map(); // profileId -> { pid, profileDir, startedAt, child, debugPort }

function findChromeBinary() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const plat = process.platform;
  const candidates = [];
  if (plat === "win32") {
    const pf = process.env.PROGRAMFILES || "C:\\Program Files";
    const pf86 = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    candidates.push(
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(local, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe")
    );
  } else if (plat === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Chromium.app/Contents/MacOS/Chromium"
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/snap/bin/chromium",
      "/usr/bin/microsoft-edge"
    );
  }
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch (e) { /* lanjut */ }
  }
  return null;
}

function safeSlug(val, fallback) {
  const s = String(val || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return s || String(fallback || "profil").replace(/[^a-zA-Z0-9_-]/g, "") || "profil";
}

function resolveBaseDir(baseDirInput) {
  const rawBase = typeof baseDirInput === "string" ? baseDirInput.trim() : "";
  const isWinDrive = /^[a-zA-Z]:[\\/]/.test(rawBase);
  return rawBase && !(process.platform !== "win32" && isWinDrive)
    ? path.resolve(rawBase)
    : DEFAULT_BASE_DIR;
}

function resolveProfileDir(baseDirInput, slug, createIfMissing) {
  const base = resolveBaseDir(baseDirInput);
  const cleanSlug = safeSlug(slug, "profil");
  const target = path.resolve(base, cleanSlug);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw new Error("Path profil tidak valid.");
  }
  if (createIfMissing !== false) fs.mkdirSync(target, { recursive: true });
  return target;
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== "number") return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === "EPERM";
  }
}

function scanDiskProfiles(baseDirInput, includeSizes) {
  const base = resolveBaseDir(baseDirInput);
  const result = {};
  if (!fs.existsSync(base)) return result;
  try {
    for (const ent of fs.readdirSync(base, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const pDir = path.join(base, ent.name);
      const hasCookies = fs.existsSync(path.join(pDir, "Default", "Cookies")) ||
                         fs.existsSync(path.join(pDir, "Default", "Network", "Cookies"));
      const item = { exists: true, hasSession: hasCookies, path: pDir };
      if (includeSizes) {
        const bytes = dirSizeBytes(pDir);
        item.sizeBytes = bytes;
        item.sizeMb = Number((bytes / 1048576).toFixed(1));
      }
      result[ent.name] = item;
    }
  } catch (e) { /* abaikan */ }
  return result;
}

function dirSizeBytes(dir) {
  let total = 0;
  if (!fs.existsSync(dir)) return 0;
  try {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) total += dirSizeBytes(full);
      else { try { total += fs.statSync(full).size; } catch (e) {} }
    }
  } catch (e) {}
  return total;
}

function sanitizeUrl(u) {
  const s = String(u || "").trim();
  if (!/^https?:\/\/[^\s]+$/i.test(s)) throw new Error("URL harus diawali http:// atau https://");
  return s;
}

function buildProxyArg(proxy) {
  if (!proxy || !proxy.host || !proxy.port) return null;
  const host = String(proxy.host).trim();
  const port = Number(proxy.port);
  if (!/^[a-zA-Z0-9.-]+$/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Host atau port proxy tidak valid.");
  }
  const t = String(proxy.type || "HTTP").toUpperCase();
  const scheme = t === "SOCKS5" ? "socks5" : t === "HTTPS" ? "https" : "http";
  return `--proxy-server=${scheme}://${host}:${port}`;
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Runner-Key");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
}

function sendJson(req, res, status, data) {
  setCorsHeaders(req, res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes) {
  const limit = maxBytes || (1024 * 1024);
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => {
      raw += chunk;
      if (raw.length > limit) {
        req.destroy();
        reject(new Error("Payload terlalu besar."));
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (e) { reject(new Error("JSON tidak valid.")); }
    });
    req.on("error", reject);
  });
}

function checkTcpProxy(host, port, timeoutMs) {
  return new Promise(resolve => {
    const start = Date.now();
    const sock = net.createConnection({ host, port });
    let done = false;
    const finish = (ok, err) => {
      if (done) return;
      done = true;
      sock.destroy();
      resolve({ reachable: ok, latencyMs: Date.now() - start, error: err || "" });
    };
    sock.setTimeout(timeoutMs || 5000);
    sock.on("connect", () => finish(true, ""));
    sock.on("timeout", () => finish(false, "Timeout"));
    sock.on("error", err => finish(false, err.message));
  });
}

function checkHttpProxyExit(opts) {
  return new Promise(resolve => {
    const host = opts.host;
    const port = opts.port;
    const headers = {
      Host: "ip-api.com",
      Accept: "application/json",
      Connection: "close",
    };
    if (opts.username || opts.password) {
      const token = Buffer.from(`${opts.username || ""}:${opts.password || ""}`, "utf8").toString("base64");
      headers["Proxy-Authorization"] = `Basic ${token}`;
    }
    let settled = false;
    const done = payload => {
      if (settled) return;
      settled = true;
      resolve(payload);
    };
    const req = http.request({
      host,
      port,
      method: "GET",
      path: "http://ip-api.com/json/?fields=status,countryCode,query",
      headers,
      timeout: opts.timeoutMs || 4500,
    }, res => {
      let raw = "";
      res.on("data", c => {
        raw += c;
        if (raw.length > 65536) res.destroy();
      });
      res.on("end", () => {
        if (res.statusCode === 407) {
          done({ exitIp: "", country: "", authOk: false, note: "Auth proxy ditolak (407 Proxy Authentication Required)." });
          return;
        }
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            const j = JSON.parse(raw);
            if (j && j.status === "success") {
              done({ exitIp: String(j.query || ""), country: String(j.countryCode || ""), authOk: true, note: "" });
              return;
            }
          } catch (e) {}
        }
        done({ exitIp: "", country: "", authOk: res.statusCode < 400, note: `HTTP status ${res.statusCode || 0}` });
      });
    });
    req.on("timeout", () => {
      req.destroy();
      done({ exitIp: "", country: "", authOk: null, note: "Timeout saat cek IP keluar." });
    });
    req.on("error", err => {
      done({ exitIp: "", country: "", authOk: null, note: err.message || "Gagal cek HTTP proxy." });
    });
    req.end();
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function decodeBase32(secret) {
  let s = String(secret || "").trim();
  if (!s) return null;
  if (/^otpauth:\/\//i.test(s)) {
    try { s = new URL(s).searchParams.get("secret") || ""; } catch (e) {}
  }
  const clean = s.replace(/[\s-]+/g, "").replace(/=+$/, "").toUpperCase();
  if (!clean) return null;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = alphabet.indexOf(clean[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return out.length ? Buffer.from(out) : null;
}

function generateTotpCode(secret) {
  const keyBytes = decodeBase32(secret);
  if (!keyBytes) return null;
  const counter = Math.floor(Math.floor(Date.now() / 1000) / 30);
  const msg = Buffer.alloc(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const sig = crypto.createHmac("sha1", keyBytes).update(msg).digest();
  const offset = sig[sig.length - 1] & 0x0f;
  const bin = ((sig[offset] & 0x7f) << 24) |
              ((sig[offset + 1] & 0xff) << 16) |
              ((sig[offset + 2] & 0xff) << 8) |
              (sig[offset + 3] & 0xff);
  return String(bin % 1000000).padStart(6, "0");
}

function defaultCookieDomain(targetUrl, platform) {
  const plat = String(platform || "").toLowerCase();
  if (plat === "facebook") return ".facebook.com";
  if (plat === "tiktok") return ".tiktok.com";
  if (plat === "gmail") return ".google.com";
  try {
    const h = new URL(targetUrl).hostname.replace(/^www\./, "");
    return h ? "." + h : ".facebook.com";
  } catch (e) {
    return ".facebook.com";
  }
}

function parseCookiesForUrl(rawCookie, targetUrl, platform) {
  const raw = String(rawCookie || "").trim();
  if (!raw) return [];
  const defDomain = defaultCookieDomain(targetUrl, platform);
  const cookies = [];
  let parsedJson = null;
  if (raw.startsWith("[") || raw.startsWith("{")) {
    try { parsedJson = JSON.parse(raw); } catch (e) { parsedJson = null; }
  }
  const list = Array.isArray(parsedJson)
    ? parsedJson
    : (parsedJson && Array.isArray(parsedJson.cookies) ? parsedJson.cookies : null);
  if (list) {
    for (const item of list) {
      if (!item || !item.name || item.value == null) continue;
      const c = {
        name: String(item.name),
        value: String(item.value),
        domain: String(item.domain || defDomain),
        path: String(item.path || "/"),
        secure: item.secure !== undefined ? !!item.secure : true,
        httpOnly: !!item.httpOnly,
      };
      const ss = String(item.sameSite || "").toLowerCase();
      if (ss === "strict") c.sameSite = "Strict";
      else if (ss === "lax") c.sameSite = "Lax";
      else if (ss === "no_restriction" || ss === "none") c.sameSite = "None";
      const exp = Number(item.expirationDate || item.expires);
      if (Number.isFinite(exp) && exp > 0) {
        c.expires = exp > 1e11 ? Math.floor(exp / 1000) : Math.floor(exp);
      }
      cookies.push(c);
    }
    return cookies;
  }
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const name = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!name) continue;
    cookies.push({
      name,
      value,
      domain: defDomain,
      path: "/",
      secure: true,
    });
  }
  return cookies;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, HOST, () => {
      const addr = srv.address();
      const port = addr && typeof addr === "object" ? addr.port : 0;
      srv.close(() => (port ? resolve(port) : reject(new Error("Gagal memilih port debug."))));
    });
  });
}

function httpGetJson(urlStr, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = http.get(urlStr, { timeout: timeoutMs || 2000 }, res => {
      let raw = "";
      res.on("data", chunk => { raw += chunk; });
      res.on("end", () => {
        try { resolve(JSON.parse(raw)); }
        catch (e) { reject(new Error("Respons CDP tidak valid.")); }
      });
    });
    req.on("timeout", () => { req.destroy(); reject(new Error("CDP timeout")); });
    req.on("error", reject);
  });
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const sock = net.createConnection({ host: u.hostname, port: Number(u.port) });
    const wsKey = crypto.randomBytes(16).toString("base64");
    let upgraded = false;
    let buf = Buffer.alloc(0);
    let fragChunks = [];
    let msgId = 0;
    const pending = new Map();

    const failAll = err => {
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(err);
      }
      pending.clear();
    };

    const writeFrame = (opcode, payloadBuf) => {
      const len = payloadBuf.length;
      let header;
      if (len < 126) {
        header = Buffer.alloc(2);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | len;
      } else if (len < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 126;
        header.writeUInt16BE(len, 2);
      } else {
        header = Buffer.alloc(10);
        header[0] = 0x80 | opcode;
        header[1] = 0x80 | 127;
        header.writeBigUInt64BE(BigInt(len), 2);
      }
      const mask = crypto.randomBytes(4);
      const masked = Buffer.alloc(len);
      for (let i = 0; i < len; i++) masked[i] = payloadBuf[i] ^ mask[i & 3];
      sock.write(Buffer.concat([header, mask, masked]));
    };

    const parseFrames = () => {
      while (buf.length >= 2) {
        const b0 = buf[0];
        const b1 = buf[1];
        const fin = (b0 & 0x80) !== 0;
        const opcode = b0 & 0x0f;
        const isMasked = (b1 & 0x80) !== 0;
        let len = b1 & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        const maskOffset = offset;
        if (isMasked) offset += 4;
        if (buf.length < offset + len) return;
        const payload = Buffer.from(buf.subarray(offset, offset + len));
        if (isMasked) {
          const mask = buf.subarray(maskOffset, maskOffset + 4);
          for (let i = 0; i < len; i++) payload[i] ^= mask[i & 3];
        }
        buf = buf.subarray(offset + len);

        if (opcode === 0x8) {
          sock.end();
          failAll(new Error("Koneksi CDP ditutup."));
          return;
        }
        if (opcode === 0x9) {
          writeFrame(0xA, payload);
          continue;
        }
        if (opcode === 0xA) continue;
        if (opcode === 0x1 || opcode === 0x0) {
          fragChunks.push(payload);
          if (fin) {
            const text = Buffer.concat(fragChunks).toString("utf8");
            fragChunks = [];
            try {
              const msg = JSON.parse(text);
              if (msg.id && pending.has(msg.id)) {
                const entry = pending.get(msg.id);
                pending.delete(msg.id);
                clearTimeout(entry.timer);
                if (msg.error) entry.reject(new Error(msg.error.message || "CDP error"));
                else entry.resolve(msg.result);
              }
            } catch (e) {}
          }
        }
      }
    };

    sock.on("connect", () => {
      const pathAndQuery = (u.pathname || "/") + (u.search || "");
      const req = [
        `GET ${pathAndQuery} HTTP/1.1`,
        `Host: ${u.hostname}:${u.port}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Key: ${wsKey}`,
        "Sec-WebSocket-Version: 13",
        "",
        "",
      ].join("\r\n");
      sock.write(req);
    });

    sock.on("data", chunk => {
      buf = Buffer.concat([buf, chunk]);
      if (!upgraded) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) return;
        const head = buf.subarray(0, idx).toString("utf8");
        buf = buf.subarray(idx + 4);
        if (!/^HTTP\/1\.1 101 /i.test(head)) {
          sock.destroy();
          reject(new Error("Handshake WebSocket CDP ditolak browser."));
          return;
        }
        upgraded = true;
        resolve({
          send(method, params, timeoutMs) {
            return new Promise((res2, rej2) => {
              const id = ++msgId;
              const timer = setTimeout(() => {
                pending.delete(id);
                rej2(new Error("Timeout CDP: " + method));
              }, timeoutMs || 10000);
              pending.set(id, { resolve: res2, reject: rej2, timer });
              writeFrame(0x1, Buffer.from(JSON.stringify({ id, method, params: params || {} }), "utf8"));
            });
          },
          close() {
            try { writeFrame(0x8, Buffer.alloc(0)); } catch (e) {}
            try { sock.destroy(); } catch (e) {}
            failAll(new Error("CDP ditutup."));
          },
        });
        if (buf.length) parseFrames();
      } else {
        parseFrames();
      }
    });

    sock.on("error", err => {
      if (!upgraded) reject(err);
      else failAll(err);
    });
    sock.on("close", () => failAll(new Error("Koneksi CDP terputus.")));
  });
}

async function launchChromeForProfile(opts) {
  const chromePath = findChromeBinary();
  if (!chromePath) {
    throw new Error("Binary Chrome/Edge tidak ditemukan. Set CHROME_PATH saat menjalankan runner.");
  }
  const profileDir = resolveProfileDir(opts.baseDir, opts.slug || opts.profileId);
  const targetUrl = sanitizeUrl(opts.url);
  const debugPort = await findFreePort();
  const args = [
    `--user-data-dir=${profileDir}`,
    "--profile-directory=Default",
    "--no-first-run",
    "--no-default-browser-check",
    `--remote-debugging-address=${HOST}`,
    `--remote-debugging-port=${debugPort}`,
  ];
  const proxyArg = buildProxyArg(opts.proxy);
  if (proxyArg) args.push(proxyArg);
  const win = String(opts.windowSize || "").trim();
  if (/^\d{3,4},\d{3,4}$/.test(win)) args.push(`--window-size=${win}`);
  const winPos = String(opts.windowPosition || "").trim();
  if (/^-?\d{1,4},-?\d{1,4}$/.test(winPos)) args.push(`--window-position=${winPos}`);
  const lang = String(opts.lang || "").trim();
  if (/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(lang)) args.push(`--lang=${lang}`);

  const openedUrls = [targetUrl];
  if (Array.isArray(opts.urls)) {
    for (const rawU of opts.urls) {
      const s = String(rawU || "").trim();
      if (!s) continue;
      try {
        const cleanU = sanitizeUrl(s);
        if (!openedUrls.includes(cleanU)) openedUrls.push(cleanU);
      } catch (e) { /* lewati URL tidak valid */ }
    }
  }
  for (const u of openedUrls) args.push(u);

  const child = spawn(chromePath, args, { detached: true, stdio: "ignore" });
  child.unref();
  const entry = { pid: child.pid, profileDir, startedAt: new Date().toISOString(), child, debugPort };
  activeProcesses.set(opts.profileId, entry);
  child.on("exit", () => {
    const cur = activeProcesses.get(opts.profileId);
    if (cur && cur.pid === child.pid) activeProcesses.delete(opts.profileId);
  });
  return entry;
}

async function waitForPageTarget(debugPort, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 12000);
  while (Date.now() < deadline) {
    try {
      const list = await httpGetJson(`http://${HOST}:${debugPort}/json/list`, 1500);
      if (Array.isArray(list)) {
        const page = list.find(t => t && t.type === "page" && t.webSocketDebuggerUrl && !String(t.url || "").startsWith("devtools://"));
        if (page) return page;
      }
    } catch (e) {}
    await sleep(350);
  }
  throw new Error("Chrome debug port tidak merespons. Tutup dulu jendela Chrome lama untuk profil ini lalu coba lagi.");
}

async function cdpEval(cdp, expression) {
  const r = await cdp.send("Runtime.evaluate", { expression, returnByValue: true });
  return r && r.result ? r.result.value : null;
}

async function cdpFocusAndType(cdp, selectorJson, value) {
  const focused = await cdpEval(cdp, `(() => {
    const el = document.querySelector(${selectorJson});
    if (!el) return false;
    el.scrollIntoView({ block: "center", inline: "center" });
    el.focus();
    if (typeof el.select === "function") el.select();
    return true;
  })()`);
  if (!focused) return false;
  await sleep(80);
  await cdp.send("Input.insertText", { text: String(value) });
  await cdpEval(cdp, `(() => {
    const el = document.querySelector(${selectorJson});
    if (!el) return;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  return true;
}

async function cdpClickRectOrEnter(cdp, rect) {
  if (rect && rect.w > 4 && rect.h > 4) {
    const x = Math.round(rect.x + rect.w / 2);
    const y = Math.round(rect.y + rect.h / 2);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    return;
  }
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
}

const INSPECT_PAGE_EXPR = `(() => {
  const vis = el => {
    if (!el) return false;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  };
  const rectOf = el => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const uniqueSel = (el, fallback) => {
    if (!el) return null;
    if (el.id) return "#" + CSS.escape(el.id);
    if (el.getAttribute("name")) {
      const tag = el.tagName.toLowerCase();
      return tag + '[name="' + String(el.getAttribute("name")).replace(/"/g, '\\"') + '"]';
    }
    return fallback;
  };
  const pickVis = sels => {
    for (const s of sels) {
      const nodes = document.querySelectorAll(s);
      for (const n of nodes) {
        if (vis(n) && !n.disabled) return { el: n, sel: uniqueSel(n, s) };
      }
    }
    return null;
  };
  const href = location.href || "";
  const bodyText = (document.body && document.body.innerText ? document.body.innerText : "").slice(0, 2500);
  if (document.readyState === "loading") return { kind: "loading", href };

  const hasCaptcha = !!document.querySelector('iframe[src*="recaptcha"], iframe[src*="arkose"], iframe[src*="captcha"], [id*="captcha" i]');
  if (hasCaptcha || /checkpoint|challenge\\/pk|verify you are human|konfirmasi identitas/i.test(href + " " + bodyText)) {
    const tfaQuick = pickVis(['input[name="approvals_code"]', 'input#approvals_code', 'input[autocomplete="one-time-code"]', 'input[name="totpPin"]']);
    if (!tfaQuick) return { kind: "checkpoint", href };
  }

  const twofa = pickVis([
    'input[name="approvals_code"]',
    'input#approvals_code',
    'input[name="totpPin"]',
    'input#totpPin',
    'input[autocomplete="one-time-code"]',
    'input[id*="totp" i]',
    'input[name*="otp" i]',
    'input[placeholder*="kode" i]',
    'input[placeholder*="code" i]'
  ]);
  const pw = pickVis(['input[type="password"]']);
  const idField = pickVis([
    'input#identifierId',
    'input[name="email"]',
    'input#email',
    'input[name="username"]',
    'input[type="email"]',
    'input[autocomplete="username"]',
    'input[name="identifier"]'
  ]);

  let submitBtn = null;
  const btnSels = [
    '#passwordNext button', '#passwordNext',
    '#identifierNext button', '#identifierNext',
    'button[name="login"]', '[data-testid="royal-login-button"]',
    'button[id="checkpointSubmitButton"]',
    'button[type="submit"]', 'input[type="submit"]'
  ];
  for (const s of btnSels) {
    const n = document.querySelector(s);
    if (vis(n) && !n.disabled) { submitBtn = n; break; }
  }
  if (!submitBtn) {
    for (const b of document.querySelectorAll('button, [role="button"]')) {
      if (!vis(b)) continue;
      const t = (b.innerText || b.getAttribute("aria-label") || "").trim();
      if (/^(log ?in|sign ?in|masuk|next|berikutnya|lanjut|submit|verify|continue|kirim)$/i.test(t)) {
        submitBtn = b; break;
      }
    }
  }

  let tiktokChooser = null;
  if (/tiktok\\.com/i.test(href) && !idField && !pw && !twofa) {
    for (const a of document.querySelectorAll('a, div[role="link"], div[role="button"], p')) {
      if (!vis(a)) continue;
      const t = (a.innerText || "").trim();
      if (/use phone \\/ email \\/ username|telepon \\/ email \\/ nama pengguna/i.test(t)) {
        tiktokChooser = a; break;
      }
    }
  }

  const hasError = /kata sandi.*salah|wrong password|incorrect password|password.*incorrect|kode.*salah|invalid code/i.test(bodyText);

  if (twofa) {
    return { kind: "twofa", href, twofaSel: twofa.sel, twofaVal: twofa.el.value || "", submitRect: rectOf(submitBtn), hasError };
  }
  if (pw) {
    return {
      kind: "password",
      href,
      idSel: idField ? idField.sel : null,
      idVal: idField ? (idField.el.value || "") : "",
      pwSel: pw.sel,
      pwVal: pw.el.value || "",
      submitRect: rectOf(submitBtn),
      hasError
    };
  }
  if (idField) {
    return { kind: "identifier", href, idSel: idField.sel, idVal: idField.el.value || "", submitRect: rectOf(submitBtn), hasError };
  }
  if (tiktokChooser) {
    return { kind: "tiktok_chooser", href, chooserRect: rectOf(tiktokChooser) };
  }

  const isAuthPage = /login|signin|ServiceLogin|accounts\\.google\\.com\\/v3\\/signin/i.test(href);
  return { kind: isAuthPage ? "waiting" : "no_form", href, hasError };
})()`;

function extractAuthSessionInfo(cookies, platform, href) {
  const list = cookies || [];
  const byName = new Map();
  for (const c of list) {
    if (c && c.name) byName.set(c.name, String(c.value || ""));
  }
  const cUser = byName.get("c_user") || "";
  const p = String(platform || "").toLowerCase();
  const h = String(href || "").toLowerCase();
  let authenticated = false;
  if (p === "facebook" || h.includes("facebook.com")) authenticated = !!cUser;
  else if (p === "tiktok" || h.includes("tiktok.com")) authenticated = byName.has("sessionid") || byName.has("sid_tt");
  else if (p === "gmail" || h.includes("google.com")) authenticated = byName.has("SID") || byName.has("SAPISID");
  else authenticated = !!cUser || byName.has("sessionid") || byName.has("sid_tt") || byName.has("SID");

  const detectedCookies = [];
  if (cUser) detectedCookies.push("c_user");
  if (byName.has("xs")) detectedCookies.push("xs");
  if (byName.has("sessionid")) detectedCookies.push("sessionid");
  if (byName.has("sid_tt")) detectedCookies.push("sid_tt");
  if (byName.has("SID")) detectedCookies.push("SID");
  return { authenticated, cUser, detectedCookies };
}

function hasPlatformAuthCookie(cookies, platform, href) {
  return extractAuthSessionInfo(cookies, platform, href).authenticated;
}

async function checkLiveSessionViaCdp(debugPort) {
  if (!debugPort) return { authenticated: false, cUser: "", detectedCookies: [] };
  let cdp = null;
  try {
    const list = await httpGetJson(`http://${HOST}:${debugPort}/json/list`, 700);
    const page = Array.isArray(list)
      ? list.find(t => t && t.type === "page" && t.webSocketDebuggerUrl && !String(t.url || "").startsWith("devtools://"))
      : null;
    if (!page) return { authenticated: false, cUser: "", detectedCookies: [] };
    cdp = await connectCdp(page.webSocketDebuggerUrl);
    const ckRes = await cdp.send("Network.getCookies", {
      urls: ["https://www.facebook.com", "https://www.tiktok.com", "https://accounts.google.com"],
    }, 1000);
    return extractAuthSessionInfo(ckRes && ckRes.cookies, "", page.url || "");
  } catch (e) {
    return { authenticated: false, cUser: "", detectedCookies: [] };
  } finally {
    if (cdp) cdp.close();
  }
}

function platformFallbackLoginUrl(platform, targetUrl) {
  const p = String(platform || "").toLowerCase();
  if (p === "facebook" || /facebook\.com/i.test(targetUrl)) return "https://www.facebook.com/login";
  if (p === "tiktok" || /tiktok\.com/i.test(targetUrl)) return "https://www.tiktok.com/login";
  if (p === "gmail" || /google\.com|gmail\.com/i.test(targetUrl)) return "https://accounts.google.com/";
  return targetUrl;
}

async function runAutoLoginFlow(cdp, opts) {
  const creds = opts.credentials || {};
  const identifier = String(creds.identifier || creds.uid || creds.email || "").trim();
  const password = String(creds.password || "");
  const twofaSecret = String(creds.twofaSecret || "").trim();
  const useCookie = opts.useCookie !== false;

  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");

  let injectedCookies = 0;
  if (useCookie && creds.sessionCookie) {
    const parsed = parseCookiesForUrl(creds.sessionCookie, opts.targetUrl, creds.platform);
    for (const c of parsed) {
      try {
        const res = await cdp.send("Network.setCookie", c);
        if (res && res.success) injectedCookies++;
      } catch (e) {}
    }
    if (injectedCookies > 0) {
      await cdp.send("Page.navigate", { url: opts.targetUrl });
      await sleep(2600);
    }
  }

  let didChooser = false;
  let didFallbackNav = false;
  let didId = false;
  let didPw = false;
  let did2fa = false;
  const steps = [];

  for (let i = 0; i < 16; i++) {
    const info = await cdpEval(cdp, INSPECT_PAGE_EXPR);
    if (!info || info.kind === "loading" || info.kind === "waiting") {
      await sleep(900);
      continue;
    }
    if (info.kind === "checkpoint") {
      return { status: "needs_manual", injectedCookies, steps, message: "Halaman meminta verifikasi / CAPTCHA manual di Chrome." };
    }
    if (info.hasError && (didPw || did2fa)) {
      return {
        status: did2fa ? "wrong_2fa" : "wrong_password",
        injectedCookies,
        steps,
        message: did2fa ? "Kode 2FA ditolak oleh platform." : "Password atau username ditolak oleh platform.",
      };
    }
    if (info.kind === "no_form") {
      const ckRes = await cdp.send("Network.getCookies", { urls: [info.href, opts.targetUrl, "https://www.facebook.com", "https://www.tiktok.com", "https://accounts.google.com"] }).catch(() => ({ cookies: [] }));
      const sess = extractAuthSessionInfo(ckRes && ckRes.cookies, creds.platform, info.href);
      if (sess.authenticated) {
        return {
          status: injectedCookies > 0 && !didPw && !didId ? "cookie_applied" : "logged_in",
          authenticated: true,
          cUser: sess.cUser,
          detectedCookies: sess.detectedCookies,
          injectedCookies,
          steps,
          message: (injectedCookies > 0 && !didPw
            ? `Cookie sesi (${injectedCookies}) diterapkan & akun sudah login`
            : "Akun berhasil masuk / sesi aktif terdeteksi") + (sess.cUser ? ` (c_user: ${sess.cUser}).` : "."),
        };
      }
      if (!didFallbackNav) {
        const loginUrl = platformFallbackLoginUrl(creds.platform, opts.targetUrl);
        if (loginUrl && loginUrl !== info.href) {
          didFallbackNav = true;
          steps.push("Buka halaman login");
          await cdp.send("Page.navigate", { url: loginUrl });
          await sleep(2200);
          continue;
        }
      }
    }
    if (info.kind === "tiktok_chooser" && !didChooser) {
      didChooser = true;
      await cdpClickRectOrEnter(cdp, info.chooserRect);
      steps.push("Pilih form login TikTok");
      await sleep(1000);
      continue;
    }
    if (info.kind === "identifier" && !didId) {
      if (!identifier) {
        return { status: "needs_manual", injectedCookies, steps, message: "UID/Email belum diisi di profil." };
      }
      didId = true;
      await cdpFocusAndType(cdp, JSON.stringify(info.idSel), identifier);
      await sleep(250);
      await cdpClickRectOrEnter(cdp, info.submitRect);
      steps.push("Isi UID/Email");
      await sleep(1800);
      continue;
    }
    if (info.kind === "password" && !didPw) {
      if (!password) {
        return { status: "needs_manual", injectedCookies, steps, message: "Password belum tersimpan di brankas profil." };
      }
      if (info.idSel && identifier && (!info.idVal || info.idVal !== identifier)) {
        await cdpFocusAndType(cdp, JSON.stringify(info.idSel), identifier);
        steps.push("Isi UID/Email");
        await sleep(200);
      }
      didPw = true;
      await cdpFocusAndType(cdp, JSON.stringify(info.pwSel), password);
      await sleep(300);
      await cdpClickRectOrEnter(cdp, info.submitRect);
      steps.push("Isi Password & Kirim");
      await sleep(2500);
      continue;
    }
    if (info.kind === "twofa" && !did2fa) {
      if (!twofaSecret) {
        return { status: "needs_2fa", injectedCookies, steps, message: "Halaman meminta kode 2FA, tetapi secret 2FA belum disimpan di profil." };
      }
      const totp = generateTotpCode(twofaSecret);
      if (!totp) {
        return { status: "wrong_2fa", injectedCookies, steps, message: "Secret 2FA Base32 tidak valid." };
      }
      did2fa = true;
      await cdpFocusAndType(cdp, JSON.stringify(info.twofaSel), totp);
      await sleep(250);
      await cdpClickRectOrEnter(cdp, info.submitRect);
      steps.push("Isi 2FA TOTP");
      await sleep(2500);
      continue;
    }
    await sleep(1000);
  }

  const finalCk = await cdp.send("Network.getCookies", {
    urls: [opts.targetUrl, "https://www.facebook.com", "https://www.tiktok.com", "https://accounts.google.com"],
  }).catch(() => ({ cookies: [] }));
  const finalSess = extractAuthSessionInfo(finalCk && finalCk.cookies, creds.platform, opts.targetUrl);
  if (finalSess.authenticated) {
    return {
      status: "logged_in",
      authenticated: true,
      cUser: finalSess.cUser,
      detectedCookies: finalSess.detectedCookies,
      injectedCookies,
      steps,
      message: "Sesi login terdeteksi aktif" + (finalSess.cUser ? ` (c_user: ${finalSess.cUser}).` : "."),
    };
  }

  return {
    status: (didPw || did2fa || injectedCookies > 0) ? "submitted_login" : "needs_manual",
    authenticated: false,
    cUser: "",
    injectedCookies,
    steps,
    message: steps.length
      ? `Langkah dijalankan (${steps.join(" → ")}). Cek jendela Chrome jika masih ada verifikasi lanjutan.`
      : (injectedCookies > 0
        ? `Cookie (${injectedCookies}) sudah disuntik. Cek jendela Chrome.`
        : "Tidak menemukan form login otomatis di halaman ini; selesaikan manual di Chrome."),
  };
}

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

function resolveAvatarFile(opts) {
  const b64Input = String(opts.photoBase64 || "").trim();
  if (b64Input) {
    let ext = ".png";
    let pureB64 = b64Input;
    const m = b64Input.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/s);
    if (m) {
      const sub = m[1].toLowerCase();
      if (sub === "jpeg" || sub === "jpg") ext = ".jpg";
      else if (sub === "webp") ext = ".webp";
      else if (sub === "gif") ext = ".gif";
      else if (sub === "png") ext = ".png";
      pureB64 = m[2];
    }
    const buf = Buffer.from(pureB64, "base64");
    if (!buf.length) throw new Error("File gambar kosong atau base64 tidak valid.");
    if (buf.length > 8 * 1024 * 1024) throw new Error("Ukuran gambar maksimal 8 MB.");
    const tempPath = path.join(os.tmpdir(), "ka-avatar-" + crypto.randomBytes(6).toString("hex") + ext);
    fs.writeFileSync(tempPath, buf);
    const rawName = String(opts.photoName || ("avatar" + ext)).replace(/[^a-zA-Z0-9._-]/g, "");
    return { filePath: tempPath, temp: true, fileName: rawName || ("avatar" + ext) };
  }

  let rawPath = String(opts.photoPath || "").trim();
  if (!rawPath) throw new Error("Isi Folder/File Foto Profil atau pilih gambar dari PC terlebih dahulu.");
  if (rawPath.startsWith("~/") || rawPath.startsWith("~\\")) {
    rawPath = path.join(os.homedir(), rawPath.slice(2));
  }
  const resolved = path.resolve(rawPath);
  if (!fs.existsSync(resolved)) {
    throw new Error("File atau folder foto tidak ditemukan: " + resolved);
  }
  const st = fs.statSync(resolved);
  if (st.isFile()) {
    const ext = path.extname(resolved).toLowerCase();
    if (!IMAGE_EXTS.has(ext)) {
      throw new Error("Format file harus gambar (.jpg, .jpeg, .png, .webp, .gif).");
    }
    return { filePath: resolved, temp: false, fileName: path.basename(resolved) };
  }
  if (st.isDirectory()) {
    const imgs = fs.readdirSync(resolved, { withFileTypes: true })
      .filter(e => e.isFile() && !e.name.startsWith(".") && IMAGE_EXTS.has(path.extname(e.name).toLowerCase()))
      .map(e => e.name)
      .sort();
    if (!imgs.length) {
      throw new Error("Tidak ada file gambar (.jpg/.png/.webp) di folder: " + resolved);
    }
    const chosen = opts.randomFromFolder !== false
      ? imgs[Math.floor(Math.random() * imgs.length)]
      : imgs[0];
    return { filePath: path.join(resolved, chosen), temp: false, fileName: chosen };
  }
  throw new Error("Path foto tidak valid.");
}

const INSPECT_AVATAR_EXPR = `(() => {
  const vis = el => {
    if (!el) return false;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  };
  const rectOf = el => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const href = location.href || "";
  if (document.readyState === "loading") return { kind: "loading", href };
  if (/login|signin|ServiceLogin|accounts\\.google\\.com\\/v3\\/signin/i.test(href)) {
    return { kind: "needs_login", href };
  }

  // 1. Cari input file gambar (utamakan yang di dalam dialog/modal)
  document.querySelectorAll('input[data-ka-avatar-input]').forEach(n => n.removeAttribute('data-ka-avatar-input'));
  const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
  const preferred = fileInputs.find(el => {
    const acc = (el.getAttribute("accept") || "").toLowerCase();
    return (!acc || acc.includes("image") || acc.includes("*")) && el.closest('[role="dialog"], [class*="modal" i], [class*="Modal" i]');
  }) || fileInputs.find(el => {
    const acc = (el.getAttribute("accept") || "").toLowerCase();
    return !acc || acc.includes("image");
  });
  if (preferred) {
    preferred.setAttribute("data-ka-avatar-input", "1");
    return { kind: "file_input", href, sel: 'input[data-ka-avatar-input="1"]' };
  }

  // 2. Cari tombol untuk membuka menu/dialog unggah foto profil
  const selectors = [
    '[role="dialog"] [aria-label*="Upload Photo" i]',
    '[role="dialog"] [aria-label*="Unggah Foto" i]',
    '[aria-label*="Update profile picture" i]',
    '[aria-label*="Perbarui foto profil" i]',
    '[aria-label*="Pilih foto profil" i]',
    '[aria-label*="Edit profile picture" i]',
    '[aria-label*="Add profile picture" i]',
    '[aria-label*="Tambahkan foto profil" i]',
    '[data-e2e="edit-profile-entrance"]',
    '[data-testid*="profile-photo" i]'
  ];
  for (const s of selectors) {
    for (const el of document.querySelectorAll(s)) {
      if (vis(el)) {
        const lbl = (el.getAttribute("aria-label") || el.innerText || s).trim().slice(0, 60);
        return { kind: "click_btn", href, label: lbl, rect: rectOf(el) };
      }
    }
  }

  const textMatches = [
    /^upload photo$/i, /^unggah foto$/i, /^upload picture$/i,
    /^unggah dari komputer$/i, /^upload from computer$/i,
    /^edit profile$/i, /^edit profil$/i,
    /^change profile picture$/i, /^ubah foto profil$/i,
    /^add profile picture$/i, /^tambahkan foto profil$/i
  ];
  const scope = document.querySelector('[role="dialog"]') || document;
  for (const el of scope.querySelectorAll('button, [role="button"], a')) {
    if (!vis(el)) continue;
    const t = (el.innerText || el.getAttribute("aria-label") || "").trim();
    if (textMatches.some(rx => rx.test(t))) {
      return { kind: "click_btn", href, label: t.slice(0, 60), rect: rectOf(el) };
    }
  }

  return { kind: "waiting", href };
})()`;

const FIND_AVATAR_SAVE_EXPR = `(() => {
  const vis = el => {
    if (!el) return false;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  };
  const rectOf = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  const directSels = [
    '[data-e2e="edit-profile-save-btn"]',
    '[role="dialog"] [aria-label="Save"]',
    '[role="dialog"] [aria-label="Simpan"]',
    '[role="dialog"] [aria-label="Apply"]'
  ];
  for (const s of directSels) {
    const el = document.querySelector(s);
    if (vis(el) && el.getAttribute("aria-disabled") !== "true" && !el.disabled) {
      return rectOf(el);
    }
  }
  const scope = document.querySelector('[role="dialog"]') || document;
  for (const el of scope.querySelectorAll('button, [role="button"]')) {
    if (!vis(el) || el.disabled || el.getAttribute("aria-disabled") === "true") continue;
    const t = (el.innerText || el.getAttribute("aria-label") || "").trim();
    if (/^(save|simpan|save as profile picture|simpan foto profil|apply|terapkan|done|selesai)$/i.test(t)) {
      return rectOf(el);
    }
  }
  return null;
})()`;

function avatarTargetUrl(platform, targetUrl) {
  const p = String(platform || "").toLowerCase();
  if (p === "gmail" || /google\.com|gmail\.com/i.test(targetUrl)) {
    return "https://myaccount.google.com/personal-info";
  }
  if (p === "tiktok") {
    return /tiktok\.com\/@/i.test(targetUrl) ? targetUrl : "https://www.tiktok.com/profile";
  }
  if (p === "facebook") {
    return /facebook\.com\/(?!login|recover|checkpoint)[^/?#]+/i.test(targetUrl)
      ? targetUrl
      : "https://www.facebook.com/me";
  }
  return targetUrl;
}

async function runAvatarUploadFlow(cdp, opts) {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("DOM.enable");
  await cdp.send("Network.enable");

  const ckRes = await cdp.send("Network.getCookies", {
    urls: ["https://www.facebook.com", "https://www.tiktok.com", "https://accounts.google.com", opts.targetUrl],
  }).catch(() => ({ cookies: [] }));
  const curHref = await cdpEval(cdp, "location.href || ''").catch(() => "");
  const destUrl = avatarTargetUrl(opts.platform, opts.targetUrl);

  if (!hasPlatformAuthCookie(ckRes && ckRes.cookies, opts.platform, destUrl) && /login|signin|ServiceLogin/i.test(String(curHref))) {
    return { status: "needs_login", message: "Akun belum login. Jalankan Auto-Login terlebih dahulu sebelum memasang foto profil." };
  }

  if (destUrl && (!curHref || !curHref.startsWith(destUrl))) {
    await cdp.send("Page.navigate", { url: destUrl });
    await sleep(2800);
  }

  const clickedLabels = new Set();
  for (let i = 0; i < 10; i++) {
    const info = await cdpEval(cdp, INSPECT_AVATAR_EXPR);
    if (!info || info.kind === "loading" || info.kind === "waiting") {
      await sleep(1100);
      continue;
    }
    if (info.kind === "needs_login") {
      return { status: "needs_login", message: "Akun belum login. Jalankan Auto-Login terlebih dahulu." };
    }
    if (info.kind === "click_btn") {
      const key = info.label || String(i);
      if (!clickedLabels.has(key)) {
        clickedLabels.add(key);
        await cdpClickRectOrEnter(cdp, info.rect);
        await sleep(1600);
        continue;
      }
      await sleep(1000);
      continue;
    }
    if (info.kind === "file_input") {
      const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
      const nodeRes = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: info.sel });
      if (!nodeRes || !nodeRes.nodeId) {
        await sleep(800);
        continue;
      }
      await cdp.send("DOM.setFileInputFiles", {
        nodeId: nodeRes.nodeId,
        files: [opts.filePath],
      });
      await cdpEval(cdp, `(() => {
        const el = document.querySelector('input[data-ka-avatar-input="1"]');
        if (!el) return;
        el.removeAttribute('data-ka-avatar-input');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()`).catch(() => {});

      await sleep(2400);
      let saveClicked = false;
      for (let s = 0; s < 4; s++) {
        const saveRect = await cdpEval(cdp, FIND_AVATAR_SAVE_EXPR).catch(() => null);
        if (saveRect && saveRect.w > 4) {
          await cdpClickRectOrEnter(cdp, saveRect);
          saveClicked = true;
          await sleep(2400);
          break;
        }
        await sleep(1100);
      }
      return {
        status: "uploaded",
        fileName: opts.fileName,
        saved: saveClicked,
        message: saveClicked
          ? `Foto profil (${opts.fileName}) diunggah & disimpan.`
          : `Foto profil (${opts.fileName}) dimasukkan ke formulir unggah; cek tombol Simpan di Chrome jika perlu penyesuaian crop.`,
      };
    }
  }

  return {
    status: "opened_profile",
    fileName: opts.fileName,
    message: `Halaman profil dibuka di Chrome (${opts.fileName} siap); klik ikon kamera/foto profil jika tombol unggah berada di dialog tertutup.`,
  };
}

async function clickFirstMatchingControl(cdp, patterns) {
  const rect = await cdpEval(cdp, `(() => {
    const pats = ${JSON.stringify(patterns)};
    const vis = el => {
      if (!el) return false;
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    };
    const rOf = el => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    for (const el of document.querySelectorAll('button, [role="button"], a, span[role="button"]')) {
      if (!vis(el) || el.disabled || el.getAttribute("aria-disabled") === "true") continue;
      const txt = ((el.innerText || "") + " " + (el.getAttribute("aria-label") || "")).trim().toLowerCase();
      if (!txt) continue;
      if (pats.some(p => txt.includes(p))) return rOf(el);
    }
    return null;
  })()`);
  if (rect && rect.w > 4) {
    await cdpClickRectOrEnter(cdp, rect);
    return true;
  }
  return false;
}

async function fillFirstVisibleField(cdp, selectorList, value, tagAttr) {
  const sel = await cdpEval(cdp, `(() => {
    const sels = ${JSON.stringify(selectorList)};
    const vis = el => {
      if (!el) return false;
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    };
    document.querySelectorAll('[${tagAttr}]').forEach(n => n.removeAttribute('${tagAttr}'));
    for (const s of sels) {
      for (const el of document.querySelectorAll(s)) {
        if (vis(el) && !el.disabled && !el.readOnly) {
          el.setAttribute('${tagAttr}', '1');
          return '[${tagAttr}="1"]';
        }
      }
    }
    return null;
  })()`);
  if (!sel) return false;
  await cdpFocusAndType(cdp, JSON.stringify(sel), value);
  await cdpEval(cdp, `document.querySelectorAll('[${tagAttr}]').forEach(n => n.removeAttribute('${tagAttr}'));`).catch(() => {});
  return true;
}

async function clickSaveInPage(cdp) {
  return clickFirstMatchingControl(cdp, ["simpan", "save", "perbarui", "update"]);
}

async function runFillProfileInfoFlow(cdp, opts) {
  const info = opts.info || {};
  const plat = String(opts.platform || "").toLowerCase();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");

  const ckRes = await cdp.send("Network.getCookies", {
    urls: ["https://www.facebook.com", "https://www.tiktok.com", "https://accounts.google.com", opts.targetUrl],
  }).catch(() => ({ cookies: [] }));
  const sess = extractAuthSessionInfo(ckRes && ckRes.cookies, opts.platform, opts.targetUrl);
  const curHref = await cdpEval(cdp, "location.href || ''").catch(() => "");
  if (!sess.authenticated && /login|signin|ServiceLogin/i.test(String(curHref))) {
    return { status: "needs_login", message: "Akun belum login. Jalankan Auto-Login terlebih dahulu." };
  }

  const filledFields = [];

  if (plat === "tiktok") {
    await cdp.send("Page.navigate", { url: "https://www.tiktok.com/profile" });
    await sleep(2600);
    await clickFirstMatchingControl(cdp, ["edit profile", "edit profil"]);
    await sleep(1600);
    const fullName = [info.firstName, info.lastName].filter(Boolean).join(" ").trim();
    if (fullName) {
      const ok = await fillFirstVisibleField(cdp, [
        '[role="dialog"] input[name="name"]',
        '[role="dialog"] input[placeholder*="Name" i]',
        '[role="dialog"] input[placeholder*="Nama" i]',
      ], fullName, "data-ka-fill-name");
      if (ok) filledFields.push("Nama");
    }
    if (info.bio) {
      const ok = await fillFirstVisibleField(cdp, [
        '[role="dialog"] textarea[name="bio"]',
        '[role="dialog"] textarea[placeholder*="Bio" i]',
        '[role="dialog"] textarea',
      ], info.bio, "data-ka-fill-bio");
      if (ok) filledFields.push("Bio");
    }
    if (filledFields.length) {
      await sleep(400);
      await clickSaveInPage(cdp);
      await sleep(2000);
    }
  } else if (plat === "gmail") {
    if (info.firstName || info.lastName) {
      await cdp.send("Page.navigate", { url: "https://myaccount.google.com/name" });
      await sleep(2600);
      await clickFirstMatchingControl(cdp, ["edit", "ubah"]);
      await sleep(1200);
      if (info.firstName) {
        const ok = await fillFirstVisibleField(cdp, ['input[aria-label*="First" i]', 'input[aria-label*="Nama depan" i]'], info.firstName, "data-ka-fill-fn");
        if (ok) filledFields.push("Nama Depan");
      }
      if (info.lastName) {
        const ok = await fillFirstVisibleField(cdp, ['input[aria-label*="Last" i]', 'input[aria-label*="Nama belakang" i]'], info.lastName, "data-ka-fill-ln");
        if (ok) filledFields.push("Nama Belakang");
      }
      if (filledFields.length) {
        await sleep(300);
        await clickSaveInPage(cdp);
        await sleep(2000);
      }
    }
  } else {
    // Facebook About / Bio / Places / Work / Website
    if (info.bio) {
      await cdp.send("Page.navigate", { url: "https://www.facebook.com/me" });
      await sleep(2800);
      await clickFirstMatchingControl(cdp, ["add bio", "edit bio", "tambahkan bio", "edit biodata"]);
      await sleep(1400);
      const ok = await fillFirstVisibleField(cdp, [
        'textarea[name="bio"]',
        'textarea[placeholder*="Describe who you are" i]',
        'textarea[placeholder*="Jelaskan siapa Anda" i]',
        'textarea',
      ], info.bio, "data-ka-fill-bio");
      if (ok) {
        await sleep(400);
        await clickSaveInPage(cdp);
        await sleep(1800);
        filledFields.push("Bio");
      }
    }
    if (info.work) {
      await cdp.send("Page.navigate", { url: "https://www.facebook.com/me/about_work_and_education" });
      await sleep(2600);
      await clickFirstMatchingControl(cdp, ["add a workplace", "tambahkan tempat kerja", "edit workplace"]);
      await sleep(1400);
      const ok = await fillFirstVisibleField(cdp, [
        'input[placeholder*="Company" i]',
        'input[placeholder*="Perusahaan" i]',
        'input[aria-label*="Company" i]',
        'input[aria-label*="Perusahaan" i]',
        'input[type="text"]',
      ], info.work, "data-ka-fill-work");
      if (ok) {
        await sleep(400);
        await clickSaveInPage(cdp);
        await sleep(1800);
        filledFields.push("Pekerjaan");
      }
    }
    if (info.currentCity || info.hometown) {
      await cdp.send("Page.navigate", { url: "https://www.facebook.com/me/about_places" });
      await sleep(2600);
      if (info.currentCity) {
        await clickFirstMatchingControl(cdp, ["add current city", "tambahkan kota sekarang", "tambahkan kota tinggal"]);
        await sleep(1400);
        const ok = await fillFirstVisibleField(cdp, [
          'input[aria-label*="Current city" i]',
          'input[aria-label*="Kota tinggal" i]',
          'input[placeholder*="City" i]',
          'input[placeholder*="Kota" i]',
          'input[type="text"]',
        ], info.currentCity, "data-ka-fill-city");
        if (ok) {
          await sleep(500);
          await clickSaveInPage(cdp);
          await sleep(1800);
          filledFields.push("Kota Tinggal");
        }
      }
      if (info.hometown) {
        await clickFirstMatchingControl(cdp, ["add hometown", "tambahkan kota asal"]);
        await sleep(1400);
        const ok = await fillFirstVisibleField(cdp, [
          'input[aria-label*="Hometown" i]',
          'input[aria-label*="Kota asal" i]',
          'input[placeholder*="Hometown" i]',
          'input[placeholder*="Kota asal" i]',
          'input[type="text"]',
        ], info.hometown, "data-ka-fill-home");
        if (ok) {
          await sleep(500);
          await clickSaveInPage(cdp);
          await sleep(1800);
          filledFields.push("Kota Asal");
        }
      }
    }
    if (info.website) {
      await cdp.send("Page.navigate", { url: "https://www.facebook.com/me/about_contact_and_basic_info" });
      await sleep(2600);
      await clickFirstMatchingControl(cdp, ["add a website", "tambahkan situs web", "add website"]);
      await sleep(1400);
      const ok = await fillFirstVisibleField(cdp, [
        'input[aria-label*="Website" i]',
        'input[aria-label*="Situs web" i]',
        'input[placeholder*="Website" i]',
        'input[placeholder*="Situs" i]',
        'input[type="url"]',
        'input[type="text"]',
      ], info.website, "data-ka-fill-web");
      if (ok) {
        await sleep(400);
        await clickSaveInPage(cdp);
        await sleep(1800);
        filledFields.push("Situs Web");
      }
    }
  }

  return {
    status: filledFields.length ? "filled" : "opened_profile",
    authenticated: sess.authenticated,
    cUser: sess.cUser,
    filledFields,
    message: filledFields.length
      ? `Info profil diisi (${filledFields.join(", ")}). Cek jendela Chrome bila ada saran pilihan kota/pekerjaan yang perlu diklik.`
      : "Halaman profil/info dibuka di Chrome; lengkapi/konfirmasi langsung di layar jika tata letak berubah.",
  };
}

const MEDIA_EXTS = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v", ".avi", ".jpg", ".jpeg", ".png", ".webp", ".gif"]);

function resolveMediaFile(mediaPathInput) {
  let rawPath = String(mediaPathInput || "").trim();
  if (!rawPath) throw new Error("Isi path file atau folder media konten terlebih dahulu.");
  if (rawPath.startsWith("~/") || rawPath.startsWith("~\\")) {
    rawPath = path.join(os.homedir(), rawPath.slice(2));
  }
  const resolved = path.resolve(rawPath);
  if (!fs.existsSync(resolved)) {
    throw new Error("File atau folder media tidak ditemukan: " + resolved);
  }
  const st = fs.statSync(resolved);
  if (st.isFile()) {
    const ext = path.extname(resolved).toLowerCase();
    if (!MEDIA_EXTS.has(ext)) {
      throw new Error("Format file tidak didukung (gunakan .mp4/.mov/.webm/.jpg/.png/.webp).");
    }
    return { filePath: resolved, fileName: path.basename(resolved) };
  }
  if (st.isDirectory()) {
    const files = fs.readdirSync(resolved, { withFileTypes: true })
      .filter(e => e.isFile() && !e.name.startsWith(".") && MEDIA_EXTS.has(path.extname(e.name).toLowerCase()))
      .map(e => e.name)
      .sort();
    if (!files.length) {
      throw new Error("Tidak ada file video/gambar yang cocok di folder: " + resolved);
    }
    return { filePath: path.join(resolved, files[0]), fileName: files[0] };
  }
  throw new Error("Path media tidak valid.");
}

function defaultUploadUrlForPlatform(platform, fallbackUrl) {
  const p = String(platform || "").toLowerCase();
  if (p === "tiktok") return "https://www.tiktok.com/tiktokstudio/upload";
  if (p === "facebook") return fallbackUrl && /facebook\.com/i.test(fallbackUrl) ? fallbackUrl : "https://www.facebook.com/";
  return fallbackUrl || "https://www.facebook.com/";
}

async function runPrepareUploadFlow(cdp, opts) {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("DOM.enable");
  await cdp.send("Network.enable");

  const destUrl = opts.uploadUrl ? sanitizeUrl(opts.uploadUrl) : defaultUploadUrlForPlatform(opts.platform, opts.targetUrl);
  const curHref = await cdpEval(cdp, "location.href || ''").catch(() => "");
  if (destUrl && (!curHref || !curHref.startsWith(destUrl.split("?")[0]))) {
    await cdp.send("Page.navigate", { url: destUrl });
    await sleep(3000);
  }

  const ckRes = await cdp.send("Network.getCookies", {
    urls: ["https://www.facebook.com", "https://www.tiktok.com", "https://accounts.google.com", destUrl],
  }).catch(() => ({ cookies: [] }));
  const sess = extractAuthSessionInfo(ckRes && ckRes.cookies, opts.platform, destUrl);
  const nowHref = await cdpEval(cdp, "location.href || ''").catch(() => "");
  if (!sess.authenticated && /login|signin|ServiceLogin/i.test(String(nowHref))) {
    return { status: "needs_login", message: "Akun belum login. Jalankan Auto-Login terlebih dahulu." };
  }

  const findMediaInput = async () => cdpEval(cdp, `(() => {
    document.querySelectorAll('input[data-ka-media-input]').forEach(n => n.removeAttribute('data-ka-media-input'));
    const all = Array.from(document.querySelectorAll('input[type="file"]'));
    const pick = all.find(el => {
      const a = (el.getAttribute('accept') || '').toLowerCase();
      return !a || a.includes('video') || a.includes('image') || a.includes('*');
    }) || all[0];
    if (!pick) return null;
    pick.setAttribute('data-ka-media-input', '1');
    return 'input[data-ka-media-input="1"]';
  })()`);

  let inputSel = await findMediaInput();
  if (!inputSel) {
    await clickFirstMatchingControl(cdp, [
      "foto/video", "photo/video", "apa yang anda pikirkan", "what's on your mind",
      "buat postingan", "create post", "select video", "pilih video", "upload video", "unggah"
    ]);
    await sleep(1800);
    inputSel = await findMediaInput();
  }

  let fileAttached = false;
  if (inputSel && opts.filePath) {
    const doc = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
    const nodeRes = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: inputSel });
    if (nodeRes && nodeRes.nodeId) {
      await cdp.send("DOM.setFileInputFiles", { nodeId: nodeRes.nodeId, files: [opts.filePath] });
      await cdpEval(cdp, `(() => {
        const el = document.querySelector('input[data-ka-media-input="1"]');
        if (!el) return;
        el.removeAttribute('data-ka-media-input');
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()`).catch(() => {});
      fileAttached = true;
      await sleep(2500);
    }
  }

  let captionFilled = false;
  const captionText = String(opts.captionText || "").trim();
  if (captionText) {
    const capSel = await cdpEval(cdp, `(() => {
      document.querySelectorAll('[data-ka-cap-input]').forEach(n => n.removeAttribute('data-ka-cap-input'));
      const vis = el => {
        if (!el) return false;
        const st = getComputedStyle(el);
        if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
        const r = el.getBoundingClientRect();
        return r.width > 30 && r.height > 14;
      };
      const sels = [
        '[role="dialog"] [contenteditable="true"][role="textbox"]',
        '[role="dialog"] [contenteditable="true"]',
        '.public-DraftEditor-content[contenteditable="true"]',
        '[contenteditable="true"][role="textbox"]',
        'textarea[placeholder*="caption" i]',
        'textarea[placeholder*="deskripsi" i]',
        'textarea'
      ];
      for (const s of sels) {
        for (const el of document.querySelectorAll(s)) {
          if (vis(el)) {
            el.setAttribute('data-ka-cap-input', '1');
            return '[data-ka-cap-input="1"]';
          }
        }
      }
      return null;
    })()`);
    if (capSel) {
      await cdpFocusAndType(cdp, JSON.stringify(capSel), captionText);
      await cdpEval(cdp, `document.querySelectorAll('[data-ka-cap-input]').forEach(n => n.removeAttribute('data-ka-cap-input'));`).catch(() => {});
      captionFilled = true;
    }
  }

  const parts = [];
  if (fileAttached) parts.push(`file "${opts.fileName}" dimasukkan`);
  if (captionFilled) parts.push("caption & hashtag diisi");
  return {
    status: (fileAttached || captionFilled) ? "prepared" : "opened_upload",
    fileAttached,
    captionFilled,
    fileName: opts.fileName,
    message: parts.length
      ? `Siap-Upload: ${parts.join(" dan ")}. Silakan periksa pratinjau lalu klik Posting/Upload secara manual di Chrome.`
      : `Halaman upload dibuka di Chrome (${opts.fileName}). Pilih kotak postingan jika input belum tampil, lalu publish manual.`,
  };
}

function platformCookieDomains(platform, targetUrl) {
  const p = String(platform || "").toLowerCase();
  if (p === "facebook") return ["facebook.com"];
  if (p === "tiktok") return ["tiktok.com"];
  if (p === "gmail") return ["google.com", "youtube.com"];
  try {
    const h = new URL(targetUrl).hostname.replace(/^www\./, "");
    return h ? [h] : [];
  } catch (e) {
    return [];
  }
}

async function pullCookiesViaCdp(cdp, opts) {
  await cdp.send("Network.enable");
  const urlList = [
    "https://www.facebook.com",
    "https://mbasic.facebook.com",
    "https://www.tiktok.com",
    "https://www.tiktok.com/tiktokstudio",
    "https://accounts.google.com",
    "https://mail.google.com",
    "https://myaccount.google.com",
  ];
  if (opts.targetUrl) urlList.unshift(opts.targetUrl);
  const ckRes = await cdp.send("Network.getCookies", { urls: urlList });
  const rawList = Array.isArray(ckRes && ckRes.cookies) ? ckRes.cookies : [];
  const domains = platformCookieDomains(opts.platform, opts.targetUrl);
  const seen = new Set();
  const filtered = [];
  for (const c of rawList) {
    if (!c || !c.name) continue;
    const dom = String(c.domain || "").toLowerCase();
    if (domains.length && !domains.some(d => dom === d || dom.endsWith("." + d) || dom === "." + d)) continue;
    const key = `${dom}|${c.path || "/"}|${c.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const out = {
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path || "/",
      secure: !!c.secure,
      httpOnly: !!c.httpOnly,
    };
    if (c.sameSite) out.sameSite = c.sameSite;
    if (Number.isFinite(c.expires) && c.expires > 0) out.expirationDate = Math.floor(c.expires);
    filtered.push(out);
  }
  const sess = extractAuthSessionInfo(filtered, opts.platform, opts.targetUrl);
  return {
    cookiesJson: JSON.stringify(filtered),
    count: filtered.length,
    cUser: sess.cUser,
    detectedCookies: sess.detectedCookies,
    authenticated: sess.authenticated,
    message: filtered.length
      ? `Berhasil menarik ${filtered.length} cookie sesi dari Chrome${sess.cUser ? " (c_user: " + sess.cUser + ")" : ""}.`
      : "Belum ada cookie untuk platform ini di profil Chrome (pastikan akun sudah dibuka/login).",
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    setCorsHeaders(req, res);
    res.writeHead(204);
    res.end();
    return;
  }

  const urlPath = (req.url || "/").split("?")[0];

  if (req.method === "GET" && STATIC_ROUTES[urlPath]) {
    const entry = STATIC_ROUTES[urlPath];
    let body = EMBEDDED_FILES && typeof EMBEDDED_FILES[entry.file] === "string"
      ? EMBEDDED_FILES[entry.file]
      : null;
    if (body === null) {
      const localPath = path.join(__dirname, entry.file);
      if (fs.existsSync(localPath)) body = fs.readFileSync(localPath, "utf8");
    }
    if (body !== null) {
      res.writeHead(200, { "Content-Type": entry.type, "Cache-Control": "no-store" });
      res.end(body);
      return;
    }
  }

  const key = req.headers["x-runner-key"] || "";
  if (key !== RUNNER_KEY) {
    sendJson(req, res, 401, { ok: false, error: "Runner Key tidak valid atau belum diisi." });
    return;
  }

  const urlObj = new URL(req.url || "/", `http://${HOST}:${PORT}`);

  if (req.method === "GET" && urlPath === "/api/status") {
    const chromePath = findChromeBinary();
    const checkSessions = urlObj.searchParams.get("checkSessions") === "1";
    const includeSizes = urlObj.searchParams.get("includeSizes") === "1";
    const entries = [];
    for (const [id, info] of activeProcesses.entries()) {
      if (!isPidAlive(info.pid)) {
        activeProcesses.delete(id);
        continue;
      }
      entries.push([id, info]);
    }
    const running = await Promise.all(entries.map(async ([id, info]) => {
      const baseItem = { profileId: id, pid: info.pid, profileDir: info.profileDir, startedAt: info.startedAt };
      if (!checkSessions || !info.debugPort) return baseItem;
      const sess = await checkLiveSessionViaCdp(info.debugPort);
      return Object.assign(baseItem, sess);
    }));
    const reqBase = urlObj.searchParams.get("baseDir") || "";
    sendJson(req, res, 200, {
      ok: true,
      platform: process.platform,
      nodeVersion: process.version,
      defaultBaseDir: DEFAULT_BASE_DIR,
      chromePath: chromePath || "",
      chromeFound: !!chromePath,
      activeProfiles: running,
      diskProfiles: scanDiskProfiles(reqBase, includeSizes),
    });
    return;
  }

  if (req.method === "POST" && urlPath === "/api/launch") {
    try {
      const body = await readJsonBody(req);
      const profileId = String(body.profileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!profileId) {
        sendJson(req, res, 400, { ok: false, error: "profileId wajib diisi." });
        return;
      }
      const entry = await launchChromeForProfile({
        profileId,
        baseDir: body.baseDir,
        slug: body.slug,
        url: body.url,
        urls: body.urls,
        proxy: body.proxy,
        windowSize: body.windowSize,
        windowPosition: body.windowPosition,
        lang: body.lang,
      });
      sendJson(req, res, 200, { ok: true, profileId, pid: entry.pid, profileDir: entry.profileDir });
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/auto-login") {
    let cdp = null;
    try {
      const body = await readJsonBody(req);
      const profileId = String(body.profileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!profileId) {
        sendJson(req, res, 400, { ok: false, error: "profileId wajib diisi." });
        return;
      }
      const targetUrl = sanitizeUrl(body.url);
      let entry = activeProcesses.get(profileId);
      if (entry && !isPidAlive(entry.pid)) {
        activeProcesses.delete(profileId);
        entry = null;
      }
      if (!entry) {
        entry = await launchChromeForProfile({
          profileId,
          baseDir: body.baseDir,
          slug: body.slug,
          url: targetUrl,
          urls: body.urls,
          proxy: body.proxy,
          windowSize: body.windowSize,
          windowPosition: body.windowPosition,
          lang: body.lang,
        });
      } else if (!entry.debugPort) {
        sendJson(req, res, 400, { ok: false, error: "Chrome berjalan tanpa debug port. Tutup Chrome profil ini dulu lalu klik Auto-Login lagi." });
        return;
      }

      const page = await waitForPageTarget(entry.debugPort, 12000);
      cdp = await connectCdp(page.webSocketDebuggerUrl);
      const result = await runAutoLoginFlow(cdp, {
        targetUrl,
        credentials: body.credentials || {},
        useCookie: body.useCookie !== false,
      });
      sendJson(req, res, 200, Object.assign({
        ok: true,
        profileId,
        pid: entry.pid,
        profileDir: entry.profileDir,
      }, result));
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    } finally {
      if (cdp) cdp.close();
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/upload-avatar") {
    let cdp = null;
    let resolvedAvatar = null;
    try {
      const body = await readJsonBody(req, 12 * 1024 * 1024);
      const profileId = String(body.profileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!profileId) {
        sendJson(req, res, 400, { ok: false, error: "profileId wajib diisi." });
        return;
      }
      resolvedAvatar = resolveAvatarFile({
        photoPath: body.photoPath,
        photoBase64: body.photoBase64,
        photoName: body.photoName,
        randomFromFolder: body.randomFromFolder !== false,
      });
      const targetUrl = sanitizeUrl(body.url);
      let entry = activeProcesses.get(profileId);
      if (entry && !isPidAlive(entry.pid)) {
        activeProcesses.delete(profileId);
        entry = null;
      }
      if (!entry) {
        entry = await launchChromeForProfile({
          profileId,
          baseDir: body.baseDir,
          slug: body.slug,
          url: avatarTargetUrl(body.platform, targetUrl),
          proxy: body.proxy,
          windowSize: body.windowSize,
          lang: body.lang,
        });
      } else if (!entry.debugPort) {
        sendJson(req, res, 400, { ok: false, error: "Chrome berjalan tanpa debug port. Tutup Chrome profil ini dulu lalu coba lagi." });
        return;
      }

      const page = await waitForPageTarget(entry.debugPort, 12000);
      cdp = await connectCdp(page.webSocketDebuggerUrl);
      const result = await runAvatarUploadFlow(cdp, {
        platform: body.platform,
        targetUrl,
        filePath: resolvedAvatar.filePath,
        fileName: resolvedAvatar.fileName,
      });
      sendJson(req, res, 200, Object.assign({
        ok: true,
        profileId,
        pid: entry.pid,
        profileDir: entry.profileDir,
      }, result));
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    } finally {
      if (cdp) cdp.close();
      if (resolvedAvatar && resolvedAvatar.temp) {
        try { fs.unlinkSync(resolvedAvatar.filePath); } catch (e) {}
      }
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/fill-profile-info") {
    let cdp = null;
    try {
      const body = await readJsonBody(req);
      const profileId = String(body.profileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!profileId) {
        sendJson(req, res, 400, { ok: false, error: "profileId wajib diisi." });
        return;
      }
      const targetUrl = sanitizeUrl(body.url);
      let entry = activeProcesses.get(profileId);
      if (entry && !isPidAlive(entry.pid)) {
        activeProcesses.delete(profileId);
        entry = null;
      }
      if (!entry) {
        entry = await launchChromeForProfile({
          profileId,
          baseDir: body.baseDir,
          slug: body.slug,
          url: targetUrl,
          proxy: body.proxy,
          windowSize: body.windowSize,
          lang: body.lang,
        });
      } else if (!entry.debugPort) {
        sendJson(req, res, 400, { ok: false, error: "Chrome berjalan tanpa debug port. Tutup Chrome profil ini dulu lalu coba lagi." });
        return;
      }

      const page = await waitForPageTarget(entry.debugPort, 12000);
      cdp = await connectCdp(page.webSocketDebuggerUrl);
      const result = await runFillProfileInfoFlow(cdp, {
        platform: body.platform,
        targetUrl,
        info: body.info || {},
      });
      sendJson(req, res, 200, Object.assign({
        ok: true,
        profileId,
        pid: entry.pid,
        profileDir: entry.profileDir,
      }, result));
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    } finally {
      if (cdp) cdp.close();
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/stop") {
    try {
      const body = await readJsonBody(req);
      const profileId = String(body.profileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      const info = activeProcesses.get(profileId);
      if (!info) {
        sendJson(req, res, 200, { ok: true, stopped: false, message: "Proses tidak tercatat aktif di runner." });
        return;
      }
      try { process.kill(info.pid); } catch (e) { /* mungkin sudah tertutup */ }
      activeProcesses.delete(profileId);
      sendJson(req, res, 200, { ok: true, stopped: true, profileId });
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/open-folder") {
    try {
      const body = await readJsonBody(req);
      const profileDir = resolveProfileDir(body.baseDir, body.slug || body.profileId || "profil", true);
      const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
      const child = spawn(cmd, [profileDir], { detached: true, stdio: "ignore" });
      child.unref();
      sendJson(req, res, 200, { ok: true, profileDir });
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/clear-cache") {
    try {
      const body = await readJsonBody(req);
      const profileDir = resolveProfileDir(body.baseDir, body.slug || body.profileId || "profil", false);
      if (!fs.existsSync(profileDir)) {
        sendJson(req, res, 200, { ok: true, freedBytes: 0, message: "Folder profil belum dibuat." });
        return;
      }
      const cacheTargets = [
        path.join(profileDir, "Default", "Cache"),
        path.join(profileDir, "Default", "Code Cache"),
        path.join(profileDir, "Default", "GPUCache"),
        path.join(profileDir, "ShaderCache"),
        path.join(profileDir, "GrShaderCache"),
      ];
      let freedBytes = 0;
      for (const dir of cacheTargets) {
        if (fs.existsSync(dir)) {
          freedBytes += dirSizeBytes(dir);
          fs.rmSync(dir, { recursive: true, force: true });
        }
      }
      sendJson(req, res, 200, { ok: true, freedBytes, freedMb: Number((freedBytes / 1048576).toFixed(2)) });
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/pull-cookies") {
    let cdp = null;
    try {
      const body = await readJsonBody(req);
      const profileId = String(body.profileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!profileId) {
        sendJson(req, res, 400, { ok: false, error: "profileId wajib diisi." });
        return;
      }
      const targetUrl = sanitizeUrl(body.url);
      let entry = activeProcesses.get(profileId);
      if (entry && !isPidAlive(entry.pid)) {
        activeProcesses.delete(profileId);
        entry = null;
      }
      if (!entry) {
        entry = await launchChromeForProfile({
          profileId,
          baseDir: body.baseDir,
          slug: body.slug,
          url: targetUrl,
          proxy: body.proxy,
          windowSize: body.windowSize,
          windowPosition: body.windowPosition,
          lang: body.lang,
        });
      } else if (!entry.debugPort) {
        sendJson(req, res, 400, { ok: false, error: "Chrome berjalan tanpa debug port. Tutup Chrome profil ini dulu lalu coba lagi." });
        return;
      }
      const page = await waitForPageTarget(entry.debugPort, 12000);
      cdp = await connectCdp(page.webSocketDebuggerUrl);
      const result = await pullCookiesViaCdp(cdp, { platform: body.platform, targetUrl });
      sendJson(req, res, 200, Object.assign({
        ok: true,
        profileId,
        pid: entry.pid,
        profileDir: entry.profileDir,
      }, result));
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    } finally {
      if (cdp) cdp.close();
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/prepare-upload") {
    let cdp = null;
    try {
      const body = await readJsonBody(req);
      const profileId = String(body.profileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!profileId) {
        sendJson(req, res, 400, { ok: false, error: "profileId wajib diisi." });
        return;
      }
      const media = resolveMediaFile(body.mediaPath);
      const targetUrl = sanitizeUrl(body.url);
      const uploadUrl = body.uploadUrl ? sanitizeUrl(body.uploadUrl) : defaultUploadUrlForPlatform(body.platform, targetUrl);
      let entry = activeProcesses.get(profileId);
      if (entry && !isPidAlive(entry.pid)) {
        activeProcesses.delete(profileId);
        entry = null;
      }
      if (!entry) {
        entry = await launchChromeForProfile({
          profileId,
          baseDir: body.baseDir,
          slug: body.slug,
          url: uploadUrl,
          proxy: body.proxy,
          windowSize: body.windowSize,
          windowPosition: body.windowPosition,
          lang: body.lang,
        });
      } else if (!entry.debugPort) {
        sendJson(req, res, 400, { ok: false, error: "Chrome berjalan tanpa debug port. Tutup Chrome profil ini dulu lalu coba lagi." });
        return;
      }
      const page = await waitForPageTarget(entry.debugPort, 12000);
      cdp = await connectCdp(page.webSocketDebuggerUrl);
      const result = await runPrepareUploadFlow(cdp, {
        platform: body.platform,
        targetUrl,
        uploadUrl,
        filePath: media.filePath,
        fileName: media.fileName,
        captionText: body.captionText || "",
      });
      sendJson(req, res, 200, Object.assign({
        ok: true,
        profileId,
        pid: entry.pid,
        profileDir: entry.profileDir,
      }, result));
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    } finally {
      if (cdp) cdp.close();
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/delete-disk-profile") {
    try {
      const body = await readJsonBody(req);
      const rawSlug = String(body.slug || "").trim();
      if (!rawSlug || rawSlug === "." || rawSlug === ".." || /[\\/]/.test(rawSlug)) {
        sendJson(req, res, 400, { ok: false, error: "Nama folder profil tidak valid." });
        return;
      }
      const base = resolveBaseDir(body.baseDir);
      const target = path.resolve(base, rawSlug);
      if (!target.startsWith(base + path.sep)) {
        sendJson(req, res, 400, { ok: false, error: "Path folder di luar direktori profil." });
        return;
      }
      for (const info of activeProcesses.values()) {
        if (info && info.profileDir === target && isPidAlive(info.pid)) {
          sendJson(req, res, 400, { ok: false, error: "Tutup dulu Chrome yang sedang memakai folder profil ini sebelum menghapusnya." });
          return;
        }
      }
      if (!fs.existsSync(target)) {
        sendJson(req, res, 404, { ok: false, error: "Folder profil tidak ditemukan di disk." });
        return;
      }
      fs.rmSync(target, { recursive: true, force: true });
      sendJson(req, res, 200, { ok: true, deletedSlug: rawSlug, profileDir: target });
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === "POST" && urlPath === "/api/check-proxy") {
    try {
      const body = await readJsonBody(req);
      const host = String(body.host || "").trim();
      const port = Number(body.port);
      const type = String(body.type || "HTTP").toUpperCase();
      if (!/^[a-zA-Z0-9.-]+$/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
        sendJson(req, res, 400, { ok: false, error: "Host/port proxy tidak valid." });
        return;
      }
      const resTcp = await checkTcpProxy(host, port, 5000);
      let extra = { exitIp: "", country: "", authOk: null, note: "" };
      if (resTcp.reachable && (type === "HTTP" || type === "HTTPS")) {
        extra = await checkHttpProxyExit({
          host,
          port,
          username: body.username || "",
          password: body.password || "",
          timeoutMs: 4500,
        });
      } else if (resTcp.reachable && type === "SOCKS5") {
        extra.note = "TCP terjangkau (exit IP SOCKS5 dicek saat membuka Chrome).";
      }
      sendJson(req, res, 200, Object.assign({ ok: true }, resTcp, extra));
    } catch (err) {
      sendJson(req, res, 400, { ok: false, error: err.message });
    }
    return;
  }

  sendJson(req, res, 404, { ok: false, error: "Endpoint tidak ditemukan." });
});

server.listen(PORT, HOST, () => {
  const chrome = findChromeBinary();
  console.log("==================================================");
  console.log("Kelola Akun — Runner Desktop Lokal");
  console.log(`Panel Web  : http://${HOST}:${PORT}`);
  console.log(`URL Runner : http://${HOST}:${PORT}`);
  console.log(`Runner Key : ${RUNNER_KEY}`);
  console.log(`Folder Base: ${DEFAULT_BASE_DIR}`);
  console.log(`Browser    : ${chrome || "TIDAK DITEMUKAN (set env CHROME_PATH)"}`);
  console.log("==================================================");
});
