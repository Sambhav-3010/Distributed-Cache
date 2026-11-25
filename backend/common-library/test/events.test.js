import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { EventStore, sanitizeEventAttributes } from "../src/events.js";

describe("EventStore", () => {
  test("creates a bounded, sanitized event envelope", () => {
    const events = new EventStore({ limit: 2 });
    const event = events.add({
      eventType: "NODE_UNHEALTHY",
      severity: "WARN",
      source: "cache-router",
      nodeId: "node-2",
      requestId: "req-123",
      message: "x".repeat(700),
      attributes: {
        apiKey: "secret-value",
        nested: { token: "secret-token", depth: { too: { deep: true } } },
        longValue: "y".repeat(500),
        items: Array.from({ length: 30 }, (_, index) => index),
      },
    });

    assert.match(event.eventId, /^evt-/);
    assert.equal(event.eventType, "NODE_UNHEALTHY");
    assert.equal(event.severity, "WARN");
    assert.equal(event.nodeId, "node-2");
    assert.equal(event.requestId, "req-123");
    assert.equal(event.message.length, 503);
    assert.equal(event.attributes.apiKey, "[REDACTED]");
    assert.equal(event.attributes.nested.token, "[REDACTED]");
    assert.equal(event.attributes.nested.depth.too, "[truncated]");
    assert.equal(event.attributes.longValue.length, 303);
    assert.equal(event.attributes.items.length, 20);
    assert.ok(event.occurredAt.endsWith("Z"));
  });

  test("bounds history and supports filters", () => {
    const events = new EventStore({ limit: 2 });
    events.add({ eventType: "CACHE_EVICTION", severity: "INFO" });
    events.add({ eventType: "NODE_UNHEALTHY", severity: "WARN" });
    events.add({ eventType: "CACHE_EVICTION", severity: "INFO" });

    assert.equal(events.size(), 2);
    assert.equal(events.list().length, 2);
    assert.equal(events.list({ type: "NODE_UNHEALTHY" }).length, 1);
    assert.equal(events.list({ type: "CACHE_EVICTION" }).length, 1);
    assert.equal(events.list({ severity: "WARN" }).length, 1);
    assert.equal(events.list({ limit: 1 }).length, 1);
  });

  test("notifies subscribers until they unsubscribe", () => {
    const events = new EventStore();
    const received = [];
    const unsubscribe = events.subscribe((event) => received.push(event));

    events.add({ eventType: "CACHE_EVICTION" });
    unsubscribe();
    events.add({ eventType: "NODE_RECOVERED" });

    assert.equal(received.length, 1);
    assert.equal(received[0].eventType, "CACHE_EVICTION");
  });

  test("rejects non-object attributes", () => {
    assert.deepEqual(sanitizeEventAttributes(["not", "an", "object"]), {});
    assert.deepEqual(sanitizeEventAttributes(null), {});
  });
});
