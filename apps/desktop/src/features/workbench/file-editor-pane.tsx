import { useTranslation } from "../../i18n";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { WorkspaceRecord, WorktreeRecord } from "../../../contracts/desktop-state";
import type { PiDesktopApi, WorkspaceFilePreview } from "../../../contracts/ipc";
import { workspaceMediaExtension } from "../../../contracts/workspace-media";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CloseIcon, CopyIcon, FileIcon, WorktreeIcon } from "../../ui/icons";
import { HighlightedLine } from "../../ui/highlighted-line";
import { MAX_HIGHLIGHTED_LINES, extensionToLanguage } from "../../ui/syntax-highlight";
import {
  breadcrumbSegments,
  fileNameFromPath,
  isMarkdownPath,
  type FileLineMark,
  type FileWorkbenchTabs,
} from "./file-workbench-state";

interface FileEditorPaneProps {
  readonly api: PiDesktopApi;
  readonly workspace: WorkspaceRecord;
  readonly worktree: WorktreeRecord | undefined;
  readonly tabs: FileWorkbenchTabs;
  readonly onActivate: (path: string) => void;
  readonly onClose: (path: string) => void;
}

interface FileRead {
  readonly workspaceId: string;
  readonly path: string;
  readonly preview?: WorkspaceFilePreview;
  readonly error?: string;
}

interface FileAction {
  readonly workspaceId: string;
  readonly path: string;
  readonly state: "pending" | "complete" | "failed";
  readonly message: string;
}

const FILE_MARKDOWN_COMPONENTS = {
  code: ({ className, children }: { className?: string; children?: ReactNode }) => {
    const code = String(children).replace(/\n$/, "");
    return <code className={className}>{code}</code>;
  },
  a: ({ href, children }: { href?: string; children?: ReactNode }) => (
    <a href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  ),
  table: ({ children }: { children?: ReactNode }) => (
    <div className="message__table-scroll">
      <table>{children}</table>
    </div>
  ),
  img: ({ alt }: { alt?: string }) => (
    <span className="file-editor__blocked-image">{alt ? `[image: ${alt}]` : "[image]"}</span>
  ),
};

const FILE_MARKDOWN_PLUGINS = [remarkGfm];

