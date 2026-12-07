import { useTranslation } from "../../i18n";
import { useEffect, useId, useRef, useState } from "react";
import type {
  SessionPlanLimit,
  SessionPromptCache,
  SessionUsageSnapshot,
} from "@pi-gui/session-driver";

interface ContextMeterProps {
  readonly usage: SessionUsageSnapshot | undefined;
}

const RING_RADIUS = 6;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Preview usage on hover or focus. Clicking pins the card until it is dismissed.
 */
export function ContextMeter({ usage }: ContextMeterProps) {
  const { t } = useTranslation();

  const [visibility, setVisibility] = useState<"closed" | "preview" | "pinned">("closed");
  const meterRef = useRef<HTMLDivElement>(null);
  const open = visibility !== "closed";
  const cardId = useId();
  const now = useNow(open && hasCountdown(usage));
  const context = usage?.context;
  useEffect(() => {
    if (visibility !== "pinned") return;
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !meterRef.current?.contains(event.target)) {
        setVisibility("closed");
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [visibility]);
  if (!usage || !context) return null;

  const percent = context.tokens === null ? null : (context.tokens / context.contextWindow) * 100;
  const tone =
    percent === null ? "unknown" : percent > 90 ? "danger" : percent > 70 ? "warning" : "normal";
  const label =
    percent === null
      ? t("context.unknownLabel")
      : t("context.usedLabel", { percent: formatPercent(percent) });

  return (
    <div
      className="context-meter"
      ref={meterRef}
      onMouseEnter={() => setVisibility((value) => (value === "pinned" ? value : "preview"))}
      onMouseLeave={() => setVisibility((value) => (value === "pinned" ? value : "closed"))}
    >
      <button
        type="button"
        className="context-meter__ring"
        data-tone={tone}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        aria-describedby={open ? cardId : undefined}
        onFocus={() => setVisibility((value) => (value === "pinned" ? value : "preview"))}
        onBlur={() => setVisibility((value) => (value === "pinned" ? value : "closed"))}
        onClick={() => setVisibility((value) => (value === "pinned" ? "closed" : "pinned"))}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open) return;
          event.preventDefault();
          event.stopPropagation();
          setVisibility("closed");
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle className="context-meter__track" cx="8" cy="8" r={RING_RADIUS} />
          <circle
            className="context-meter__fill"
            cx="8"
            cy="8"
            r={RING_RADIUS}
            strokeDasharray={`${(Math.min(percent ?? 0, 100) / 100) * RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
            transform="rotate(-90 8 8)"
          />
        </svg>
      </button>
      {open ? (
        <div className="context-meter__card" id={cardId}>
          <section className="context-meter__section">
            <h3 className="context-meter__heading">{t("local.copy031")}</h3>
            <p className="context-meter__headline">
              {context.tokens === null || percent === null
                ? t("context.unknownWindow", { window: formatTokens(context.contextWindow) })
                : t("context.usedWindow", {
                    percent: formatPercent(percent),
                    used: formatTokens(context.tokens),
                    window: formatTokens(context.contextWindow),
                  })}
            </p>
            <p className="context-meter__note">
              {context.compactAtTokens === undefined
                ? t("context.compactionOff")
                : t("context.compactionAt", {
                    percent: formatPercent((context.compactAtTokens / context.contextWindow) * 100),
                  })}
            </p>
          </section>
          <section className="context-meter__section">
            <h3 className="context-meter__heading">{t("local.copy032")}</h3>
            {usage.lastTurn ? (
              <Row
                label={t("local.copy033")}
                value={t("context.cached", {
                  percent: formatPercent(cacheHitPercent(usage.lastTurn)),
                })}
              />
            ) : null}
            <CacheRow cache={usage.cache} now={now} />
          </section>
          {usage.planLimits && usage.planLimits.limits.length > 0 ? (
            <section className="context-meter__section">
              <h3 className="context-meter__heading">{t("local.copy034")}</h3>
              {usage.planLimits.limits.map((limit) => (
                <Row
                  key={limit.windowMinutes}
                  label={t("context.planUsed", {
                    percent: formatPercent(limit.usedPercent),
                    window: windowLabel(limit, t),
                  })}
                  value={
                    limit.resetsAt
                      ? t("context.resetsIn", {
                          duration: formatDuration(Date.parse(limit.resetsAt) - now, t),
                        })
                      : ""
                  }
                />
              ))}
            </section>
          ) : null}
          <section className="context-meter__section">
            <h3 className="context-meter__heading">{t("local.copy035")}</h3>
            <Row
              label={t("local.copy036")}
              value={`${formatTokens(usage.totals.input)} / ${formatTokens(usage.totals.output)}`}
            />
            <Row
              label={t("local.copy037")}
              value={`${formatTokens(usage.totals.cacheRead)} / ${formatTokens(usage.totals.cacheWrite)}`}
            />
            <Row
              label={t("local.copy038")}
              value={
                usage.subscription ? t("context.subscription") : `$${usage.totals.cost.toFixed(2)}`
              }
            />
          </section>
        </div>
      ) : null}
    </div>
  );
}

function Row({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="context-meter__row">
      <span>{label}</span>
      <span className="context-meter__value">{value}</span>
    </div>
  );
}

function CacheRow({ cache, now }: { readonly cache: SessionPromptCache; readonly now: number }) {
  const { t } = useTranslation();

  const nextRefreshIn = cache.nextRefreshAt ? Date.parse(cache.nextRefreshAt) - now : 0;
  if (nextRefreshIn > 0) {
    return (
      <Row
        label={t("local.copy039")}
        value={t("context.nextRefresh", { duration: formatCountdown(nextRefreshIn) })}
      />
    );
  }
  if (!cache.expiresAt) {
    return cache.lifetimeSeconds === undefined ? (
      <Row label={t("local.copy040")} value={t("context.cacheUnreported")} />
    ) : (
      <Row label={t("local.copy040")} value={t("context.cacheEmpty")} />
    );
  }
  const expiresIn = Date.parse(cache.expiresAt) - now;
  return expiresIn > 0 ? (
    <Row label={t("local.copy041")} value={formatCountdown(expiresIn)} />
  ) : (
    <Row label={t("local.copy040")} value={t("context.cacheExpired")} />
  );
}

function hasCountdown(usage: SessionUsageSnapshot | undefined): boolean {
  return Boolean(usage && (usage.cache.expiresAt || usage.cache.nextRefreshAt || usage.planLimits));
}

/** Current time; re-renders every second only while something on screen counts down. */
function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  const [wasTicking, setWasTicking] = useState(ticking);
  if (ticking !== wasTicking) {
    // Read the clock during the render that opens the card, so it never shows a stale countdown.
    setWasTicking(ticking);
    setNow(Date.now());
  }
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);
  return now;
}

function cacheHitPercent(turn: NonNullable<SessionUsageSnapshot["lastTurn"]>): number {
  const prompt = turn.input + turn.cacheRead + turn.cacheWrite;
  return prompt > 0 ? (turn.cacheRead / prompt) * 100 : 0;
}

type Translate = ReturnType<typeof useTranslation>["t"];

function windowLabel(limit: SessionPlanLimit, t: Translate): string {
  if (limit.windowMinutes === 7 * 24 * 60) return t("context.weekly");
  if (limit.windowMinutes === 24 * 60) return t("context.daily");
  if (limit.windowMinutes % 60 === 0)
    return t("context.hours", { count: limit.windowMinutes / 60 });
  return t("context.minutes", { count: limit.windowMinutes });
}

function formatTokens(count: number): string {
  if (count >= 1_000_000) {
    const millions = count / 1_000_000;
    return `${millions >= 10 ? Math.round(millions) : Number(millions.toFixed(1))}M`;
  }
  if (count >= 1000) return `${Math.round(count / 1000)}k`;
  return String(count);
}

function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

/** m:ss for the short cache timers. */
function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** Coarse "1 d 16 h" / "2 hr 57 min" for plan-limit resets, like Claude's hover. */
function formatDuration(ms: number, t: Translate): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return t("context.dayHours", { days, hours });
  if (hours > 0) return t("context.hourMinutes", { hours, minutes });
  return t("context.durationMinutes", { minutes });
}
