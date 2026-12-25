import type { ModelInfo } from "@peek/shared";

const PROVIDER_LABELS: [ModelInfo["provider"], string][] = [
  ["google", "Google"],
  ["groq", "Groq"],
  ["openai", "OpenAI"],
];

/** Model ids by provider, then the `extraIds` that no provider lists. Empty groups are left out. */
export function groupModels(models: readonly ModelInfo[], extraIds: readonly string[]) {
  const seen = new Set<string>();
  const unseen = (ids: readonly string[]) => ids.filter((id) => !seen.has(id) && seen.add(id));
  return [
    ...PROVIDER_LABELS.map(([provider, label]) => ({
      label,
      ids: unseen(models.filter((model) => model.provider === provider).map(({ id }) => id)),
    })),
    { label: "Other", ids: unseen(extraIds) },
  ].filter(({ ids }) => ids.length > 0);
}