export function FileEditorPane({
  api,
  workspace,
  worktree,
  tabs,
  onActivate,
  onClose,
}: FileEditorPaneProps) {
  const { t } = useTranslation();

  const activePath = tabs.active;
  const lineMark = tabs.line;
  const [read, setRead] = useState<FileRead | null>(null);
  const [fileAction, setFileAction] = useState<FileAction | null>(null);
  const activeRead = read?.path === activePath && read.workspaceId === workspace.id ? read : null;
  const preview = activeRead?.preview ?? null;
  const viewerError = activeRead?.error ?? null;
  const viewerLoading = activePath !== null && activeRead === null;
  const activeAction =
    fileAction?.path === activePath && fileAction.workspaceId === workspace.id ? fileAction : null;
  const working = activeAction?.state === "pending";
  const openWorkspaceMedia = api.openWorkspaceMedia;
  const onOpenMedia =
    activePath && openWorkspaceMedia && workspaceMediaExtension(activePath)
      ? () =>
          void runFileAction(
            () => openWorkspaceMedia(workspace.id, activePath),
            t("workspace.fileOpenRequested"),
          )
      : undefined;
  const [sourceMode, setSourceMode] = useState(() => tabs.line !== null);
  const [sourceKey, setSourceKey] = useState(() => `${tabs.active ?? ""}:${tabs.lineNonce}`);
  const nextSourceKey = `${activePath ?? ""}:${tabs.lineNonce}`;
  if (sourceKey !== nextSourceKey) {
    setSourceKey(nextSourceKey);
    setSourceMode(lineMark !== null);
  }
  const markdown = activePath ? isMarkdownPath(activePath) : false;
  const worktreeLabel =
    workspace.kind === "worktree"
      ? (worktree?.name ?? workspace.branchName ?? workspace.name)
      : null;

  useEffect(() => {
    let cancelled = false;
    if (!activePath) {
      setRead(null);
      return;
    }
    const target = { workspaceId: workspace.id, path: activePath };
    setRead(null);
    void api
      .readWorkspaceFile(workspace.id, activePath)
      .then((result) => {
        if (!cancelled) setRead({ ...target, preview: result });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setRead({ ...target, error: error instanceof Error ? error.message : String(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activePath, api, workspace.id]);

  const showSource = !markdown || sourceMode;

  async function runFileAction(action: () => Promise<void>, successMessage: string) {
    if (!activePath || working) return;
    const pending: FileAction = {
      workspaceId: workspace.id,
      path: activePath,
      state: "pending",
      message: t("activity.working"),
    };
    setFileAction(pending);
    try {
      await action();
      setFileAction((current) =>
        current === pending ? { ...pending, state: "complete", message: successMessage } : current,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setFileAction((current) =>
        current === pending
          ? { ...pending, state: "failed", message: t("workspace.fileActionFailed", { reason }) }
          : current,
      );
    }
  }

  return (
    <section className="file-editor" data-testid="file-editor" aria-label={t("local.copy201")}>
      <div className="file-editor__tab-strip">
        {worktreeLabel ? (
          <span className="file-editor__worktree-chip" data-testid="file-editor-worktree-chip">
            <WorktreeIcon />
            <span>{worktreeLabel}</span>
          </span>
        ) : null}
        <div className="file-editor__tabs">
          {tabs.tabs.map((path) => {
            const selected = path === activePath;
            return (
              <div
                className={`file-editor__tab ${selected ? "file-editor__tab--active" : ""}`}
                data-testid="file-workbench-tab"
                key={path}
              >
                <button
                  aria-current={selected ? "page" : undefined}
                  className="file-editor__tab-button"
                  type="button"
                  onClick={() => onActivate(path)}
                  title={path}
                >
                  {fileNameFromPath(path)}
                </button>
                <button
                  aria-label={`Close ${fileNameFromPath(path)}`}
                  className="file-editor__tab-close"
                  type="button"
                  onClick={() => onClose(path)}
                >
                  <CloseIcon />
                </button>
              </div>
            );
          })}
        </div>
        {activePath ? (
          <div className="file-editor__actions">
            {markdown ? (
              <button
                aria-pressed={showSource}
                className={
                  showSource
                    ? "file-workbench__mode file-workbench__mode--active"
                    : "file-workbench__mode"
                }
                type="button"
                onClick={() => setSourceMode((current) => !current)}
              >
                {t("local.copy202")}
              </button>
            ) : null}
            <button
              aria-label={t("local.copy203")}
              className="icon-button"
              disabled={!preview || preview.binary || !!onOpenMedia || working}
              title={t("local.copy203")}
              type="button"
              onClick={() => {
                if (preview && !preview.binary) {
                  void runFileAction(
                    () => navigator.clipboard.writeText(preview.content),
                    t(preview.truncated ? "workspace.filePreviewCopied" : "workspace.fileCopied"),
                  );
                }
              }}
            >
              <CopyIcon />
            </button>
            <button
              aria-label={t("workspace.revealFile")}
              className="file-workbench__mode"
              disabled={!preview || working}
              title={t("workspace.revealFile")}
              type="button"
              onClick={() =>
                void runFileAction(
                  () => api.revealWorkspaceFile(workspace.id, activePath),
                  t("workspace.fileRevealRequested"),
                )
              }
            >
              {t("workspace.revealFileShort")}
            </button>
          </div>
        ) : null}
      </div>
      {activePath ? (
        <nav
          aria-label={t("local.copy204")}
          className="file-editor__breadcrumb"
          data-testid="file-editor-breadcrumb"
        >
          {breadcrumbSegments(activePath).map((segment, index, segments) => (
            <span key={`${segment}-${index}`}>
              {index > 0 ? <span className="file-editor__breadcrumb-sep">›</span> : null}
              <span className={index === segments.length - 1 ? "file-editor__breadcrumb-file" : ""}>
                {segment}
              </span>
            </span>
          ))}
        </nav>
      ) : null}
      <div
        aria-live="polite"
        className="file-editor__receipt"
        data-state={activeAction?.state}
        data-testid="file-editor-receipt"
        role="status"
      >
        {activeAction?.message}
      </div>
      <div className="file-editor__body">
        {renderEditorBody({
          t,
          activePath,
          lineMark: showSource ? lineMark : null,
          markdown,
          onOpenMedia,
          preview,
          showSource,
          viewerError,
          viewerLoading,
          working,
        })}
      </div>
    </section>
  );
}

function renderEditorBody({
  t,
  activePath,
  lineMark,
  markdown,
  onOpenMedia,
  preview,
  showSource,
  viewerError,
  viewerLoading,
  working,
}: {
  readonly activePath: string | null;
  readonly lineMark: FileLineMark | null;
  readonly markdown: boolean;
  readonly onOpenMedia?: () => void;
  readonly preview: WorkspaceFilePreview | null;
  readonly showSource: boolean;
  readonly viewerError: string | null;
  readonly viewerLoading: boolean;
  readonly working: boolean;
  readonly t: ReturnType<typeof useTranslation>["t"];
}): ReactNode {
  if (!activePath) {
    return <div className="diff-panel__empty">{t("local.copy205")}</div>;
  }
  if (viewerLoading) {
    return (
      <div className="diff-panel__empty" role="status">
        {t("local.copy206")}
      </div>
    );
  }
  if (viewerError) {
    return (
      <div className="diff-panel__empty" role="status">
        {viewerError}
      </div>
    );
  }
  if (!preview) {
    return <div className="diff-panel__empty">{t("local.copy207")}</div>;
  }
  if (preview.binary || onOpenMedia) {
    return (
      <div className="file-editor__binary">
        <FileIcon />
        <strong>{fileNameFromPath(activePath)}</strong>
        {onOpenMedia ? (
          <button
            className="button"
            data-testid="file-editor-open-media"
            disabled={working}
            onClick={onOpenMedia}
            type="button"
          >
            {t("workspace.openFileWithSystem")}
          </button>
        ) : (
          <p>{t("local.copy208")}</p>
        )}
      </div>
    );
  }
  return (
    <>
      {markdown && !showSource ? (
        <FileMarkdown text={preview.content} />
      ) : (
        <SourceView content={preview.content} lineMark={lineMark} path={activePath} />
      )}
      {preview.truncated ? (
        <div className="file-editor__truncated" role="status">
          {t("local.copy209")}
        </div>
      ) : null}
    </>
  );
}

function FileMarkdown({ text }: { readonly text: string }) {
  return (
    <div className="file-editor__markdown message__content" data-testid="file-workbench-preview">
      <ReactMarkdown remarkPlugins={FILE_MARKDOWN_PLUGINS} components={FILE_MARKDOWN_COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  );
}

function SourceView({
  path,
  content,
  lineMark,
}: {
  readonly path: string;
  readonly content: string;
  readonly lineMark: FileLineMark | null;
}) {
  const language = extensionToLanguage(path);
  const lines = content.split("\n");
  const highlightActive = language !== undefined && lines.length <= MAX_HIGHLIGHTED_LINES;
  const firstMarkedRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const line = firstMarkedRef.current;
    if (line) {
      scrollIntoContainer(line, ".file-editor__body");
    }
  }, [content, lineMark, path]);
  return (
    <pre
      className="file-editor__source file-workbench__preview"
      data-testid="file-workbench-preview"
    >
      {lines.map((line, index) => {
        const lineNumber = index + 1;
        const marked =
          lineMark !== null && lineNumber >= lineMark.start && lineNumber <= lineMark.end;
        return (
          <div
            className={marked ? "file-editor__line file-editor__line--marked" : "file-editor__line"}
            data-line={lineNumber}
            data-testid={marked ? "file-line-mark" : undefined}
            key={lineNumber}
            ref={marked && lineNumber === lineMark?.start ? firstMarkedRef : undefined}
          >
            {highlightActive ? <HighlightedLine content={line} language={language} /> : line || " "}
          </div>
        );
      })}
    </pre>
  );
}

function scrollIntoContainer(element: HTMLElement, containerSelector: string): void {
  const container = element.closest(containerSelector);
  if (!(container instanceof HTMLElement)) {
    return;
  }
  const elementRect = element.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  if (elementRect.top >= containerRect.top && elementRect.bottom <= containerRect.bottom) {
    return;
  }
  const top =
    container.scrollTop +
    (elementRect.top - containerRect.top) -
    container.clientHeight / 2 +
    elementRect.height / 2;
  container.scrollTop = Math.max(0, top);
}
