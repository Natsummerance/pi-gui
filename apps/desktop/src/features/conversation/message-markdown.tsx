import { Fragment, memo, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { useTranslation } from "../../i18n";
import { useActiveTheme } from "../../ui/active-theme";
import { CheckIcon, CopyIcon, FileIcon } from "../../ui/icons";
import { highlightFence, useHighlighterReady } from "../../ui/syntax-highlight";
import {
  remarkWorkspaceFileLines,
  workspaceFileLineFromAnchorProps,
  type WorkspaceFileLine,
} from "./workspace-file-line";
import "../../styles/chat-markup.css";

const REMARK_PLUGINS = [remarkGfm];

function markdownComponents(
  footnotePrefix: string,
  onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void,
): Components {
  const footnoteLabelId = `${footnotePrefix}label`;
  return {
    pre: ({ children, node }) => {
      const code = node?.children[0];
      if (code?.type !== "element" || code.tagName !== "code") return <pre>{children}</pre>;
      const classes = code.properties.className;
      const language = Array.isArray(classes)
        ? classes
            .find(
              (value): value is string =>
                typeof value === "string" && value.startsWith("language-"),
            )
            ?.slice(9)
        : undefined;
      const source = code.children
        .map((child) => (child.type === "text" ? child.value : ""))
        .join("")
        .replace(/\n$/, "");
      return <MarkdownCode code={source} language={language} />;
    },
    h2: ({ id, className, children }) => (
      <h2 className={className} id={id === "footnote-label" ? footnoteLabelId : id}>
        {children}
      </h2>
    ),
    li: ({ id, className, children }) => (
      <li className={className} id={id} tabIndex={id?.startsWith(footnotePrefix) ? -1 : undefined}>
        {children}
      </li>
    ),
    img: ({ alt, src, title }) => (
      <img alt={alt ?? ""} decoding="async" loading="lazy" src={src} title={title} />
    ),
    a: ({ href, id, children, ...props }) => {
      if (href?.startsWith(`#${footnotePrefix}`)) {
        return (
          <a
            aria-describedby={id ? footnoteLabelId : undefined}
            aria-label={props["aria-label"]}
            className={props.className}
            href={href}
            id={id}
            onClick={(event) => {
              event.preventDefault();
              const target = event.currentTarget.ownerDocument.getElementById(href.slice(1));
              target?.scrollIntoView({ block: "nearest" });
              target?.focus({ preventScroll: true });
            }}
          >
            {children}
          </a>
        );
      }
      const file = onOpenWorkspaceFileLine ? workspaceFileLineFromAnchorProps(props) : null;
      if (file && onOpenWorkspaceFileLine) {
        return (
          <button
            className={
              file.line === undefined
                ? "message__file-link message__file-link--document"
                : "message__file-link"
            }
            data-end-line={file.endLine}
            data-line={file.line}
            data-path={file.path}
            data-testid="workspace-file-link"
            title={file.path}
            type="button"
            onClick={() => onOpenWorkspaceFileLine(file)}
          >
            {file.line === undefined ? (
              <span aria-hidden="true">
                <FileIcon />
              </span>
            ) : null}
            {children}
          </button>
        );
      }
      return (
        <a href={href} rel="noreferrer" target="_blank">
          {children}
        </a>
      );
    },
    table: ({ children }) => (
      <div className="message__table-scroll">
        <table>{children}</table>
      </div>
    ),
  };
}

function MarkdownCode({ code, language }: { readonly code: string; readonly language?: string }) {
  const { t } = useTranslation();
  const { syntaxTheme } = useActiveTheme();
  const ready = useHighlighterReady();
  const deferredCode = useDeferredValue(code);
  const [wrap, setWrap] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (copyState === "idle") return;
    const reset = window.setTimeout(() => setCopyState("idle"), 2000);
    return () => window.clearTimeout(reset);
  }, [copyState]);

  const highlighted = useMemo(
    () => (ready && language ? highlightFence(deferredCode, language, syntaxTheme) : null),
    [ready, deferredCode, language, syntaxTheme],
  );
  const lines = deferredCode === code ? highlighted : null;
  const copyLabel = t(
    copyState === "copied"
      ? "markdown.copied"
      : copyState === "failed"
        ? "markdown.copyFailed"
        : "markdown.copy",
  );
  const wrapLabel = t("markdown.wrap");

  function copy() {
    if (!navigator.clipboard) {
      setCopyState("failed");
      return;
    }
    void navigator.clipboard.writeText(code).then(
      () => setCopyState("copied"),
      () => setCopyState("failed"),
    );
  }

  return (
    <div className="message-code" data-wrap={wrap || undefined}>
      {/* Keep presentational labels out of the text offsets used for quotations and search. */}
      <div className="message-code__toolbar">
        <span
          aria-hidden="true"
          className="message-code__language"
          data-language={language || t("markdown.plainCode")}
        />
        <button
          aria-label={wrapLabel}
          aria-pressed={wrap}
          onClick={() => setWrap((value) => !value)}
          title={wrapLabel}
          type="button"
        >
          <svg
            aria-hidden="true"
            fill="none"
            viewBox="0 0 20 20"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.4"
          >
            <path d="M4 5h12M4 10h9a3 3 0 0 1 0 6h-3m2-2-2 2 2 2M4 16h2" />
          </svg>
        </button>
        <button
          aria-label={copyLabel}
          data-copy-state={copyState}
          onClick={copy}
          title={copyLabel}
          type="button"
        >
          {copyState === "copied" ? <CheckIcon /> : <CopyIcon />}
        </button>
      </div>
      <pre>
        <code className={language ? `language-${language}` : undefined}>
          {lines
            ? lines.map((line, index) => (
                <Fragment key={index}>
                  {index === 0 ? null : "\n"}
                  {line.map((token, tokenIndex) =>
                    token.color || token.fontStyle ? (
                      <span
                        key={tokenIndex}
                        style={{ color: token.color, fontStyle: token.fontStyle }}
                      >
                        {token.content}
                      </span>
                    ) : (
                      token.content
                    ),
                  )}
                </Fragment>
              ))
            : code}
        </code>
      </pre>
    </div>
  );
}

