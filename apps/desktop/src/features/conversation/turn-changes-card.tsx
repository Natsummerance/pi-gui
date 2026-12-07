import { useTranslation } from "../../i18n";
import { useId, useRef, useState } from "react";
import type { TurnChangeSummary, TurnChangedFile } from "../../../contracts/review";
import { ChevronRightIcon, FileDiffIcon } from "../../ui/icons";

const COLLAPSED_FILE_COUNT = 5;

export type OpenTurnChange = (turn: TurnChangeSummary, path: string) => void;

/** The files one agent turn changed; each row opens that file's diff in the Changes panel. */
export function TurnChangesCard({
  turn,
  onOpen,
}: {
  readonly turn: TurnChangeSummary;
  readonly onOpen?: OpenTurnChange;
}) {
  const { t } = useTranslation();

  const [listOpen, setListOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const listId = useId();
  const listRef = useRef<HTMLUListElement | null>(null);
  const { files } = turn;
  const hidden = showAll ? 0 : Math.max(0, files.length - COLLAPSED_FILE_COUNT);
  const shown = hidden ? files.slice(0, COLLAPSED_FILE_COUNT) : files;
  const totals = files.reduce(
    (sum, file) => ({
      added: sum.added + (file.lines?.added ?? 0),
      removed: sum.removed + (file.lines?.removed ?? 0),
    }),
    { added: 0, removed: 0 },
  );
  const firstFile = files[0];

  return (
    <section className="turn-changes" aria-label={t("local.copy090")} data-testid="turn-changes">
      <header className="turn-changes__header">
        <button
          type="button"
          className="turn-changes__toggle"
          aria-controls={listId}
          aria-expanded={listOpen}
          onClick={() => setListOpen(!listOpen)}
        >
          <span className="turn-changes__glyph" aria-hidden="true">
            <FileDiffIcon />
          </span>
          <span className="turn-changes__title">
            {t("reader.editedFiles", { count: files.length })}
          </span>
          <LineStats lines={totals} />
          <span className="turn-changes__caret" aria-hidden="true">
            <ChevronRightIcon />
          </span>
        </button>
        {firstFile && onOpen ? (
          <button
            type="button"
            className="turn-changes__review"
            onClick={() => onOpen(turn, firstFile.path)}
          >
            {t("local.copy091")}
          </button>
        ) : null}
      </header>
      <ul className="turn-changes__files" id={listId} ref={listRef} hidden={!listOpen}>
        {listOpen
          ? shown.map((file) => (
              <li key={file.path}>
                <button
                  type="button"
                  className="turn-changes__file"
                  data-file-path={file.path}
                  disabled={!onOpen}
                  title={file.previousPath ? `${file.previousPath} → ${file.path}` : file.path}
                  onClick={() => onOpen?.(turn, file.path)}
                >
                  <FilePath path={file.path} />
                  <FileStats file={file} />
                </button>
              </li>
            ))
          : null}
        {listOpen && hidden ? (
          <li>
            <button
              type="button"
              className="turn-changes__file turn-changes__more"
              onClick={() => {
                setShowAll(true);
                // The button unmounts; keep keyboard focus on the first newly shown file.
                requestAnimationFrame(() => {
                  const firstNew =
                    listRef.current?.querySelectorAll<HTMLButtonElement>(".turn-changes__file")[
                      COLLAPSED_FILE_COUNT
                    ];
                  if (!firstNew) return;
                  firstNew.focus({ preventScroll: true });
                  firstNew.scrollIntoView({
                    block: "nearest",
                    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                      ? "auto"
                      : "smooth",
                  });
                });
              }}
            >
              {t("reader.moreEditedFiles", { count: hidden })}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function FilePath({ path }: { readonly path: string }) {
  const slash = path.lastIndexOf("/");
  return (
    <span className="turn-changes__path">
      {slash >= 0 ? <span className="turn-changes__dir">{path.slice(0, slash + 1)}</span> : null}
      <span className="turn-changes__name">{path.slice(slash + 1)}</span>
    </span>
  );
}

function FileStats({ file }: { readonly file: TurnChangedFile }) {
  const { t } = useTranslation();

  return file.lines ? (
    <LineStats lines={file.lines} />
  ) : (
    <span className="turn-changes__stats turn-changes__binary">{t("local.copy092")}</span>
  );
}

function LineStats({
  lines,
}: {
  readonly lines: { readonly added: number; readonly removed: number };
}) {
  return (
    <span className="turn-changes__stats">
      <span className="turn-changes__added">+{lines.added}</span>
      <span className="turn-changes__removed">-{lines.removed}</span>
    </span>
  );
}
