import { useTranslation } from "../../i18n";
import type { RefObject } from "react";
import "../../styles/thread-search-polish.css";

interface ThreadSearchBarProps {
  readonly query: string;
  readonly matchCount: number;
  readonly activeIndex: number;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly onSearch: (query: string) => void;
  readonly onNext: () => void;
  readonly onPrev: () => void;
  readonly onClose: () => void;
}

export function ThreadSearchBar({
  query,
  matchCount,
  activeIndex,
  inputRef,
  onSearch,
  onNext,
  onPrev,
  onClose,
}: ThreadSearchBarProps) {
  const { t } = useTranslation();

  return (
    <div className="thread-search-bar" data-testid="thread-search-bar">
      <input
        ref={inputRef}
        aria-label={t("local.copy065")}
        aria-controls="conversation-transcript"
        autoComplete="off"
        spellCheck={false}
        className="thread-search-bar__input"
        type="text"
        placeholder={t("local.copy065")}
        value={query}
        onChange={(e) => onSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (e.shiftKey) {
              onPrev();
            } else {
              onNext();
            }
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown" && matchCount > 0) {
            e.preventDefault();
            onNext();
          } else if (e.key === "ArrowUp" && matchCount > 0) {
            e.preventDefault();
            onPrev();
          }
        }}
      />
      {query ? (
        <button
          className="thread-search-bar__clear"
          aria-label={t("conversation.clearSearch")}
          title={t("conversation.clearSearch")}
          type="button"
          onClick={() => {
            onSearch("");
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      ) : null}
      <span className="thread-search-bar__count" role="status" aria-live="polite">
        {query
          ? matchCount > 0
            ? `${activeIndex + 1} / ${matchCount}`
            : t("conversation.noMatches")
          : ""}
      </span>
      <div className="thread-search-bar__actions">
        <button
          aria-label={t("local.copy066")}
          className="icon-button"
          type="button"
          disabled={matchCount === 0}
          onClick={onPrev}
        >
          &#x25B2;
        </button>
        <button
          aria-label={t("local.copy067")}
          className="icon-button"
          type="button"
          disabled={matchCount === 0}
          onClick={onNext}
        >
          &#x25BC;
        </button>
        <button
          aria-label={t("local.copy068")}
          className="icon-button"
          type="button"
          onClick={onClose}
        >
          &#x2715;
        </button>
      </div>
    </div>
  );
}
