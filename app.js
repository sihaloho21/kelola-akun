"use strict";
/* Kelola Akun — Manajer Profil & Brankas Rahasia Lokal (localStorage + AES-GCM opsional).
   Menyimpan data profil, proxy, antrean konten, serta rahasia akun secara lokal di browser:
   password akun, secret/kunci 2FA TOTP, cookie sesi login, token akses, dan password proxy.
   Tidak ada pengiriman data ke server luar dan tidak ada bot auto-login/auto-posting. */

const STORE_KEY = "kelolaAkunV1";
const PLATFORMS = ["Gmail", "Facebook", "TikTok"];
const SESSION_STATUSES = ["Belum Login", "Aktif", "Checkpoint", "Salah Password", "2FA Gagal", "Proxy Gagal", "Ditutup"];
const BROWSERS = ["HP", "Chrome", "Edge", "Normal"];
const QUEUE_STATUSES = ["Draft", "Siap", "Terposting"];

let vaultMeta = { enabled: false, locked: false, salt: "", iv: "", cipherText: "" };
let vaultKey = null;
let saveQueue = Promise.resolve();
let state = loadInitial();
let view = "kontrol";
let editingProfileId = null;
let editingProxyId = null;
let editingQueueId = null;
let editingTemplateId = null;
let modalProfileId = null;
let modalRevealed = new Set();
let selected = new Set();
let bulkPreview = null;
let proxyBulkPreview = null;
let includeSecretsExport = true;
let queueStatusFilter = "Semua";
let lastActivityAt = Date.now();
let randomAvatarFromFolder = true;
const pendingAvatarFiles = new Map(); // profileId -> { name, base64 }
const filters = { q: "", platform: "Semua", status: "Semua", group: "Semua", proxy: "Semua", health: "Semua", sort: "terbaru" };
let cloneDraft = null;

let runnerState = {
  connected: false,
  chromeFound: false,
  chromePath: "",
  platform: "",
  defaultBaseDir: "",
  activeIds: new Set(),
  activeList: [],
  diskProfiles: {},
  liveSessions: {},
  error: "",
};

function emptyState(settings) {
  return {
    profiles: [],
    proxies: [],
    queue: [],
    templates: [],
    logs: [],
    settings: Object.assign({
      theme: "gelap",
      defaultBrowser: "HP",
      defaultGroup: "",
      chromeProfilesDir: "C:\\ChromeProfiles",
      launcherOs: "windows",
      chromeWindowSize: "1280,800",
      chromeLang: "id-ID",
      autoTileGrid: "off",
      passwordMaxAgeDays: 90,
      runnerUrl: (typeof window !== "undefined" && window.location && window.location.port === "4789")
        ? window.location.origin
        : "http://127.0.0.1:4789",
      runnerKey: "",
      vaultAutoLockMin: 0,
      autoLoginUseCookie: true,
      lastBackupAt: "",
    }, settings || {}),
  };
}

function normalizeState(s) {
  const st = emptyState(s && s.settings);
  st.profiles = Array.isArray(s && s.profiles) ? s.profiles.map(p => Object.assign({
    password: "", twofaSecret: "", sessionCookie: "", accessToken: "",
    recoveryEmail: "", phone: "", windowSize: "", extraUrls: "",
    hometown: "", currentCity: "", work: "", website: "",
    detectedCUser: "", sessionDetectedAt: "",
    securityUpdatedAt: (p && p.createdAt) || "",
    history: []
  }, p, { history: Array.isArray(p && p.history) ? p.history : [] })) : [];
  st.proxies = Array.isArray(s && s.proxies) ? s.proxies.map(px => Object.assign({
    password: "", latencyMs: null, exitIp: "", authOk: null
  }, px)) : [];
  st.queue = Array.isArray(s && s.queue) ? s.queue.map(q => Object.assign({
    mediaPath: "", uploadUrl: ""
  }, q)) : [];
  st.templates = Array.isArray(s && s.templates) ? s.templates : [];
  st.logs = Array.isArray(s && s.logs) ? s.logs : [];
  return st;
}

function loadInitial() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s && s.encrypted && s.cipherText && s.salt && s.iv) {
        vaultMeta = { enabled: true, locked: true, salt: s.salt, iv: s.iv, cipherText: s.cipherText };
        return emptyState(s.settings);
      }
      vaultMeta = { enabled: false, locked: false, salt: "", iv: "", cipherText: "" };
      return normalizeState(s);
    }
  } catch (e) { /* data rusak: mulai kosong */ }
  return emptyState();
}

function hasWebCrypto() {
  return typeof window !== "undefined" && !!(window.crypto && window.crypto.subtle);
}

function toB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromB64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveVaultKey(passphrase, saltBytes) {
  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    "raw", enc.encode(passphrase), { name: "PBKDF2" }, false, ["deriveKey"]
  );
  return window.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations: 150000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function persistEncrypted() {
  if (!vaultMeta.enabled || !vaultKey) return;
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const payload = new TextEncoder().encode(JSON.stringify(state));
  const cipher = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv }, vaultKey, payload);
  const wrapper = {
    version: 2,
    encrypted: true,
    salt: vaultMeta.salt,
    iv: toB64(iv),
    cipherText: toB64(cipher),
    settings: { theme: state.settings.theme },
  };
  vaultMeta.iv = wrapper.iv;
  vaultMeta.cipherText = wrapper.cipherText;
  localStorage.setItem(STORE_KEY, JSON.stringify(wrapper));
}

function save() {
  if (vaultMeta.locked) return;
  if (vaultMeta.enabled && vaultKey) {
    saveQueue = saveQueue.then(() => persistEncrypted()).catch(() => toast("Gagal mengenkripsi data lokal."));
    return;
  }
  localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign({ version: 2, encrypted: false }, state)));
}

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
  if (!text) { toast((label || "Data") + " masih kosong."); return; }
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast((label || "Teks") + " disalin."));
  else toast("Clipboard tidak tersedia di browser ini.");
}

/* ---------- TOTP 2FA Generator (RFC 6238) ---------- */
function extractTotpSecret(raw) {
  let s = (raw || "").trim();
  if (!s) return "";
  if (/^otpauth:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      s = u.searchParams.get("secret") || "";
    } catch (e) { /* fallback */ }
  }
  return s.replace(/[\s-]+/g, "").replace(/=+$/, "").toUpperCase();
}

function decodeBase32(secret) {
  const clean = extractTotpSecret(secret);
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
  return out.length ? new Uint8Array(out) : null;
}

async function generateTotp(secret) {
  const keyBytes = decodeBase32(secret);
  if (!keyBytes || !hasWebCrypto()) return null;
  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / 30);
  const remaining = 30 - (epoch % 30);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const cryptoKey = await window.crypto.subtle.importKey(
    "raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]
  );
  const sig = new Uint8Array(await window.crypto.subtle.sign("HMAC", cryptoKey, msg));
  const offset = sig[sig.length - 1] & 0x0f;
  const bin = ((sig[offset] & 0x7f) << 24) |
              ((sig[offset + 1] & 0xff) << 16) |
              ((sig[offset + 2] & 0xff) << 8) |
              (sig[offset + 3] & 0xff);
  const code = String(bin % 1000000).padStart(6, "0");
  return { code, remaining };
}

async function refreshTotpWidgets() {
  const nodes = document.querySelectorAll("[data-totp-secret]");
  if (!nodes.length) return;
  for (const el of nodes) {
    const raw = el.getAttribute("data-totp-secret") || "";
    if (!raw.trim()) {
      el.innerHTML = '<span class="muted small">Belum diisi</span>';
      continue;
    }
    const res = await generateTotp(raw);
    if (!res) {
      el.innerHTML = '<span class="badge bad">Secret Base32 tidak valid</span>';
    } else {
      el.innerHTML = `<span class="totp-chip">${esc(res.code)} <span class="totp-sec">${res.remaining}d</span></span>`;
    }
  }
}

/* ---------- Parsing impor (rahasia disimpan lokal) ---------- */
function parseBulkProfiles(text) {
  const rows = [], seen = new Set(state.profiles.map(p => (p.uid || p.email || "").toLowerCase()).filter(Boolean));
  let passwords = 0, twofas = 0, cookies = 0, tokens = 0, proxyPasswords = 0, dup = 0, invalid = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t) continue;
    const parts = t.split("|").map(x => x.trim());
    let prof = null;
    if (parts.length >= 3 && PLATFORMS.some(p => p.toLowerCase() === parts[1].toLowerCase())) {
      // Format: Nama | Platform | Email/Username | URL [| Password | 2FA Secret | Cookie | Token]
      const platform = PLATFORMS.find(p => p.toLowerCase() === parts[1].toLowerCase());
      prof = {
        name: parts[0], platform,
        uid: platform === "Gmail" ? "" : parts[2],
        email: platform === "Gmail" ? parts[2] : "",
        url: normalizeUrl(parts[3] || ""),
        password: parts[4] || "",
        twofaSecret: parts[5] || "",
        twofaReminder: parts[5] ? "Aktif (secret tersimpan)" : "Belum dicatat",
        sessionCookie: parts[6] || "",
        accessToken: parts[7] || "",
      };
    } else if (parts.length >= 4 && parts[3].includes("@")) {
      // Format FBMAM: UID|PASSWORD|2FA|EMAIL[|proxy][|browser][|cookie][|token]
      prof = {
        name: parts[0], platform: "Facebook", uid: parts[0], email: parts[3],
        url: "https://www.facebook.com/" + encodeURIComponent(parts[0]),
        password: parts[1] || "",
        twofaSecret: parts[2] || "",
        twofaReminder: parts[2] ? "Aktif (secret tersimpan)" : "Belum dicatat",
        sessionCookie: parts[6] || "",
        accessToken: parts[7] || "",
      };
      if (parts[5] && BROWSERS.some(b => b.toLowerCase() === parts[5].toLowerCase()))
        prof.browser = BROWSERS.find(b => b.toLowerCase() === parts[5].toLowerCase());
      if (parts[4]) {
        const px = parseProxyString(parts[4]);
        if (px) {
          if (px.password) proxyPasswords++;
          prof._proxy = px;
        }
      }
    }
    if (!prof || !prof.name) { invalid++; continue; }
    const key = (prof.uid || prof.email || "").toLowerCase();
    if (key && seen.has(key)) { dup++; continue; }
    if (key) seen.add(key);
    if (prof.password) passwords++;
    if (prof.twofaSecret) twofas++;
    if (prof.sessionCookie) cookies++;
    if (prof.accessToken) tokens++;
    rows.push(prof);
  }
  return { rows, passwords, twofas, cookies, tokens, proxyPasswords, dup, invalid };
}

function parseProxyString(s) {
  s = (s || "").trim(); if (!s) return null;
  let type = "HTTP", username = "", password = "", host = "", port = "";
  const scheme = s.match(/^(https?|socks5):\/\/(.+)$/i);
  if (scheme) { type = scheme[1].toUpperCase() === "SOCKS5" ? "SOCKS5" : scheme[1].toUpperCase(); s = scheme[2]; }
  if (s.includes("@")) {
    const idx = s.lastIndexOf("@");
    const cred = s.slice(0, idx);
    s = s.slice(idx + 1);
    const cIdx = cred.indexOf(":");
    if (cIdx !== -1) {
      username = cred.slice(0, cIdx);
      password = cred.slice(cIdx + 1);
    } else {
      username = cred;
    }
  }
  const parts = s.split(":");
  if (parts.length >= 4 && !username) { // host:port:username:password
    host = parts[0]; port = parts[1]; username = parts[2]; password = parts.slice(3).join(":");
  } else {
    host = parts[0] || ""; port = parts[1] || "";
  }
  if (!host || !/^\d+$/.test(port)) return null;
  return { type, host, port, username, password };
}

function parseBulkProxies(text) {
  const rows = [], seen = new Set(state.proxies.map(p => (p.host + ":" + p.port).toLowerCase()));
  let passwords = 0, dup = 0, invalid = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t) continue;
    const px = parseProxyString(t);
    if (!px) { invalid++; continue; }
    if (px.password) passwords++;
    const key = (px.host + ":" + px.port).toLowerCase();
    if (seen.has(key)) { dup++; continue; }
    seen.add(key); rows.push(px);
  }
  return { rows, passwords, dup, invalid };
}

function newProfile(base) {
  const now = new Date().toISOString();
  return Object.assign({
    id: uid(), name: "", platform: "Facebook", uid: "", email: "", recoveryEmail: "", phone: "",
    group: state.settings.defaultGroup || "",
    category: "", browser: state.settings.defaultBrowser || "HP", windowSize: "", sessionStatus: "Belum Login",
    url: "", extraUrls: "", note: "", twofaReminder: "Belum dicatat", proxyId: "", favorite: false,
    password: "", twofaSecret: "", sessionCookie: "", accessToken: "",
    lastOpened: "", openCount: 0, photoFolder: "", coverFolder: "", firstName: "", lastName: "",
    bio: "", hometown: "", currentCity: "", work: "", website: "",
    detectedCUser: "", sessionDetectedAt: "",
    securityUpdatedAt: now, history: [],
    syncCheck: { foto: false, sampul: false, nama: false, bio: false }, lastSync: "",
    createdAt: now,
  }, base || {});
}

function addProfileHistory(p, text) {
  if (!p || !text) return;
  if (!Array.isArray(p.history)) p.history = [];
  p.history.unshift({ time: new Date().toISOString(), text: String(text) });
  p.history = p.history.slice(0, 15);
}

function profileExtraUrls(p) {
  const raw = String((p && p.extraUrls) || "").trim();
  if (!raw) return [];
  const seen = new Set();
  const main = normalizeUrl(p && p.url);
  if (main) seen.add(main);
  const out = [];
  for (const part of raw.split(/[\r\n,]+/)) {
    const u = normalizeUrl(part.trim());
    if (!u || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
  }
  return out;
}

function computeTileLayout(index, gridMode) {
  const mode = gridMode || state.settings.autoTileGrid || "off";
  if (mode === "off") return { windowSize: "", windowPosition: "" };
  const dims = mode === "3x2" ? [3, 2] : mode === "2x1" ? [2, 1] : [2, 2];
  const cols = dims[0], rows = dims[1];
  const availW = (typeof window !== "undefined" && window.screen && window.screen.availWidth) ? window.screen.availWidth : 1920;
  const availH = (typeof window !== "undefined" && window.screen && window.screen.availHeight) ? window.screen.availHeight : 1040;
  const w = Math.max(360, Math.floor(availW / cols));
  const h = Math.max(420, Math.floor(availH / rows));
  const slots = cols * rows;
  const slot = index % slots;
  const layer = Math.floor(index / slots);
  const col = slot % cols;
  const row = Math.floor(slot / cols);
  const x = col * w + layer * 26;
  const y = row * h + layer * 26;
  return { windowSize: `${w},${h}`, windowPosition: `${x},${y}` };
}

function auditProfile(p) {
  const issues = [];
  if (!p.password) issues.push("Password kosong");
  if (!p.twofaSecret) issues.push("Belum ada 2FA");
  const px = proxyById(p.proxyId);
  if (!p.proxyId) issues.push("Tanpa proxy");
  else if (px && px.status === "Mati") issues.push("Proxy mati");
  if (!p.recoveryEmail && !p.phone) issues.push("Tanpa pemulihan");
  if (["Checkpoint", "2FA Gagal", "Proxy Gagal", "Salah Password"].includes(p.sessionStatus)) {
    issues.push(p.sessionStatus);
  }
  if (p.lastOpened) {
    const idleDays = Math.floor((Date.now() - new Date(p.lastOpened).getTime()) / 864e5);
    if (idleDays > 14) issues.push(`Jarang dibuka (${idleDays}h)`);
  }
  const maxAge = Number(state.settings.passwordMaxAgeDays || 0);
  if (maxAge > 0 && p.password) {
    const ref = p.securityUpdatedAt || p.createdAt;
    if (ref) {
      const ageDays = Math.floor((Date.now() - new Date(ref).getTime()) / 864e5);
      if (ageDays >= maxAge) issues.push(`PW berumur ${ageDays}h`);
    }
  }
  return {
    ready: issues.length === 0,
    score: Math.max(0, 100 - issues.length * 15),
    issues,
  };
}

const WINDOW_SIZE_PRESETS = [
  ["", "Ikuti Bawaan"],
  ["1280,800", "Desktop (1280×800)"],
  ["1366,768", "Laptop (1366×768)"],
  ["1920,1080", "Full HD (1920×1080)"],
  ["1024,768", "Ringkas (1024×768)"],
  ["412,915", "Mobile (412×915)"],
  ["390,844", "Mobile Kecil (390×844)"],
];

function normalizeWindowSize(val) {
  const m = String(val || "").trim().match(/^(\d{3,4})\s*[,xX×]\s*(\d{3,4})$/);
  return m ? `${m[1]},${m[2]}` : "";
}

function resolveProfileWindowSize(p) {
  const custom = normalizeWindowSize(p && p.windowSize);
  if (custom) return custom;
  return normalizeWindowSize(state.settings.chromeWindowSize);
}

function generateStrongPassword(len) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*_-";
  const length = len || 16;
  const arr = new Uint32Array(length);
  if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
  else for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * chars.length);
  let out = "";
  for (let i = 0; i < length; i++) out += chars[arr[i] % chars.length];
  return out;
}

function spinText(tpl) {
  let out = String(tpl || "");
  let guard = 0;
  while (/\{[^{}]+\}/.test(out) && guard++ < 20) {
    out = out.replace(/\{([^{}]+)\}/g, (_m, opts) => {
      const choices = opts.split("|");
      return choices[Math.floor(Math.random() * choices.length)] || "";
    });
  }
  return out.trim();
}

function secretBadges(p) {
  const tags = [];
  if (p.password) tags.push('<span class="badge sec">PW</span>');
  if (p.twofaSecret) tags.push('<span class="badge sec">2FA</span>');
  if (p.sessionCookie) tags.push('<span class="badge sec">Cookie</span>');
  if (p.accessToken) tags.push('<span class="badge sec">Token</span>');
  return tags.length ? `<div class="secret-badges">${tags.join("")}</div>` : '<span class="muted small">—</span>';
}

function maskVal(val) {
  if (!val) return "";
  return "•".repeat(Math.min(18, Math.max(8, val.length)));
}

