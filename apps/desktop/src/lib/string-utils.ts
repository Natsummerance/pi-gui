export function titleCase(value: string): string {
  return value
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatRelativeTime(value: string, locale?: string): string {
  if (!value) {
    return "";
  }

  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return value;
  }

  const diffMs = Date.now() - timestamp;
  const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));
  if (locale === "zh-CN") {
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
    if (diffMinutes < 1) return relative.format(0, "second");
    if (diffMinutes < 60) return relative.format(-diffMinutes, "minute");
    const hours = Math.floor(diffMinutes / 60);
    if (hours < 24) return relative.format(-hours, "hour");
    const days = Math.floor(hours / 24);
    if (days < 7) return relative.format(-days, "day");
    if (days < 30) return relative.format(-Math.floor(days / 7), "week");
    if (days < 365) return relative.format(-Math.floor(days / 30), "month");
    return relative.format(-Math.floor(days / 365), "year");
  }
  if (diffMinutes < 1) return "now";
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffDays < 30) return `${diffWeeks}w`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y`;
}
