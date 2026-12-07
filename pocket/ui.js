"use strict";

const $ = (id) => document.getElementById(id);
const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};

const selected = { workspaceId: "", sessionId: "" };
const drafts = new Map();
const outgoing = new Map();
const answering = new Set();
const answered = new Set();
const rowData = new Map();
const rowElements = new Map();
let authenticated = false;
let signedOut = false;
let offline = false;
let manualPick = false;
let thread;
let catalog;
let catalogTime = 0;
let revision = 0;
let authRevision = 0;
let sheetRevision = 0;
let pollPromise;
let pollAgain = false;
let pollTimer;
let alertTimer;
let dialogKey = "";
let sending = false;
let loadingOlder = false;

function status(state, label) {
  $("status").dataset.state = state;
  if ($("status").textContent !== label) $("status").textContent = label;
}

function warn(message) {
  $("alert").textContent = message;
  $("alert").hidden = false;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { $("alert").hidden = true; }, 6500);
}

function button(label, action, className = "secondary") {
  const control = node("button", label, className);
  control.type = "button";
  control.addEventListener("click", async () => {
    control.disabled = true;
    try { await action(); }
    catch (error) { warn(error.message); }
    finally { control.disabled = false; }
  });
  return control;
}

async function api(url, data, timeout = 10000) {
  const requestRevision = revision;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      cache: "no-store",
      signal: controller.signal,
    });
    let result;
    try { result = await response.json(); }
    catch { result = null; }
    if (!response.ok) {
      if (response.status === 401 && url !== "/login" && requestRevision === revision) logoutView();
      throw Object.assign(new Error(result?.error || "连接暂不可用。"), { status: response.status });
    }
    if (result === null || typeof result !== "object") throw new Error("Pi 返回了无效响应。");
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("连接超时，请稍后重试。");
    if (error instanceof TypeError) throw new Error("网络连接中断，请稍后重试。");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

const rpc = (op, extra = {}) => api("/rpc", { op, ...selected, ...extra });

async function act(op, extra = {}) {
  const request = { op, ...selected, ...extra, operationId: crypto.randomUUID() };
  try { return await api("/rpc", request, 20000); }
  catch (error) {
    // Reuse the operation ID when the network cut off an acknowledgement.
    if (error.status !== undefined) throw error;
    return api("/rpc", request, 15000);
  }
}

function showApp() {
  authenticated = true;
  signedOut = false;
  $("landing").hidden = true;
  $("app").hidden = false;
}

function logoutView() {
  signedOut = true;
  authenticated = false;
  offline = false;
  revision++;
  authRevision++;
  sheetRevision++;
  clearTimeout(pollTimer);
  clearTimeout(alertTimer);
  $("alert").hidden = true;
  drafts.clear();
  outgoing.clear();
  answering.clear();
  answered.clear();
  catalog = thread = undefined;
  manualPick = false;
  Object.assign(selected, { workspaceId: "", sessionId: "" });
  clearThread();
  $("pw").value = "";
  $("sheet").close();
  $("sheetBody").replaceChildren();
  $("app").hidden = true;
  $("landing").hidden = false;
  $("boot").hidden = true;
  $("login").hidden = false;
  status("login", "等待登录");
}

function selectionKey() {
  return JSON.stringify([selected.workspaceId, selected.sessionId]);
}

function pick(workspaceId, sessionId) {
  if (selected.sessionId) drafts.set(selectionKey(), $("message").value);
  revision++;
  Object.assign(selected, { workspaceId, sessionId });
  thread = undefined;
  answering.clear();
  answered.clear();
  manualPick = false;
  clearThread();
  $("message").value = drafts.get(selectionKey()) || "";
  $("workspaceName").textContent =
    catalog?.workspaces.find((workspace) => workspace.id === workspaceId)?.name || "";
  updateControls();
  $("sheet").close();
  void refresh();
}

function clearThread() {
  dialogKey = "";
  rowData.clear();
  rowElements.clear();
  $("rows").replaceChildren();
  $("questions").replaceChildren();
  $("older").hidden = $("latest").hidden = true;
  $("message").value = "";
  $("workspaceName").textContent = "";
  $("title").textContent = "选择会话";
  $("empty").hidden = false;
  $("empty").textContent = selected.sessionId ? "正在加载会话…" : "选择一个会话，继续在 Mac 上的工作。";
  updateControls();
}

