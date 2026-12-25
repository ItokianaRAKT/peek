const integer = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const signedPercent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 0,
  signDisplay: "exceptZero",
});
const dateTime = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export const formatCount = (value: number) => (value < 10_000 ? integer : compact).format(value);
export const formatPercent = (value: number) => percent.format(value);
export const formatChange = (current: number, previous: number) =>
  signedPercent.format((current - previous) / previous);
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

export function formatLatency(ms: number) {
  const rounded = Math.round(ms);
  return rounded < 1000 ? `${rounded}ms` : `${(ms / 1000).toFixed(2)}s`;
}

/** Single calls cost fractions of a cent, so small amounts keep more digits. */
export function formatCost(usd: number) {
  if (usd === 0) return "$0";
  if (usd < 0.000001) return "<$0.000001";
  return `$${usd.toFixed(usd < 0.01 ? 6 : usd < 1 ? 4 : 2)}`;
}
