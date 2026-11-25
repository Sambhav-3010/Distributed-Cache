import { Router } from "express";

export function createObservabilityRouter({
  cacheService,
  metrics,
  events,
  nodeId,
}) {
  const router = Router();

  function snapshot() {
    const nodeMetrics = metrics.snapshot({ entries: cacheService.size() });
    return {
      generatedAt: new Date().toISOString(),
      nodeId,
      status: "UP",
      cache: {
        capacity: cacheService.capacity,
        defaultTtlSeconds: cacheService.defaultTtlSeconds,
        evictionPolicy: cacheService.evictionPolicy,
      },
      metrics: nodeMetrics,
    };
  }

  router.get("/status", (_req, res) => {
    res.json(snapshot());
  });

  router.get("/metrics", (_req, res) => {
    res.json(snapshot());
  });

  router.get("/events", (req, res) => {
    res.json({
      generatedAt: new Date().toISOString(),
      nodeId,
      events: events.list({
        limit: Number(req.query.limit) || 100,
        severity: req.query.severity,
        type: req.query.type,
        nodeId,
      }),
    });
  });

  router.get("/events/stream", (req, res) => {
    res.setHeader("content-type", "text/event-stream");
    res.setHeader("cache-control", "no-cache, no-transform");
    res.setHeader("connection", "keep-alive");
    res.flushHeaders();
    res.write(`retry: 3000\n\n`);

    const unsubscribe = events.subscribe((event) => {
      res.write(`id: ${event.eventId}\ndata: ${JSON.stringify(event)}\n\n`);
    });
    const heartbeat = setInterval(() => {
      res.write(`: keepalive\n\n`);
    }, 15000);
    heartbeat.unref();

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  });

  return router;
}