function openSheet(title) {
  sheetRevision++;
  $("sheetTitle").textContent = title;
  $("sheetBody").replaceChildren();
  if (!$("sheet").open) $("sheet").showModal();
  return $("sheetBody");
}

function sameSheet(key) {
  return key === sheetRevision && $("sheet").open;
}

function showSheetError(body, error) {
  body.replaceChildren(node("p", error.message, "muted"));
}

$("close").onclick = () => $("sheet").close();
$("sheet").addEventListener("close", () => {
  // If another sheet opened before this event, it owns the current content.
  if ($("sheet").open) return;
  sheetRevision++;
  $("sheetBody").replaceChildren();
});

async function choose() {
  const body = openSheet("工作区与会话");
  const ticket = sheetRevision;
  try {
    if (!catalog || Date.now() - catalogTime > 2500) {
      body.append(node("p", "正在加载会话…", "muted"));
      const updated = await rpc("catalog");
      if (!sameSheet(ticket)) return;
      catalog = updated;
      catalogTime = Date.now();
    }
    body.replaceChildren();
    if (!catalog.workspaces.length) {
      body.append(node("p", "请先在 Mac 上打开一个工作区。", "muted"));
      return;
    }
    const search = node("input");
    search.type = "search";
    search.placeholder = "搜索工作区或会话";
    search.setAttribute("aria-label", search.placeholder);
    const list = node("div");
    const render = () => {
      list.replaceChildren();
      const query = search.value.trim().toLocaleLowerCase();
      for (const workspace of catalog.workspaces) {
        const sameWorkspace = workspace.name.toLocaleLowerCase().includes(query);
        const sessions = workspace.sessions.filter(
          (session) => sameWorkspace || session.title.toLocaleLowerCase().includes(query),
        );
        if (!sameWorkspace && !sessions.length) continue;
        const group = node("details", undefined, "workspace-group");
        group.open = Boolean(query) || workspace.id === selected.workspaceId || catalog.workspaces.length === 1;
        group.append(node("summary", workspace.name));
        group.append(button("新建会话", async () => {
          const created = await act("new", { workspaceId: workspace.id });
          if (sameSheet(ticket)) pick(created.workspaceId, created.sessionId);
        }));
        for (const session of sessions) {
          const row = button(session.title, () => pick(workspace.id, session.id), "row plain");
          row.dataset.running = String(session.status === "running");
          if (session.id === selected.sessionId && workspace.id === selected.workspaceId) {
            row.setAttribute("aria-current", "true");
          }
          group.append(row);
        }
        list.append(group);
      }
      if (!list.childElementCount) list.append(node("p", "没有匹配的会话。", "muted"));
    };
    search.addEventListener("input", render);
    body.append(search, list);
    render();
  } catch (error) {
    if (sameSheet(ticket)) showSheetError(body, error);
  }
}
$("switch").onclick = () => void choose();

const roles = { user: "你", assistant: "Pi", thinking: "思考", activity: "工具与进度", summary: "摘要" };
const rowState = { running: "进行中", success: "完成", error: "失败" };

function renderRow(existing, entry) {
  const role = roles[entry.role] || entry.role || "Pi";
  const fold = entry.kind === "tool" || ["thinking", "activity"].includes(entry.role);
  const shape = fold ? "fold" : "message";
  if (!existing || existing.shape !== shape) {
    const article = node("article", undefined, "message");
    const heading = node(fold ? "summary" : "span", undefined, fold ? "" : "message-role");
    const text = node("p");
    const detail = node("p");
    const container = fold ? node("details") : article;
    container.append(heading, text, detail);
    if (fold) article.append(container);
    existing = { article, heading, text, detail, container, shape };
  }
  existing.article.classList.toggle("user", entry.role === "user");
  existing.container.dataset.status = entry.status || "";
  const heading = fold && rowState[entry.status] ? `${role} · ${rowState[entry.status]}` : role;
  if (existing.heading.textContent !== heading) existing.heading.textContent = heading;
  if (existing.text.textContent !== entry.text) existing.text.textContent = entry.text;
  if (existing.detail.textContent !== entry.detail) existing.detail.textContent = entry.detail;
  existing.text.hidden = !entry.text;
  existing.detail.hidden = !entry.detail;
  return existing;
}

function atBottom() {
  const feed = $("feed");
  return feed.scrollHeight - feed.scrollTop - feed.clientHeight < 90;
}

function jumpLatest() {
  const feed = $("feed");
  feed.scrollTop = feed.scrollHeight;
  $("latest").hidden = true;
}

