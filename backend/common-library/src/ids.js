import { createHash, randomUUID } from "node:crypto";

export function newRequestId() {
  return `req-${randomUUID()}`;
}

export function newEventId() {
  return `evt-${randomUUID()}`;
}

export function newRecommendationId() {
  return `rec-${randomUUID()}`;
}

export function newInvestigationId() {
  return `inv-${randomUUID()}`;
}

export function hashIdentifier(value) {
  return createHash("sha256").update(String(value)).digest("hex").slice(0, 12);
}
