import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const backendRoot = fileURLToPath(new URL("..", import.meta.url));
const children = [];
let stopping = false;

function startProcess(name, script, variables) {
  const child = spawn(process.execPath, [script], {
    cwd: backendRoot,
    env: { ...process.env, ...variables },
    stdio: "inherit",
  });
  const closed = new Promise((resolve) => child.once("close", resolve));
  children.push({ name, child, closed });
  child.once("error", (error) => {
    console.error(`${name} failed to start: ${error.message}`);
    void stop(1);
  });
  child.once("exit", (code, signal) => {
    if (stopping) return;
    if (signal === "SIGINT" || signal === "SIGTERM") return void stop(0);
    console.error(`${name} exited unexpectedly (code=${code}, signal=${signal})`);
    void stop(code && code !== 0 ? code : 1);
  });
  return child;
}

async function waitForHealth(name, port, deadline) {
  const url = `http://127.0.0.1:${port}/health`;
  while (Date.now() < deadline && !stopping) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(500) });
      if (response.ok) return;
    } catch {
      // The process may need a moment to bind its port.
    }
    await delay(200);
  }
  if (!stopping) throw new Error(`${name} did not become healthy on port ${port}`);
}

async function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const { child } of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
  await Promise.race([
    Promise.all(children.map(({ closed }) => closed)),
    delay(5_000),
  ]);
  process.exitCode = exitCode;
}

process.once("SIGINT", () => { void stop(0); });
process.once("SIGTERM", () => { void stop(0); });

try {
  const nodes = [
    { id: "node-1", port: 8000 },
    { id: "node-2", port: 8002 },
    { id: "node-3", port: 8003 },
  ];

  for (const node of nodes) {
    startProcess("cache-node", "cache-node/src/server.js", {
      NODE_ENV: "development",
      PORT: String(node.port),
      CACHE_NODE_ID: node.id,
      CACHE_PERSISTENCE_PATH: `.cachegrid-data/${node.id}.json`,
    });
  }

  const deadline = Date.now() + 20_000;
  await Promise.all(nodes.map((node) => waitForHealth(node.id, node.port, deadline)));
  if (!stopping) {
    startProcess("gateway", "gateway-service/src/server.js", {
      NODE_ENV: "development",
      PORT: "8001",
      CLUSTER_ID: "cachegrid-local",
      REPLICATION_FACTOR: "2",
      CACHE_NODES: nodes
        .map((node) => `${node.id}=http://127.0.0.1:${node.port}`)
        .join(","),
    });
    console.log("CacheGrid local replicated cluster is starting on ports 8000, 8002, 8003, and gateway 8001.");
    console.log("Press Ctrl+C to stop all four processes.");
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  await stop(1);
}
