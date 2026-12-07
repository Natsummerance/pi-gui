"use strict";
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { scrypt, timingSafeEqual, randomBytes } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const dir = process.env.PI_POCKET_DIR || path.join(os.homedir(), "AI/state/pi-pocket");
const port = Number(process.env.PI_POCKET_PORT ?? 18842);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("Invalid PI_POCKET_PORT");
const loopbackOrigin = `http://127.0.0.1:${port}`;
const publicUrl = new URL(process.env.PI_POCKET_ORIGIN ?? loopbackOrigin);
const local = publicUrl.origin === loopbackOrigin;
if (
  (!local && publicUrl.protocol !== "https:") ||
  publicUrl.pathname !== "/" ||
  publicUrl.username ||
  publicUrl.password ||
  publicUrl.search ||
  publicUrl.hash
) {
  throw new Error("PI_POCKET_ORIGIN must be an HTTPS origin or the exact loopback origin");
}
const { host, origin } = publicUrl;
const cookie = local ? "pi_pocket_local" : "__Host-pi_session";
const attrs = "; Path=/; HttpOnly; SameSite=Strict" + (local ? "" : "; Secure");
const secret = JSON.parse(fs.readFileSync(path.join(dir, "password.json"), "utf8"));
if (!/^[a-f0-9]{32}$/.test(secret.salt) || !/^[a-f0-9]{64}$/.test(secret.hash)) {
  throw new Error("Invalid Pocket password record. Run node pocket/setup.cjs first.");
}
const sessions = new Map(),
  attempts = new Map();
let recent = [],
  checking = 0;
const assets = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/ui.js": ["ui.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
  "/manifest.webmanifest": ["manifest.webmanifest", "application/manifest+json"],
  "/icon.192.png": ["icon.192.png", "image/png"],
  "/icon.512.png": ["icon.512.png", "image/png"],
};
function fail(status, message) {
  return Object.assign(new Error(message), { status });
}
function forward(body) {
  return new Promise((resolve, reject) => {
    const r = http.request(
      {
        socketPath: path.join(dir, "desktop.sock"),
        path: "/dispatch",
        method: "POST",
        headers: { "Content-Type": "application/json" },
      },
      (reply) => {
        const parts = [];
        reply.on("data", (c) => parts.push(c));
        reply.on("end", () => resolve([reply.statusCode, Buffer.concat(parts)]));
        reply.on("error", () => reject(fail(503, "桌面连接已断开。")));
      },
    );
    r.setTimeout(60000, () => r.destroy());
    r.on("error", () => reject(fail(503, "等待 Mac 上启用远程连接的 Pi 桌面端。")));
    r.end(body);
  });
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
  for (const [k, v] of sessions) if (v <= now) sessions.delete(k);
}, 60000).unref();
http
  .createServer({ requestTimeout: 20000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    const json = (n, data) => {
      res.writeHead(n, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    try {
      if (req.headers.host !== host) throw fail(421, "访问域名不匹配。");
      if (req.method === "GET" && Object.hasOwn(assets, req.url)) {
        const [file, type] = assets[req.url];
        res.writeHead(200, { "content-type": type });
        res.end(fs.readFileSync(path.join(__dirname, file)));
        return;
      }
      if (req.method !== "POST" || !["/login", "/logout", "/rpc"].includes(req.url))
        throw fail(404, "页面不存在。");
      if (
        req.headers.origin !== origin ||
        req.headers["content-type"]?.split(";")[0] !== "application/json"
      )
        throw fail(403, "请求来源无效。");
      const sid = (req.headers.cookie || "")
        .split(";")
        .map((x) => x.trim())
        .find((x) => x.startsWith(cookie + "="))
        ?.slice(cookie.length + 1);
      if (req.url !== "/login" && !(sessions.get(sid) > Date.now())) throw fail(401, "请登录。");
      let raw = "";
      req.setEncoding("utf8");
      for await (const c of req) {
        raw += c;
        if (Buffer.byteLength(raw) > 300000) throw fail(413, "请求过大。");
      }
      if (req.url === "/login") {
        const now = Date.now(),
          ip = req.socket.remoteAddress;
        recent = recent.filter((t) => now - t < 60000);
        let a = attempts.get(ip);
        if (!a || a.until <= now) {
          a = { count: 0, until: now + 600000 };
          attempts.set(ip, a);
        }
        if (a.count >= 6 || recent.length >= 24 || checking >= 3)
          throw fail(429, "尝试过于频繁，请稍后再试。");
        a.count++;
        recent.push(now);
        const { password } = JSON.parse(raw);
        if (typeof password !== "string" || password.length > 256) throw fail(401, "密码错误。");
        checking++;
        let valid;
        try {
          valid = timingSafeEqual(
            await derive(password, Buffer.from(secret.salt, "hex"), 32),
            Buffer.from(secret.hash, "hex"),
          );
        } finally {
          checking--;
        }
        if (!valid) throw fail(401, "密码错误。");
        attempts.delete(ip);
        const token = randomBytes(32).toString("base64url");
        sessions.set(token, now + 7 * 86400000);
        res.setHeader("Set-Cookie", cookie + "=" + token + attrs + "; Max-Age=604800");
        return json(200, { ok: true });
      }
      if (req.url === "/logout") {
        sessions.delete(sid);
        res.setHeader("Set-Cookie", cookie + "=" + attrs + "; Max-Age=0");
        return json(200, { ok: true });
      }
      const [code, body] = await forward(raw);
      res.writeHead(code, { "content-type": "application/json" });
      res.end(body);
    } catch (e) {
      json(e.status || 400, { error: e.status ? e.message : "请求格式无效。" });
    }
  })
  .listen(port, "127.0.0.1", () =>
    console.log("Pi Pocket gateway listening on loopback port " + port),
  );
