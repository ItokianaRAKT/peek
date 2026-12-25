export function SectionTitle({ children }: { children: string }) {
  return <h3 className="text-xs tracking-wide text-muted uppercase">{children}</h3>;
}

export function TextBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle>{title}</SectionTitle>
      <pre className="rounded-lg border border-border bg-surface p-4 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
        {children}
      </pre>
    </section>
  );
}

export function RoleLabel({ children }: { children: string }) {
  return <span className="text-warning">{children}: </span>;
}
