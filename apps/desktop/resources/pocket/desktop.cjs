"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");

function problem(status, message) {
  return Object.assign(new Error(message), { status });
}

function publicSessionUsage(usage) {
  if (!usage) return undefined;
  const pickCounts = (value) => value && ["input", "output", "cacheRead", "cacheWrite"].every((key) => Number.isFinite(value[key]) && value[key] >= 0)
    ? Object.fromEntries(["input", "output", "cacheRead", "cacheWrite"].map((key) => [key, value[key]])) : undefined;
  const context = usage.context && { tokens: usage.context.tokens, contextWindow: usage.context.contextWindow };
  return { totals: pickCounts(usage.totals), context };
}

function collectTurnUsage(transcript, running) {
  const perPrompt = new Map();
  for (let start = 0; start < transcript.length; start++) {
    const prompt = transcript[start];
    if (prompt.kind !== "message" || prompt.role !== "user") continue;
    let end = start + 1;
    while (end < transcript.length && !(transcript[end].kind === "message" && transcript[end].role === "user")) end++;
    if (end === transcript.length && running) continue;
    let tokens;
    let endMs;
    for (const row of transcript.slice(start + 1, end)) {
      if (row.kind === "custom" || row.kind === "card" ||
          (row.kind === "message" && ["compactionSummary", "branchSummary"].includes(row.role))) continue;
      if (row.kind === "model-usage" && row.tokens &&
          ["input", "output", "cacheRead", "cacheWrite"].every((key) => Number.isFinite(row.tokens[key]) && row.tokens[key] >= 0)) {
        if (!tokens) tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
        for (const key of Object.keys(tokens)) tokens[key] += row.tokens[key];
      }
      const timestamp = Date.parse(row.createdAt) + (row.kind === "model-usage" ? (row.durationMs ?? 0) : 0);
      if (Number.isFinite(timestamp)) endMs = endMs === undefined ? timestamp : Math.max(endMs, timestamp);
    }
    const startMs = Date.parse(prompt.createdAt);
    const durationMs = Number.isFinite(startMs) && endMs !== undefined && endMs > startMs ? endMs - startMs : undefined;
    if (tokens || durationMs !== undefined) perPrompt.set(prompt.id, { tokens, durationMs });
  }
  return perPrompt;
}

