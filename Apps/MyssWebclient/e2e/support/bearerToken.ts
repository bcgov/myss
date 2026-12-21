import type { Request } from "@playwright/test";

/** The claims of the bearer token a request carries; the stand-in's tokens are unsigned. */
export function bearerClaims(request: Request): Record<string, unknown> {
  const token = request.headers().authorization?.replace(/^Bearer /, "");
  const payload = token?.split(".")[1];
  if (!payload) return {};
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}
