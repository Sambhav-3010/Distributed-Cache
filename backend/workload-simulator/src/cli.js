import { comparePolicies, WORKLOAD_SCENARIOS } from "./simulator.js";

const USAGE = `CacheGrid cache policy simulator

Usage:
  npm run simulate -- [options]

Options:
  --scenario <name>        hot-set, uniform, or high-cardinality (default: hot-set)
  --requests <count>       Number of cache reads to simulate (default: 50000)
  --capacity <count>       Cache capacity in entries (default: 100)
  --working-set-size <n>   Reusable key count (default: capacity * 10)
  --seed <number>          Reproducible 32-bit seed (default: 42)
  --help                   Show this help

Example:
  npm run simulate -- --scenario hot-set --requests 50000 --capacity 100 --seed 42`;

function parseInteger(name, value, defaultValue) {
  if (value === undefined) return defaultValue;
  if (!/^\d+$/.test(value)) {
    throw new Error(`${name} must be a non-negative integer`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${name} is outside the safe integer range`);
  }
  return parsed;
}

function parseArguments(args) {
  const options = {};
  const recognized = new Set([
    "--scenario",
    "--requests",
    "--capacity",
    "--working-set-size",
    "--seed",
  ]);

  for (let index = 0; index < args.length; index += 1) {
    const name = args[index];
    if (name === "--help" || name === "-h") return { help: true };
    if (!recognized.has(name)) throw new Error(`Unknown option: ${name}`);
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for ${name}`);
    }
    options[name] = value;
    index += 1;
  }

  const scenario = options["--scenario"] ?? "hot-set";
  if (!WORKLOAD_SCENARIOS.includes(scenario)) {
    throw new Error(`scenario must be one of: ${WORKLOAD_SCENARIOS.join(", ")}`);
  }

  const capacity = parseInteger("capacity", options["--capacity"], 100);
  return {
    scenario,
    requests: parseInteger("requests", options["--requests"], 50_000),
    capacity,
    workingSetSize: parseInteger(
      "working-set-size",
      options["--working-set-size"],
      Math.min(capacity * 10, 1_000_000),
    ),
    seed: parseInteger("seed", options["--seed"], 42),
  };
}

try {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(`${USAGE}\n`);
  } else {
    const comparison = comparePolicies(options);
    process.stdout.write(`${JSON.stringify(comparison, null, 2)}\n`);
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error: ${message}\n\n${USAGE}\n`);
  process.exitCode = 1;
}