const unavailable = () => problem(409, "会话或问题已变化，请刷新。");
function start(
  { store, listWorkspaceFiles, readWorkspaceFile },
  dir = path.join(os.homedir(), "AI/state/pi-pocket"),
) {
  const socket = path.join(dir, "desktop.sock");
  if (!fs.existsSync(path.join(dir, "enabled"))) return;
  const memo = new Map();
  async function dispatch(q) {
    const state = await store.getState();
    const workspace = state.workspaces.find((w) => w.id === q.workspaceId);
    const session = workspace?.sessions.find((s) => s.id === q.sessionId && !s.archivedAt);
    const ref = { workspaceId: q.workspaceId, sessionId: q.sessionId };
    const dialogs =
      state.sessionExtensionUiBySession[q.workspaceId + ":" + q.sessionId]?.pendingDialogs || [];
    const models = (state.runtimeByWorkspace[q.workspaceId]?.models || []).filter(
      (m) => m.available,
    );
    if (q.op === "catalog")
      return {
        workspaces: state.workspaces.map((w) => ({
          id: w.id,
          name: w.name,
          sessions: w.sessions
            .filter((s) => !s.archivedAt)
            .map(({ id, title, status, updatedAt }) => ({ id, title, status, updatedAt })),
        })),
        selectedWorkspaceId: state.selectedWorkspaceId,
        selectedSessionId: state.selectedSessionId,
      };
    if (!workspace) throw unavailable();
    if (q.op === "new") {
      const next = await store.createSession({ workspaceId: workspace.id });
      if (next.lastError) throw problem(409, "Pi 未能新建会话。");
      return { workspaceId: next.selectedWorkspaceId, sessionId: next.selectedSessionId };
    }
    if (!session) throw unavailable();
    if (q.op === "thread") {
      const tr = await store.getSelectedTranscriptForView({
        selectedWorkspaceId: workspace.id,
        selectedSessionId: session.id,
      });
      if (!tr || tr.workspaceId !== workspace.id || tr.sessionId !== session.id)
        throw unavailable();
      const usage = collectTurnUsage(tr.transcript, session.status === "running");
      const rows = tr.transcript.filter((row) => row.kind !== "model-usage" && row.kind !== "pin"),
        end = Number.isSafeInteger(q.before)
          ? Math.max(0, Math.min(q.before, rows.length))
          : rows.length;
      const from = Math.max(0, end - 80);
      return {
        title: session.title,
        status: session.status,
        compaction: session.compactionState,
        usage: publicSessionUsage(state.sessionUsageBySession?.[q.workspaceId + ":" + q.sessionId]),
        config: session.config,
        dialogs,
        from,
        end,
        models: models.map(({ providerId, modelId, label, thinkingLevels }) => ({
          providerId,
          modelId,
          label,
          thinkingLevels,
        })),
        rows: rows
          .slice(from, end)
          .map((r) => ({
            id: r.id,
            kind: r.kind,
            role: r.role || r.toolName || r.kind,
            text: r.text || r.label || r.title || "",
            detail: typeof r.detail === "string" ? r.detail : "",
            status: r.status,
            createdAt: r.createdAt,
            turnUsage: usage.get(r.id),
          })),
      };
    }
    if (q.op === "files") return await listWorkspaceFiles(workspace.path);
    if (q.op === "file") {
      if (
        typeof q.file !== "string" ||
        path.isAbsolute(q.file) ||
        q.file.split("/").includes("..") ||
        !(await listWorkspaceFiles(workspace.path)).includes(q.file)
      )
        throw problem(404, "文件不可预览。");
      return await readWorkspaceFile(workspace.path, q.file);
    }
    let next;
    if (q.op === "send") {
      if (typeof q.text !== "string" || !q.text.trim() || q.text.length > 64000)
        throw problem(400, "消息长度无效。");
      next = await store.submitComposer(ref, q.text, { deliverAs: q.steer ? "steer" : "followUp" });
    } else if (q.op === "stop") next = await store.cancelCurrentRun(ref);
    else if (q.op === "model") {
      if (!models.some((m) => m.providerId === q.provider && m.modelId === q.model))
        throw problem(400, "模型已不可用。");
      next = await store.setSessionModel(ref, q.provider, q.model);
    } else if (q.op === "thinking") {
      const model = models.find(
        (m) => m.providerId === session.config?.provider && m.modelId === session.config?.modelId,
      );
      if (!model?.thinkingLevels?.includes(q.level)) throw problem(400, "思考档位不可用。");
      next = await store.setSessionThinkingLevel(ref, q.level);
    } else if (q.op === "answer") {
      const d = dialogs.find((d) => d.requestId === q.requestId);
      if (!d) throw unavailable();
      let answer;
      if (q.cancel === true) answer = { cancelled: true };
      else if (d.kind === "confirm" && typeof q.confirm === "boolean")
        answer = { confirmed: q.confirm };
      else if (
        typeof q.value === "string" &&
        q.value.length <= 64000 &&
        ((d.kind === "select" && d.options.includes(q.value)) ||
          ["input", "editor"].includes(d.kind))
      )
        answer = { value: q.value };
      else throw problem(400, "请选择本题提供的选项。");
      next = await store.respondToHostUiRequest(ref, { requestId: d.requestId, ...answer });
    } else throw problem(404, "未知操作。");
    if (next?.lastError) throw problem(409, "Pi 未能完成此操作，请查看桌面状态。");
    return { ok: true };
  }
  const readOnly = new Set(["catalog", "thread", "files", "file"]);
  const sends = new Map();
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== "POST" || req.url !== "/dispatch") throw problem(404, "未知请求。");
      let raw = "";
      req.setEncoding("utf8");
      for await (const c of req) {
        raw += c;
        if (raw.length > 300000) throw problem(413, "请求过大。");
      }
      const q = JSON.parse(raw);
      let promise;
      if (q.op === "receipt") promise = sends.get(q.id) || { status: "unknown" };
      else if (readOnly.has(q.op)) promise = dispatch(q);
      else {
        if (!/^[a-f0-9-]{36}$/i.test(q.operationId || "")) throw problem(400, "操作编号无效。");
        const digest = createHash("sha256").update(raw).digest("hex"),
          old = memo.get(q.operationId);
        if (old && old.digest !== digest) throw unavailable();
        if (old) promise = old.promise;
        else {
          if (memo.size >= 2048) throw problem(429, "操作较多，请稍后再试。");
          if (q.op === "send") {
            const receipt = { status: "pending" };
            sends.set(q.operationId, receipt);
            dispatch(q)
              .then(
                () => (receipt.status = "done"),
                (e) => {
                  receipt.status = "failed";
                  receipt.error = e.status ? e.message : "消息发送失败，请查看 Pi。";
                },
              )
              .finally(() => setTimeout(() => sends.delete(q.operationId), 3600000).unref());
            promise = Promise.resolve({ ok: true, id: q.operationId });
          } else promise = dispatch(q);
          memo.set(q.operationId, { digest, promise });
          setTimeout(() => memo.delete(q.operationId), 3600000).unref();
        }
      }
      const data = await promise;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    } catch (e) {
      res.writeHead(e.status || 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: e.status ? e.message : "Pi 无法处理此请求。" }));
    }
  });
  // Do not unlink a live instance's socket. Only recover a stale socket after ECONNREFUSED.
  const probe = require("node:net").createConnection(socket);
  probe.on("connect", () => probe.end());
  probe.on("error", (e) => {
    if (!["ENOENT", "ECONNREFUSED"].includes(e.code)) return;
    if (e.code === "ECONNREFUSED" && fs.lstatSync(socket, { throwIfNoEntry: false })?.isSocket())
      fs.unlinkSync(socket);
    server.on("error", () => {});
    server.listen(socket, () => fs.chmodSync(socket, 0o600));
  });
  return server;
}
module.exports = { start };
