import { useEffect, useRef, useState } from "react";
import type { LiveMetrics } from "../../../contracts/live-metrics";
import type { PiDesktopApi } from "../../../contracts/ipc";
import { useTranslation } from "../../i18n";
import "./performance-panel.css";

function bytes(value: number | null | undefined): string {
  return value == null ? "—" : `${(value / 1024 ** 3).toFixed(1)} GiB`;
}

function rate(value: number): string {
  return value < 1024 ** 2
    ? `${(value / 1024).toFixed(1)} KiB/s`
    : `${(value / 1024 ** 2).toFixed(1)} MiB/s`;
}

export function PerformancePanel({ api }: { readonly api: PiDesktopApi }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<LiveMetrics | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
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
      if (event.key === "Escape") setOpen(false);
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

  return (
    <div className="pi-performance" ref={ref}>
      <button
        type="button"
        className="pi-performance__toggle"
        aria-label={t("performance.title")}
        aria-expanded={open}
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
      </button>
      {open ? (
        <section className="pi-performance__panel" aria-label={t("performance.title")}>
          <h2>{t("performance.title")}</h2>
          <dl>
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
                  ? `${data.network.interfaceName} · ${t("performance.download")} ${(data.network.receivedBytesPerSecond / 1024 ** 2).toFixed(1)} MiB/s · ${t("performance.upload")} ${(data.network.sentBytesPerSecond / 1024 ** 2).toFixed(1)} MiB/s`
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
          <p>{data?.omlx ? t("performance.note") : t("performance.unknown")}</p>
        </section>
      ) : null}
    </div>
  );
}
