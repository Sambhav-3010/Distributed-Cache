import { newEventId } from "./ids.js";

const SEVERITIES = new Set(["DEBUG", "INFO", "WARN", "ERROR"]);
const MAX_MESSAGE_LENGTH = 500;
const MAX_SOURCE_LENGTH = 120;
const MAX_IDENTIFIER_LENGTH = 160;
const MAX_ATTRIBUTE_KEYS = 30;
const MAX_ATTRIBUTE_DEPTH = 3;
const MAX_ARRAY_ITEMS = 20;
const MAX_STRING_LENGTH = 300;
const SECRET_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key/i;

export const EVENT_TYPES = Object.freeze([
  "CACHE_EVICTION",
  "CACHE_TTL_EXPIRED",
  "NODE_UNHEALTHY",
  "NODE_RECOVERED",
  "ROUTE_FAILED",
  "RATE_LIMIT_REJECTED",
  "REPLICATION_FAILED",
  "REPLICATION_RECOVERED",
  "ANOMALY_DETECTED",
  "AI_INVESTIGATION_COMPLETED",
  "AI_RECOMMENDATION_CREATED",
  "AI_RECOMMENDATION_APPROVED",
  "AI_RECOMMENDATION_REJECTED",
  "CONFIG_CHANGE_APPLIED",
]);

function boundString(value, maxLength) {
  const text = String(value ?? "");
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function sanitizeValue(value, depth = 0) {
  if (value === null || value === undefined) {
    return value ?? null;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    return boundString(value, MAX_STRING_LENGTH);
  }
  if (depth >= MAX_ATTRIBUTE_DEPTH) {
    return "[truncated]";
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const sanitized = {};
    for (const [key, entry] of Object.entries(value).slice(
      0,
      MAX_ATTRIBUTE_KEYS,
    )) {
      sanitized[key] = SECRET_KEY_PATTERN.test(key)
        ? "[REDACTED]"
        : sanitizeValue(entry, depth + 1);
    }
    return sanitized;
  }
  return boundString(value, MAX_STRING_LENGTH);
}

export function sanitizeEventAttributes(attributes = {}) {
  if (
    attributes === null ||
    typeof attributes !== "object" ||
    Array.isArray(attributes)
  ) {
    return {};
  }
  return sanitizeValue(attributes);
}

export class EventStore {
  #events = [];
  #limit;
  #listeners = new Set();

  constructor({ limit = 500 } = {}) {
    const parsed = Number(limit);
    this.#limit = Math.min(
      Math.max(Number.isFinite(parsed) ? parsed : 500, 1),
      2000,
    );
  }

  add({
    eventType,
    severity = "INFO",
    source,
    nodeId = null,
    requestId = null,
    message = "",
    attributes = {},
  }) {
    const event = {
      eventId: newEventId(),
      eventType: boundString(eventType || "UNKNOWN_EVENT", MAX_IDENTIFIER_LENGTH),
      occurredAt: new Date().toISOString(),
      severity: SEVERITIES.has(severity) ? severity : "INFO",
      source: boundString(source || "unknown", MAX_SOURCE_LENGTH),
      nodeId: nodeId ? boundString(nodeId, MAX_IDENTIFIER_LENGTH) : null,
      requestId: requestId
        ? boundString(requestId, MAX_IDENTIFIER_LENGTH)
        : null,
      message: boundString(message, MAX_MESSAGE_LENGTH),
      attributes: sanitizeEventAttributes(attributes),
    };

    this.#events.unshift(event);
    if (this.#events.length > this.#limit) {
      this.#events.length = this.#limit;
    }

    for (const listener of this.#listeners) {
      try {
        listener(event);
      } catch {}
    }

    return event;
  }

  subscribe(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("Event listener must be a function");
    }
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  list({ limit = 100, severity, type, nodeId } = {}) {
    const requested = Number(limit);
    const boundedLimit = Math.min(
      Math.max(Number.isFinite(requested) ? requested : 100, 1),
      this.#limit,
    );

    return this.#events
      .filter((event) => !severity || event.severity === severity)
      .filter((event) => !type || event.eventType === type)
      .filter((event) => !nodeId || event.nodeId === nodeId)
      .slice(0, boundedLimit);
  }

  size() {
    return this.#events.length;
  }

  clear() {
    this.#events.length = 0;
  }
}