// Memoized: remark parsing is the dominant render cost on long threads, and the
// timeline re-renders on every streaming tick. `text` is a string, so shallow
// comparison skips the re-parse for every message except the one still growing.
export const MessageMarkdown = memo(function MessageMarkdown({
  text,
  workspacePath,
  onOpenWorkspaceFileLine,
  onNavigateHeading,
  annotationRoot = false,
}: {
  readonly text: string;
  /** Marks this text as what transcript annotations anchor to. */
  readonly annotationRoot?: boolean;
  readonly workspacePath?: string;
  readonly onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void;
  readonly onNavigateHeading?: (element: HTMLElement) => void;
}) {
  const { t } = useTranslation();
  const documentRef = useRef<HTMLDivElement>(null);
  const [headings, setHeadings] = useState<readonly { label: string; level: string }[]>([]);
  const headingSelector = ":scope > h1, :scope > h2, :scope > h3";
  useLayoutEffect(() => {
    if (!onNavigateHeading || text.length < 480) return;
    const next = Array.from(documentRef.current?.querySelectorAll(headingSelector) ?? [], (node) => ({
      label: node.textContent?.trim() || "",
      level: node.tagName,
    }));
    setHeadings((current) => current.length === next.length && current.every((heading, index) =>
      heading.label === next[index]?.label && heading.level === next[index]?.level,
    ) ? current : next);
  }, [onNavigateHeading, text]);
  const footnotePrefix = `pi-note-${useId()}-`;
  const components = useMemo(
    () => markdownComponents(footnotePrefix, onOpenWorkspaceFileLine),
    [footnotePrefix, onOpenWorkspaceFileLine],
  );
  const remarkPlugins = useMemo(
    () =>
      onOpenWorkspaceFileLine
        ? [remarkGfm, remarkWorkspaceFileLines(workspacePath ?? null)]
        : REMARK_PLUGINS,
    [onOpenWorkspaceFileLine, workspacePath],
  );
  return (
    <div className="pi-reader__document">
      {onNavigateHeading && text.length >= 480 && headings.length > 1 ? (
        <details className="pi-reader__outline">
          <summary>{t("reader.outline")}</summary>
          <nav aria-label={t("reader.outline")}>
            {headings.map(({ label, level }, index) => label ? (
              <button key={index} data-level={level} type="button" onClick={() => {
                const target = documentRef.current?.querySelectorAll<HTMLElement>(headingSelector)[index];
                if (!target) return;
                target.tabIndex = -1;
                target.focus({ preventScroll: true });
                onNavigateHeading(target);
              }}>{label}</button>
            ) : null)}
          </nav>
        </details>
      ) : null}
      <div className="message__content" ref={documentRef} data-annotation-root={annotationRoot ? "" : undefined}>
        <ReactMarkdown
          components={components}
          remarkPlugins={remarkPlugins}
          remarkRehypeOptions={{
            clobberPrefix: footnotePrefix,
            footnoteLabel: t("markdown.footnotes"),
            footnoteBackLabel: t("markdown.backToReference"),
          }}
        >
          {text}
        </ReactMarkdown>
      </div>
    </div>
  );
});
