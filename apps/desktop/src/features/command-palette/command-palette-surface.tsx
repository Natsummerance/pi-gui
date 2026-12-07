import { useTranslation } from "../../i18n";
import { sectionTitle } from "../settings/settings-sections";
import type { SettingsSection } from "../settings/settings-view";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import type { WorkspaceRecord, WorkspaceSessionTarget } from "../../../contracts/desktop-state";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { sessionLastInteractedAt } from "../../../contracts/thread-recency";
import { formatRelativeTime } from "../../lib/string-utils";
import { ChatIcon, FileIcon, FolderIcon, ModelIcon } from "../../ui/icons";
import type { ComposerModelOption } from "../conversation/composer-commands";
import type { ThreadListEntry } from "../threads/thread-groups";
import { CommandPalette, type PaletteSection } from "./command-palette";
import { rankPaths } from "./fuzzy-match";
import type { PaletteAction, PaletteMode } from "./palette-actions";
import {
  buildCommandSections,
  buildFileSections,
  buildListSection,
  COMMAND_FILTERS,
  FILE_RESULT_LIMIT,
  splitPath,
  type CommandFilter,
  type PaletteCandidate,
} from "./palette-sections";

export interface PaletteFileScope {
  readonly workspaceId: string;
  readonly label: string;
  readonly openTabs: readonly string[];
}

export interface PaletteModelScope {
  readonly options: readonly ComposerModelOption[];
  readonly currentProvider?: string;
  readonly currentModelId?: string;
}

/** Mount one per mode (key it by mode) so each list starts with an empty query. */
interface CommandPaletteSurfaceProps {
  readonly api: PiDesktopApi;
  readonly mode: PaletteMode;
  readonly onModeChange: (mode: PaletteMode) => void;
  readonly onClose: () => void;
  /** Unarchived threads across every workspace, most recently used first. */
  readonly threads: readonly ThreadListEntry[];
  readonly workspaces: readonly WorkspaceRecord[];
  readonly currentThread?: WorkspaceSessionTarget;
  readonly actions: readonly PaletteAction[];
  /** Present when a thread is open; Cmd-P searches its workspace. */
  readonly fileScope?: PaletteFileScope;
  readonly modelScope?: PaletteModelScope;
  readonly onOpenThread: (target: WorkspaceSessionTarget) => void;
  readonly onOpenWorkspace: (workspaceId: string) => void;
  readonly onOpenFile: (path: string) => void;
  readonly onSelectModel: (provider: string, modelId: string) => void;
}

type FileListing =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly files: readonly string[] }
  | { readonly status: "error" };

