import type { ContentfulStatusCode } from "hono/utils/http-status";

/** Throw it from a handler: createApp's onError turns it into a `{ code, message }` response. */
export class ApiHttpError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: string;

  constructor(status: ContentfulStatusCode, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