$("feed").addEventListener("scroll", () => {
  $("latest").hidden = atBottom() || !rowData.size;
});
$("latest").onclick = jumpLatest;

function mergeRows(next, older = false) {
  const feed = $("feed");
  const stayBottom = !older && (atBottom() || !rowData.size);
  const oldHeight = feed.scrollHeight;
  // Position-keyed in the native transcript, including entries outside the latest page.
  for (const [index, entry] of next.rows.entries()) {
    const position = next.from + index;
    if (rowData.has(position) && rowData.get(position).id !== entry.id) {
      for (const saved of rowData.keys()) if (saved >= position) rowData.delete(saved);
    }
    rowData.set(position, entry);
  }
  if (!older) for (const index of rowData.keys()) if (index >= next.end) rowData.delete(index);

  const container = $("rows");
  const activeIds = new Set();
  const ordered = [...rowData.entries()].sort(([left], [right]) => left - right);
  ordered.forEach(([, entry], index) => {
    activeIds.add(entry.id);
    const existing = rowElements.get(entry.id);
    const signature = JSON.stringify(entry);
    if (!existing || existing.signature !== signature) {
      const updated = renderRow(existing, entry);
      updated.signature = signature;
      rowElements.set(entry.id, updated);
    }
    const article = rowElements.get(entry.id).article;
    const current = container.children[index];
    if (article !== current) container.insertBefore(article, current || null);
  });
  while (container.childElementCount > ordered.length) container.lastElementChild.remove();
  for (const id of rowElements.keys()) if (!activeIds.has(id)) rowElements.delete(id);
  $("empty").textContent = "发一条消息开始会话。";
  $("empty").hidden = ordered.length > 0;
  $("older").hidden = (ordered[0]?.[0] ?? next.from) <= 0;
  if (older) feed.scrollTop += feed.scrollHeight - oldHeight;
  else if (stayBottom) jumpLatest();
}

$("older").onclick = async () => {
  if (loadingOlder || !thread) return;
  const generation = revision;
  const before = Math.min(thread.from, ...rowData.keys());
  if (before <= 0) return;
  loadingOlder = $("older").disabled = true;
  try {
    const previous = await rpc("thread", { before });
    if (generation === revision) mergeRows(previous, true);
  } catch (error) {
    if (generation === revision) warn(error.message);
  } finally {
    loadingOlder = $("older").disabled = false;
  }
};

function showQuestions(dialogs) {
  const remaining = new Set(dialogs.map(({ requestId }) => requestId));
  for (const id of answered) if (!remaining.has(id)) answered.delete(id);
  const visible = dialogs.filter((dialog) => !answered.has(dialog.requestId));
  const key = JSON.stringify(visible);
  if (key === dialogKey) return;
  dialogKey = key;
  // Keep typed editor/input replies while another question changes.
  const replies = new Map(
    [...$("questions").querySelectorAll("textarea")].map((input) => [input.dataset.requestId, input.value]),
  );
  $("questions").replaceChildren(...visible.map((dialog) => {
    const question = node("section", undefined, "question");
    question.append(node("strong", dialog.title));
    if (dialog.message) question.append(node("p", dialog.message));
    const actions = node("div", undefined, "question-actions");
    async function submit(fields) {
      if (answering.has(dialog.requestId)) return;
      const generation = revision;
      answering.add(dialog.requestId);
      const controls = [...actions.querySelectorAll("button")];
      controls.forEach((control) => { control.disabled = true; });
      question.setAttribute("aria-busy", "true");
      try {
        await act("answer", { requestId: dialog.requestId, ...fields });
        if (generation !== revision) return;
        answered.add(dialog.requestId);
        question.remove();
      } catch (error) {
        if (generation === revision) warn(error.message);
      } finally {
        answering.delete(dialog.requestId);
        controls.forEach((control) => { control.disabled = false; });
        question.removeAttribute("aria-busy");
        if (generation === revision) void refresh();
      }
    }
    if (dialog.kind === "select") {
      for (const option of dialog.options) actions.append(button(option, () => submit({ value: option })));
    } else if (dialog.kind === "confirm") {
      actions.append(
        button("批准", () => submit({ confirm: true }), "primary"),
        button("拒绝", () => submit({ confirm: false })),
      );
    } else {
      const input = node("textarea");
      input.dataset.requestId = dialog.requestId;
      input.value = replies.get(dialog.requestId) ?? dialog.initialValue ?? "";
      input.placeholder = dialog.placeholder || "";
      input.setAttribute("aria-label", dialog.title);
      question.append(input);
      actions.append(button("提交", () => submit({ value: input.value }), "primary"));
    }
    actions.append(button("取消", () => submit({ cancel: true }), "plain"));
    question.append(actions);
    return question;
  }));
}

