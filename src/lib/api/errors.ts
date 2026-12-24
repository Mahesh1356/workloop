export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "mfa_required"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "version_conflict"
  | "rate_limited"
  | "payload_too_large"
  | "setup_required"
  | "internal";

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  mfa_required: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  version_conflict: 409,
  rate_limited: 429,
  payload_too_large: 413,
  setup_required: 503,
  internal: 500,
};

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: unknown;
  constructor(code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }
}

export const badRequest = (m = "Invalid request", d?: unknown) => new ApiError("bad_request", m, d);
export const unauthorized = (m = "Sign in required") => new ApiError("unauthorized", m);
export const forbidden = (m = "You don't have access to this") => new ApiError("forbidden", m);
export const notFound = (m = "Not found") => new ApiError("not_found", m);
export const conflict = (m = "Conflict", d?: unknown) => new ApiError("conflict", m, d);

/** Map a PostgREST / Postgres error to an ApiError. */
export function fromDbError(e: { code?: string; message?: string; details?: string | null } | null | undefined): ApiError {
  if (!e) return new ApiError("internal", "Unknown database error");
  const code = e.code ?? "";
  const msg = e.message ?? "Database error";
  switch (code) {
    case "WL403": // a role permission check in the database, with a readable message
      return new ApiError("forbidden", msg);
    case "42501": // insufficient privilege / RLS
    case "PGRST301":
      return new ApiError("forbidden", "You don't have access to this");
    case "PGRST116":
      return new ApiError("not_found", "Not found");
    case "P0002": // raised by functions for a missing row, with a readable message
      return new ApiError("not_found", msg);
    case "WL409": // a readable "can't do that now" from a database function
      return new ApiError("conflict", msg);
    case "23505":
      return new ApiError("conflict", humanUnique(e.details ?? msg));
    case "23503":
      return new ApiError("bad_request", "A referenced record does not exist");
    case "23514":
    case "22023":
    case "22P02":
    case "22007":
    case "22008":
    case "23502":
      return new ApiError("bad_request", msg);
    default:
      return new ApiError("internal", process.env.NODE_ENV === "production" ? "Database error" : `${code} ${msg}`);
  }
}

function humanUnique(detail: string): string {
  if (/key\)?=\(/.test(detail) || /\(key\)/.test(detail)) return "That key is already used by another project";
  if (/email/.test(detail)) return "That email is already in use";
  if (/name/.test(detail)) return "That name is already taken";
  return "That already exists";
}