function proxyFullString(px) {
  if (!px) return "";
  if (px.username && px.password) return `${px.host}:${px.port}:${px.username}:${px.password}`;
  if (px.username) return `${px.username}@${px.host}:${px.port}`;
  return `${px.host}:${px.port}`;
}

function defaultLoginUrl(platform) {
  if (platform === "Gmail") return "https://accounts.google.com/";
  if (platform === "TikTok") return "https://www.tiktok.com/login";
  return "https://www.facebook.com/";
}

function safeSlug(s, fallback) {
  const out = String(s || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return out || String(fallback || "profil");
}

function safeArg(s) {
  return String(s || "").replace(/["'`$&|;<>%\r\n]/g, "");
}

function buildChromeCmd(p, osType) {
  const os = osType || state.settings.launcherOs || "windows";
  const baseDir = safeArg((state.settings.chromeProfilesDir || (os === "windows" ? "C:\\ChromeProfiles" : "$HOME/ChromeProfiles")).trim());
  const sep = os === "windows" ? "\\" : "/";
  const slug = safeSlug(p.name || p.uid, p.id);
  const profileDir = baseDir.replace(/[\\/]+$/, "") + sep + slug;
  const px = proxyById(p.proxyId);
  const proxyArg = px
    ? ` --proxy-server="${safeArg((px.type === "SOCKS5" ? "socks5" : px.type === "HTTPS" ? "https" : "http") + "://" + px.host + ":" + px.port)}"`
    : "";
  const winSize = safeArg(resolveProfileWindowSize(p)).replace(/[^0-9,]/g, "");
  const winArg = /^\d+,\d+$/.test(winSize) ? ` --window-size=${winSize}` : "";
  const lang = safeArg((state.settings.chromeLang || "").trim()).replace(/[^a-zA-Z0-9_-]/g, "");
  const langArg = lang ? ` --lang=${lang}` : "";
  const targetUrl = safeArg(normalizeUrl(p.url) || defaultLoginUrl(p.platform));
  const extra = profileExtraUrls(p).map(u => `"${safeArg(u)}"`).join(" ");
  const flags = `--user-data-dir="${profileDir}" --profile-directory="Default" --no-first-run${winArg}${langArg}${proxyArg} "${targetUrl}"${extra ? " " + extra : ""}`;
  if (os === "windows") return `start "" "chrome.exe" ${flags}`;
  return `google-chrome ${flags} >/dev/null 2>&1 &`;
}

function buildChromeLauncherScript(list) {
  const os = state.settings.launcherOs || "windows";
  const lines = os === "windows"
    ? ["@echo off", "REM Kelola Akun - Peluncur Profil Chrome Terpisah"]
    : ["#!/usr/bin/env bash", "# Kelola Akun - Peluncur Profil Chrome Terpisah"];
  for (const p of list) {
    lines.push(buildChromeCmd(p, os));
  }
  return {
    ext: os === "windows" ? "bat" : "sh",
    content: lines.join(os === "windows" ? "\r\n" : "\n") + "\n",
  };
}

async function runnerRequest(endpoint, method, body) {
  const base = (state.settings.runnerUrl || "http://127.0.0.1:4789").trim().replace(/\/+$/, "");
  const key = (state.settings.runnerKey || "").trim();
  const headers = { "X-Runner-Key": key };
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(base + endpoint, {
    method: method || "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || ("HTTP " + res.status));
  }
  return data;
}

function applyDetectedSessions(activeProfiles) {
  const liveMap = {};
  let changed = false;
  const newlyDetected = [];
  for (const item of activeProfiles || []) {
    if (!item || !item.profileId) continue;
    if (item.authenticated) {
      liveMap[item.profileId] = {
        authenticated: true,
        cUser: item.cUser || "",
        detectedCookies: item.detectedCookies || [],
      };
      const p = profileById(item.profileId);
      if (p) {
        const hadStatus = p.sessionStatus === "Aktif";
        const prevCUser = p.detectedCUser || "";
        const newCUser = item.cUser || "";
        if (!hadStatus || (newCUser && prevCUser !== newCUser) || !p.sessionDetectedAt) {
          p.sessionStatus = "Aktif";
          if (newCUser) p.detectedCUser = newCUser;
          if (!p.uid && newCUser && p.platform === "Facebook") p.uid = newCUser;
          p.sessionDetectedAt = new Date().toISOString();
          log("Sesi Login Terdeteksi", `${p.name}${newCUser ? " (c_user: " + newCUser + ")" : ""}`);
          newlyDetected.push(`${p.name}${newCUser ? " (" + newCUser + ")" : ""}`);
          changed = true;
        }
      }
    }
  }
  runnerState.liveSessions = liveMap;
  if (changed) save();
  return { changed, newlyDetected };
}

async function syncRunnerStatus(showToast, checkSessions, background, includeSizes) {
  try {
    const qBase = encodeURIComponent(state.settings.chromeProfilesDir || "");
    const qSess = checkSessions ? "&checkSessions=1" : "";
    const qSize = includeSizes ? "&includeSizes=1" : "";
    const data = await runnerRequest("/api/status?baseDir=" + qBase + qSess + qSize, "GET");
    const prevIds = runnerState.activeIds;
    const nextList = data.activeProfiles || [];
    const nextIds = new Set(nextList.map(x => x.profileId));
    const listChanged = prevIds.size !== nextIds.size || [...nextIds].some(id => !prevIds.has(id));
    runnerState = {
      connected: true,
      chromeFound: !!data.chromeFound,
      chromePath: data.chromePath || "",
      platform: data.platform || "",
      defaultBaseDir: data.defaultBaseDir || "",
      activeIds: nextIds,
      activeList: nextList,
      diskProfiles: data.diskProfiles || {},
      liveSessions: runnerState.liveSessions || {},
      error: "",
    };
    const sessRes = checkSessions ? applyDetectedSessions(nextList) : { changed: false, newlyDetected: [] };
    if (sessRes.newlyDetected.length) {
      toast("Sesi login terdeteksi: " + sessRes.newlyDetected.join(", "));
    } else if (showToast) {
      const authCount = Object.keys(runnerState.liveSessions).length;
      toast(includeSizes
        ? "Ukuran folder disk profil diperbarui."
        : (checkSessions
          ? `Status Runner disegarkan (${authCount} sesi terdeteksi aktif).`
          : "Runner Lokal terhubung."));
    }
    if (!background || sessRes.changed || listChanged) render();
  } catch (err) {
    let msg = err.message || "Gagal terhubung ke Runner Lokal.";
    const inIframe = typeof window !== "undefined" && window.self !== window.top;
    if (/failed to fetch|load failed|networkerror/i.test(msg)) {
      msg = inIframe
        ? "Browser memblokir koneksi ke http://127.0.0.1:4789 dari dalam iframe preview. Klik 'Unduh kelola-akun-desktop.js (1 File)', jalankan di Terminal, lalu buka http://127.0.0.1:4789 langsung di tab Chrome/Safari."
        : "Tidak dapat menjangkau Runner Lokal. Pastikan 'node kelola-akun-desktop.js' (atau 'node kelola-runner.js') sedang berjalan di Terminal.";
    }
    runnerState = {
      connected: false,
      chromeFound: false,
      chromePath: "",
      platform: "",
      defaultBaseDir: "",
      activeIds: new Set(),
      activeList: [],
      diskProfiles: {},
      liveSessions: {},
      error: msg,
    };
    if (showToast) toast("Gagal terhubung ke Runner Lokal.");
    if (!background) render();
  }
}

async function launchProfileInRunner(p, tileOpts) {
  if (!p) return;
  const px = proxyById(p.proxyId);
  try {
    const slug = safeSlug(p.name || p.uid, p.id);
    const res = await runnerRequest("/api/launch", "POST", {
      profileId: p.id,
      slug,
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),
      urls: profileExtraUrls(p),
      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,
      windowSize: (tileOpts && tileOpts.windowSize) || resolveProfileWindowSize(p),
      windowPosition: (tileOpts && tileOpts.windowPosition) || "",
      lang: state.settings.chromeLang || "",
    });
    runnerState.connected = true;
    runnerState.activeIds.add(p.id);
    runnerState.diskProfiles[slug] = { exists: true, hasSession: true, path: res.profileDir };
    p.lastOpened = new Date().toISOString();
    p.openCount = (p.openCount || 0) + 1;
    if (p.sessionStatus === "Belum Login" || p.sessionStatus === "Ditutup") p.sessionStatus = "Aktif";
    addProfileHistory(p, "Jalankan Chrome di Runner");
    log("Jalankan di Runner Lokal", `${p.name} (PID ${res.pid})`);
    save();
    toast(`Chrome terpisah dibuka untuk ${p.name} (PID ${res.pid}).`);
    render();
  } catch (err) {
    toast("Runner gagal membuka profil: " + err.message);
  }
}

async function autoLoginProfileInRunner(p, tileOpts) {
  if (!p) return;
  const px = proxyById(p.proxyId);
  const slug = safeSlug(p.name || p.uid, p.id);
  const identifier = (p.platform === "Gmail" ? (p.email || p.uid) : (p.uid || p.email)) || "";
  if (!p.sessionCookie && !p.password && !identifier) {
    toast("Isi minimal UID/Email + Password atau Cookie Sesi di profil sebelum Auto-Login.");
    return;
  }
  toast(`Memulai Auto-Login untuk ${p.name}…`);
  try {
    const res = await runnerRequest("/api/auto-login", "POST", {
      profileId: p.id,
      slug,
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),
      urls: profileExtraUrls(p),
      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,
      windowSize: (tileOpts && tileOpts.windowSize) || resolveProfileWindowSize(p),
      windowPosition: (tileOpts && tileOpts.windowPosition) || "",
      lang: state.settings.chromeLang || "",
      useCookie: state.settings.autoLoginUseCookie !== false,
      credentials: {
        platform: p.platform,
        identifier,
        uid: p.uid || "",
        email: p.email || "",
        password: p.password || "",
        twofaSecret: p.twofaSecret || "",
        sessionCookie: p.sessionCookie || "",
      },
    });
    runnerState.connected = true;
    runnerState.activeIds.add(p.id);
    runnerState.diskProfiles[slug] = { exists: true, hasSession: true, path: res.profileDir };
    p.lastOpened = new Date().toISOString();
    p.openCount = (p.openCount || 0) + 1;
    if (res.authenticated) {
      runnerState.liveSessions[p.id] = {
        authenticated: true,
        cUser: res.cUser || "",
        detectedCookies: res.detectedCookies || [],
      };
      if (res.cUser) {
        p.detectedCUser = res.cUser;
        if (!p.uid && p.platform === "Facebook") p.uid = res.cUser;
      }
      p.sessionDetectedAt = new Date().toISOString();
    }
    if (res.status === "logged_in" || res.status === "cookie_applied" || res.status === "submitted_login") {
      p.sessionStatus = "Aktif";
    } else if (res.status === "wrong_password") {
      p.sessionStatus = "Salah Password";
    } else if (res.status === "wrong_2fa" || res.status === "needs_2fa") {
      p.sessionStatus = "2FA Gagal";
    } else if (res.status === "needs_manual") {
      p.sessionStatus = "Checkpoint";
    }
    addProfileHistory(p, `Auto-Login: ${res.status || "selesai"}${res.cUser ? " (" + res.cUser + ")" : ""}`);
    log("Auto-Login Runner", `${p.name} — ${res.status || "selesai"}${res.cUser ? " (c_user: " + res.cUser + ")" : ""}`);
    save();
    toast(res.message || `Auto-Login dijalankan untuk ${p.name}.`);
    render();
  } catch (err) {
    toast("Auto-Login gagal: " + err.message);
  }
}

async function pullCookiesInRunner(p) {
  if (!p) return;
  const px = proxyById(p.proxyId);
  const slug = safeSlug(p.name || p.uid, p.id);
  toast(`Menarik cookie sesi Chrome untuk ${p.name}…`);
  try {
    const res = await runnerRequest("/api/pull-cookies", "POST", {
      profileId: p.id,
      slug,
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
      platform: p.platform,
      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),
      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,
      windowSize: resolveProfileWindowSize(p),
      lang: state.settings.chromeLang || "",
    });
    runnerState.connected = true;
    runnerState.activeIds.add(p.id);
    if (res.count > 0 && res.cookiesJson) {
      p.sessionCookie = res.cookiesJson;
      if (res.authenticated) {
        p.sessionStatus = "Aktif";
        p.sessionDetectedAt = new Date().toISOString();
        if (res.cUser) {
          p.detectedCUser = res.cUser;
          if (!p.uid && p.platform === "Facebook") p.uid = res.cUser;
        }
      }
      addProfileHistory(p, `Tarik & backup ${res.count} cookie dari Chrome`);
      log("Tarik Cookie Chrome", `${p.name} (${res.count} cookie${res.cUser ? ", c_user: " + res.cUser : ""})`);
      save();
    }
    toast(res.message || "Tarik cookie selesai.");
    render();
  } catch (err) {
    toast("Gagal menarik cookie: " + err.message);
  }
}

async function prepareQueueUploadInRunner(q) {
  if (!q) return;
  const p = profileById(q.profileId);
  if (!p) { toast("Pilih profil tujuan di item antrean ini terlebih dahulu."); return; }
  if (!(q.mediaPath || "").trim()) { toast("Isi Path Media (video/gambar lokal) di antrean terlebih dahulu."); return; }
  const px = proxyById(p.proxyId);
  const slug = safeSlug(p.name || p.uid, p.id);
  toast(`Menyiapkan upload "${q.title}" di Chrome (${p.name})…`);
  try {
    const res = await runnerRequest("/api/prepare-upload", "POST", {
      profileId: p.id,
      slug,
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
      platform: p.platform,
      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),
      uploadUrl: q.uploadUrl ? normalizeUrl(q.uploadUrl) : "",
      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,
      windowSize: resolveProfileWindowSize(p),
      lang: state.settings.chromeLang || "",
      mediaPath: q.mediaPath.trim(),
      captionText: [q.caption, q.hashtags].filter(Boolean).join("\n"),
    });
    runnerState.connected = true;
    runnerState.activeIds.add(p.id);
    addProfileHistory(p, `Siapkan upload antrean: ${q.title}`);
    log("Siapkan Upload Konten", `${q.title} → ${p.name}`);
    save();
    toast(res.message || "Upload disiapkan di Chrome.");
    render();
  } catch (err) {
    toast("Gagal menyiapkan upload: " + err.message);
  }
}

async function deleteDiskProfileInRunner(slug) {
  if (!slug || !confirm(`Hapus permanen folder disk "${slug}" dari komputer Anda? Sesi Chrome di folder ini akan terhapus.`)) return;
  try {
    await runnerRequest("/api/delete-disk-profile", "POST", {
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
      slug,
    });
    if (runnerState.diskProfiles) delete runnerState.diskProfiles[slug];
    log("Hapus Folder Disk Profil", slug);
    save();
    toast(`Folder "${slug}" dihapus dari disk.`);
    render();
  } catch (err) {
    toast("Gagal menghapus folder disk: " + err.message);
  }
}

async function fillProfileInfoInRunner(p, overrideInfo) {
  if (!p) return;
  const px = proxyById(p.proxyId);
  const slug = safeSlug(p.name || p.uid, p.id);
  const info = Object.assign({
    firstName: p.firstName || "",
    lastName: p.lastName || "",
    bio: p.bio || "",
    hometown: p.hometown || "",
    currentCity: p.currentCity || "",
    work: p.work || "",
    website: p.website || "",
  }, overrideInfo || {});
  if (!Object.values(info).some(v => String(v || "").trim())) {
    toast(`Isi minimal satu data info profil (nama/bio/kota/pekerjaan/web) untuk ${p.name}.`);
    return;
  }
  toast(`Mengisi info profil untuk ${p.name}…`);
  try {
    const res = await runnerRequest("/api/fill-profile-info", "POST", {
      profileId: p.id,
      slug,
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
      platform: p.platform,
      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),
      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,
      windowSize: resolveProfileWindowSize(p),
      lang: state.settings.chromeLang || "",
      info,
    });
    runnerState.connected = true;
    runnerState.activeIds.add(p.id);
    if (res.authenticated) {
      p.sessionStatus = "Aktif";
      if (res.cUser) p.detectedCUser = res.cUser;
      p.sessionDetectedAt = new Date().toISOString();
    }
    const ff = res.filledFields || [];
    if (ff.length) {
      const nextSync = Object.assign({ foto: false, sampul: false, nama: false, bio: false }, p.syncCheck || {});
      if (ff.some(x => /nama/i.test(x))) nextSync.nama = true;
      if (ff.some(x => /bio/i.test(x))) nextSync.bio = true;
      p.syncCheck = nextSync;
      if (Object.values(p.syncCheck).every(Boolean)) p.lastSync = new Date().toISOString();
    }
    log("Auto Isi Info Profil", `${p.name}${ff.length ? " (" + ff.join(", ") + ")" : ""}`);
    save();
    toast(res.message || `Info profil diproses untuk ${p.name}.`);
    render();
  } catch (err) {
    toast("Gagal mengisi info profil: " + err.message);
  }
}

async function uploadAvatarInRunner(p, overridePath) {
  if (!p) return;
  const px = proxyById(p.proxyId);
  const slug = safeSlug(p.name || p.uid, p.id);
  const picked = pendingAvatarFiles.get(p.id);
  const photoPath = typeof overridePath === "string" ? overridePath.trim() : (p.photoFolder || "").trim();
  if (!picked && !photoPath) {
    toast(`Isi Folder/File Foto Profil atau pilih gambar dari PC untuk ${p.name}.`);
    return;
  }
  toast(`Memasang foto profil untuk ${p.name}…`);
  try {
    const res = await runnerRequest("/api/upload-avatar", "POST", {
      profileId: p.id,
      slug,
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
      platform: p.platform,
      url: normalizeUrl(p.url) || defaultLoginUrl(p.platform),
      proxy: px ? { type: px.type, host: px.host, port: px.port } : null,
      windowSize: resolveProfileWindowSize(p),
      lang: state.settings.chromeLang || "",
      photoPath,
      photoBase64: picked ? picked.base64 : "",
      photoName: picked ? picked.name : "",
      randomFromFolder: randomAvatarFromFolder,
    });
    runnerState.connected = true;
    runnerState.activeIds.add(p.id);
    runnerState.diskProfiles[slug] = { exists: true, hasSession: true, path: res.profileDir };
    if (res.status === "uploaded") {
      p.syncCheck = Object.assign({ foto: false, sampul: false, nama: false, bio: false }, p.syncCheck || {}, { foto: true });
      if (Object.values(p.syncCheck).every(Boolean)) p.lastSync = new Date().toISOString();
      pendingAvatarFiles.delete(p.id);
    }
    log("Auto Tambah Foto Profil", `${p.name} (${res.fileName || res.status})`);
    save();
    toast(res.message || `Foto profil diproses untuk ${p.name}.`);
    render();
  } catch (err) {
    toast("Gagal pasang foto profil: " + err.message);
  }
}

