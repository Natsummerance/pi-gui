import "./workbench-polish.css";
import { useTranslation } from "../../i18n";
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import {
  formatShortcut,
  getSidePanelTabShortcutLabel,
  SIDE_PANEL_TAB_SHORTCUT_SLOT_COUNT,
} from "../../../contracts/ipc";
import { toolRefId, type TaskWorkbenchTemplate, type ToolRef } from "../../../contracts/workbench";
import type { DesktopExtensionViewInfo } from "../../../contracts/extension-views";
import {
  CloseIcon,
  ExtensionIcon,
  FileIcon,
  FolderIcon,
  PlusIcon,
  SearchIcon,
  SidePanelIcon,
} from "../../ui/icons";
import { BUILTIN_TOOL_ENTRIES, BUILTIN_TOOLS } from "./builtin-tools";
import { WorkbenchResizeHandle } from "./workbench-resize-handle";
import { activeWorkbenchTool } from "./workbench-state";

interface WorkbenchProps {
  readonly view: TaskWorkbenchTemplate;
  readonly platform: NodeJS.Platform;
  /** Whether the side panel tab modifier is held, so tabs show their numbers. */
  readonly tabHintsVisible: boolean;
  readonly onResize: (width: number) => void;
  readonly onTogglePanel: () => void;
  readonly onOpenTool: (tool: ToolRef) => void;
  readonly onActivateTool: (toolId: string) => void;
  readonly onCloseTool: (toolId: string) => void;
  readonly onShowChooser: () => void;
  readonly onSearchFiles: () => void;
  readonly onOpenFile: (path: string) => void;
  readonly children?: ReactNode;
  readonly error?: string;
  readonly loading?: boolean;
  readonly onRetryRestore?: () => void;
  readonly extensionViews?: readonly DesktopExtensionViewInfo[];
  readonly extensionViewsLoading?: boolean;
  readonly extensionViewsError?: string;
  readonly onReloadExtensionViews?: () => void;
}

export function workbenchToolLabel(tool: ToolRef): string {
  return tool.kind === "extension" ? tool.viewId : BUILTIN_TOOLS[tool.kind].label;
}

function ToolIcon({ tool }: { readonly tool: ToolRef }) {
  if (tool.kind === "extension") return <ExtensionIcon />;
  const { Icon } = BUILTIN_TOOLS[tool.kind];
  return <Icon />;
}