function currentModel() {
  return thread?.models.find((entry) =>
    entry.providerId === thread.config?.provider && entry.modelId === thread.config?.modelId,
  );
}

function updateControls() {
  const running = thread?.status === "running";
  const available = Boolean(thread && !offline);
  $("message").disabled = !selected.sessionId;
  $("send").disabled = !available || sending || !$("message").value.trim();
  $("send").textContent = sending ? "发送中…" : running ? "排队发送" : "发送";
  $("abort").hidden = $("steerLabel").hidden = !running;
  $("abort").disabled = !available;
  $("files").disabled = !available;
  if (!running) $("steer").checked = false;
  $("modelBadge").textContent = currentModel()?.label || thread?.config?.modelId || "";
  $("modelBadge").title = $("modelBadge").textContent;
}

$("message").addEventListener("input", updateControls);

function renderThread(next) {
  thread = next;
  $("title").textContent = next.title;
  $("title").title = next.title;
  $("workspaceName").textContent =
    catalog?.workspaces.find((workspace) => workspace.id === selected.workspaceId)?.name || "";
  status(
    next.status === "running" ? "running" : "ready",
    next.status === "running" ? "Pi 正在工作" : "Mac 已连接",
  );
  mergeRows(next);
  showQuestions(next.dialogs);
  updateControls();
}

async function collectReceipts(generation) {
  for (const [id, owner] of outgoing) {
    if (generation !== revision) return;
    const receipt = await rpc("receipt", { id });
    if (generation !== revision) return;
    if (receipt.status === "pending") continue;
    outgoing.delete(id);
    if (receipt.status === "unknown") {
      warn("发送回执已过期，请查看会话记录确认。");
    } else if (receipt.status === "failed") {
      if (!drafts.get(owner.key)) drafts.set(owner.key, owner.text);
      if (owner.key === selectionKey() && !$("message").value) $("message").value = owner.text;
      warn(receipt.error || "消息发送失败。");
    }
  }
}

async function poll() {
  const generation = revision;
  try {
    if (!selected.sessionId) {
      const next = await rpc("catalog");
      if (generation !== revision) return;
      offline = false;
      $("connection").hidden = true;
      catalog = next;
      catalogTime = Date.now();
      showApp();
      status("ready", "Mac 已连接");
      if (!manualPick && catalog.selectedWorkspaceId && catalog.selectedSessionId) {
        pick(catalog.selectedWorkspaceId, catalog.selectedSessionId);
      }
      return;
    }
    const next = await rpc("thread");
    if (generation !== revision) return;
    offline = false;
    $("connection").hidden = true;
    showApp();
    renderThread(next);
    await collectReceipts(generation);
  } catch (error) {
    if (generation !== revision || error.status === 401) return;
    offline = true;
    const description = error.status === 503 ? "等待 Mac 上的 Pi" : "连接暂时中断";
    status("offline", description);
    if (authenticated) {
      $("connectionDetail").textContent = description + "，正在自动重连。";
      $("connection").hidden = false;
    } else {
      $("bootTitle").textContent = description;
      $("bootDetail").textContent = "Pi Pocket 会自动重试，也可以手动重新连接。";
      $("retry").hidden = false;
    }
    if (error.status === 409 && selected.sessionId) {
      manualPick = true;
      drafts.set(selectionKey(), $("message").value);
      revision++;
      selected.sessionId = selected.workspaceId = "";
      thread = undefined;
      clearThread();
      void refresh();
    }
    updateControls();
  }
}

function refresh() {
  clearTimeout(pollTimer);
  if (signedOut || document.hidden) return Promise.resolve();
  if (pollPromise) {
    pollAgain = true;
    return pollPromise;
  }
  pollPromise = poll().finally(() => {
    pollPromise = undefined;
    const delay = pollAgain ? 0 : offline ? 4500 : thread?.status === "running" ? 1150 : 2600;
    pollAgain = false;
    if (!signedOut && !document.hidden) pollTimer = setTimeout(refresh, delay);
  });
  return pollPromise;
}

$("retry").onclick = $("reconnect").onclick = () => void refresh();
document.addEventListener("visibilitychange", () => { if (!document.hidden) void refresh(); });
window.addEventListener("online", () => void refresh());