async function stopProfileInRunner(p) {
  if (!p) return;
  try {
    await runnerRequest("/api/stop", "POST", { profileId: p.id });
    runnerState.activeIds.delete(p.id);
    p.sessionStatus = "Ditutup";
    log("Tutup di Runner Lokal", p.name);
    save();
    toast(`Profil ${p.name} ditutup.`);
    render();
  } catch (err) {
    toast("Gagal menutup profil di Runner: " + err.message);
  }
}

async function openProfileFolderInRunner(p) {
  if (!p) return;
  try {
    const res = await runnerRequest("/api/open-folder", "POST", {
      profileId: p.id,
      slug: safeSlug(p.name || p.uid, p.id),
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
    });
    toast("Membuka folder: " + res.profileDir);
  } catch (err) {
    toast("Gagal membuka folder: " + err.message);
  }
}

async function clearProfileCacheInRunner(p) {
  if (!p) return;
  try {
    const res = await runnerRequest("/api/clear-cache", "POST", {
      profileId: p.id,
      slug: safeSlug(p.name || p.uid, p.id),
      baseDir: state.settings.chromeProfilesDir || runnerState.defaultBaseDir || "",
    });
    log("Bersihkan cache Chrome", `${p.name} (${res.freedMb || 0} MB)`);
    save();
    toast(`Cache dibersihkan (${res.freedMb || 0} MB). Cookie login tetap aman.`);
    render();
  } catch (err) {
    toast("Gagal membersihkan cache: " + err.message);
  }
}

/* ---------- Render ---------- */
const TITLES = {
  kontrol: ["Pusat Kontrol", "Kelola profil Gmail, Facebook, TikTok, dan brankas rahasia lokal."],
  akun: ["Data Akun", "Daftar profil beserta brankas password, secret 2FA, cookie sesi, dan token akses."],
  browser: ["Profil Browser", "Jalankan profil Chrome terpisah via Runner Lokal atau salin cepat kredensial."],
  foto: ["Foto & Info Profil", "Catat folder foto/sampul, nama, bio, dan checklist sinkron manual."],
  antrean: ["Antrean & Log", "Rencanakan konten dan lihat riwayat aktivitas."],
  proxy: ["Proxy", "Pool proxy beserta username, password proxy lokal, dan uji koneksi via Runner."],
  pengaturan: ["Pengaturan", "Brankas enkripsi AES-GCM, tema, bawaan, backup, dan ekspor/impor."],
  runner: ["Runner Lokal", "Hubungkan atau unduh runner desktop lokal (kelola-runner.js) untuk membuka profil Chrome terpisah di PC Anda."],
};

function renderVaultSide() {
  const el = document.getElementById("vaultSide");
  if (!el) return;
  if (!vaultMeta.enabled) {
    el.innerHTML = `<div class="vault-bar">
      <div><strong>Brankas:</strong> <span class="badge warn">Belum Dikunci</span></div>
      <div class="muted">Aktifkan Master Password di Pengaturan untuk mengenkripsi semua rahasia di localStorage.</div>
    </div>`;
    return;
  }
  el.innerHTML = `<div class="vault-bar">
    <div><strong>Brankas AES-GCM:</strong> ${vaultMeta.locked
      ? '<span class="badge bad">Terkunci</span>'
      : '<span class="badge ok">Terbuka</span>'}</div>
    ${vaultMeta.locked ? "" : `<button class="btn small" id="lockNowBtn" type="button">Kunci Brankas</button>`}
  </div>`;
}

function viewLockScreen() {
  return `<div class="panel lock-wrap">
    <h2>Brankas Terkunci</h2>
    <p class="small muted">Data profil dan seluruh rahasia akun (password, secret 2FA, cookie, token, password proxy)
    sedang terenkripsi AES-GCM di browser ini.</p>
    <form id="unlockVaultForm">
      <label>Master Password
        <input type="password" id="unlockPass" required autocomplete="current-password" placeholder="Masukkan Master Password">
      </label>
      <div class="toolbar" style="margin-top:12px">
        <button class="btn primary" type="submit">Buka Brankas</button>
      </div>
    </form>
    <div style="margin-top:16px;border-top:1px solid var(--line);padding-top:12px">
      <p class="small muted">Lupa Master Password? Enkripsi AES-GCM tidak bisa dipulihkan tanpa password.</p>
      <button class="btn small danger" id="resetLockedBtn" type="button">Hapus Data Terkunci &amp; Mulai Ulang</button>
    </div>
  </div>`;
}

function renderModal() {
  const root = document.getElementById("modalRoot");
  if (!root) return;
  if (!modalProfileId || vaultMeta.locked) {
    root.innerHTML = "";
    return;
  }
  const p = profileById(modalProfileId);
  if (!p) {
    modalProfileId = null;
    root.innerHTML = "";
    return;
  }
  const px = proxyById(p.proxyId);
  const row = (key, label, value, extraHtml) => {
    const shown = modalRevealed.has(key);
    const hasVal = !!value;
    return `<div class="secret-row">
      <div class="secret-row-head">
        <strong>${esc(label)}</strong>
        <div class="row-actions">
          ${hasVal ? `<button class="btn small" type="button" data-mact="toggle" data-key="${key}">${shown ? "Sembunyikan" : "Tampilkan"}</button>` : ""}
          ${hasVal ? `<button class="btn small primary" type="button" data-mact="copy" data-key="${key}">Salin</button>` : ""}
        </div>
      </div>
      <div class="secret-val mono">${hasVal ? esc(shown ? value : maskVal(value)) : '<span class="muted">Belum disimpan</span>'}</div>
      ${extraHtml || ""}
    </div>`;
  };
  const totpBlock = p.twofaSecret
    ? `<div class="toolbar" style="margin-top:8px;margin-bottom:0">
        <span class="small muted">Kode 2FA Saat Ini:</span>
        <span data-totp-secret="${esc(p.twofaSecret)}"><span class="muted small">Menghitung…</span></span>
        <button class="btn small primary" type="button" data-mact="copyTotp">Salin Kode 2FA</button>
      </div>`
    : "";
  const proxyBlock = px ? `<div class="secret-row">
      <div class="secret-row-head">
        <strong>Proxy Terpasang (${esc(px.label || px.type)})</strong>
        <div class="row-actions">
          ${px.password ? `<button class="btn small" type="button" data-mact="toggle" data-key="proxyPw">${modalRevealed.has("proxyPw") ? "Sembunyikan PW" : "Tampilkan PW"}</button>` : ""}
          <button class="btn small" type="button" data-mact="copyProxyHost">Salin Host:Port</button>
          ${(px.username || px.password) ? `<button class="btn small primary" type="button" data-mact="copyProxyFull">Salin Lengkap</button>` : ""}
        </div>
      </div>
      <div class="secret-val mono">${esc(px.type)} ${esc(px.host)}:${esc(px.port)}${px.username ? ` · User: ${esc(px.username)}` : ""}${px.password ? ` · PW: ${esc(modalRevealed.has("proxyPw") ? px.password : maskVal(px.password))}` : ""}</div>
    </div>` : "";

  root.innerHTML = `<div class="modal-backdrop" id="modalBackdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-label="Rahasia Akun">
      <div class="modal-head">
        <div>
          <h2>Rahasia Akun: ${esc(p.name)}</h2>
          <div class="small muted">${platformBadge(p.platform)} ${esc(p.uid || p.email || "")}</div>
        </div>
        <button class="btn small" type="button" id="closeModalBtn">Tutup</button>
      </div>
      ${row("password", "Password Akun (" + p.platform + ")", p.password)}
      ${row("twofaSecret", "Secret / Kunci 2FA TOTP", p.twofaSecret, totpBlock)}
      ${row("sessionCookie", "Cookie Sesi Login", p.sessionCookie)}
      ${row("accessToken", "Token Akses", p.accessToken)}
      ${(p.recoveryEmail || p.phone) ? `<div class="secret-row">
        <div class="secret-row-head"><strong>Pemulihan Akun</strong></div>
        <div class="secret-val small">${p.recoveryEmail ? `Email Pemulihan: <span class="mono">${esc(p.recoveryEmail)}</span>` : ""} ${p.phone ? `· HP: <span class="mono">${esc(p.phone)}</span>` : ""}</div>
      </div>` : ""}
      ${proxyBlock}
      ${Array.isArray(p.history) && p.history.length ? `<div class="secret-row">
        <div class="secret-row-head"><strong>Riwayat Perubahan &amp; Aktivitas Akun (${p.history.length})</strong></div>
        <ul class="tight small" style="margin:4px 0 0;padding-left:16px">
          ${p.history.slice(0, 8).map(h => `<li><span class="muted">${fmtDate(h.time)}</span> — ${esc(h.text)}</li>`).join("")}
        </ul>
      </div>` : ""}
      <div class="toolbar" style="margin-top:12px;margin-bottom:0">
        <button class="btn" type="button" id="modalEditBtn">Edit Profil &amp; Rahasia</button>
        ${runnerState.connected ? `<button class="btn primary" type="button" id="modalAutoLoginBtn">Auto-Login (Runner)</button>` : ""}
        ${runnerState.connected ? `<button class="btn" type="button" id="modalPullCookiesBtn">Tarik Cookie dari Chrome</button>` : ""}
        ${runnerState.connected ? `<button class="btn" type="button" id="modalLaunchRunnerBtn">Buka Chrome Saja</button>` : ""}
        ${p.url ? `<button class="btn" type="button" id="modalOpenBtn">Buka URL Profil</button>` : ""}
      </div>
    </div>
  </div>`;
  refreshTotpWidgets();
}

function render() {
  document.body.classList.toggle("theme-hijau", state.settings.theme === "hijau");
  document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  document.getElementById("pageTitle").textContent = vaultMeta.locked ? "Brankas Terkunci" : TITLES[view][0];
  document.getElementById("pageSub").textContent = vaultMeta.locked
    ? "Masukkan Master Password untuk mengakses profil dan rahasia akun."
    : TITLES[view][1];
  renderVaultSide();
  document.getElementById("sideStat").textContent = vaultMeta.locked
    ? "Brankas terkunci"
    : (`Total ${state.profiles.length} profil · FB ${state.profiles.filter(p => p.platform === "Facebook").length}` +
      ` · TikTok ${state.profiles.filter(p => p.platform === "TikTok").length}` +
      ` · Gmail ${state.profiles.filter(p => p.platform === "Gmail").length}`);
  const app = document.getElementById("app");
  if (vaultMeta.locked) {
    app.innerHTML = viewLockScreen();
  } else {
    app.innerHTML = { kontrol: viewKontrol, akun: viewAkun, browser: viewBrowser, foto: viewFoto,
                      antrean: viewAntrean, proxy: viewProxy, pengaturan: viewPengaturan, runner: viewRunner }[view]();
  }
  renderModal();
  bind();
  refreshTotpWidgets();
}

function warnings() {
  const w = [];
  const noUrl = state.profiles.filter(p => !p.url).length;
  const noProxy = state.profiles.filter(p => !p.proxyId).length;
  const twofa = state.profiles.filter(p => !p.twofaSecret && /belum/i.test(p.twofaReminder || "")).length;
  const manual = state.profiles.filter(p => ["Checkpoint", "2FA Gagal", "Proxy Gagal", "Salah Password"].includes(p.sessionStatus)).length;
  const soon = Date.now() + 7 * 864e5;
  const expiring = state.proxies.filter(p => p.expiry && new Date(p.expiry).getTime() <= soon).length;
  const overdue = state.queue.filter(q => q.status !== "Terposting" && q.schedule && new Date(q.schedule).getTime() < Date.now()).length;
  const noRecovery = state.profiles.filter(p => !p.recoveryEmail && !p.phone).length;
  const maxAge = Number(state.settings.passwordMaxAgeDays || 0);
  const oldPasswords = maxAge > 0 ? state.profiles.filter(p => {
    if (!p.password) return false;
    const ref = p.securityUpdatedAt || p.createdAt;
    return ref && Math.floor((Date.now() - new Date(ref).getTime()) / 864e5) >= maxAge;
  }).length : 0;
  const hasSecrets = state.profiles.some(p => p.password || p.twofaSecret || p.sessionCookie || p.accessToken) ||
                     state.proxies.some(px => px.password);
  if (noUrl) w.push(`${noUrl} profil tanpa URL`);
  if (noProxy) w.push(`${noProxy} profil tanpa proxy`);
  if (twofa) w.push(`${twofa} profil 2FA belum aktif/belum dicatat`);
  if (noRecovery) w.push(`${noRecovery} profil belum punya email pemulihan/nomor HP`);
  if (oldPasswords) w.push(`${oldPasswords} profil perlu rotasi password (umur ≥ ${maxAge} hari)`);
  if (manual) w.push(`${manual} profil perlu aksi manual (checkpoint/gagal)`);
  if (expiring) w.push(`${expiring} proxy kedaluwarsa atau ≤7 hari lagi`);
  if (overdue) w.push(`${overdue} antrean konten terlambat`);
  if (hasSecrets && !vaultMeta.enabled) w.push("Ada rahasia akun tersimpan namun Brankas Master Password (AES-GCM) belum diaktifkan di Pengaturan");
  return w;
}

function viewKontrol() {
  const aktif = state.profiles.filter(p => p.sessionStatus === "Aktif").length;
  const manual = state.profiles.filter(p => ["Checkpoint", "2FA Gagal", "Proxy Gagal", "Salah Password"].includes(p.sessionStatus)).length;
  const antrean = state.queue.filter(q => q.status !== "Terposting").length;
  const proxyAktif = state.proxies.filter(p => p.status === "Aktif").length;
  const withSecret = state.profiles.filter(p => p.password || p.twofaSecret || p.sessionCookie || p.accessToken).length;
  const audited = state.profiles.map(p => ({ p, audit: auditProfile(p) }));
  const readyAccounts = audited.filter(x => x.audit.ready).length;
  const needFixAccounts = audited.length - readyAccounts;
  const favs = state.profiles.filter(p => p.favorite);
  const upcoming = state.queue.filter(q => q.status !== "Terposting")
    .sort((a, b) => (a.schedule || "9999") < (b.schedule || "9999") ? -1 : 1).slice(0, 5);
  const w = warnings();
  const loggedCUsers = state.profiles.filter(p => p.detectedCUser || (runnerState.liveSessions && runnerState.liveSessions[p.id]));
  return `
  <div class="cards">
    <div class="card"><div class="num">${state.profiles.length}</div><div class="lbl">Total Akun</div></div>
    <div class="card"><div class="num">${aktif}</div><div class="lbl">Sesi Aktif</div></div>
    <div class="card"><div class="num">${readyAccounts}</div><div class="lbl">Akun Siap Pakai</div></div>
    <div class="card"><div class="num">${needFixAccounts}</div><div class="lbl">Perlu Perbaikan</div></div>
    <div class="card"><div class="num">${withSecret}</div><div class="lbl">Punya Rahasia</div></div>
    <div class="card"><div class="num">${antrean}</div><div class="lbl">Antrean Konten</div></div>
    <div class="card"><div class="num">${proxyAktif}/${state.proxies.length}</div><div class="lbl">Proxy Aktif / Total</div></div>
  </div>
  <div class="panel"><h2>Ringkasan Platform &amp; Audit Kesehatan</h2>
    <div class="toolbar" style="margin-bottom:0">
      <span class="badge fb">Facebook: ${state.profiles.filter(p => p.platform === "Facebook").length}</span>
      <span class="badge tt">TikTok: ${state.profiles.filter(p => p.platform === "TikTok").length}</span>
      <span class="badge gm">Gmail: ${state.profiles.filter(p => p.platform === "Gmail").length}</span>
      <span class="badge ${runnerState.connected ? "ok" : "warn"}">Runner Lokal: ${runnerState.connected ? "Terhubung (" + runnerState.activeList.length + " aktif)" : "Belum Terhubung"}</span>
      <span class="badge ${vaultMeta.enabled ? "ok" : "warn"}">Brankas AES-GCM: ${vaultMeta.enabled ? "Aktif" : "Belum Aktif"}</span>
      <button class="btn small" id="filterReadyAccountsBtn" type="button">Lihat Siap Pakai (${readyAccounts})</button>
      <button class="btn small" id="filterNeedFixBtn" type="button">Lihat Perlu Perbaikan (${needFixAccounts})</button>
      ${runnerState.connected ? `<button class="btn small primary" id="checkSessionsBtn" type="button">Cek Sesi Aktif (c_user)</button>` : ""}
    </div>
  </div>
  ${loggedCUsers.length ? `<div class="panel"><h2>Sesi Login Terdeteksi (c_user / Cookie Auth)</h2>
    <div class="table-wrap"><table><thead><tr><th>Akun</th><th>Platform</th><th>Cookie c_user</th><th>Status</th><th>Terdeteksi</th></tr></thead><tbody>
    ${loggedCUsers.slice(0, 10).map(p => {
      const live = runnerState.liveSessions && runnerState.liveSessions[p.id];
      const cUser = (live && live.cUser) || p.detectedCUser || "";
      return `<tr>
        <td><strong>${esc(p.name)}</strong><div class="small muted">${esc(p.uid || p.email || "")}</div></td>
        <td>${platformBadge(p.platform)}</td>
        <td class="mono small">${cUser ? esc(cUser) : '<span class="badge sec">Cookie Auth Aktif</span>'}</td>
        <td>${statusBadge(p.sessionStatus)}${live ? ' <span class="badge ok">Live di Chrome</span>' : ""}</td>
        <td class="small">${fmtDate(p.sessionDetectedAt || p.lastOpened)}</td>
      </tr>`;
    }).join("")}
    </tbody></table></div>
  </div>` : ""}
  ${favs.length ? `<div class="panel"><h2>Akses Cepat Akun Favorit (★)</h2>
    <div class="table-wrap"><table><thead><tr><th>Akun</th><th>Platform</th><th>2FA Live</th><th>Status</th><th>Aksi Cepat</th></tr></thead><tbody>
    ${favs.slice(0, 8).map(p => `<tr>
      <td><strong>${esc(p.name)}</strong><div class="small muted">${esc(p.uid || p.email || "")}</div></td>
      <td>${platformBadge(p.platform)}</td>
      <td>${p.twofaSecret ? `<span data-totp-secret="${esc(p.twofaSecret)}"><span class="muted small">…</span></span>` : '<span class="muted small">—</span>'}</td>
      <td>${statusBadge(p.sessionStatus)}</td>
      <td><div class="row-actions">
        ${runnerState.connected
          ? `<button class="btn small primary" data-act="autoLoginRunner" data-id="${p.id}">Auto-Login</button>
             <button class="btn small" data-act="launchRunner" data-id="${p.id}">Buka Chrome</button>`
          : `<button class="btn small primary" data-act="open" data-id="${p.id}">Buka Tab</button>`}
        <button class="btn small" data-act="secrets" data-id="${p.id}">Rahasia</button>
        ${p.twofaSecret ? `<button class="btn small" data-act="copy2fa" data-id="${p.id}">Salin 2FA</button>` : ""}
      </div></td>
    </tr>`).join("")}
    </tbody></table></div>
  </div>` : ""}
  ${upcoming.length ? `<div class="panel"><h2>Jadwal Konten Terdekat</h2>
    <ul class="tight">${upcoming.map(q => {
      const p = profileById(q.profileId);
      return `<li><strong>${esc(q.title)}</strong> (${p ? esc(p.name) : "Tanpa profil"}) — <span class="small muted">${fmtDate(q.schedule)}</span> <span class="badge ${q.status === "Siap" ? "warn" : ""}">${esc(q.status)}</span></li>`;
    }).join("")}</ul>
  </div>` : ""}
  <div class="panel"><h2>Peringatan</h2>
    ${w.length ? `<ul class="tight">${w.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Tidak ada peringatan. Semua profil terlihat rapi.</p>`}
  </div>
  <div class="panel"><h2>Aktivitas Terbaru</h2>
    ${state.logs.length ? `<ul class="tight">${state.logs.slice(0, 10).map(l =>
      `<li><span class="muted small">${fmtDate(l.time)}</span> — <strong>${esc(l.action)}</strong> ${esc(l.detail)}</li>`).join("")}</ul>`
      : `<p class="muted">Belum ada aktivitas tercatat. Mulai dari menu Data Akun untuk menambah profil.</p>`}
  </div>`;
}

function filteredProfiles() {
  const list = state.profiles.filter(p => {
    if (filters.platform !== "Semua" && p.platform !== filters.platform) return false;
    if (filters.status !== "Semua" && p.sessionStatus !== filters.status) return false;
    if (filters.group !== "Semua" && (p.group || "") !== filters.group) return false;
    if (filters.proxy === "Tanpa Proxy" && p.proxyId) return false;
    if (filters.proxy !== "Semua" && filters.proxy !== "Tanpa Proxy" && p.proxyId !== filters.proxy) return false;
    if (filters.health && filters.health !== "Semua") {
      const a = auditProfile(p);
      if (filters.health === "Siap Pakai" && !a.ready) return false;
      if (filters.health === "Perlu Perbaikan" && a.ready) return false;
    }
    if (filters.q) {
      const hay = [p.name, p.uid, p.email, p.recoveryEmail, p.phone, p.group, p.category, p.note].join(" ").toLowerCase();
      if (!hay.includes(filters.q.toLowerCase())) return false;
    }
    return true;
  });
  const s = filters.sort || "terbaru";
  if (s === "nama") return [...list].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  if (s === "fav") return [...list].sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || (a.name || "").localeCompare(b.name || ""));
  if (s === "recent") return [...list].sort((a, b) => (b.lastOpened || "").localeCompare(a.lastOpened || ""));
  if (s === "issue") {
    const bad = x => ["Checkpoint", "2FA Gagal", "Proxy Gagal", "Salah Password"].includes(x.sessionStatus) ? 1 : 0;
    return [...list].sort((a, b) => bad(b) - bad(a));
  }
  return list;
}

