import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { get } from "node:http";
import { cpus, freemem, homedir, totalmem } from "node:os";
import path from "node:path";
import type { LiveMetrics } from "../../contracts/live-metrics";

const run = promisify(execFile);
let previousNetwork:
  { interfaceName: string; received: number; sent: number; time: number } | undefined;
let previous: { idle: number; total: number; time: number } | undefined;

function cpuPercent(): number | null {
  const next = cpus().reduce(
    (sum, cpu) => ({
      idle: sum.idle + cpu.times.idle,
      total: sum.total + Object.values(cpu.times).reduce((a, b) => a + b, 0),
    }),
    { idle: 0, total: 0 },
  );
  const old = previous;
  const time = performance.now();
  previous = { ...next, time };
  if (!old || time - old.time > 20000 || next.total <= old.total) return null;
  return Math.max(0, Math.min(100, 100 * (1 - (next.idle - old.idle) / (next.total - old.total))));
}

function numeric(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/** macOS driver reports device utilization. No privileged samplers are started. */
async function gpuPercent(): Promise<number | null> {
  if (process.platform !== "darwin") return null;
  try {
    const { stdout } = await run("/usr/sbin/ioreg", ["-r", "-d", "1", "-c", "IOAccelerator"], {
      timeout: 1200,
      maxBuffer: 1_000_000,
    });
    const found = stdout.match(/"Device Utilization %"\s*=\s*(\d+(?:\.\d+)?)/);
    const value = found ? Number(found[1]) : NaN;
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
  } catch {
    return null;
  }
}

/** Average throughput of the current default-route interface since the prior sample. */
async function network(): Promise<LiveMetrics["network"]> {
  if (process.platform !== "darwin") return null;
  try {
    const { stdout: route } = await run("/sbin/route", ["-n", "get", "default"], { timeout: 1200 });
    const name = route.match(/^\s*interface:\s*([a-zA-Z0-9_.-]+)\s*$/m)?.[1];
    if (!name) {
      previousNetwork = undefined;
      return null;
    }
    const { stdout } = await run("/usr/sbin/netstat", ["-ibn", "-I", name], {
      timeout: 1200,
      maxBuffer: 500_000,
    });
    const row = stdout
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .find((parts) => parts[0] === name && /^<Link#\d+>$/.test(parts[2] ?? ""));
    if (!row) {
      previousNetwork = undefined;
      return null;
    }
    const received = Number(row[6]);
    const sent = Number(row[9]);
    if (
      !Number.isSafeInteger(received) ||
      !Number.isSafeInteger(sent) ||
      received < 0 ||
      sent < 0
    ) {
      previousNetwork = undefined;
      return null;
    }
    const next = { interfaceName: name, received, sent, time: performance.now() };
    const prior = previousNetwork;
    previousNetwork = next;
    if (
      !prior ||
      prior.interfaceName !== name ||
      next.time <= prior.time ||
      next.time - prior.time > 20000 ||
      received < prior.received ||
      sent < prior.sent
    )
      return null;
    const seconds = (next.time - prior.time) / 1000;
    return {
      interfaceName: name,
      receivedBytesPerSecond: (received - prior.received) / seconds,
      sentBytesPerSecond: (sent - prior.sent) / seconds,
    };
  } catch {
    previousNetwork = undefined;
    return null;
  }
}

/** Fixed loopback endpoint only. Credentials are read locally and never returned to the renderer. */
async function omlxActivity(): Promise<LiveMetrics["omlx"]> {
  try {
    const config = JSON.parse(
      await readFile(path.join(homedir(), "AI", "state", "omlx", "settings.json"), "utf8"),
    ) as { auth?: { api_key?: string } };
    const headers = config.auth?.api_key ? { Authorization: `Bearer ${config.auth.api_key}` } : {};
    return await new Promise((resolve) => {
      const request = get(
        { host: "127.0.0.1", port: 8000, path: "/admin/api/activity", headers, timeout: 1500 },
        (response) => {
          let body = "";
          response.setEncoding("utf8");
          response.on("data", (chunk: string) => {
            body += chunk;
            if (body.length > 2_000_000) request.destroy();
          });
          response.on("end", () => {
            if (response.statusCode !== 200) return resolve(null);
            try {
              const value = JSON.parse(body).active_models;
              if (!value || typeof value !== "object") return resolve(null);
              resolve({
                modelMemoryBytes: numeric(value.model_memory_used),
                modelMemoryLimitBytes: numeric(value.model_memory_max),
                activeRequests: numeric(value.total_active_requests),
                waitingRequests: numeric(value.total_waiting_requests),
              });
            } catch {
              resolve(null);
            }
          });
        },
      );
      request.on("timeout", () => request.destroy());
      request.on("error", () => resolve(null));
    });
  } catch {
    return null;
  }
}

export async function readLiveMetrics(): Promise<LiveMetrics> {
  const cpu = cpuPercent();
  const [gpu, throughput, omlx] = await Promise.all([gpuPercent(), network(), omlxActivity()]);
  return {
    totalMemoryBytes: totalmem(),
    freeMemoryBytes: freemem(),
    cpuPercent: cpu,
    gpuPercent: gpu,
    network: throughput,
    omlx,
  };
}
