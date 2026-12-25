import { z } from "zod";

export const projectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** Models seen in this project's traces, used as filter options. */
  models: z.array(z.string()),
});

export type Project = z.infer<typeof projectSchema>;