export function CommandPaletteSurface({
  api,
  mode,
  onModeChange,
  onClose,
  threads,
  workspaces,
  currentThread,
  actions,
  fileScope,
  modelScope,
  onOpenThread,
  onOpenWorkspace,
  onOpenFile,
  onSelectModel,
}: CommandPaletteSurfaceProps) {
  const { t, locale } = useTranslation();
  const titles: Readonly<Record<string, string>> = {
    "new-thread": t("palette.newThread"),
    "open-folder": t("palette.openFolder"),
    "go-to-file": t("palette.goToFile"),
    "find-in-thread": t("palette.findInThread"),
    "switch-model": t("palette.switchModel"),
    "toggle-files": t("palette.toggleFiles"),
    "toggle-changes": t("palette.toggleReview"),
    "toggle-terminal": t("palette.toggleTerminal"),
    "toggle-side-panel": t("palette.togglePanel"),
    "toggle-sidebar": t("palette.toggleSidebar"),
    "scheduled-tasks": t("palette.scheduled"),
    skills: t("palette.skills"),
    extensions: t("palette.extensions"),
    settings: t("palette.settings"),
  };
  const sectionLabels: Readonly<Record<string, string>> = {
    recents: t("palette.recents"),
    chats: t("palette.chats"),
    workspaces: t("palette.workspaces"),
    actions: t("palette.actions"),
    "open-files": t("palette.openFiles"),
    files: t("palette.files"),
    models: t("palette.models"),
  };
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CommandFilter>("all");
  const [listing, setListing] = useState<FileListing>({ status: "loading" });
  const fileWorkspaceId = fileScope?.workspaceId;
  const files = listing.status === "ready" ? listing.files : undefined;
  // Ranking a large tree can take tens of milliseconds; keep typing responsive.
  const fileQuery = useDeferredValue(query);
  const rankedFiles = useMemo(
    () => (mode === "files" && files ? rankPaths(files, fileQuery, FILE_RESULT_LIMIT) : []),
    [fileQuery, files, mode],
  );

  useEffect(() => {
    if (mode !== "files" || !fileWorkspaceId) {
      return undefined;
    }
    let current = true;
    setListing({ status: "loading" });
    void api
      .listWorkspaceFiles(fileWorkspaceId)
      .then((files) => {
        if (current) setListing({ status: "ready", files });
      })
      .catch((error: unknown) => {
        console.error("[renderer] listWorkspaceFiles failed", error);
        if (current) setListing({ status: "error" });
      });
    return () => {
      current = false;
    };
  }, [api, fileWorkspaceId, mode]);

  // Cheap for hundreds of threads; only the file ranking is memoized.
  const chatCandidates: readonly PaletteCandidate[] = threads.map((thread) => {
    const target = { workspaceId: thread.workspaceId, sessionId: thread.session.id };
    const isCurrent =
      currentThread?.workspaceId === target.workspaceId &&
      currentThread.sessionId === target.sessionId;
    return {
      id: `chat:${target.workspaceId}:${target.sessionId}`,
      title: thread.session.title,
      detail: [
        thread.contextLabel,
        formatRelativeTime(sessionLastInteractedAt(thread.session), locale),
      ]
        .filter(Boolean)
        .join(" · "),
      icon: <ChatIcon />,
      hint: isCurrent
        ? t("palette.current")
        : thread.session.status === "running"
          ? t("palette.running")
          : undefined,
      run: () => {
        onClose();
        onOpenThread(target);
      },
    };
  });

  const workspaceCandidates: readonly PaletteCandidate[] = workspaces.map((workspace) => ({
    id: `workspace:${workspace.id}`,
    title: workspace.name,
    detail: workspace.path,
    icon: <FolderIcon />,
    run: () => {
      onClose();
      onOpenWorkspace(workspace.id);
    },
  }));

  const actionCandidates: readonly PaletteCandidate[] = actions.map((action) => ({
    id: `action:${action.id}`,
    title:
      titles[action.id] ??
      (action.id.startsWith("settings-")
        ? t("palette.settingsSection", {
            section: sectionTitle(action.id.slice(9) as SettingsSection, t),
          })
        : action.id.startsWith("extension-view:")
          ? t("palette.openExtension", { name: action.title.replace(/^Open /, "") })
          : action.title),
    icon: action.icon,
    hint: action.hint,
    run: () => {
      if (!action.keepsOpen) onClose();
      action.run();
    },
  }));

  let label: string;
  let placeholder: string;
  let sections: readonly PaletteSection[];
  let emptyText: string;
  if (mode === "files") {
    label = t("palette.goToFileLabel");
    placeholder = fileScope
      ? t("palette.searchFilesIn", { name: fileScope.label })
      : t("palette.searchFiles");
    sections =
      fileScope && files
        ? buildFileSections({
            query: fileQuery,
            ranked: rankedFiles,
            openTabs: fileScope.openTabs,
            toCandidate: (path) => {
              const { name, directory } = splitPath(path);
              return {
                id: `file:${path}`,
                title: name,
                detail: directory || undefined,
                icon: <FileIcon />,
                run: () => {
                  onClose();
                  onOpenFile(path);
                },
              };
            },
          })
        : [];
    emptyText = !fileScope
      ? t("palette.openThreadToSearch")
      : listing.status === "loading"
        ? t("palette.loadingFiles")
        : listing.status === "error"
          ? t("palette.fileError")
          : query !== fileQuery
            ? t("palette.searching")
            : query.trim()
              ? t("palette.noFiles")
              : t("palette.fileCount", { count: (files?.length ?? 0).toLocaleString(locale) });
  } else if (mode === "models") {
    label = t("palette.switchModelLabel");
    placeholder = t("palette.switchModelLabel");
    sections = buildListSection({
      id: "models",
      label: t("palette.models"),
      query,
      candidates: (modelScope?.options ?? []).map((option) => ({
        id: `model:${option.providerId}/${option.modelId}`,
        title: option.label,
        icon: <ModelIcon />,
        hint:
          option.providerId === modelScope?.currentProvider &&
          option.modelId === modelScope.currentModelId
            ? t("palette.current")
            : undefined,
        run: () => {
          onClose();
          onSelectModel(option.providerId, option.modelId);
        },
      })),
    });
    emptyText = modelScope?.options.length ? t("palette.noModelsMatch") : t("palette.noModels");
  } else {
    label = t("palette.title");
    placeholder = t("palette.search");
    sections = buildCommandSections({
      query,
      filter,
      chats: chatCandidates,
      workspaces: workspaceCandidates,
      actions: actionCandidates,
    });
    emptyText = query.trim() ? t("palette.noMatches") : t("palette.empty");
  }

  return (
    <CommandPalette
      activeFilter={mode === "commands" ? filter : undefined}
      emptyText={emptyText}
      filters={
        mode === "commands"
          ? COMMAND_FILTERS.map((entry) => ({
              ...entry,
              label:
                entry.id === "all" ? t("palette.all") : (sectionLabels[entry.id] ?? entry.label),
            }))
          : undefined
      }
      label={label}
      placeholder={placeholder}
      query={query}
      sections={sections.map((section) => ({
        ...section,
        label: sectionLabels[section.id] ?? section.label,
      }))}
      settling={mode === "files" && query !== fileQuery}
      onBack={mode === "models" ? () => onModeChange("commands") : undefined}
      onClose={onClose}
      onFilterChange={setFilter}
      onQueryChange={setQuery}
    />
  );
}