$("auth").onsubmit = async (event) => {
  event.preventDefault();
  $("loginButton").disabled = true;
  try {
    await api("/login", { password: $("pw").value });
    $("pw").value = "";
    revision++;
    authRevision++;
    showApp();
    status("loading", "正在连接");
    await refresh();
  } catch (error) { warn(error.message); }
  finally { $("loginButton").disabled = false; }
};

$("composer").onsubmit = async (event) => {
  event.preventDefault();
  const text = $("message").value;
  if (!thread || offline || sending || !text.trim()) return;
  const generation = revision;
  const authGeneration = authRevision;
  const key = selectionKey();
  sending = true;
  updateControls();
  try {
    const receipt = await act("send", { text, steer: $("steer").checked });
    if (!authenticated || authGeneration !== authRevision) return;
    if (receipt.id) outgoing.set(receipt.id, { key, text });
    if (generation === revision && $("message").value === text) $("message").value = "";
    if (drafts.get(key) === text) drafts.delete(key);
    void refresh();
  } catch (error) {
    if (generation === revision) warn(error.message);
  } finally {
    sending = false;
    updateControls();
  }
};

$("abort").onclick = async () => {
  $("abort").disabled = true;
  try { await act("stop"); await refresh(); }
  catch (error) { warn(error.message); }
  finally { updateControls(); }
};

async function showFiles() {
  const body = openSheet("工作区文件");
  const ticket = sheetRevision;
  body.append(node("p", "正在加载文件列表…", "muted"));
  try {
    const files = await rpc("files");
    if (!sameSheet(ticket)) return;
    const search = node("input");
    search.type = "search";
    search.placeholder = "按文件路径搜索";
    search.setAttribute("aria-label", search.placeholder);
    const list = node("div");
    function render() {
      const matching = files.filter((name) => name.toLocaleLowerCase().includes(search.value.toLocaleLowerCase()));
      list.replaceChildren(...matching.slice(0, 150).map((name) => button(name, () => showFile(name), "row plain")));
      if (!matching.length) list.append(node("p", "没有匹配的文件。", "muted"));
      if (matching.length > 150) list.append(node("p", "请缩小搜索范围以查看其余文件。", "muted"));
    }
    search.addEventListener("input", render);
    body.replaceChildren(search, list);
    render();
  } catch (error) {
    if (sameSheet(ticket)) showSheetError(body, error);
  }
}

async function showFile(name) {
  const body = openSheet(name);
  const ticket = sheetRevision;
  body.append(button("返回文件列表", showFiles), node("p", "正在读取文件…", "muted"));
  try {
    const file = await rpc("file", { file: name });
    if (!sameSheet(ticket)) return;
    const preview = file.binary ? `二进制文件 · ${file.sizeBytes} 字节` : file.content || "";
    body.replaceChildren(button("返回文件列表", showFiles), node("pre", preview + (file.truncated ? "\n（预览已截断）" : "")));
  } catch (error) {
    if (sameSheet(ticket)) body.append(node("p", error.message, "muted"));
  }
}
$("files").onclick = () => void showFiles();

$("settings").onclick = () => {
  const body = openSheet("会话设置");
  const ticket = sheetRevision;
  if (thread) {
    const model = node("select");
    model.setAttribute("aria-label", "模型");
    const choices = thread.models;
    for (const [index, entry] of choices.entries()) {
      const option = node("option", entry.label || entry.modelId);
      option.value = String(index);
      option.selected = entry === currentModel();
      model.append(option);
    }
    if (choices.length) body.append(node("h3", "模型"), model, button("应用模型", async () => {
      const next = choices[Number(model.value)];
      await act("model", { provider: next.providerId, model: next.modelId });
      if (sameSheet(ticket)) $("sheet").close();
      void refresh();
    }));
    const level = node("select");
    level.setAttribute("aria-label", "思考档位");
    for (const value of currentModel()?.thinkingLevels || []) {
      const option = node("option", value);
      option.value = value;
      option.selected = value === thread.config?.thinkingLevel;
      level.append(option);
    }
    if (level.options.length) body.append(node("h3", "思考档位"), level, button("应用档位", async () => {
      await act("thinking", { level: level.value });
      if (sameSheet(ticket)) $("sheet").close();
      void refresh();
    }));
  }
  body.append(button("退出登录", async () => {
    await api("/logout", {});
    logoutView();
  }, "danger"));
};

void refresh();
