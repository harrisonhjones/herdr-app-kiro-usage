#!/usr/bin/env node
// Read kiro-cli auth from its SQLite DB and call GetUsageLimits.
// Uses Node 22+ built-in sqlite module — no npm deps.

import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

function dbPath() {
  if (process.platform === "win32") {
    // kiro-cli on Windows stores in LocalAppData (not APPDATA/Roaming)
    const base = process.env.LOCALAPPDATA ?? join(process.env.USERPROFILE, "AppData", "Local");
    return join(base, "Kiro-Cli", "data.sqlite3");
  }
  if (process.platform === "darwin") {
    return join(process.env.HOME, "Library", "Application Support", "kiro-cli", "data.sqlite3");
  }
  const base = process.env.XDG_DATA_HOME ?? join(process.env.HOME, ".local", "share");
  return join(base, "kiro-cli", "data.sqlite3");
}

function query(db, table, key) {
  const row = db.prepare(`SELECT value FROM ${table} WHERE key = ?`).get(key);
  if (!row) return null;
  try { return JSON.parse(row.value); } catch { return row.value; }
}

function regionFromArn(arn) {
  // arn:aws:codewhisperer:us-east-1:...
  const parts = arn?.split(":");
  return parts?.[3] ?? "us-east-1";
}

function refreshIfNeeded(db, tokenData) {
  const expires = new Date(tokenData.expires_at);
  const remainingSec = (expires - Date.now()) / 1000;
  if (remainingSec > 120) return tokenData.access_token;

  console.error("Token expiring soon, refreshing...");
  execFileSync("kiro", ["debug", "refresh-auth-token"], { timeout: 15000, stdio: "ignore" });
  const db2 = new DatabaseSync(DB_PATH, { readOnly: true });
  const fresh =
    query(db2, "auth_kv", "kirocli:social:token") ??
    query(db2, "auth_kv", "kirocli:odic:token");
  db2.close();
  return fresh.access_token;
}

const DB_PATH = dbPath();

if (!existsSync(DB_PATH)) {
  console.error(`DB not found: ${DB_PATH}`);
  process.exit(1);
}

const db = new DatabaseSync(DB_PATH, { readOnly: true });

// Try social login first (Google/GitHub), fall back to OIDC
const tokenData =
  query(db, "auth_kv", "kirocli:social:token") ??
  query(db, "auth_kv", "kirocli:odic:token");

if (!tokenData || typeof tokenData !== "object") {
  console.error("No token found. Run 'kiro login'.");
  process.exit(1);
}

const accessToken = refreshIfNeeded(db, tokenData);

// Profile ARN: prefer token's own field, fall back to state table
const profileArn =
  tokenData.profile_arn ??
  query(db, "state", "api.codewhisperer.profile")?.arn ??
  null;

// Region: from ARN, then token, then default
const region = regionFromArn(profileArn) ?? tokenData.region ?? "us-east-1";

db.close();

const url = `https://management.${region}.kiro.dev/`;
const body = JSON.stringify({ product: "KIRO", ...(profileArn ? { profileArn } : {}) });

const resp = await fetch(url, {
  method: "POST",
  headers: {
    "Authorization": `Bearer ${accessToken}`,
    "Content-Type": "application/x-amz-json-1.0",
    "X-Amz-Target": "AmazonCodeWhispererService.GetUsageLimits",
  },
  body,
});

if (!resp.ok) {
  const text = await resp.text();
  console.error(`HTTP ${resp.status}: ${text}`);
  process.exit(1);
}

const result = await resp.json();
console.log(JSON.stringify(result, null, 2));
