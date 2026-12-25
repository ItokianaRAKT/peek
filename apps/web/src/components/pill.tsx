export function Pill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-full border border-border px-3 py-1 text-xs">
      <dt className="inline text-muted">{label}</dt> <dd className="inline font-medium tabular-nums">{value}</dd>
    </div>
  );
}