export function Workbench({
  view,
  platform,
  tabHintsVisible,
  onResize,
  onTogglePanel,
  onOpenTool,
  onActivateTool,
  onCloseTool,
  onShowChooser,
  onSearchFiles,
  onOpenFile,
  children,
  error,
  loading = false,
  onRetryRestore,
  extensionViews = [],
  extensionViewsLoading = false,
  extensionViewsError = "",
  onReloadExtensionViews,
}: WorkbenchProps) {
  const { t } = useTranslation();

  const panelId = useId();
  const addRef = useRef<HTMLButtonElement | null>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const modifier = platform === "darwin" ? "Meta" : "Control";
  const searchLabel = t("workspace.searchFiles");
  const searchShortcut = formatShortcut(platform, "P");
  const activeTool = activeWorkbenchTool(view);
  const activeExtension =
    activeTool?.kind === "extension"
      ? extensionViews.find(
          (entry) => entry.extensionId === activeTool.extensionId && entry.id === activeTool.viewId,
        )
      : undefined;
  useEffect(() => {
    if (view.visibility === "visible" && view.selection.kind === "tool") {
      tabRefs.current
        .get(view.selection.toolId)
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [view.selection, view.visibility]);

  const tabId = (toolId: string) => `${panelId}-${encodeURIComponent(toolId)}`;

  const closeAndFocus = (toolId: string) => {
    const index = view.tools.findIndex((tool) => toolRefId(tool) === toolId);
    const remaining = view.tools.filter((tool) => toolRefId(tool) !== toolId);
    const neighbor = remaining[Math.min(index, remaining.length - 1)];
    const active = view.selection;
    const nextId =
      active.kind === "tool" && active.toolId !== toolId
        ? active.toolId
        : neighbor
          ? toolRefId(neighbor)
          : undefined;
    onCloseTool(toolId);
    window.requestAnimationFrame(() => {
      if (nextId) tabRefs.current.get(nextId)?.focus();
      else addRef.current?.focus();
    });
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, toolId: string) => {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      closeAndFocus(toolId);
      return;
    }
    const index = view.tools.findIndex((tool) => toolRefId(tool) === toolId);
    const nextIndex =
      event.key === "ArrowRight"
        ? (index + 1) % view.tools.length
        : event.key === "ArrowLeft"
          ? (index - 1 + view.tools.length) % view.tools.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? view.tools.length - 1
              : undefined;
    if (nextIndex === undefined) return;
    event.preventDefault();
    const nextTool = view.tools[nextIndex];
    if (!nextTool) return;
    const nextId = toolRefId(nextTool);
    onActivateTool(nextId);
    tabRefs.current.get(nextId)?.focus();
  };

  if (view.visibility === "hidden") return null;

  return (
    <aside
      aria-label={t("local.copy226")}
      className="workbench side-panel"
      data-testid="workbench"
      id="task-workbench"
    >
      <WorkbenchResizeHandle onResize={onResize} />
      <div className="workbench__tabbar">
        {view.selection.kind === "chooser" ? (
          <div className="workbench__start-label" aria-current="page">
            <PlusIcon />
            {t("workspace.launcher")}
          </div>
        ) : null}
        <div aria-label={t("local.copy227")} className="workbench__tabs" role="tablist">
          {view.tools.map((tool, index) => {
            const toolId = toolRefId(tool);
            const label =
              tool.kind === "extension"
                ? (extensionViews.find(
                    (entry) => entry.extensionId === tool.extensionId && entry.id === tool.viewId,
                  )?.title ?? workbenchToolLabel(tool))
                : workbenchToolLabel(tool);
            const selected = view.selection.kind === "tool" && view.selection.toolId === toolId;
            const displayLabel =
              tool.kind === "extension" ? label : t(`workspace.tool.${tool.kind}`);
            const closeLabel = t("workspace.closeTab", { tool: displayLabel });
            const slot = index < SIDE_PANEL_TAB_SHORTCUT_SLOT_COUNT ? index + 1 : undefined;
            const shortcut = slot ? getSidePanelTabShortcutLabel(platform, slot) : undefined;
            return (
              <div className="workbench__tab-wrapper" key={toolId} role="presentation">
                <button
                  aria-controls={panelId}
                  aria-keyshortcuts={
                    slot ? `${platform === "darwin" ? "Control" : "Alt"}+${slot}` : undefined
                  }
                  aria-label={displayLabel}
                  aria-selected={selected}
                  className={`workbench__tab${selected ? " workbench__tab--active" : ""}`}
                  data-tab-shortcut={tabHintsVisible && slot ? String(slot) : undefined}
                  data-testid={`workbench-tab-${toolId}`}
                  disabled={loading}
                  id={tabId(toolId)}
                  onClick={() => onActivateTool(toolId)}
                  onKeyDown={(event) => onTabKeyDown(event, toolId)}
                  ref={(button) => {
                    if (button) tabRefs.current.set(toolId, button);
                    else tabRefs.current.delete(toolId);
                  }}
                  role="tab"
                  tabIndex={selected || (view.selection.kind === "chooser" && index === 0) ? 0 : -1}
                  title={shortcut ? `${displayLabel} (${shortcut})` : displayLabel}
                  type="button"
                >
                  {tabHintsVisible && shortcut ? (
                    <span className="workbench__tab-shortcut" aria-hidden="true">
                      {shortcut}
                    </span>
                  ) : (
                    <ToolIcon tool={tool} />
                  )}
                  <span>{displayLabel}</span>
                </button>
                <button
                  aria-label={closeLabel}
                  className="workbench__tab-close icon-button"
                  disabled={loading}
                  onClick={() => closeAndFocus(toolId)}
                  tabIndex={-1}
                  title={closeLabel}
                  type="button"
                >
                  <CloseIcon />
                </button>
              </div>
            );
          })}
        </div>
        {view.selection.kind === "tool" ? (
          <button
            aria-keyshortcuts={`${modifier}+P`}
            aria-label={searchLabel}
            className="workbench__add icon-button"
            onClick={onSearchFiles}
            title={`${searchLabel} (${searchShortcut})`}
            type="button"
          >
            <SearchIcon />
          </button>
        ) : null}
        <button
          aria-keyshortcuts={`${modifier}+T`}
          aria-label={t("local.copy228")}
          className="workbench__add icon-button"
          data-testid="workbench-add-tab"
          disabled={loading}
          onClick={onShowChooser}
          ref={addRef}
          title={`${t("local.copy228")} (${formatShortcut(platform, "T")})`}
          type="button"
        >
          <PlusIcon />
        </button>
        <button
          aria-label={t("local.copy013")}
          aria-pressed="true"
          aria-controls="task-workbench"
          data-testid="toggle-side-panel"
          className="workbench__add icon-button"
          onClick={onTogglePanel}
          title={t("local.copy229")}
          type="button"
        >
          <SidePanelIcon />
        </button>
      </div>
      {error ? (
        <div className="workbench__error" role="status">
          <p>{error}</p>
          {loading && onRetryRestore ? (
            <button className="button" onClick={onRetryRestore} type="button">
              {t("local.copy230")}
            </button>
          ) : null}
        </div>
      ) : null}
      <div
        aria-busy={loading}
        aria-labelledby={activeTool ? tabId(toolRefId(activeTool)) : undefined}
        className="workbench__content"
        id={panelId}
        role={activeTool ? "tabpanel" : undefined}
      >
        {loading ? (
          <p className="workbench__loading" role="status">
            <span className="workbench__status-dot" data-error={!!error} aria-hidden="true" />
            {error ? t("workspace.restorePending") : t("workspace.restoring")}
          </p>
        ) : view.selection.kind === "chooser" ? (
          <div className="workbench__chooser" data-testid="workbench-chooser">
            <section className="workbench__welcome" aria-label={t("workspace.launcher")}>
              <div className="workbench__welcome-icon" aria-hidden="true">
                <FolderIcon />
              </div>
              <div>
                <strong>{t("workspace.launcher")}</strong>
                <span>{t("workspace.workspaceFiles")}</span>
              </div>
              <button type="button" onClick={() => onOpenTool({ kind: "files" })}>
                {t("workspace.tool.files")} <span aria-hidden="true">→</span>
              </button>
            </section>
            <button
              aria-keyshortcuts={`${modifier}+P`}
              className="workbench__search"
              type="button"
              onClick={onSearchFiles}
            >
              <SearchIcon />
              <span>{searchLabel}</span>
              <kbd aria-hidden="true">{searchShortcut}</kbd>
            </button>
            <h2>{t("workspace.quickTools")}</h2>
            <div className="workbench__quick-tools">
              {BUILTIN_TOOL_ENTRIES.map(({ kind, Icon, shortcutKey }) => (
                <button
                  aria-keyshortcuts={shortcutKey ? `${modifier}+${shortcutKey}` : undefined}
                  aria-label={t(`workspace.tool.${kind}`)}
                  className="workbench__choice"
                  data-workbench-tool={kind}
                  key={kind}
                  onClick={() => onOpenTool({ kind })}
                  type="button"
                >
                  <span className="workbench__choice-icon">
                    <Icon />
                  </span>
                  <span className="workbench__choice-copy">
                    <strong>{t(`workspace.tool.${kind}`)}</strong>
                    <span>{t(`workspace.toolDescription.${kind}`)}</span>
                  </span>
                  {shortcutKey ? (
                    <kbd aria-hidden="true" className="workbench__choice-shortcut">
                      {formatShortcut(platform, shortcutKey)}
                    </kbd>
                  ) : null}
                </button>
              ))}
            </div>
            {view.files.tabs.tabs.length > 0 ? (
              <section className="workbench__files" aria-labelledby={`${panelId}-files`}>
                <h2 id={`${panelId}-files`}>{t("workspace.openFiles")}</h2>
                <div className="workbench__file-list">
                  {view.files.tabs.tabs.map((path) => (
                    <button
                      className="workbench__file"
                      type="button"
                      key={path}
                      title={path}
                      onClick={() => onOpenFile(path)}
                    >
                      <span className="workbench__file-icon" aria-hidden="true">
                        <FileIcon />
                      </span>
                      <span className="workbench__file-label">{path}</span>
                      <span className="workbench__file-arrow" aria-hidden="true">
                        ›
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
            {extensionViews.length > 0 || extensionViewsLoading || extensionViewsError ? (
              <h3 className="workbench__extension-heading">{t("local.copy233")}</h3>
            ) : null}
            {extensionViewsLoading ? <p role="status">{t("local.copy234")}</p> : null}
            {extensionViewsError ? (
              <div role="status">
                <p>{extensionViewsError}</p>
                {onReloadExtensionViews ? (
                  <button className="button" type="button" onClick={onReloadExtensionViews}>
                    {t("local.copy235")}
                  </button>
                ) : null}
              </div>
            ) : null}
            {extensionViews.map((extension) => (
              <button
                aria-label={extension.title}
                className="workbench__choice"
                key={toolRefId({
                  kind: "extension",
                  extensionId: extension.extensionId,
                  viewId: extension.id,
                })}
                onClick={() =>
                  onOpenTool({
                    kind: "extension",
                    extensionId: extension.extensionId,
                    viewId: extension.id,
                  })
                }
                type="button"
              >
                <span className="workbench__choice-icon">
                  <ExtensionIcon />
                </span>
                <span className="workbench__choice-copy">
                  <strong>{extension.title}</strong>
                  {extension.state === "error" ? (
                    <span>{extension.error ?? t("workspace.viewUnavailable")}</span>
                  ) : null}
                </span>
              </button>
            ))}
          </div>
        ) : activeTool?.kind === "extension" && activeExtension?.state !== "ready" ? (
          <div className="workbench__unavailable" role="status">
            <ExtensionIcon />
            <h2>
              {extensionViewsLoading
                ? t("workspace.findingExtension")
                : t("workspace.viewUnavailable")}
            </h2>
            <p>{activeExtension?.error || extensionViewsError || t("workspace.viewRetained")}</p>
            {!extensionViewsLoading && onReloadExtensionViews ? (
              <button className="button" type="button" onClick={onReloadExtensionViews}>
                {t("local.copy235")}
              </button>
            ) : null}
            <button
              className="button"
              onClick={() => closeAndFocus(toolRefId(activeTool))}
              type="button"
            >
              {t("local.copy237")}
            </button>
          </div>
        ) : (
          children
        )}
      </div>
    </aside>
  );
}
