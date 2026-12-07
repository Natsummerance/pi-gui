import { displayUiText } from "../../i18n/display-copy";
import { useTranslation } from "../../i18n";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import {
  buildModelOptions,
  MODEL_OPTIONS_EMPTY_TITLE,
  THINKING_OPTIONS,
  type ComposerModelOption,
} from "./composer-commands";

interface ModelSelectorProps {
  readonly runtime: RuntimeSnapshot | undefined;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
  readonly disabled?: boolean;
  readonly dropdownPlacement?: "above" | "below";
  readonly showEmptyModelControl?: boolean;
  readonly unselectedModelLabel?: string;
  readonly emptyModelLabel?: string;
  readonly emptyModelTitle?: string;
  readonly onSetModel: (provider: string, modelId: string) => void;
  readonly onSetThinking: (level: string) => void;
}

type OpenDropdown = "none" | "model" | "thinking";

export function ModelSelector({
  runtime,
  provider,
  modelId,
  thinkingLevel,
  disabled,
  dropdownPlacement = "above",
  showEmptyModelControl = false,
  unselectedModelLabel = "Choose model",
  emptyModelLabel = "Choose model",
  emptyModelTitle = MODEL_OPTIONS_EMPTY_TITLE,
  onSetModel,
  onSetThinking,
}: ModelSelectorProps) {
  const { t } = useTranslation();

  const [open, setOpen] = useState<OpenDropdown>("none");
  const [modelFilter, setModelFilter] = useState("");
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const modelButtonRef = useRef<HTMLButtonElement | null>(null);
  const thinkingButtonRef = useRef<HTMLButtonElement | null>(null);
  const filterRef = useRef<HTMLInputElement | null>(null);
  const modelMenuId = useId();
  const thinkingMenuId = useId();

  const modelOptions = useMemo(() => buildModelOptions(runtime), [runtime]);
  const selectedModel = runtime?.models.find(
    (model) => model.providerId === provider && model.modelId === modelId,
  );
  const thinkingOptions = THINKING_OPTIONS.filter(
    (option) =>
      !selectedModel?.thinkingLevels || selectedModel.thinkingLevels.includes(option.value),
  );
  // Show the stored value exactly, including a value the current model no longer supports.
  // Picking an available value is the only action that changes the session setting.
  const displayedThinking = thinkingLevel;
  const filteredModels = useMemo(() => {
    const q = modelFilter.trim().toLocaleLowerCase();
    if (!q) return modelOptions;
    return modelOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.description.toLowerCase().includes(q) ||
        opt.providerId.toLowerCase().includes(q) ||
        opt.modelId.toLowerCase().includes(q) ||
        opt.providerName?.toLocaleLowerCase().includes(q),
    );
  }, [modelOptions, modelFilter]);

  const groupedModels = useMemo(() => groupByProvider(filteredModels), [filteredModels]);
  const hasAvailableModelOptions = modelOptions.length > 0;
  const hasModelControl = Boolean(provider && modelId) || hasAvailableModelOptions;
  const shouldRenderModelControl = hasModelControl || showEmptyModelControl;
  const modelBadgeLabel =
    provider && modelId
      ? (selectedModel?.label ?? modelId)
      : hasAvailableModelOptions
        ? unselectedModelLabel
        : emptyModelLabel;
  const noMatchingModels =
    hasAvailableModelOptions && modelFilter.trim().length > 0 && groupedModels.length === 0;
  const displayedModel = displayUiText(t, modelBadgeLabel);

  useEffect(() => {
    if (disabled) setOpen("none");
  }, [disabled]);

  useEffect(() => {
    if (open === "none") {
      setModelFilter("");
      return undefined;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen("none");
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        const trigger = open === "model" ? modelButtonRef.current : thinkingButtonRef.current;
        setOpen("none");
        trigger?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const navigateOptions = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.nativeEvent.isComposing ||
      !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) ||
      event.target instanceof HTMLInputElement
    )
      return;
    const options = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
        ".model-selector__item:not(:disabled)",
      ),
    ];
    if (options.length === 0) return;
    const current = options.indexOf(document.activeElement as HTMLButtonElement);
    let next = current;
    if (event.key === "ArrowDown") next = (current + 1) % options.length;
    if (event.key === "ArrowUp") next = (current <= 0 ? options.length : current) - 1;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = options.length - 1;
    event.preventDefault();
    options[next]?.focus();
  };

  if (!shouldRenderModelControl && !thinkingLevel) {
    return null;
  }

  return (
    <span className="model-selector" ref={containerRef}>
      {shouldRenderModelControl ? (
        <span className="model-selector__anchor">
          <button
            aria-expanded={open === "model"}
            aria-controls={open === "model" ? modelMenuId : undefined}
            aria-haspopup="dialog"
            ref={modelButtonRef}
            className="model-selector__badge"
            data-local-tutorial="model"
            type="button"
            disabled={disabled}
            title={displayedModel}
            onClick={() => setOpen(open === "model" ? "none" : "model")}
          >
            {displayedModel}
          </button>
          {open === "model" ? (
            <div
              className={`model-selector__dropdown ${dropdownPlacement === "below" ? "model-selector__dropdown--below" : ""}`}
              id={modelMenuId}
              role="dialog"
              aria-label={t("composer.modelMenu")}
              onKeyDown={navigateOptions}
              onWheel={(event) => event.stopPropagation()}
            >
              <div className="model-selector__filter">
                <input
                  className="model-selector__filter-input"
                  ref={filterRef}
                  aria-label={t("local.copy057")}
                  placeholder={t("local.copy057")}
                  value={modelFilter}
                  onChange={(e) => setModelFilter(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "ArrowDown") {
                      const first =
                        containerRef.current?.querySelector<HTMLButtonElement>(
                          ".model-selector__item",
                        );
                      if (first) {
                        event.preventDefault();
                        first.focus();
                      }
                    } else if (event.key === "Enter" && filteredModels.length === 1) {
                      event.preventDefault();
                      const option = filteredModels[0]!;
                      if (option.providerId !== provider || option.modelId !== modelId) {
                        onSetModel(option.providerId, option.modelId);
                      }
                      setOpen("none");
                      modelButtonRef.current?.focus();
                    }
                  }}
                  autoFocus
                />
                {modelFilter ? (
                  <button
                    className="model-selector__clear"
                    type="button"
                    aria-label={t("composer.clearSearch")}
                    title={t("composer.clearSearch")}
                    onClick={() => {
                      setModelFilter("");
                      filterRef.current?.focus();
                    }}
                  >
                    ×
                  </button>
                ) : null}
              </div>
              {groupedModels.map((group) => (
                <div key={group.provider}>
                  <div className="model-selector__group-title">{group.provider}</div>
                  {group.items.map((option) => {
                    const isActive = option.providerId === provider && option.modelId === modelId;
                    return (
                      <button
                        aria-pressed={isActive}
                        className={`model-selector__item${isActive ? " model-selector__item--active" : ""}`}
                        key={`${option.providerId}:${option.modelId}`}
                        type="button"
                        onClick={() => {
                          if (!isActive) {
                            onSetModel(option.providerId, option.modelId);
                          }
                          setOpen("none");
                          modelButtonRef.current?.focus();
                        }}
                      >
                        <span className="model-selector__item-label">
                          {displayUiText(
                            t,
                            runtime?.models.find(
                              (model) =>
                                model.providerId === option.providerId &&
                                model.modelId === option.modelId,
                            )?.label ?? option.label,
                          )}
                        </span>
                        {isActive ? (
                          <span className="model-selector__item-meta">{t("local.copy058")}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ))}
              {groupedModels.length === 0 ? (
                <>
                  <div className="model-selector__group-title">
                    {noMatchingModels ? t("local.copy241") : displayUiText(t, emptyModelTitle)}
                  </div>
                  {noMatchingModels ? (
                    <div className="model-selector__empty" role="status">
                      {t("local.copy059")}
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : null}
        </span>
      ) : null}
      {thinkingLevel ? (
        <span className="model-selector__anchor">
          <button
            aria-expanded={open === "thinking"}
            aria-controls={open === "thinking" ? thinkingMenuId : undefined}
            aria-haspopup="dialog"
            ref={thinkingButtonRef}
            className="model-selector__badge"
            type="button"
            disabled={disabled}
            onClick={() => setOpen(open === "thinking" ? "none" : "thinking")}
            data-local-tutorial="thinking"
            data-thinking-level={displayedThinking}
          >
            {displayUiText(t, displayedThinking ?? thinkingLevel)}
          </button>
          {open === "thinking" ? (
            <div
              className={`model-selector__dropdown ${dropdownPlacement === "below" ? "model-selector__dropdown--below" : ""}`}
              id={thinkingMenuId}
              role="dialog"
              aria-label={t("local.copy060")}
              onKeyDown={navigateOptions}
              onWheel={(event) => event.stopPropagation()}
            >
              <div className="model-selector__group-title">{t("local.copy060")}</div>
              {thinkingOptions.map((option) => {
                const isActive = option.value === displayedThinking;
                return (
                  <button
                    data-thinking-level={option.value}
                    aria-pressed={isActive}
                    className={`model-selector__item${isActive ? " model-selector__item--active" : ""}`}
                    key={option.value}
                    type="button"
                    onClick={() => {
                      if (!isActive) {
                        onSetThinking(option.value);
                      }
                      setOpen("none");
                      thinkingButtonRef.current?.focus();
                    }}
                  >
                    <span className="model-selector__item-label">
                      {displayUiText(t, option.label)}
                    </span>
                    <span className="model-selector__item-meta">
                      {displayUiText(t, option.description)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

interface ModelGroup {
  readonly provider: string;
  readonly items: readonly ComposerModelOption[];
}

function groupByProvider(options: readonly ComposerModelOption[]): readonly ModelGroup[] {
  const groups = new Map<string, ComposerModelOption[]>();
  for (const option of options) {
    const name = option.providerName ?? option.providerId;
    const existing = groups.get(name);
    if (existing) {
      existing.push(option);
    } else {
      groups.set(name, [option]);
    }
  }
  return Array.from(groups.entries()).map(([provider, items]) => ({ provider, items }));
}
