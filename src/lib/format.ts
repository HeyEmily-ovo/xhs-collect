export function formatCount(n: number | undefined | null): string {
  const val = Number(n || 0);
  if (val >= 10000) {
    return `${(val / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  }
  return String(val);
}

export function formatDateTime(ts: number | undefined | null): string {
  if (!ts) return "—";
  const ms = ts > 10_000_000_000 ? ts : ts * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export function formatBytes(bytes: number | undefined | null): string {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function copyToClipboard(text: string): Promise<void> {
  if (window.xhsDesktop) {
    await window.xhsDesktop.copyText(text);
    return;
  }
  await navigator.clipboard.writeText(text);
}
