export function TextBlock({ title, children }: { title: string; children: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-muted">{title}</h3>
      <pre className="rounded-md border border-border bg-surface p-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
        {children}
      </pre>
    </section>
  );
}
