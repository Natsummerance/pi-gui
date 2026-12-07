"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomBytes, scryptSync } = require("node:crypto");

const directory = process.env.PI_POCKET_DIR || path.join(os.homedir(), "AI/state/pi-pocket");
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
if ((fs.statSync(directory).mode & 0o077) !== 0) {
  throw new Error("Pocket state must have owner-only permissions. Choose a private PI_POCKET_DIR.");
}

const password = randomBytes(24).toString("base64url");
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 32);

fs.writeFileSync(
  path.join(directory, "password.json"),
  JSON.stringify({ salt: salt.toString("hex"), hash: hash.toString("hex") }) + "\n",
  { mode: 0o600, flag: "wx" },
);
fs.writeFileSync(path.join(directory, "enabled"), "", { mode: 0o600, flag: "a" });
console.log("Pi Pocket access password (shown once): " + password);
