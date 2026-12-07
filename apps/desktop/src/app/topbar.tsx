import { useTranslation } from "../i18n";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import type { AppView, WorkspaceRecord, WorktreeRecord } from "../../contracts/desktop-state";
import { getSidePanelToggleShortcutLabel, type PiDesktopApi } from "../../contracts/ipc";
import { FolderIcon, SidePanelIcon, WorktreeIcon } from "../ui/icons";

interface TopbarProps {
  readonly activeView: AppView;
  readonly sessionTitle?: string;
  readonly children?: ReactNode;
  readonly rootWorkspace: WorkspaceRecord | undefined;
  readonly selectedWorkspace: WorkspaceRecord | undefined;
  readonly selectedWorktree: WorktreeRecord | undefined;
  readonly api: PiDesktopApi;
  readonly panelAvailable: boolean;
  readonly panelVisible: boolean;
  /** Rendered in the actions cluster, next to the side-panel toggle. */
  readonly editorControl?: ReactNode;
  readonly onTogglePanel: () => void;
}

export function Topbar({
  activeView,
  sessionTitle,
  children,
  rootWorkspace,
  selectedWorkspace,
  selectedWorktree,
  api,
  panelAvailable,
  panelVisible,
  editorControl,
  onTogglePanel,
}: TopbarProps) {
  const { t } = useTranslation();

  const handleDoubleClick = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || target.closest(".topbar__actions")) return;
    void api.toggleWindowMaximize().catch((error: unknown) => {
      console.error("[renderer] toggleWindowMaximize failed", error);
    });
  };
  const checkoutLabel =
    selectedWorkspace?.kind === "worktree"
      ? (selectedWorktree?.name ?? selectedWorkspace.branchName ?? selectedWorkspace.name)
      : selectedWorkspace?.branchName;

  return (
    <header className="topbar" data-testid="topbar" onDoubleClick={handleDoubleClick}>
      <div className="pi-session-heading">
        <span className="pi-session-heading__symbol" aria-hidden="true">
          {selectedWorkspace?.kind === "worktree" ? <WorktreeIcon /> : <FolderIcon />}
        </span>
        <div className="pi-session-heading__labels">
          {sessionTitle ? (
            <h1
              className="chat-header__title"
              title={checkoutLabel ? `${sessionTitle} · ${checkoutLabel}` : sessionTitle}
            >
              {sessionTitle}
            </h1>
          ) : (
            <>
              <span
                className="pi-session-heading__location topbar__workspace"
                title={checkoutLabel}
              >
                {rootWorkspace?.name ?? t("local.copy156")}
              </span>
              {activeView === "new-thread" && rootWorkspace ? (
                <span className="pi-session-heading__state">{t("local.copy009")}</span>
              ) : null}
            </>
          )}
        </div>
      </div>
      <div className="topbar__actions">
        {children}
        {editorControl}
        {!panelVisible ? (
          <div className="shortcut-tooltip-wrap topbar__tooltip-wrap">
            <button
              type="button"
              aria-label={t("local.copy013")}
              aria-pressed={panelVisible}
              aria-controls="task-workbench"
              data-testid="toggle-side-panel"
              className="pi-panel-launch"
              disabled={!panelAvailable}
              onClick={onTogglePanel}
            >
              <SidePanelIcon />
              <span>{t("workspace.launcher")}</span>
            </button>
            <span className="shortcut-tooltip topbar__tooltip" role="tooltip">
              <span>{panelVisible ? t("local.copy229") : t("activity.showPanel")}</span>
              <kbd>{getSidePanelToggleShortcutLabel(api.platform)}</kbd>
            </span>
          </div>
        ) : null}
      </div>
    </header>
  );
}
