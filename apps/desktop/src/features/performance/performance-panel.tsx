import { useEffect, useRef, useState } from "react";
import type { LiveMetrics } from "../../../contracts/live-metrics";
import type { SessionUsageSnapshot } from "@pi-gui/session-driver";
import type { DisplayTimelineItem } from "../../../contracts/timeline-types";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { useTranslation } from "../../i18n";
import { ContextMeter } from "../conversation/context-meter";
import "./performance-panel.css";

function bytes(value: number | null | undefined): string {
  return value == null ? "—" : `${(value / 1024 ** 3).toFixed(1)} GiB`;
}

function rate(value: number): string {
  return value < 1024 ** 2
    ? `${(value / 1024).toFixed(1)} KiB/s`
    : `${(value / 1024 ** 2).toFixed(1)} MiB/s`;
}

export function PerformancePanel({
  api,
  usage,
  turnCount,
  toolCount,
  lastTurn,
}: {
  readonly api: PiDesktopApi;
  readonly usage?: SessionUsageSnapshot;
  readonly turnCount: number;
  readonly toolCount: number;
  readonly lastTurn?: DisplayTimelineItem;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<LiveMetrics | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setData(null);
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const result = await api.getLiveMetrics?.().catch(() => null);
      if (!active) return;
      setData(result ?? null);
      timer = setTimeout(poll, 5000);
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [api, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onClick = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onClick);
    };
  }, [open]);

  const context = usage?.context;
  const contextPercent =
    context?.tokens != null && context.contextWindow > 0
      ? (context.tokens / context.contextWindow) * 100
      : null;
  const totals = usage?.totals;
  const totalTokens = totals
    ? totals.input + totals.output + totals.cacheRead + totals.cacheWrite
    : null;
  const latest = lastTurn?.kind === "turn-marker" ? lastTurn : undefined;
  const average =
    latest?.durationMs && latest.tokens ? latest.tokens.output / (latest.durationMs / 1000) : null;
  const cacheInput = usage?.lastTurn
    ? usage.lastTurn.input + usage.lastTurn.cacheRead + usage.lastTurn.cacheWrite
    : 0;
  const cachePercent =
    usage?.lastTurn && cacheInput > 0 ? (usage.lastTurn.cacheRead / cacheInput) * 100 : null;
  const formatTokens = (value: number) =>
    new Intl.NumberFormat(undefined, {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);

  return (
    <div className="pi-performance" ref={ref}>
      <button
        type="button"
        ref={toggleRef}
        className="pi-performance__toggle"
        aria-label={t("performance.title")}
        aria-expanded={open}
        aria-controls={open ? "performance-details" : undefined}
        title={t("performance.title")}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M2 11h3l2-6 4 10 2-6 1 2h4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span>{t("performance.turns", { turns: turnCount, tools: toolCount })}</span>
        {average !== null ? (
          <span title={t("performance.lastTurnRate")}>≈ {average.toFixed(1)} tok/s</span>
        ) : null}
        <span title={t("performance.sessionTokens")}>
          {totalTokens === null ? "—" : formatTokens(totalTokens)} tok
        </span>
        {cachePercent !== null ? (
          <span>
            {t("performance.cacheHit")} {cachePercent.toFixed(0)}%
          </span>
        ) : null}
      </button>
      {context ? (
        <div className="pi-performance__context">
          <ContextMeter usage={usage} />
          <span title={t("performance.context")}>
            {contextPercent === null ? "—" : `${contextPercent.toFixed(0)}%`}
          </span>
        </div>
      ) : null}
      {open ? (
        <section
          id="performance-details"
          className="pi-performance__panel"
          aria-label={t("performance.title")}
        >
          <h2>{t("performance.title")}</h2>
          <dl>
            {totals ? (
              <>
                <div>
                  <dt>{t("performance.inputTokens")}</dt>
                  <dd>{totals.input.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t("performance.outputTokens")}</dt>
                  <dd>{totals.output.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t("performance.cacheReadTokens")}</dt>
                  <dd>{totals.cacheRead.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>{t("performance.cacheWriteTokens")}</dt>
                  <dd>{totals.cacheWrite.toLocaleString()}</dd>
                </div>
              </>
            ) : null}
            <div>
              <dt>{t("performance.cpu")}</dt>
              <dd>{data?.cpuPercent == null ? "—" : `${data.cpuPercent.toFixed(1)}%`}</dd>
            </div>
            <div>
              <dt>{t("performance.gpu")}</dt>
              <dd>{data?.gpuPercent == null ? "—" : `${data.gpuPercent.toFixed(1)}%`}</dd>
            </div>
            <div>
              <dt>{t("performance.network")}</dt>
              <dd>
                {data?.network
                  ? `${data.network.interfaceName} · ${t("performance.download")} ${rate(data.network.receivedBytesPerSecond)} · ${t("performance.upload")} ${rate(data.network.sentBytesPerSecond)}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>{t("performance.memory")}</dt>
              <dd>
                {bytes(data?.freeMemoryBytes)} / {bytes(data?.totalMemoryBytes)}
              </dd>
            </div>
            <div>
              <dt>{t("performance.modelMemory")}</dt>
              <dd>
                {bytes(data?.omlx?.modelMemoryBytes)} / {bytes(data?.omlx?.modelMemoryLimitBytes)}
              </dd>
            </div>
            <div>
              <dt>{t("performance.active")}</dt>
              <dd>{data?.omlx?.activeRequests ?? "—"}</dd>
            </div>
            <div>
              <dt>{t("performance.waiting")}</dt>
              <dd>{data?.omlx?.waitingRequests ?? "—"}</dd>
            </div>
            <div>
              <dt>{t("performance.remaining")}</dt>
              <dd>—</dd>
            </div>
          </dl>
          {totals ? <p>{t("performance.sessionScope")}</p> : null}
          <p>{data?.omlx ? t("performance.note") : t("performance.unknown")}</p>
        </section>
      ) : null}
    </div>
  );
}
