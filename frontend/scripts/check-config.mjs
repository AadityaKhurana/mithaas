import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "..");
const ENV_LOCAL_PATH = path.join(FRONTEND_DIR, ".env.local");
const ENV_PATH = path.join(FRONTEND_DIR, ".env");

const REQUIRED_KEYS = [
  "VITE_WS_URL",
  "VITE_HTTP_URL",
  "VITE_IDENTITY_POOL_ID",
  "VITE_REGION",
];

const DEV_SECRET_KEYS = [
  "VITE_DEV_AWS_ACCESS_KEY_ID",
  "VITE_DEV_AWS_SECRET_ACCESS_KEY",
];

/**
 * Matches frontend/src/config.ts: empty, "MOCK*", "<", or "changeme" = NOT GIVEN.
 */
function isGiven(raw) {
  if (raw === undefined || raw === null) return false;
  const value = String(raw).trim();
  if (!value) return false;
  if (value.startsWith("MOCK")) return false;
  if (value.includes("<")) return false;
  if (value.toLowerCase().includes("changeme")) return false;
  return true;
}

function parseEnvContent(content) {
  const map = new Map();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    map.set(key, val);
  }
  return map;
}

function readEnvFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return new Map();
    return parseEnvContent(fs.readFileSync(filePath, "utf8"));
  } catch {
    return new Map();
  }
}

function tryGitFetch() {
  try {
    execFileSync("git", ["fetch"], {
      cwd: FRONTEND_DIR,
      stdio: "ignore",
      timeout: 15000,
    });
    return true;
  } catch {
    return false;
  }
}

function readOriginMainEnvExample() {
  try {
    const out = execFileSync(
      "git",
      ["show", "origin/main:frontend/.env.example"],
      {
        cwd: FRONTEND_DIR,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 10000,
      }
    );
    return parseEnvContent(out);
  } catch {
    return new Map();
  }
}

function resolveKey(key, envLocal, envFile, originMain) {
  if (isGiven(envLocal.get(key))) {
    return { status: "GIVEN", source: ".env.local", value: envLocal.get(key) };
  }
  if (isGiven(envFile.get(key))) {
    return { status: "GIVEN", source: ".env", value: envFile.get(key) };
  }
  if (isGiven(originMain.get(key))) {
    return { status: "GIVEN", source: "origin/main", value: originMain.get(key) };
  }
  return { status: "MOCK", source: null, value: null };
}

function promptYesNo(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim().toLowerCase().startsWith("y"));
    });
  });
}

async function main() {
  const fetched = tryGitFetch();
  console.log(
    fetched
      ? "[config:check] git fetch completed"
      : "[config:check] git fetch skipped (git unavailable or offline)"
  );

  const envLocal = readEnvFile(ENV_LOCAL_PATH);
  const envFile = readEnvFile(ENV_PATH);
  const originMain = readOriginMainEnvExample();

  console.log("\nRequired details (values are never printed):");
  const resolved = {};
  const copyCandidates = [];

  for (const key of REQUIRED_KEYS) {
    const info = resolveKey(key, envLocal, envFile, originMain);
    resolved[key] = info;

    if (info.status === "GIVEN") {
      console.log(`  ${key}: GIVEN (source: ${info.source})`);
      if (info.source === "origin/main") {
        copyCandidates.push({ key, value: info.value });
      }
    } else {
      console.log(`  ${key}: MOCK`);
    }
  }

  const hasDevKeyId =
    isGiven(envLocal.get(DEV_SECRET_KEYS[0])) || isGiven(envFile.get(DEV_SECRET_KEYS[0]));
  const hasDevSecret =
    isGiven(envLocal.get(DEV_SECRET_KEYS[1])) || isGiven(envFile.get(DEV_SECRET_KEYS[1]));
  const hasDevCreds = hasDevKeyId && hasDevSecret;

  const modes = {
    ws: resolved.VITE_WS_URL.status === "GIVEN" ? "real" : "mock",
    transcribe:
      resolved.VITE_REGION.status === "GIVEN" &&
      (resolved.VITE_IDENTITY_POOL_ID.status === "GIVEN" || hasDevCreds)
        ? "real"
        : "mock",
    http: resolved.VITE_HTTP_URL.status === "GIVEN" ? "real" : "mock",
  };

  console.log("\nService modes:");
  console.log(`  ws:         ${modes.ws}`);
  console.log(`  transcribe: ${modes.transcribe}`);
  console.log(`  http:       ${modes.http}`);

  if (copyCandidates.length > 0) {
    const keysList = copyCandidates.map((c) => c.key).join(", ");
    if (process.stdin.isTTY) {
      const accepted = await promptYesNo(
        `\nReal non-secret value(s) found on origin/main (${keysList}). Copy into .env.local? [y/N] `
      );
      if (accepted) {
        const lines = copyCandidates.map((c) => `${c.key}=${c.value}`).join("\n");
        const prefix =
          fs.existsSync(ENV_LOCAL_PATH) &&
          !fs.readFileSync(ENV_LOCAL_PATH, "utf8").endsWith("\n")
            ? "\n"
            : "";
        fs.appendFileSync(ENV_LOCAL_PATH, `${prefix}${lines}\n`, "utf8");
        console.log(`Copied ${copyCandidates.length} key(s) into frontend/.env.local.`);
      } else {
        console.log("Skipped copying to frontend/.env.local.");
      }
    } else {
      console.log(
        `\nNote: Real value(s) exist on origin/main for: ${keysList}. Run interactively to copy them into .env.local.`
      );
    }
  }
}

try {
  await main();
} catch (err) {
  console.log(`[config:check] warning: ${err instanceof Error ? err.message : String(err)}`);
} finally {
  process.exitCode = 0;
}
