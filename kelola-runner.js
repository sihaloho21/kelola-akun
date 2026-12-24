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
const EMBEDDED_FILES = null;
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
