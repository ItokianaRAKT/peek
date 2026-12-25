export function LoadingState({ label }: { label: string }) {
  return (
    <div role="status" className="flex animate-pulse flex-col gap-3 p-4 motion-reduce:animate-none">
      <span className="sr-only">{label}</span>
      {["w-2/3", "w-full", "w-5/6", "w-1/2"].map((width) => (
        <div key={width} className={`h-4 rounded bg-raised ${width}`} />
      ))}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-16 text-center">
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted">{description}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <p className="max-w-sm text-sm text-danger">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-raised"
      >
        Try again
      </button>
    </div>
  );
}