function profileForm(p, draft) {
  const v = p || draft || newProfile();
  const isClone = !p && !!draft;
  const opts = (arr, cur) => arr.map(x => `<option ${x === cur ? "selected" : ""}>${esc(x)}</option>`).join("");
  return `<form id="profileForm" class="panel">
    <h2>${p ? "Edit Profil &amp; Rahasia" : (isClone ? "Duplikat Profil (Salinan Konfigurasi)" : "Tambah Profil")}</h2>
    <div class="form-grid">
      <label>Nama/Label*<input name="name" required value="${esc(v.name)}" placeholder="Contoh: Akun Utama"></label>
      <label>Platform<select name="platform">${opts(PLATFORMS, v.platform)}</select></label>
      <label>UID / Username<input name="uid" value="${esc(v.uid)}" placeholder="@username atau UID"></label>
      <label>Email terkait<input name="email" type="email" value="${esc(v.email)}" placeholder="nama@contoh.com"></label>
      <label>Email Pemulihan<input name="recoveryEmail" type="email" value="${esc(v.recoveryEmail || "")}" placeholder="cadangan@contoh.com"></label>
      <label>Nomor HP<input name="phone" value="${esc(v.phone || "")}" placeholder="+628..."></label>
      <label>Grup<input name="group" value="${esc(v.group)}" placeholder="Utama / Cadangan"></label>
      <label>Kategori<input name="category" value="${esc(v.category)}" placeholder="Fanspage / Pribadi"></label>
      <label>Browser<select name="browser">${opts(BROWSERS, v.browser)}</select></label>
      <label>Ukuran Jendela Chrome (opsional)
        <div class="input-row">
          <input id="pfWindowSize" name="windowSize" class="mono" value="${esc(v.windowSize || "")}" placeholder="${esc("Bawaan (" + (state.settings.chromeWindowSize || "otomatis") + ")")}">
          <select id="pfWinPreset" aria-label="Preset ukuran jendela">
            ${WINDOW_SIZE_PRESETS.map(([val, lbl]) => `<option value="${val}" ${(v.windowSize || "") === val ? "selected" : ""}>${esc(lbl)}</option>`).join("")}
          </select>
        </div>
      </label>
      <label>Status Sesi<select name="sessionStatus">${opts(SESSION_STATUSES, v.sessionStatus)}</select></label>
      <label>URL Profil Utama<input name="url" value="${esc(v.url)}" placeholder="facebook.com/namahalaman"></label>
      <label>2FA (status pengingat)<input name="twofaReminder" value="${esc(v.twofaReminder)}" placeholder="Aktif · HP / Belum aktif"></label>
      <label>Proxy<select name="proxyId"><option value="">Tanpa proxy</option>
        ${state.proxies.map(x => `<option value="${x.id}" ${x.id === v.proxyId ? "selected" : ""}>${esc(x.label || x.host + ":" + x.port)}</option>`).join("")}</select></label>
      <label>Catatan<input name="note" value="${esc(v.note)}"></label>
      <label style="grid-column:1 / -1">Tab Tambahan Otomatis (1 URL per baris, dibuka bersama Chrome)
        <textarea name="extraUrls" style="min-height:56px" placeholder="https://business.facebook.com/&#10;https://www.tiktok.com/tiktokstudio">${esc(v.extraUrls || "")}</textarea>
      </label>
    </div>
    <div class="secret-section">
      <h3>Rahasia Akun (Disimpan Lokal)</h3>
      <div class="form-grid">
        <label>Password Akun
          <div class="input-row">
            <input id="pfPassword" name="password" type="password" class="mono" autocomplete="new-password" value="${esc(v.password || "")}" placeholder="Password Facebook/TikTok/Gmail">
            <button class="btn small" type="button" data-toggle-input="pfPassword">Lihat</button>
            <button class="btn small" type="button" id="genPwBtn">Buat PW</button>
          </div>
        </label>
        <label>Secret / Kunci 2FA TOTP (Base32 / otpauth://)
          <div class="input-row">
            <input id="pfTwofa" name="twofaSecret" type="password" class="mono" autocomplete="off" value="${esc(v.twofaSecret || "")}" placeholder="JBSWY3DPEHPK3PXP">
            <button class="btn small" type="button" data-toggle-input="pfTwofa">Lihat</button>
          </div>
          <span class="small muted" id="pfTotpPreviewWrap" ${v.twofaSecret ? "" : "hidden"}>Kode TOTP: <span id="pfTotpPreview" data-totp-secret="${esc(v.twofaSecret || "")}"></span> <button class="btn small" type="button" id="pfCopyTotpBtn">Salin</button></span>
        </label>
        <label>Token Akses
          <div class="input-row">
            <input id="pfToken" name="accessToken" type="password" class="mono" autocomplete="off" value="${esc(v.accessToken || "")}" placeholder="EAAB... / Bearer token">
            <button class="btn small" type="button" data-toggle-input="pfToken">Lihat</button>
          </div>
        </label>
      </div>
      <label style="margin-top:10px">Cookie Sesi Login
        <div class="input-row" style="align-items:flex-start">
          <textarea id="pfCookie" name="sessionCookie" class="mono masked-area" placeholder="c_user=...; xs=...; atau JSON cookie">${esc(v.sessionCookie || "")}</textarea>
          <button class="btn small" type="button" data-toggle-area="pfCookie">Lihat</button>
        </div>
      </label>
    </div>
    <div class="toolbar" style="margin-top:12px"><button class="btn primary" type="submit">Simpan Profil</button>
    ${(p || isClone) ? `<button class="btn" type="button" id="cancelEdit">Batal</button>` : ""}</div>
  </form>`;
}

