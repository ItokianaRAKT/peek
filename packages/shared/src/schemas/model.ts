import { z } from "zod";

export const modelInfoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  provider: z.enum(["google", "groq", "openai"]),
  /** False when Peek has no price for this model: its cost is then 0. */
  pricingKnown: z.boolean(),
});

export type ModelInfo = z.infer<typeof modelInfoSchema>;
