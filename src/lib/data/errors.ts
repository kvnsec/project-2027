/**
 * Data-layer error types. Each carries a stable `code` so callers (and tests)
 * can tell a validation failure from a conflict or a storage failure without
 * matching on prose.
 */

export type DataErrorCode = "VALIDATION" | "CONFLICT" | "NOT_FOUND" | "STORAGE" | "UNAVAILABLE" | "UNREADABLE";

export class DataError extends Error {
  readonly code: DataErrorCode;
  constructor(code: DataErrorCode, message: string) {
    super(message);
    this.name = "DataError";
    this.code = code;
  }
}

/** A record does not match its schema (on the way in, or on the way out). */
export class ValidationError extends DataError {
  constructor(message: string) {
    super("VALIDATION", message);
    this.name = "ValidationError";
  }
}

/** The stored record changed since the caller read it, or cannot be overwritten safely. */
export class ConflictError extends DataError {
  readonly current: unknown;
  constructor(message: string, current?: unknown) {
    super("CONFLICT", message);
    this.name = "ConflictError";
    this.current = current;
  }
}

export class NotFoundError extends DataError {
  constructor(message = "That record no longer exists.") {
    super("NOT_FOUND", message);
    this.name = "NotFoundError";
  }
}

/** A stored record exists but fails validation; it is never overwritten in place. */
export class UnreadableRecordError extends DataError {
  constructor(message: string) {
    super("UNREADABLE", message);
    this.name = "UnreadableRecordError";
  }
}

export class StorageError extends DataError {
  constructor(message: string) {
    super("STORAGE", message);
    this.name = "StorageError";
  }
}

export function errorMessage(error: unknown, fallback = "Something went wrong."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