function viewAkun() {
  const groups = [...new Set(state.profiles.map(p => p.group).filter(Boolean))];
  const rows = filteredProfiles();
  const editing = editingProfileId ? profileById(editingProfileId) : null;
  return `
  ${profileForm(editing, editing ? null : cloneDraft)}
  <div class="panel"><h2>Tambah Banyak Profil</h2>
    <p class="small muted">Satu per baris. Format standar: <code>Nama | Platform | Email/Username | URL [| Password | 2FA Secret | Cookie | Token]</code><br>
    Format FBMAM juga diterima: <code>UID|PASSWORD|2FA|EMAIL[|proxy][|browser][|cookie][|token]</code> — password, secret 2FA, cookie, token, dan password proxy akan <strong>disimpan lokal</strong>.</p>
    <textarea id="bulkText" placeholder="Akun Contoh | TikTok | @akuncontoh | https://www.tiktok.com/@akuncontoh | rahasia123 | JBSWY3DPEHPK3PXP"></textarea>
    <div class="toolbar"><button class="btn" id="bulkPreviewBtn">Pratinjau</button>
    <button class="btn primary" id="bulkApplyBtn" ${bulkPreview && bulkPreview.rows.length ? "" : "disabled"}>Tambahkan ${bulkPreview ? bulkPreview.rows.length : 0} Profil</button></div>
    ${bulkPreview ? `<div class="ok-box">
      ${bulkPreview.rows.length} valid · ${bulkPreview.dup} duplikat · ${bulkPreview.invalid} tidak valid
      <br>Rahasia terdeteksi untuk disimpan: ${bulkPreview.passwords} password akun, ${bulkPreview.twofas} secret 2FA,
      ${bulkPreview.cookies} cookie, ${bulkPreview.tokens} token, ${bulkPreview.proxyPasswords} password proxy.
    </div>` : ""}
  </div>
  <div class="panel"><h2>Data Akun (${rows.length} dari ${state.profiles.length})</h2>
    <div class="toolbar">
      <input id="fQ" placeholder="Cari nama, UID, email, HP, grup…" value="${esc(filters.q)}">
      <select id="fPlatform"><option>Semua</option>${PLATFORMS.map(x => `<option ${filters.platform === x ? "selected" : ""}>${x}</option>`).join("")}</select>
      <select id="fStatus"><option>Semua</option>${SESSION_STATUSES.map(x => `<option ${filters.status === x ? "selected" : ""}>${x}</option>`).join("")}</select>
      <select id="fGroup"><option>Semua</option>${groups.map(x => `<option ${filters.group === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
      <select id="fProxy"><option>Semua</option><option ${filters.proxy === "Tanpa Proxy" ? "selected" : ""}>Tanpa Proxy</option>
        ${state.proxies.map(x => `<option value="${x.id}" ${filters.proxy === x.id ? "selected" : ""}>${esc(x.label || x.host + ":" + x.port)}</option>`).join("")}</select>
      <select id="fHealth">
        <option ${filters.health === "Semua" ? "selected" : ""}>Semua</option>
        <option ${filters.health === "Siap Pakai" ? "selected" : ""}>Siap Pakai</option>
        <option ${filters.health === "Perlu Perbaikan" ? "selected" : ""}>Perlu Perbaikan</option>
      </select>
      <select id="fSort">
        <option value="terbaru" ${filters.sort === "terbaru" ? "selected" : ""}>Urut: Bawaan</option>
        <option value="nama" ${filters.sort === "nama" ? "selected" : ""}>Urut: Nama A–Z</option>
        <option value="fav" ${filters.sort === "fav" ? "selected" : ""}>Urut: Favorit Dulu</option>
        <option value="recent" ${filters.sort === "recent" ? "selected" : ""}>Urut: Terakhir Dibuka</option>
        <option value="issue" ${filters.sort === "issue" ? "selected" : ""}>Urut: Bermasalah Dulu</option>
      </select>
    </div>
    <div class="toolbar">
      <span class="small muted">Terpilih: ${selected.size}</span>
      <select id="bulkStatus">${SESSION_STATUSES.map(x => `<option>${x}</option>`).join("")}</select>
      <button class="btn small" id="bulkStatusBtn">Tandai Status</button>
      <select id="bulkProxyId"><option value="">— Tanpa proxy —</option>
        ${state.proxies.map(x => `<option value="${x.id}">${esc(x.label || x.host + ":" + x.port)}</option>`).join("")}</select>
      <button class="btn small" id="bulkProxyBtn">Tugaskan Proxy</button>
      <input id="bulkGroupVal" placeholder="Grup baru…" style="width:120px">
      <button class="btn small" id="bulkGroupBtn">Pindah Grup</button>
      <input id="bulkWinSizeVal" class="mono" placeholder="Ukuran (mis. 412,915)" style="width:155px">
      <button class="btn small" id="bulkWinSizeBtn">Set Jendela</button>
      <button class="btn small danger" id="bulkDeleteBtn">Hapus Terpilih</button>
    </div>
    <div class="table-wrap"><table><thead><tr>
      <th><input type="checkbox" id="checkAll"></th><th>★</th><th>Platform</th><th>Nama</th><th>UID / Email</th>
      <th>Grup</th><th>Browser</th><th>Status &amp; Kesehatan</th><th>Proxy</th><th>Rahasia</th><th>2FA Live</th><th>Terakhir Dibuka</th><th>Aksi</th>
    </tr></thead><tbody>
    ${rows.map(p => { const px = proxyById(p.proxyId); const aud = auditProfile(p); return `<tr>
      <td><input type="checkbox" class="rowCheck" data-id="${p.id}" ${selected.has(p.id) ? "checked" : ""}></td>
      <td><button class="btn small" data-act="fav" data-id="${p.id}">${p.favorite ? "★" : "☆"}</button></td>
      <td>${platformBadge(p.platform)}</td>
      <td><strong>${esc(p.name)}</strong>${p.category ? `<div class="small muted">${esc(p.category)}</div>` : ""}</td>
      <td>${esc(p.uid || "—")}<div class="small muted">${esc(p.email || "")}</div></td>
      <td>${esc(p.group || "—")}</td><td>${esc(p.browser)}${p.windowSize ? `<div class="small muted mono">${esc(p.windowSize.replace(",", "×"))}</div>` : ""}${profileExtraUrls(p).length ? `<div class="small muted">+${profileExtraUrls(p).length} tab</div>` : ""}</td>
      <td>${statusBadge(p.sessionStatus)} <span class="badge ${aud.ready ? "ok" : "warn"}" title="${esc(aud.issues.join(", "))}">${aud.ready ? "Siap Pakai" : aud.issues.length + " Catatan"}</span>${aud.issues.length ? `<div class="small muted">${esc(aud.issues.slice(0, 2).join(", "))}</div>` : ""}</td>
      <td>${px ? esc(px.label || px.host + ":" + px.port) : '<span class="muted">Tanpa proxy</span>'}</td>
      <td>${secretBadges(p)}</td>
      <td class="small">${p.twofaSecret
        ? `<span data-totp-secret="${esc(p.twofaSecret)}"><span class="muted">…</span></span>`
        : esc(p.twofaReminder || "—")}</td>
      <td class="small">${fmtDate(p.lastOpened)}${p.openCount ? ` (${p.openCount}×)` : ""}</td>
      <td><div class="row-actions">
        <button class="btn small primary" data-act="secrets" data-id="${p.id}">Rahasia</button>
        ${runnerState.connected
          ? `<button class="btn small" data-act="autoLoginRunner" data-id="${p.id}">Auto-Login</button>
             <button class="btn small" data-act="launchRunner" data-id="${p.id}">Runner</button>`
          : `<button class="btn small" data-act="open" data-id="${p.id}">Buka</button>`}
        <button class="btn small" data-act="edit" data-id="${p.id}">Edit</button>
        <button class="btn small" data-act="clone" data-id="${p.id}">Duplikat</button>
        <button class="btn small" data-act="copy" data-id="${p.id}">Salin ID</button>
        <button class="btn small danger" data-act="del" data-id="${p.id}">Hapus</button>
      </div></td></tr>`; }).join("") || `<tr><td colspan="13" class="muted">Belum ada profil. Tambah lewat formulir atau Tambah Banyak di atas.</td></tr>`}
    </tbody></table></div>
  </div>`;
}

function viewBrowser() {
  const os = state.settings.launcherOs || "windows";
  const extLabel = os === "windows" ? ".bat" : ".sh";
  const usedSlugs = new Set(state.profiles.map(p => safeSlug(p.name || p.uid, p.id)));
  const diskEntries = Object.entries(runnerState.diskProfiles || {});
  const orphanDisk = diskEntries.filter(([slug]) => !usedSlugs.has(slug));
  return `<div class="panel"><h2>Profil Browser &amp; Runner Desktop Lokal</h2>
    <p class="small muted">Status Runner Lokal: ${runnerState.connected
      ? `<span class="badge ok">Terhubung (${esc(runnerState.platform)})</span> · Mode Grid: <strong>${esc(state.settings.autoTileGrid === "off" ? "Nonaktif" : state.settings.autoTileGrid)}</strong>`
      : `<span class="badge warn">Belum Terhubung</span> — atur di menu <strong>Runner Lokal</strong> atau gunakan <strong>Unduh ${extLabel}</strong>`}.</p>
    <div class="toolbar">
      ${runnerState.connected
        ? `<button class="btn primary" id="autoLoginSelectedRunnerBtn">Auto-Login Terpilih (${selected.size})</button>
           <button class="btn" id="launchSelectedRunnerBtn">Jalankan Terpilih (${selected.size})</button>
           <button class="btn" id="tileLaunchSelectedBtn">Susun Grid Terpilih (2×2)</button>
           <button class="btn" id="pullCookiesSelectedBtn">Tarik Cookie Terpilih (${selected.size})</button>
           <button class="btn" id="measureDiskBtn">Hitung Ukuran Disk</button>`
        : `<button class="btn primary" id="downloadSelectedLauncherBtn">Unduh Launcher Terpilih (${extLabel})</button>`}
      ${runnerState.connected ? `<button class="btn" id="refreshRunnerBtn">Segarkan Status Runner</button>` : ""}
      <button class="btn" id="openAllBtn">Buka Tab Terpilih (${selected.size})</button>
      <button class="btn" id="closeAllBtn">Tandai Semua Ditutup</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Akun</th><th>Platform</th><th>Browser</th><th>Proxy</th>
      <th>Kode 2FA Live</th><th>Status Sesi &amp; Disk</th><th>Terakhir Dibuka</th><th>Aksi</th></tr></thead><tbody>
    ${state.profiles.map(p => {
      const px = proxyById(p.proxyId);
      const isRunning = runnerState.activeIds.has(p.id);
      const slug = safeSlug(p.name || p.uid, p.id);
      const diskInfo = runnerState.diskProfiles && runnerState.diskProfiles[slug];
      const extraTabs = profileExtraUrls(p).length;
      return `<tr>
      <td><strong>${esc(p.name)}</strong><div class="small muted">${esc(p.uid || p.email || "")}</div></td>
      <td>${platformBadge(p.platform)}</td><td>${esc(p.browser)}${p.windowSize ? `<div class="small muted mono">${esc(p.windowSize.replace(",", "×"))}</div>` : `<div class="small muted">bawaan</div>`}${extraTabs ? `<div class="small muted">+${extraTabs} tab</div>` : ""}</td>
      <td>${px ? esc(px.type + " " + px.host + ":" + px.port) : '<span class="muted">Tanpa proxy</span>'}</td>
      <td>${p.twofaSecret ? `<span data-totp-secret="${esc(p.twofaSecret)}"><span class="muted small">…</span></span>` : '<span class="muted small">—</span>'}</td>
      <td>${statusBadge(p.sessionStatus)}${isRunning ? ' <span class="badge ok">Chrome Aktif</span>' : ""}${diskInfo && diskInfo.hasSession ? ' <span class="badge sec">Sesi Disk</span>' : ""}${diskInfo && typeof diskInfo.sizeMb === "number" ? `<div class="small muted mono">${diskInfo.sizeMb} MB</div>` : ""}</td>
      <td class="small">${fmtDate(p.lastOpened)}</td>
      <td><div class="row-actions">
        ${runnerState.connected
          ? `<button class="btn small primary" data-act="autoLoginRunner" data-id="${p.id}">Auto-Login</button>` +
            (isRunning
              ? `<button class="btn small danger" data-act="stopRunner" data-id="${p.id}">Tutup Chrome</button>`
              : `<button class="btn small" data-act="launchRunner" data-id="${p.id}">Buka Chrome</button>`) +
            `<button class="btn small" data-act="pullCookies" data-id="${p.id}">Tarik Cookie</button>`
          : `<button class="btn small primary" data-act="open" data-id="${p.id}">Buka Tab</button>`}
        ${runnerState.connected ? `<button class="btn small" data-act="openFolder" data-id="${p.id}">Buka Folder</button>` : ""}
        ${runnerState.connected && diskInfo && diskInfo.exists ? `<button class="btn small" data-act="clearCache" data-id="${p.id}">Bersihkan Cache</button>` : ""}
        <button class="btn small" data-act="dlChrome" data-id="${p.id}">Unduh ${extLabel}</button>
        <button class="btn small" data-act="copyChrome" data-id="${p.id}">Cmd Chrome</button>
        <button class="btn small" data-act="secrets" data-id="${p.id}">Rahasia</button>
        ${(p.uid || p.email) ? `<button class="btn small" data-act="copy" data-id="${p.id}">Salin UID</button>` : ""}
        ${p.password ? `<button class="btn small" data-act="copyPw" data-id="${p.id}">Salin PW</button>` : ""}
        ${p.twofaSecret ? `<button class="btn small" data-act="copy2fa" data-id="${p.id}">Salin 2FA</button>` : ""}
        <button class="btn small" data-act="close" data-id="${p.id}">Tutup</button>
        ${px ? `<button class="btn small" data-act="copyProxy" data-id="${px.id}">Salin Proxy</button>` : ""}
        ${px && px.username ? `<button class="btn small" data-act="copyProxyUser" data-id="${px.id}">User Proxy</button>` : ""}
        ${px && px.password ? `<button class="btn small" data-act="copyProxyPw" data-id="${px.id}">PW Proxy</button>` : ""}
      </div></td></tr>`; }).join("") || `<tr><td colspan="8" class="muted">Belum ada profil.</td></tr>`}
    </tbody></table></div></div>
  ${runnerState.connected ? `<div class="panel"><h2>Manajer Folder Disk Profil (${diskEntries.length} folder · ${orphanDisk.length} yatim)</h2>
    <p class="small muted">Folder disk yatim adalah folder sisa di komputer Anda yang sudah tidak punya profil di dashboard ini.</p>
    ${orphanDisk.length ? `<div class="table-wrap"><table><thead><tr><th>Nama Folder</th><th>Status Sesi</th><th>Ukuran</th><th>Lokasi</th><th>Aksi</th></tr></thead><tbody>
      ${orphanDisk.map(([slug, d]) => `<tr>
        <td class="mono"><strong>${esc(slug)}</strong></td>
        <td>${d.hasSession ? '<span class="badge sec">Ada Sesi</span>' : '<span class="muted small">Kosong</span>'}</td>
        <td class="mono small">${typeof d.sizeMb === "number" ? `${d.sizeMb} MB` : "—"}</td>
        <td class="mono small">${esc(d.path)}</td>
        <td><button class="btn small danger" data-dact="delDisk" data-slug="${esc(slug)}">Hapus Folder</button></td>
      </tr>`).join("")}
    </tbody></table></div>` : `<p class="small muted">Tidak ada folder disk yatim saat ini. Klik <strong>Hitung Ukuran Disk</strong> di atas untuk memindai ukuran MB tiap folder.</p>`}
  </div>` : ""}`;
}

function viewFoto() {
  const readyCount = state.profiles.filter(p => (p.photoFolder || "").trim() || pendingAvatarFiles.has(p.id)).length;
  const readyInfoCount = state.profiles.filter(p =>
    [p.firstName, p.lastName, p.bio, p.hometown, p.currentCity, p.work, p.website].some(x => (x || "").trim())
  ).length;
  return `<div class="panel"><h2>Foto &amp; Info Profil</h2>
    <p class="small muted">Catat atau isi otomatis foto profil, nama depan/belakang, bio, kota asal/tinggal, pekerjaan, dan situs web ke akun Anda melalui <strong>Runner Lokal</strong>.</p>
    <div class="toolbar">
      <input id="bulkPhotoFolderInput" placeholder="Set folder foto untuk semua akun (mis. ~/Pictures/avatars)" style="min-width:240px;flex:1">
      <button class="btn small" id="bulkPhotoFolderBtn" type="button">Terapkan ke Semua Akun</button>
      <label style="flex-direction:row;align-items:center;gap:6px;font-size:13px;color:var(--text)">
        <input type="checkbox" id="randomPhotoCheck" ${randomAvatarFromFolder ? "checked" : ""}> Acak gambar dari folder
      </label>
      ${runnerState.connected
        ? `<button class="btn primary small" id="autoAvatarAllBtn" type="button">Auto Pasang Foto Semua (${readyCount})</button>
           <button class="btn small" id="autoFillInfoAllBtn" type="button">Auto Isi Info Semua (${readyInfoCount})</button>`
        : `<span class="badge warn">Hubungkan Runner Lokal untuk Auto Pasang Foto &amp; Info</span>`}
    </div>
    ${state.profiles.map(p => {
      const picked = pendingAvatarFiles.get(p.id);
      return `<form class="panel infoForm" data-id="${p.id}">
      <h3>${esc(p.name)} ${platformBadge(p.platform)}</h3>
      <div class="form-grid">
        <label>Folder / File Foto Profil
          <input name="photoFolder" value="${esc(p.photoFolder)}" placeholder="/Users/nama/FotoProfil/akun1.jpg">
        </label>
        <label>Folder Sampul<input name="coverFolder" value="${esc(p.coverFolder)}" placeholder="/Users/nama/Sampul/akun1"></label>
        <label>Nama Depan<input name="firstName" value="${esc(p.firstName)}" placeholder="Budi"></label>
        <label>Nama Belakang<input name="lastName" value="${esc(p.lastName)}" placeholder="Santoso"></label>
        <label>Kota Asal<input name="hometown" value="${esc(p.hometown || "")}" placeholder="Bandung"></label>
        <label>Kota Tinggal<input name="currentCity" value="${esc(p.currentCity || "")}" placeholder="Jakarta Selatan"></label>
        <label>Pekerjaan<input name="work" value="${esc(p.work || "")}" placeholder="Digital Creator"></label>
        <label>Situs Web<input name="website" value="${esc(p.website || "")}" placeholder="https://contoh.com"></label>
        <label style="grid-column:1 / -1">Bio Bawaan<input name="bio" value="${esc(p.bio)}" placeholder="Deskripsi singkat profil…"></label>
      </div>
      <div class="toolbar" style="margin-top:10px">
        <label class="btn small" style="flex-direction:row;cursor:pointer">Pilih Gambar dari PC
          <input type="file" class="avatarFilePick" data-id="${p.id}" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
        </label>
        ${picked ? `<span class="badge ok">Siap: ${esc(picked.name)}</span>` : ""}
        ${["foto", "sampul", "nama", "bio"].map(k =>
          `<label style="flex-direction:row;align-items:center;gap:6px">
             <input type="checkbox" name="sync_${k}" ${p.syncCheck && p.syncCheck[k] ? "checked" : ""}> ${k} sudah dicek</label>`).join("")}
        <span class="small muted">Terakhir sinkron: ${fmtDate(p.lastSync)}</span>
      </div>
      <div class="toolbar" style="margin-bottom:0">
        <button class="btn primary small" type="submit">Simpan Info</button>
        ${runnerState.connected
          ? `<button class="btn primary small btnAutoAvatar" type="button" data-id="${p.id}">Auto Pasang Foto (Runner)</button>
             <button class="btn small btnAutoFillInfo" type="button" data-id="${p.id}">Auto Isi Info Profil (Runner)</button>`
          : ""}
        <button class="btn small" type="button" data-act="open" data-id="${p.id}">Buka Profil untuk Update Manual</button>
      </div>
    </form>`;
    }).join("") || `<p class="muted">Belum ada profil.</p>`}
  </div>`;
}

function viewAntrean() {
  const editing = editingQueueId ? state.queue.find(q => q.id === editingQueueId) : null;
  const v = editing || { profileId: "", title: "", caption: "", hashtags: "", schedule: "", status: "Draft", note: "", mediaPath: "", uploadUrl: "" };
  const editTpl = editingTemplateId ? state.templates.find(t => t.id === editingTemplateId) : null;
  const tv = editTpl || { title: "", category: "Komentar", text: "" };
  const sorted = [...state.queue]
    .filter(q => queueStatusFilter === "Semua" || q.status === queueStatusFilter)
    .sort((a, b) => (a.schedule || "9999") < (b.schedule || "9999") ? -1 : 1);
  return `
  <form id="queueForm" class="panel"><h2>${editing ? "Edit" : "Tambah"} Antrean Konten</h2>
    <div class="form-grid">
      <label>Profil<select name="profileId"><option value="">— pilih profil —</option>
        ${state.profiles.map(p => `<option value="${p.id}" ${v.profileId === p.id ? "selected" : ""}>${esc(p.name)} (${esc(p.platform)})</option>`).join("")}</select></label>
      <label>Judul Video/Post*<input name="title" required value="${esc(v.title)}"></label>
      <label>Jadwal<input name="schedule" type="datetime-local" value="${esc((v.schedule || "").slice(0, 16))}"></label>
      <label>Status<select name="status">${QUEUE_STATUSES.map(x => `<option ${v.status === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Hashtag<input name="hashtags" value="${esc(v.hashtags)}" placeholder="#desa #cerita"></label>
      <label>Path Media Lokal (Siap-Upload)<input name="mediaPath" value="${esc(v.mediaPath || "")}" placeholder="/Users/nama/Videos/klip1.mp4"></label>
      <label>URL Halaman Upload (opsional)<input name="uploadUrl" value="${esc(v.uploadUrl || "")}" placeholder="https://www.tiktok.com/tiktokstudio/upload"></label>
      <label>Catatan File<input name="note" value="${esc(v.note)}" placeholder="episode-001.mp4"></label>
    </div>
    <label style="margin-top:10px">Caption<textarea name="caption">${esc(v.caption)}</textarea></label>
    <div class="toolbar" style="margin-top:10px"><button class="btn primary" type="submit">Simpan Antrean</button>
    ${editing ? `<button class="btn" type="button" id="cancelQueue">Batal</button>` : ""}</div>
    <p class="small muted">Gunakan tombol <strong>Siapkan Upload</strong> (saat Runner terhubung) untuk memasukkan file &amp; caption ke Chrome, lalu klik Posting secara manual.</p>
  </form>
  <div class="panel"><h2>Antrean Konten (${sorted.length} dari ${state.queue.length})</h2>
    <div class="toolbar">
      <select id="qStatusFilter">
        <option ${queueStatusFilter === "Semua" ? "selected" : ""}>Semua</option>
        ${QUEUE_STATUSES.map(x => `<option ${queueStatusFilter === x ? "selected" : ""}>${x}</option>`).join("")}
      </select>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Judul</th><th>Profil</th><th>Jadwal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
    ${sorted.map(q => { const p = profileById(q.profileId); const late = q.status !== "Terposting" && q.schedule && new Date(q.schedule) < new Date();
      return `<tr><td><strong>${esc(q.title)}</strong>${q.mediaPath ? `<div class="small muted mono">${esc(q.mediaPath)}</div>` : ""}${q.note ? `<div class="small muted">${esc(q.note)}</div>` : ""}</td>
      <td>${p ? esc(p.name) : "—"}</td>
      <td class="small">${fmtDate(q.schedule)}${late ? ' <span class="badge bad">Terlambat</span>' : ""}</td>
      <td><span class="badge ${q.status === "Terposting" ? "ok" : q.status === "Siap" ? "warn" : ""}">${esc(q.status)}</span></td>
      <td><div class="row-actions">
        ${runnerState.connected && p && q.mediaPath ? `<button class="btn small primary" data-qact="prepUpload" data-id="${q.id}">Siapkan Upload</button>` : ""}
        <button class="btn small" data-qact="copy" data-id="${q.id}">Salin Caption</button>
        <button class="btn small" data-qact="done" data-id="${q.id}">Tandai Terposting</button>
        <button class="btn small" data-qact="edit" data-id="${q.id}">Edit</button>
        <button class="btn small danger" data-qact="del" data-id="${q.id}">Hapus</button>
      </div></td></tr>`; }).join("") || `<tr><td colspan="5" class="muted">Antrean kosong.</td></tr>`}
    </tbody></table></div>
  </div>
  <div class="panel"><h2>Bank Template Caption &amp; Komentar Manual (Spintax)</h2>
    <p class="small muted">Gunakan format <code>{opsi1|opsi2|opsi3}</code> untuk variasi otomatis setiap kali disalin manual.</p>
    <form id="templateForm" class="form-grid">
      <label>Nama Template*<input name="title" required value="${esc(tv.title)}" placeholder="Sapaan Komentar"></label>
      <label>Kategori<select name="category">${["Komentar", "Caption", "Hashtag", "Bio"].map(x => `<option ${tv.category === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label style="grid-column:1 / -1">Isi Template*<textarea name="text" required placeholder="{Halo|Hai|Keren banget} kak! {Semangat terus|Sukses selalu} yaa 🔥">${esc(tv.text)}</textarea></label>
      <div class="toolbar" style="margin-bottom:0">
        <button class="btn primary" type="submit">${editTpl ? "Update Template" : "Simpan Template"}</button>
        ${editTpl ? `<button class="btn" type="button" id="cancelTpl">Batal</button>` : ""}
      </div>
    </form>
    <div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Nama</th><th>Kategori</th><th>Pola</th><th>Aksi</th></tr></thead><tbody>
    ${state.templates.map(t => `<tr>
      <td><strong>${esc(t.title)}</strong></td>
      <td><span class="badge">${esc(t.category)}</span></td>
      <td class="small">${esc(t.text)}</td>
      <td><div class="row-actions">
        <button class="btn small primary" data-tact="spinCopy" data-id="${t.id}">Acak &amp; Salin</button>
        <button class="btn small" data-tact="edit" data-id="${t.id}">Edit</button>
        <button class="btn small danger" data-tact="del" data-id="${t.id}">Hapus</button>
      </div></td>
    </tr>`).join("") || `<tr><td colspan="4" class="muted">Belum ada template tersimpan.</td></tr>`}
    </tbody></table></div>
  </div>
  <div class="panel"><h2>Log Aktivitas</h2>
    <div class="toolbar"><input id="logQ" placeholder="Cari log…">
      <button class="btn small" id="exportLogBtn">Ekspor Log CSV</button>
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
  const v = editing || { label: "", type: "HTTP", host: "", port: "", username: "", password: "", country: "", provider: "", expiry: "", status: "Belum Dicek", note: "" };
  return `
  <form id="proxyForm" class="panel"><h2>${editing ? "Edit" : "Tambah"} Proxy</h2>
    <div class="form-grid">
      <label>Label<input name="label" value="${esc(v.label)}" placeholder="Proxy Utama"></label>
      <label>Tipe<select name="type">${["HTTP", "HTTPS", "SOCKS5"].map(x => `<option ${v.type === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Host*<input name="host" required value="${esc(v.host)}" placeholder="1.2.3.4"></label>
      <label>Port*<input name="port" required inputmode="numeric" value="${esc(v.port)}" placeholder="8080"></label>
      <label>Username<input name="username" value="${esc(v.username)}"></label>
      <label>Password Proxy
        <div class="input-row">
          <input id="pxPassword" name="password" type="password" class="mono" autocomplete="new-password" value="${esc(v.password || "")}" placeholder="Opsional">
          <button class="btn small" type="button" data-toggle-input="pxPassword">Lihat</button>
        </div>
      </label>
      <label>Negara/Kota<input name="country" value="${esc(v.country)}"></label>
      <label>Penyedia<input name="provider" value="${esc(v.provider)}"></label>
      <label>Kedaluwarsa<input name="expiry" type="date" value="${esc(v.expiry || "")}"></label>
      <label>Status<select name="status">${["Aktif", "Mati", "Belum Dicek"].map(x => `<option ${v.status === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Catatan<input name="note" value="${esc(v.note)}"></label>
    </div>
    <p class="small muted">Username &amp; password proxy disimpan lokal di browser. Proxy dipasang manual di Chrome/HP.</p>
    <div class="toolbar"><button class="btn primary" type="submit">Simpan Proxy</button>
    ${editing ? `<button class="btn" type="button" id="cancelProxy">Batal</button>` : ""}</div>
  </form>
  <div class="panel"><h2>Tambah Banyak Proxy</h2>
    <p class="small muted">Satu per baris: <code>host:port</code>, <code>host:port:username:password</code>,
    <code>username:password@host:port</code>, atau <code>socks5://user:pass@host:port</code>. Username &amp; password proxy akan ikut disimpan lokal.</p>
    <textarea id="proxyBulkText" placeholder="1.2.3.4:8080:user1:pass1"></textarea>
    <div class="toolbar"><button class="btn" id="proxyBulkPreviewBtn">Pratinjau</button>
    <button class="btn primary" id="proxyBulkApplyBtn" ${proxyBulkPreview && proxyBulkPreview.rows.length ? "" : "disabled"}>Tambahkan ${proxyBulkPreview ? proxyBulkPreview.rows.length : 0} Proxy</button></div>
    ${proxyBulkPreview ? `<div class="ok-box">
      ${proxyBulkPreview.rows.length} valid · ${proxyBulkPreview.dup} duplikat · ${proxyBulkPreview.invalid} tidak valid
      ${proxyBulkPreview.passwords ? `<br><strong>${proxyBulkPreview.passwords} password proxy siap disimpan lokal.</strong>` : ""}
    </div>` : ""}
  </div>
  <div class="panel"><h2>Pool Proxy (${state.proxies.length})</h2>
    <div class="toolbar">
      ${runnerState.connected ? `<button class="btn primary" id="testAllProxiesBtn">Uji Semua Proxy (Runner)</button>` : ""}
      <button class="btn" id="autoAssignProxyBtn">Bagi Proxy Merata ke Profil Tanpa Proxy</button>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Label</th><th>Tipe</th><th>Host:Port</th><th>Username</th><th>Password</th>
      <th>Status</th><th>Kedaluwarsa</th><th>Dipakai Oleh</th><th>Terakhir Dicek</th><th>Aksi</th></tr></thead><tbody>
    ${state.proxies.map(p => { const used = state.profiles.filter(x => x.proxyId === p.id);
      return `<tr><td><strong>${esc(p.label || "—")}</strong></td>
      <td>${esc(p.type)}</td><td>${esc(p.host)}:${esc(p.port)}</td><td>${esc(p.username || "—")}</td>
      <td>${p.password ? '<span class="badge sec">Tersimpan</span>' : '<span class="muted">—</span>'}</td>
      <td><span class="badge ${p.status === "Aktif" ? "ok" : p.status === "Mati" ? "bad" : "warn"}">${esc(p.status)}</span>${typeof p.latencyMs === "number" ? ` <span class="small muted">${p.latencyMs}ms</span>` : ""}${p.exitIp ? `<div class="small mono">${esc(p.exitIp)}${p.country ? ` (${esc(p.country)})` : ""}</div>` : ""}${p.authOk === false ? '<div class="small badge bad">Auth Ditolak</div>' : ""}</td>
      <td class="small">${esc(p.expiry || "—")}</td>
      <td class="small">${used.length ? used.map(x => esc(x.name)).join(", ") : "—"}</td>
      <td class="small">${fmtDate(p.lastChecked)}</td>
      <td><div class="row-actions">
        <button class="btn small" data-pact="copy" data-id="${p.id}">Salin</button>
        ${(p.username || p.password) ? `<button class="btn small primary" data-pact="copyFull" data-id="${p.id}">Salin Auth</button>` : ""}
        ${p.password ? `<button class="btn small" data-pact="copyPw" data-id="${p.id}">Salin PW</button>` : ""}
        ${runnerState.connected ? `<button class="btn small primary" data-pact="testRunner" data-id="${p.id}">Uji Koneksi</button>` : ""}
        <button class="btn small" data-pact="checkOk" data-id="${p.id}">Dicek Aktif</button>
        <button class="btn small" data-pact="checkBad" data-id="${p.id}">Dicek Mati</button>
        <button class="btn small" data-pact="edit" data-id="${p.id}">Edit</button>
        <button class="btn small danger" data-pact="del" data-id="${p.id}">Hapus</button>
      </div></td></tr>`; }).join("") || `<tr><td colspan="10" class="muted">Pool proxy kosong.</td></tr>`}
    </tbody></table></div>
    <p class="small muted">${runnerState.connected ? "Runner Lokal terhubung: klik Uji Koneksi atau Uji Semua Proxy untuk mengecek latensi, autentikasi, serta IP keluar proxy HTTP/HTTPS." : "Hubungkan Runner Lokal di menu Runner Lokal untuk menguji proxy langsung dari PC/Mac, atau tandai manual setelah memasangnya di Chrome/HP."}</p>
  </div>`;
}

function viewPengaturan() {
  const s = state.settings;
  return `<div class="panel"><h2>Keamanan Brankas (Enkripsi AES-GCM Lokal)</h2>
    <p class="small muted">Jika diaktifkan, seluruh profil, proxy, dan rahasia akun (password, secret 2FA, cookie, token, password proxy)
    akan dienkripsi dengan AES-GCM 256-bit sebelum disimpan ke localStorage.</p>
    ${!hasWebCrypto() ? `<div class="warn-box">Web Crypto API tidak tersedia di origin ini; enkripsi brankas membutuhkan HTTPS atau localhost.</div>`
    : `<form id="vaultSetForm" class="form-grid">
        <label>${vaultMeta.enabled ? "Master Password Baru" : "Buat Master Password"}
          <input id="vaultNewPass" type="password" autocomplete="new-password" minlength="4" placeholder="Minimal 4 karakter">
        </label>
        <label>Konfirmasi Master Password
          <input id="vaultConfirmPass" type="password" autocomplete="new-password" placeholder="Ulangi Master Password">
        </label>
        <div class="toolbar" style="align-self:end;margin-bottom:0">
          <button class="btn primary" type="submit">${vaultMeta.enabled ? "Ganti Master Password" : "Aktifkan Enkripsi Brankas"}</button>
          ${vaultMeta.enabled ? `<button class="btn" type="button" id="lockNowBtn2">Kunci Sekarang</button>` : ""}
          ${vaultMeta.enabled ? `<button class="btn danger" type="button" id="disableVaultBtn">Matikan Enkripsi</button>` : ""}
        </div>
      </form>`}
  </div>
  <div class="panel"><h2>Pengaturan</h2>
    <div class="form-grid">
      <label>Tema<select id="setTheme">
        <option value="gelap" ${s.theme === "gelap" ? "selected" : ""}>Gelap (navy-cyan)</option>
        <option value="hijau" ${s.theme === "hijau" ? "selected" : ""}>Hijau</option></select></label>
      <label>Browser Bawaan<select id="setBrowser">${BROWSERS.map(x => `<option ${s.defaultBrowser === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Grup Bawaan<input id="setGroup" value="${esc(s.defaultGroup)}"></label>
      <label>OS Launcher Chrome<select id="setLauncherOs">
        <option value="windows" ${s.launcherOs !== "unix" ? "selected" : ""}>Windows (.bat)</option>
        <option value="unix" ${s.launcherOs === "unix" ? "selected" : ""}>Linux / macOS (.sh)</option></select></label>
      <label>Folder Profil Chrome<input id="setChromeDir" value="${esc(s.chromeProfilesDir || "C:\\ChromeProfiles")}" placeholder="C:\\ChromeProfiles"></label>
      <label>Ukuran Jendela Chrome<input id="setChromeWin" value="${esc(s.chromeWindowSize || "")}" placeholder="1280,800"></label>
      <label>Penataan Grid Multi-Jendela<select id="setTileGrid">
        <option value="off" ${!s.autoTileGrid || s.autoTileGrid === "off" ? "selected" : ""}>Nonaktif (buka normal)</option>
        <option value="2x2" ${s.autoTileGrid === "2x2" ? "selected" : ""}>Grid 2×2 (4 jendela)</option>
        <option value="3x2" ${s.autoTileGrid === "3x2" ? "selected" : ""}>Grid 3×2 (6 jendela)</option>
        <option value="2x1" ${s.autoTileGrid === "2x1" ? "selected" : ""}>Sebelah-menyebelah 2×1</option>
      </select></label>
      <label>Bahasa Chrome (--lang)<input id="setChromeLang" value="${esc(s.chromeLang || "")}" placeholder="id-ID"></label>
      <label>Pengingat Umur Password (hari)<input id="setPwMaxAge" type="number" min="0" max="3650" value="${Number(s.passwordMaxAgeDays != null ? s.passwordMaxAgeDays : 90)}" placeholder="90 (0 = nonaktif)"></label>
      <label>Auto-Lock Brankas (menit)<select id="setAutoLock">
        <option value="0" ${!s.vaultAutoLockMin ? "selected" : ""}>Nonaktif</option>
        <option value="5" ${Number(s.vaultAutoLockMin) === 5 ? "selected" : ""}>5 menit tidak aktif</option>
        <option value="15" ${Number(s.vaultAutoLockMin) === 15 ? "selected" : ""}>15 menit tidak aktif</option>
        <option value="30" ${Number(s.vaultAutoLockMin) === 30 ? "selected" : ""}>30 menit tidak aktif</option>
      </select></label>
    </div>
    <div style="margin-top:10px">
      <label style="flex-direction:row;align-items:center;gap:8px;font-size:13px;color:var(--text)">
        <input type="checkbox" id="setAutoLoginCookie" ${s.autoLoginUseCookie !== false ? "checked" : ""}>
        Suntik Cookie Sesi otomatis terlebih dahulu saat menjalankan Auto-Login di Runner Lokal
      </label>
    </div>
    <div class="toolbar" style="margin-top:12px"><button class="btn primary" id="saveSettingsBtn">Simpan Pengaturan</button></div>
  </div>
  <div class="panel"><h2>Backup &amp; Ekspor</h2>
    <div style="margin-bottom:10px">
      <label style="flex-direction:row;align-items:center;gap:8px;font-size:13px;color:var(--text)">
        <input type="checkbox" id="exportSecretsCheck" ${includeSecretsExport ? "checked" : ""}>
        Sertakan rahasia akun (password, secret 2FA, cookie sesi, token akses, password proxy) saat Backup JSON / Ekspor CSV
      </label>
    </div>
    <div class="toolbar">
      <button class="btn" id="exportJsonBtn">Backup JSON</button>
      <button class="btn" id="exportCsvBtn">Ekspor CSV Profil</button>
      <label class="btn" style="flex-direction:row;cursor:pointer">Impor JSON<input type="file" id="importJsonFile" accept=".json" hidden></label>
      <label class="btn" style="flex-direction:row;cursor:pointer">Impor CSV<input type="file" id="importCsvFile" accept=".csv" hidden></label>
    </div>
    <p class="small muted">Terakhir backup: <strong>${fmtDate(s.lastBackupAt)}</strong>. Jika opsi sertakan rahasia dicentang, file backup memuat rahasia dalam bentuk teks — simpan di lokasi aman.</p>
  </div>
  <div class="panel"><h2>Zona Berbahaya</h2>
    <button class="btn danger" id="clearAllBtn">Hapus Semua Data Lokal</button>
  </div>`;
}

function viewRunner() {
  const s = state.settings;
  return `<div class="panel"><h2>Koneksi Runner Desktop Lokal (Node.js)</h2>
    <p class="small muted">Jalankan <code>kelola-runner.js</code> di komputer Anda sendiri untuk membuka jendela Chrome terpisah
    (<code>--user-data-dir</code>, <code>--proxy-server</code>, <code>--window-size</code>, <code>--lang</code>) langsung dari tombol di web ini, serta menguji koneksi proxy langsung dari PC Anda.</p>
    <form id="connectRunnerForm" class="form-grid">
      <label>URL Runner Lokal
        <input id="runnerUrlInput" value="${esc(s.runnerUrl || "http://127.0.0.1:4789")}" placeholder="http://127.0.0.1:4789">
      </label>
      <label>Runner Key (dari terminal)
        <div class="input-row">
          <input id="runnerKeyInput" type="password" class="mono" value="${esc(s.runnerKey || "")}" placeholder="Tempel Runner Key">
          <button class="btn small" type="button" data-toggle-input="runnerKeyInput">Lihat</button>
        </div>
      </label>
      <div class="toolbar" style="align-self:end;margin-bottom:0">
        <button class="btn primary" type="submit">Hubungkan &amp; Cek Status</button>
        <button class="btn" type="button" id="downloadDesktopBundleBtn">Unduh kelola-akun-desktop.js (1 File)</button>
        <button class="btn" type="button" id="downloadRunnerScriptBtn">Unduh kelola-runner.js</button>
        ${runnerState.connected ? `<button class="btn danger" type="button" id="disconnectRunnerBtn">Putuskan</button>` : ""}
      </div>
    </form>
    ${runnerState.connected ? `<div class="ok-box" style="margin-top:12px">
      <strong>Runner Terhubung</strong> · OS: <code>${esc(runnerState.platform)}</code><br>
      Browser: <code>${esc(runnerState.chromePath || "Tidak ditemukan — set env CHROME_PATH")}</code><br>
      Folder Profil Default: <code>${esc(runnerState.defaultBaseDir)}</code> · Jendela aktif: <strong>${runnerState.activeList.length}</strong>
    </div>` : (runnerState.error ? `<div class="warn-box" style="margin-top:12px">
      Belum terhubung: ${esc(runnerState.error)}
    </div>` : "")}
  </div>
  ${runnerState.connected && runnerState.activeList.length ? `<div class="panel"><h2>Profil Chrome Sedang Berjalan (${runnerState.activeList.length})</h2>
    <div class="table-wrap"><table><thead><tr><th>Profil</th><th>PID</th><th>Folder Profil</th><th>Mulai</th><th>Aksi</th></tr></thead><tbody>
    ${runnerState.activeList.map(a => { const p = profileById(a.profileId); return `<tr>
      <td><strong>${esc(p ? p.name : a.profileId)}</strong></td>
      <td class="mono small">${esc(a.pid)}</td>
      <td class="mono small">${esc(a.profileDir)}</td>
      <td class="small">${fmtDate(a.startedAt)}</td>
      <td><button class="btn small danger" data-act="stopRunner" data-id="${esc(a.profileId)}">Tutup Chrome</button></td>
    </tr>`; }).join("")}
    </tbody></table></div>
  </div>` : ""}
  <div class="panel"><h2>Cara Menjalankan Runner Desktop Lokal &amp; Auto-Login di PC / Mac Anda</h2>
    <ol class="tight" style="padding-left:20px;line-height:1.8">
      <li>Pastikan <strong>Node.js</strong> (v18/v20+) dan <strong>Google Chrome / Microsoft Edge</strong> sudah terpasang.</li>
      <li><strong>Disarankan (Bebas Blokir Iframe/Browser):</strong> Klik <strong>Unduh kelola-akun-desktop.js (1 File)</strong>, jalankan di Terminal: <code>node ~/Downloads/kelola-akun-desktop.js</code>, lalu buka <code>http://127.0.0.1:4789</code> langsung di browser Anda.</li>
      <li>Salin <strong>Runner Key</strong> yang tampil di terminal, tempel ke kolom di atas, lalu klik <strong>Hubungkan &amp; Cek Status</strong>.</li>
      <li>Buka menu <strong>Profil Browser</strong> atau <strong>Data Akun</strong>, lalu klik <strong>Auto-Login</strong> (untuk menyuntik Cookie Sesi bila ada, atau mengisi UID/Email, Password, dan 2FA TOTP secara otomatis via Chrome DevTools Lokal) atau <strong>Buka Chrome</strong> untuk menjalankan profil terpisah secara manual.</li>
    </ol>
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
  const inc = includeSecretsExport;
  const head = ["Nama", "Platform", "UID", "Email", "Grup", "Kategori", "Browser", "Status Sesi", "URL", "2FA Pengingat", "Proxy", "Catatan"];
  if (inc) head.push("Password", "Secret 2FA", "Cookie Sesi", "Token Akses", "Password Proxy");
  const lines = [head.join(",")];
  for (const p of state.profiles) {
    const px = proxyById(p.proxyId);
    const cols = [p.name, p.platform, p.uid, p.email, p.group, p.category, p.browser, p.sessionStatus,
      p.url, p.twofaReminder, px ? px.host + ":" + px.port : "", p.note];
    if (inc) cols.push(p.password || "", p.twofaSecret || "", p.sessionCookie || "", p.accessToken || "", px ? (px.password || "") : "");
    lines.push(cols.map(csvEscape).join(","));
  }
  download("kelola-akun-profil.csv", lines.join("\n"), "text/csv;charset=utf-8");
  log("Ekspor CSV", state.profiles.length + " profil" + (inc ? " (dengan rahasia)" : " (tanpa rahasia)")); save();
}
function buildJsonBackup() {
  if (includeSecretsExport) return state;
  return {
    profiles: state.profiles.map(p => Object.assign({}, p, { password: "", twofaSecret: "", sessionCookie: "", accessToken: "" })),
    proxies: state.proxies.map(px => Object.assign({}, px, { password: "" })),
    queue: state.queue,
    templates: state.templates,
    logs: state.logs,
    settings: state.settings,
  };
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

function lockVaultNow() {
  if (!vaultMeta.enabled) return;
  vaultKey = null;
  vaultMeta.locked = true;
  modalProfileId = null;
  modalRevealed.clear();
  state = emptyState({ theme: state.settings.theme });
  render();
  toast("Brankas dikunci.");
}

function bind() {
  const $ = id => document.getElementById(id);
  const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };

  on("unlockVaultForm", "submit", async e => {
    e.preventDefault();
    const pass = $("unlockPass").value;
    if (!pass) return;
    try {
      const key = await deriveVaultKey(pass, fromB64(vaultMeta.salt));
      const plain = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromB64(vaultMeta.iv) }, key, fromB64(vaultMeta.cipherText)
      );
      const decoded = JSON.parse(new TextDecoder().decode(plain));
      vaultKey = key;
      vaultMeta.locked = false;
      lastActivityAt = Date.now();
      state = normalizeState(decoded);
      toast("Brankas terbuka.");
      render();
    } catch (err) {
      toast("Master Password salah.");
    }
  });
  on("resetLockedBtn", "click", () => {
    if (!confirm("Hapus SEMUA data terenkripsi lokal dan mulai ulang kosong?")) return;
    localStorage.removeItem(STORE_KEY);
    vaultMeta = { enabled: false, locked: false, salt: "", iv: "", cipherText: "" };
    vaultKey = null;
    state = emptyState();
    render();
    toast("Data lokal direset.");
  });
  on("lockNowBtn", "click", lockVaultNow);
  on("lockNowBtn2", "click", lockVaultNow);

  on("vaultSetForm", "submit", async e => {
    e.preventDefault();
    const p1 = $("vaultNewPass").value;
    const p2 = $("vaultConfirmPass").value;
    if (p1.length < 4) { toast("Master Password minimal 4 karakter."); return; }
    if (p1 !== p2) { toast("Konfirmasi Master Password tidak cocok."); return; }
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveVaultKey(p1, salt);
    vaultMeta.enabled = true;
    vaultMeta.locked = false;
    vaultMeta.salt = toB64(salt);
    vaultKey = key;
    log("Enkripsi brankas", "Master Password diaktifkan/diperbarui");
    await persistEncrypted();
    toast("Enkripsi Brankas AES-GCM aktif.");
    render();
  });
  on("disableVaultBtn", "click", () => {
    if (!confirm("Matikan enkripsi AES-GCM? Rahasia tetap tersimpan lokal di browser tanpa enkripsi Master Password.")) return;
    vaultMeta = { enabled: false, locked: false, salt: "", iv: "", cipherText: "" };
    vaultKey = null;
    log("Enkripsi brankas", "Dinonaktifkan");
    save();
    toast("Enkripsi brankas dimatikan.");
    render();
  });

  document.querySelectorAll("[data-toggle-input]").forEach(b => b.addEventListener("click", () => {
    const inp = $(b.dataset.toggleInput);
    if (!inp) return;
    const isPw = inp.type === "password";
    inp.type = isPw ? "text" : "password";
    b.textContent = isPw ? "Sembunyi" : "Lihat";
  }));
  document.querySelectorAll("[data-toggle-area]").forEach(b => b.addEventListener("click", () => {
    const area = $(b.dataset.toggleArea);
    if (!area) return;
    const masked = area.classList.toggle("masked-area");
    b.textContent = masked ? "Lihat" : "Sembunyi";
  }));
  on("pfTwofa", "input", e => {
    const wrap = $("pfTotpPreviewWrap");
    const prev = $("pfTotpPreview");
    if (!wrap || !prev) return;
    const val = e.target.value.trim();
    wrap.hidden = !val;
    prev.setAttribute("data-totp-secret", val);
    refreshTotpWidgets();
  });

  on("genPwBtn", "click", () => {
    const inp = $("pfPassword");
    if (!inp) return;
    inp.value = generateStrongPassword(16);
    inp.type = "text";
    const tBtn = document.querySelector('[data-toggle-input="pfPassword"]');
    if (tBtn) tBtn.textContent = "Sembunyi";
    toast("Password acak dibuat.");
  });
  on("pfCopyTotpBtn", "click", async () => {
    const raw = ($("pfTwofa") && $("pfTwofa").value) || "";
    const res = await generateTotp(raw);
    if (res) copyText(res.code, "Kode 2FA (" + res.remaining + "d)");
    else toast("Secret 2FA tidak valid.");
  });

  on("pfWinPreset", "change", e => {
    const inp = $("pfWindowSize");
    if (inp) inp.value = e.target.value;
  });

  on("profileForm", "submit", e => {
    e.preventDefault();
    const d = formData(e.target);
    if (d.windowSize) {
      const normWin = normalizeWindowSize(d.windowSize);
      if (!normWin) { toast("Format ukuran jendela harus Lebar,Tinggi (contoh: 1280,800 atau 412,915)."); return; }
      d.windowSize = normWin;
    }
    d.url = normalizeUrl(d.url);
    if (d.twofaSecret && (!d.twofaReminder || d.twofaReminder === "Belum dicatat")) {
      d.twofaReminder = "Aktif (secret tersimpan)";
    }
    if (editingProfileId) {
      const cur = profileById(editingProfileId);
      const changes = [];
      if (d.password !== cur.password) {
        changes.push("Password diubah");
        cur.securityUpdatedAt = new Date().toISOString();
      }
      if (d.twofaSecret !== cur.twofaSecret) {
        changes.push("Secret 2FA diperbarui");
        cur.securityUpdatedAt = new Date().toISOString();
      }
      if (d.sessionCookie !== cur.sessionCookie) changes.push("Cookie Sesi diperbarui");
      if (d.proxyId !== cur.proxyId) changes.push("Proxy diganti");
      if (d.windowSize !== cur.windowSize) changes.push("Ukuran jendela diubah");
      if (d.sessionStatus !== cur.sessionStatus) changes.push(`Status → ${d.sessionStatus}`);
      Object.assign(cur, d);
      if (changes.length) addProfileHistory(cur, changes.join(", "));
      log("Edit profil", d.name); editingProfileId = null; cloneDraft = null;
    } else {
      const np = newProfile(d);
      addProfileHistory(np, cloneDraft ? "Dibuat dari kloning profil" : "Profil dibuat");
      state.profiles.push(np);
      cloneDraft = null;
      log("Tambah profil", d.name);
    }
    save(); toast("Profil & rahasia disimpan."); render();
  });
  on("cancelEdit", "click", () => { editingProfileId = null; cloneDraft = null; render(); });
  on("bulkPreviewBtn", "click", () => { bulkPreview = parseBulkProfiles($("bulkText").value); render(); });
  on("bulkApplyBtn", "click", () => {
    if (!bulkPreview) return;
    for (const r of bulkPreview.rows) {
      const p = newProfile(r);
      if (r._proxy) {
        let px = state.proxies.find(x => x.host === r._proxy.host && x.port === r._proxy.port);
        if (!px) {
          px = Object.assign({ id: uid(), label: "", country: "", provider: "", expiry: "",
            status: "Belum Dicek", note: "", lastChecked: "", latencyMs: null, exitIp: "", authOk: null }, r._proxy);
          state.proxies.push(px);
        } else if (!px.password && r._proxy.password) {
          px.password = r._proxy.password;
          if (!px.username && r._proxy.username) px.username = r._proxy.username;
        }
        p.proxyId = px.id;
      }
      delete p._proxy;
      state.profiles.push(p);
    }
    log("Impor massal profil", bulkPreview.rows.length + " profil (" + bulkPreview.passwords + " password, " + bulkPreview.twofas + " 2FA)");
    bulkPreview = null; save(); toast("Profil & rahasia ditambahkan."); render();
  });
  on("filterReadyAccountsBtn", "click", () => { filters.health = "Siap Pakai"; view = "akun"; render(); });
  on("filterNeedFixBtn", "click", () => { filters.health = "Perlu Perbaikan"; view = "akun"; render(); });
  const bindFilter = (id, key) => on(id, "input", e => { filters[key] = e.target.value; render(); restoreFocus(id); });
  bindFilter("fQ", "q"); bindFilter("fPlatform", "platform"); bindFilter("fStatus", "status");
  bindFilter("fGroup", "group"); bindFilter("fProxy", "proxy"); bindFilter("fHealth", "health"); bindFilter("fSort", "sort");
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
    state.profiles.forEach(p => { if (selected.has(p.id)) { p.sessionStatus = s; addProfileHistory(p, "Status massal → " + s); } });
    log("Tandai status massal", selected.size + " profil → " + s); save(); render();
  });
  on("bulkProxyBtn", "click", () => {
    if (!selected.size) { toast("Pilih profil dulu."); return; }
    const pid = $("bulkProxyId").value;
    state.profiles.forEach(p => { if (selected.has(p.id)) { p.proxyId = pid; addProfileHistory(p, "Proxy diubah (massal)"); } });
    log("Tugaskan proxy massal", selected.size + " profil"); save(); toast("Proxy diterapkan."); render();
  });
  on("bulkGroupBtn", "click", () => {
    if (!selected.size) { toast("Pilih profil dulu."); return; }
    const grp = ($("bulkGroupVal").value || "").trim();
    state.profiles.forEach(p => { if (selected.has(p.id)) p.group = grp; });
    log("Pindah grup massal", selected.size + " profil → " + (grp || "(kosong)")); save(); toast("Grup diperbarui."); render();
  });
  on("bulkWinSizeBtn", "click", () => {
    if (!selected.size) { toast("Pilih profil dulu."); return; }
    const raw = ($("bulkWinSizeVal").value || "").trim();
    let norm = "";
    if (raw) {
      norm = normalizeWindowSize(raw);
      if (!norm) { toast("Format ukuran jendela harus Lebar,Tinggi (contoh: 1280,800) atau kosongkan untuk bawaan."); return; }
    }
    state.profiles.forEach(p => { if (selected.has(p.id)) p.windowSize = norm; });
    log("Set ukuran jendela massal", selected.size + " profil → " + (norm || "bawaan"));
    save(); toast(norm ? `Ukuran jendela diatur ke ${norm}.` : "Ukuran jendela dikembalikan ke bawaan."); render();
  });
  on("bulkDeleteBtn", "click", () => {
    if (!selected.size || !confirm("Hapus " + selected.size + " profil terpilih?")) return;
    state.profiles = state.profiles.filter(p => !selected.has(p.id));
    log("Hapus profil massal", selected.size + " profil"); selected.clear(); save(); render();
  });
  on("connectRunnerForm", "submit", async e => {
    e.preventDefault();
    state.settings.runnerUrl = ($("runnerUrlInput").value || "http://127.0.0.1:4789").trim();
    state.settings.runnerKey = ($("runnerKeyInput").value || "").trim();
    save();
    await syncRunnerStatus(true, true);
  });
  on("disconnectRunnerBtn", "click", () => {
    runnerState = { connected: false, chromeFound: false, chromePath: "", platform: "", defaultBaseDir: "", activeIds: new Set(), activeList: [], diskProfiles: {}, liveSessions: {}, error: "" };
    toast("Koneksi runner diputus.");
    render();
  });
  on("downloadDesktopBundleBtn", "click", async () => {
    try {
      const res = await fetch("/kelola-akun-desktop.js");
      if (!res.ok) throw new Error("Gagal mengambil bundel desktop.");
      const code = await res.text();
      download("kelola-akun-desktop.js", code, "application/javascript;charset=utf-8");
      log("Unduh kelola-akun-desktop.js", "");
      save();
      toast("kelola-akun-desktop.js diunduh.");
    } catch (err) {
      toast("Gagal mengunduh kelola-akun-desktop.js.");
    }
  });
  on("downloadRunnerScriptBtn", "click", async () => {
    try {
      const res = await fetch("/kelola-runner.js");
      if (!res.ok) throw new Error("Gagal mengambil file runner.");
      const code = await res.text();
      download("kelola-runner.js", code, "application/javascript;charset=utf-8");
      log("Unduh kelola-runner.js", "");
      save();
      toast("kelola-runner.js diunduh.");
    } catch (err) {
      toast("Gagal mengunduh kelola-runner.js.");
    }
  });

  document.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", async () => {
    const p = profileById(b.dataset.id);
    if (b.dataset.act === "open") openProfile(p);
    else if (b.dataset.act === "autoLoginRunner" && p) await autoLoginProfileInRunner(p);
    else if (b.dataset.act === "launchRunner" && p) await launchProfileInRunner(p);
    else if (b.dataset.act === "pullCookies" && p) await pullCookiesInRunner(p);
    else if (b.dataset.act === "stopRunner") await stopProfileInRunner(p || { id: b.dataset.id, name: b.dataset.id });
    else if (b.dataset.act === "openFolder" && p) await openProfileFolderInRunner(p);
    else if (b.dataset.act === "clearCache" && p) await clearProfileCacheInRunner(p);
    else if (b.dataset.act === "dlChrome" && p) {
      const sc = buildChromeLauncherScript([p]);
      download(`chrome-${safeSlug(p.name, p.id)}.${sc.ext}`, sc.content, "text/plain;charset=utf-8");
      log("Unduh launcher Chrome", p.name); save();
      toast("Script launcher Chrome diunduh.");
    }
    else if (b.dataset.act === "copyChrome" && p) copyText(buildChromeCmd(p), "Perintah Chrome");
    else if (b.dataset.act === "secrets" && p) { modalProfileId = p.id; modalRevealed.clear(); renderModal(); bindModal(); }
    else if (b.dataset.act === "copyPw" && p) copyText(p.password, "Password");
    else if (b.dataset.act === "copy2fa" && p) {
      const res = await generateTotp(p.twofaSecret);
      if (res) copyText(res.code, "Kode 2FA (" + res.remaining + "d)");
      else toast("Secret 2FA TOTP belum ada atau tidak valid.");
    }
    else if (b.dataset.act === "close" && p) { p.sessionStatus = "Ditutup"; log("Tutup sesi", p.name); save(); render(); }
    else if (b.dataset.act === "fav" && p) { p.favorite = !p.favorite; save(); render(); }
    else if (b.dataset.act === "edit") { cloneDraft = null; editingProfileId = b.dataset.id; view = "akun"; render(); window.scrollTo(0, 0); }
    else if (b.dataset.act === "clone" && p) {
      editingProfileId = null;
      cloneDraft = Object.assign({}, newProfile(), {
        name: (p.name || "Akun") + " (Salinan)",
        platform: p.platform,
        group: p.group || "",
        category: p.category || "",
        browser: p.browser,
        windowSize: p.windowSize || "",
        url: defaultLoginUrl(p.platform),
        extraUrls: p.extraUrls || "",
        proxyId: p.proxyId || "",
        photoFolder: p.photoFolder || "",
        coverFolder: p.coverFolder || "",
        bio: p.bio || "",
        note: p.note || "",
      });
      view = "akun";
      render();
      window.scrollTo(0, 0);
      toast("Formulir kloning siap. Isi nama/UID/email unik lalu Simpan.");
    }
    else if (b.dataset.act === "copy" && p) copyText(p.uid || p.email || p.name, "ID");
    else if (b.dataset.act === "copyProxy") { const px = proxyById(b.dataset.id); if (px) copyText(proxyFullString(px), "Proxy"); }
    else if (b.dataset.act === "copyProxyUser") { const px = proxyById(b.dataset.id); if (px) copyText(px.username, "Username Proxy"); }
    else if (b.dataset.act === "copyProxyPw") { const px = proxyById(b.dataset.id); if (px) copyText(px.password, "Password Proxy"); }
    else if (b.dataset.act === "del" && p && confirm("Hapus profil " + p.name + "?")) {
      state.profiles = state.profiles.filter(x => x.id !== p.id);
      log("Hapus profil", p.name); save(); render();
    }
  }));
  document.querySelectorAll('[data-dact="delDisk"]').forEach(b => b.addEventListener("click", async () => {
    await deleteDiskProfileInRunner(b.dataset.slug);
  }));
  on("checkSessionsBtn", "click", async () => { await syncRunnerStatus(true, true); });
  on("refreshRunnerBtn", "click", async () => { await syncRunnerStatus(true, true); });
  on("measureDiskBtn", "click", async () => { await syncRunnerStatus(true, true, false, true); });
  on("autoLoginSelectedRunnerBtn", "click", async () => {
    const list = state.profiles.filter(p => selected.has(p.id));
    if (!list.length) { toast("Pilih profil dulu di menu Data Akun."); return; }
    const gridMode = state.settings.autoTileGrid || "off";
    for (let i = 0; i < list.length; i++) {
      await autoLoginProfileInRunner(list[i], gridMode !== "off" ? computeTileLayout(i, gridMode) : null);
    }
  });
  on("launchSelectedRunnerBtn", "click", async () => {
    const list = state.profiles.filter(p => selected.has(p.id));
    if (!list.length) { toast("Pilih profil dulu di menu Data Akun."); return; }
    const gridMode = state.settings.autoTileGrid || "off";
    for (let i = 0; i < list.length; i++) {
      await launchProfileInRunner(list[i], gridMode !== "off" ? computeTileLayout(i, gridMode) : null);
    }
  });
  on("tileLaunchSelectedBtn", "click", async () => {
    const list = state.profiles.filter(p => selected.has(p.id));
    if (!list.length) { toast("Pilih profil dulu di menu Data Akun."); return; }
    const gridMode = (state.settings.autoTileGrid && state.settings.autoTileGrid !== "off") ? state.settings.autoTileGrid : "2x2";
    for (let i = 0; i < list.length; i++) {
      await launchProfileInRunner(list[i], computeTileLayout(i, gridMode));
    }
  });
  on("pullCookiesSelectedBtn", "click", async () => {
    const list = state.profiles.filter(p => selected.has(p.id));
    if (!list.length) { toast("Pilih profil dulu di menu Data Akun."); return; }
    for (const p of list) await pullCookiesInRunner(p);
  });
  on("openAllBtn", "click", () => {
    const list = state.profiles.filter(p => selected.has(p.id) && p.url);
    if (!list.length) { toast("Pilih profil dulu di menu Data Akun."); return; }
    list.forEach(p => openProfile(p));
  });
  on("downloadSelectedLauncherBtn", "click", () => {
    const list = state.profiles.filter(p => selected.has(p.id));
    if (!list.length) { toast("Pilih profil dulu di menu Data Akun."); return; }
    const sc = buildChromeLauncherScript(list);
    download(`launch-chrome-terpilih.${sc.ext}`, sc.content, "text/plain;charset=utf-8");
    log("Unduh launcher massal", list.length + " profil Chrome"); save();
    toast(`Script launcher untuk ${list.length} profil Chrome diunduh.`);
  });
  on("closeAllBtn", "click", () => {
    state.profiles.forEach(p => { p.sessionStatus = "Ditutup"; });
    log("Tandai semua ditutup", ""); save(); render();
  });
  on("randomPhotoCheck", "change", e => { randomAvatarFromFolder = !!e.target.checked; });
  on("bulkPhotoFolderBtn", "click", () => {
    const val = ($("bulkPhotoFolderInput") && $("bulkPhotoFolderInput").value || "").trim();
    if (!val) { toast("Isi path folder foto terlebih dahulu."); return; }
    state.profiles.forEach(p => { p.photoFolder = val; });
    log("Set folder foto massal", state.profiles.length + " profil");
    save(); toast("Folder foto diterapkan ke semua akun."); render();
  });
  on("autoAvatarAllBtn", "click", async () => {
    const targets = state.profiles.filter(p => (p.photoFolder || "").trim() || pendingAvatarFiles.has(p.id));
    if (!targets.length) { toast("Belum ada akun yang memiliki folder/file foto."); return; }
    for (const p of targets) await uploadAvatarInRunner(p);
  });
  on("autoFillInfoAllBtn", "click", async () => {
    const targets = state.profiles.filter(p =>
      [p.firstName, p.lastName, p.bio, p.hometown, p.currentCity, p.work, p.website].some(x => (x || "").trim())
    );
    if (!targets.length) { toast("Belum ada akun yang memiliki info profil terisi."); return; }
    for (const p of targets) await fillProfileInfoInRunner(p);
  });
  document.querySelectorAll(".avatarFilePick").forEach(inp => inp.addEventListener("change", () => {
    const file = inp.files && inp.files[0];
    const id = inp.dataset.id;
    if (!file || !id) return;
    if (file.size > 8 * 1024 * 1024) { toast("Ukuran gambar maksimal 8 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      pendingAvatarFiles.set(id, { name: file.name, base64: String(reader.result || "") });
      toast("Gambar dipilih: " + file.name);
      render();
    };
    reader.readAsDataURL(file);
  }));
  document.querySelectorAll(".btnAutoAvatar").forEach(btn => btn.addEventListener("click", async () => {
    const p = profileById(btn.dataset.id);
    if (!p) return;
    const form = btn.closest("form.infoForm");
    const folderInput = form && form.querySelector('input[name="photoFolder"]');
    const curPath = folderInput ? folderInput.value.trim() : p.photoFolder;
    if (folderInput && curPath !== p.photoFolder) {
      p.photoFolder = curPath;
      save();
    }
    await uploadAvatarInRunner(p, curPath);
  }));
  document.querySelectorAll(".btnAutoFillInfo").forEach(btn => btn.addEventListener("click", async () => {
    const p = profileById(btn.dataset.id);
    if (!p) return;
    const form = btn.closest("form.infoForm");
    if (form) {
      const d = formData(form);
      p.firstName = d.firstName; p.lastName = d.lastName; p.bio = d.bio;
      p.hometown = d.hometown; p.currentCity = d.currentCity; p.work = d.work; p.website = d.website;
      save();
    }
    await fillProfileInfoInRunner(p);
  }));
  document.querySelectorAll(".infoForm").forEach(f => f.addEventListener("submit", e => {
    e.preventDefault();
    const p = profileById(f.dataset.id); if (!p) return;
    const d = formData(f);
    p.photoFolder = d.photoFolder; p.coverFolder = d.coverFolder;
    p.firstName = d.firstName; p.lastName = d.lastName; p.bio = d.bio;
    p.hometown = d.hometown; p.currentCity = d.currentCity; p.work = d.work; p.website = d.website;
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
  on("qStatusFilter", "change", e => { queueStatusFilter = e.target.value; render(); });
  document.querySelectorAll("[data-qact]").forEach(b => b.addEventListener("click", async () => {
    const q = state.queue.find(x => x.id === b.dataset.id); if (!q) return;
    if (b.dataset.qact === "prepUpload") await prepareQueueUploadInRunner(q);
    else if (b.dataset.qact === "copy") copyText([q.caption, q.hashtags].filter(Boolean).join("\n"), "Caption");
    else if (b.dataset.qact === "done") { q.status = "Terposting"; log("Antrean terposting", q.title); save(); render(); }
    else if (b.dataset.qact === "edit") { editingQueueId = q.id; render(); window.scrollTo(0, 0); }
    else if (b.dataset.qact === "del" && confirm("Hapus antrean " + q.title + "?")) {
      state.queue = state.queue.filter(x => x.id !== q.id); log("Hapus antrean", q.title); save(); render();
    }
  }));
  on("templateForm", "submit", e => {
    e.preventDefault();
    const d = formData(e.target);
    if (editingTemplateId) {
      Object.assign(state.templates.find(t => t.id === editingTemplateId), d);
      log("Edit template", d.title); editingTemplateId = null;
    } else {
      state.templates.push(Object.assign({ id: uid() }, d));
      log("Tambah template", d.title);
    }
    save(); toast("Template disimpan."); render();
  });
  on("cancelTpl", "click", () => { editingTemplateId = null; render(); });
  document.querySelectorAll("[data-tact]").forEach(b => b.addEventListener("click", () => {
    const t = state.templates.find(x => x.id === b.dataset.id); if (!t) return;
    if (b.dataset.tact === "spinCopy") copyText(spinText(t.text), "Variasi template");
    else if (b.dataset.tact === "edit") { editingTemplateId = t.id; render(); }
    else if (b.dataset.tact === "del" && confirm("Hapus template " + t.title + "?")) {
      state.templates = state.templates.filter(x => x.id !== t.id); log("Hapus template", t.title); save(); render();
    }
  }));
  on("logQ", "input", e => { $("logList").innerHTML = logListHtml(e.target.value); });
  on("exportLogBtn", "click", () => {
    const lines = ["Waktu,Aksi,Detail", ...state.logs.map(l => [l.time, l.action, l.detail].map(csvEscape).join(","))];
    download("kelola-akun-log.csv", lines.join("\n"), "text/csv;charset=utf-8");
    toast("Log diekspor ke CSV.");
  });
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
      state.proxies.push(Object.assign({ id: uid(), lastChecked: "", latencyMs: null, exitIp: "", authOk: null }, d));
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
        username: r.username, password: r.password || "", country: "", provider: "", expiry: "", status: "Belum Dicek",
        note: "", lastChecked: "", latencyMs: null, exitIp: "", authOk: null });
    }
    log("Impor massal proxy", proxyBulkPreview.rows.length + " proxy (" + proxyBulkPreview.passwords + " password disimpan)");
    proxyBulkPreview = null; save(); toast("Proxy ditambahkan."); render();
  });
  on("testAllProxiesBtn", "click", async () => {
    if (!state.proxies.length) { toast("Pool proxy kosong."); return; }
    toast(`Menguji ${state.proxies.length} proxy via Runner…`);
    let okCount = 0;
    for (const p of state.proxies) {
      try {
        const res = await runnerRequest("/api/check-proxy", "POST", {
          host: p.host, port: Number(p.port), type: p.type || "HTTP",
          username: p.username || "", password: p.password || "",
        });
        p.status = res.reachable && res.authOk !== false ? "Aktif" : "Mati";
        p.latencyMs = res.latencyMs;
        p.exitIp = res.exitIp || "";
        p.authOk = res.authOk !== undefined ? res.authOk : null;
        if (res.country && !p.country) p.country = res.country;
        p.lastChecked = new Date().toISOString();
        if (p.status === "Aktif") okCount++;
      } catch (err) {
        p.status = "Mati";
        p.latencyMs = null;
        p.exitIp = "";
        p.authOk = null;
        p.lastChecked = new Date().toISOString();
      }
    }
    log("Uji massal proxy", `${okCount}/${state.proxies.length} aktif`);
    save(); toast(`Selesai: ${okCount}/${state.proxies.length} proxy aktif.`); render();
  });
  on("autoAssignProxyBtn", "click", () => {
    const pool = state.proxies.filter(px => px.status !== "Mati");
    if (!pool.length) { toast("Tidak ada proxy tersedia (non-Mati)."); return; }
    const targets = state.profiles.filter(p => !p.proxyId);
    if (!targets.length) { toast("Semua profil sudah memiliki proxy."); return; }
    targets.forEach((p, i) => { p.proxyId = pool[i % pool.length].id; addProfileHistory(p, "Proxy otomatis ditugaskan"); });
    log("Bagi proxy merata", `${targets.length} profil ditugaskan`);
    save(); toast(`${targets.length} profil mendapat proxy.`); render();
  });
  document.querySelectorAll("[data-pact]").forEach(b => b.addEventListener("click", async () => {
    const p = proxyById(b.dataset.id); if (!p) return;
    if (b.dataset.pact === "copy") copyText(p.host + ":" + p.port, "Proxy");
    else if (b.dataset.pact === "copyFull") copyText(proxyFullString(p), "Proxy + Auth");
    else if (b.dataset.pact === "copyPw") copyText(p.password, "Password Proxy");
    else if (b.dataset.pact === "testRunner") {
      try {
        const res = await runnerRequest("/api/check-proxy", "POST", {
          host: p.host, port: Number(p.port), type: p.type || "HTTP",
          username: p.username || "", password: p.password || "",
        });
        p.status = res.reachable && res.authOk !== false ? "Aktif" : "Mati";
        p.latencyMs = res.reachable ? res.latencyMs : null;
        p.exitIp = res.exitIp || "";
        p.authOk = res.authOk !== undefined ? res.authOk : null;
        if (res.country && !p.country) p.country = res.country;
        p.lastChecked = new Date().toISOString();
        log("Uji proxy via Runner", `${p.host}:${p.port} → ${p.status} (${res.latencyMs}ms${res.exitIp ? ", IP " + res.exitIp : ""})`);
        save();
        toast(p.status === "Aktif"
          ? `Proxy aktif (${res.latencyMs}ms${res.exitIp ? " · IP " + res.exitIp : ""}).`
          : (res.note || `Proxy gagal (${res.error || "Auth ditolak"}).`));
        render();
      } catch (err) {
        toast("Gagal menguji proxy: " + err.message);
      }
    }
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
    state.settings.launcherOs = $("setLauncherOs").value;
    state.settings.chromeProfilesDir = $("setChromeDir").value.trim() || "C:\\ChromeProfiles";
    state.settings.chromeWindowSize = $("setChromeWin").value.trim();
    state.settings.autoTileGrid = $("setTileGrid").value || "off";
    state.settings.chromeLang = $("setChromeLang").value.trim();
    state.settings.passwordMaxAgeDays = Math.max(0, Number($("setPwMaxAge").value) || 0);
    state.settings.vaultAutoLockMin = Number($("setAutoLock").value) || 0;
    state.settings.autoLoginUseCookie = !!$("setAutoLoginCookie").checked;
    log("Simpan pengaturan", "tema " + state.settings.theme); save(); toast("Pengaturan disimpan."); render();
  });
  on("exportSecretsCheck", "change", e => { includeSecretsExport = e.target.checked; });
  on("exportJsonBtn", "click", () => {
    state.settings.lastBackupAt = new Date().toISOString();
    download("kelola-akun-backup.json", JSON.stringify(buildJsonBackup(), null, 2), "application/json");
    log("Backup JSON", includeSecretsExport ? "dengan rahasia" : "tanpa rahasia"); save(); render();
  });
  on("exportCsvBtn", "click", exportCsv);
  on("importJsonFile", "change", e => readFile(e.target, text => {
    try {
      const s = JSON.parse(text);
      if (!Array.isArray(s.profiles)) throw new Error("format");
      if (!confirm("Pulihkan backup? Data lokal saat ini akan diganti.")) return;
      state = normalizeState({
        profiles: s.profiles || [],
        proxies: s.proxies || [],
        queue: s.queue || [],
        templates: s.templates || [],
        logs: s.logs || [],
        settings: Object.assign({}, state.settings, s.settings || {}),
      });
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
      state.profiles.push(newProfile({
        name: r[0], platform, uid: r[2] || "", email: r[3] || "",
        group: r[4] || "", category: r[5] || "", browser: BROWSERS.includes(r[6]) ? r[6] : "HP",
        sessionStatus: SESSION_STATUSES.includes(r[7]) ? r[7] : "Belum Login",
        url: normalizeUrl(r[8] || ""), twofaReminder: r[9] || "Belum dicatat", note: r[11] || "",
        password: r[12] || "", twofaSecret: r[13] || "", sessionCookie: r[14] || "", accessToken: r[15] || "",
      }));
      added++;
    }
    log("Impor CSV", added + " profil"); save(); toast(added + " profil diimpor."); render();
  }));
  on("clearAllBtn", "click", () => {
    if (!confirm("Hapus SEMUA data lokal Kelola Akun di browser ini?")) return;
    vaultMeta = { enabled: false, locked: false, salt: "", iv: "", cipherText: "" };
    vaultKey = null;
    state = emptyState(state.settings);
    selected.clear(); save(); toast("Semua data dihapus."); render();
  });
  bindModal();
}

function bindModal() {
  const backdrop = document.getElementById("modalBackdrop");
  const closeBtn = document.getElementById("closeModalBtn");
  const editBtn = document.getElementById("modalEditBtn");
  const autoLoginBtn = document.getElementById("modalAutoLoginBtn");
  const pullCookiesBtn = document.getElementById("modalPullCookiesBtn");
  const launchRunnerBtn = document.getElementById("modalLaunchRunnerBtn");
  const openBtn = document.getElementById("modalOpenBtn");
  const p = modalProfileId ? profileById(modalProfileId) : null;
  if (!backdrop || !p) return;
  const closeModal = () => { modalProfileId = null; modalRevealed.clear(); renderModal(); };
  backdrop.addEventListener("click", e => { if (e.target === backdrop) closeModal(); });
  if (closeBtn) closeBtn.addEventListener("click", closeModal);
  if (editBtn) editBtn.addEventListener("click", () => {
    cloneDraft = null;
    editingProfileId = p.id;
    closeModal();
    view = "akun";
    render();
    window.scrollTo(0, 0);
  });
  if (autoLoginBtn) autoLoginBtn.addEventListener("click", async () => { await autoLoginProfileInRunner(p); });
  if (pullCookiesBtn) pullCookiesBtn.addEventListener("click", async () => { await pullCookiesInRunner(p); });
  if (launchRunnerBtn) launchRunnerBtn.addEventListener("click", async () => { await launchProfileInRunner(p); });
  if (openBtn) openBtn.addEventListener("click", () => { openProfile(p); });
  document.querySelectorAll("[data-mact]").forEach(b => b.addEventListener("click", async () => {
    const act = b.dataset.mact;
    const key = b.dataset.key;
    const px = proxyById(p.proxyId);
    if (act === "toggle") {
      if (modalRevealed.has(key)) modalRevealed.delete(key);
      else modalRevealed.add(key);
      renderModal();
      bindModal();
    } else if (act === "copy") {
      const labels = { password: "Password", twofaSecret: "Secret 2FA", sessionCookie: "Cookie Sesi", accessToken: "Token Akses" };
      copyText(p[key] || "", labels[key] || "Rahasia");
    } else if (act === "copyTotp") {
      const res = await generateTotp(p.twofaSecret);
      if (res) copyText(res.code, "Kode 2FA (" + res.remaining + "d)");
      else toast("Secret 2FA tidak valid.");
    } else if (act === "copyProxyHost" && px) {
      copyText(px.host + ":" + px.port, "Host:Port Proxy");
    } else if (act === "copyProxyFull" && px) {
      copyText(proxyFullString(px), "Proxy + Auth");
    }
  }));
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
  if (vaultMeta.locked) { toast("Buka brankas terlebih dahulu."); return; }
  const b = e.target.closest("button[data-view]");
  if (!b) return;
  view = b.dataset.view;
  document.getElementById("sidebar").classList.remove("open");
  render();
});
document.getElementById("hamburger").addEventListener("click", () =>
  document.getElementById("sidebar").classList.toggle("open"));
["click", "keydown"].forEach(ev => document.addEventListener(ev, () => { lastActivityAt = Date.now(); }));
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && modalProfileId) {
    modalProfileId = null; modalRevealed.clear(); renderModal(); return;
  }
  if (vaultMeta.locked) return;
  if (e.target.matches("input,textarea,select")) return;
  if (e.key === "/") { e.preventDefault(); view = "akun"; render(); restoreFocus("fQ"); }
  if (e.key === "n") { view = "akun"; editingProfileId = null; render(); window.scrollTo(0, 0); }
});
let runnerPollTick = 0;
setInterval(() => {
  refreshTotpWidgets();
  const mins = Number(state.settings.vaultAutoLockMin || 0);
  if (mins > 0 && vaultMeta.enabled && !vaultMeta.locked && (Date.now() - lastActivityAt) >= mins * 60000) {
    lockVaultNow();
  }
  runnerPollTick++;
  if (runnerPollTick % 5 === 0 && !vaultMeta.locked && runnerState.connected && runnerState.activeIds.size > 0) {
    syncRunnerStatus(false, true, true);
  }
}, 1000);
render();
