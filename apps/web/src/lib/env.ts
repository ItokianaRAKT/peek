import { z } from "zod";

const envSchema = z.object({
  NEXT_PUBLIC_PEEK_API_URL: z.url().default("http://localhost:4242"),
  NEXT_PUBLIC_USE_MOCKS: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

// Next.js only inlines NEXT_PUBLIC_* values that are read by their full name.
export const env = envSchema.parse({
  NEXT_PUBLIC_PEEK_API_URL: process.env.NEXT_PUBLIC_PEEK_API_URL,
  NEXT_PUBLIC_USE_MOCKS: process.env.NEXT_PUBLIC_USE_MOCKS,
});
