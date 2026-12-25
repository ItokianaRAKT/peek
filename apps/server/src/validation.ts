import type { Context } from "hono";
import type { z } from "zod";
import { ApiHttpError } from "./errors.ts";

/** Reads the JSON body. Throws a 400 when it is malformed or does not match the schema. */
export async function parseBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new ApiHttpError(400, "VALIDATION_ERROR", "The request body is not valid JSON.");
  }
  return validate(schema, body);
}

/** Reads the query string, where an empty value counts as absent. Throws a 400 when it does not match the schema. */
export function parseQuery<T extends z.ZodType>(c: Context, schema: T): z.output<T> {
  return validate(schema, Object.fromEntries(Object.entries(c.req.query()).filter(([, value]) => value !== "")));
}

function validate<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const message = parsed.error.issues
    .map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
    .join("; ");
  throw new ApiHttpError(400, "VALIDATION_ERROR", message);
}
