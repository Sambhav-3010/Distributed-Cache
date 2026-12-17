package com.cachegrid.simulator;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.SplittableRandom;
import tools.jackson.databind.json.JsonMapper;

public final class WorkloadSimulator {
    private static final List<String> SCENARIOS = List.of("hot-set", "uniform", "high-cardinality");
    private WorkloadSimulator() { }

    public static void main(String[] args) throws Exception {
        Options options = parse(args);
        if (options.help()) {
            System.out.println("Usage: java -jar cachegrid-workload-simulator.jar [--scenario hot-set|uniform|high-cardinality] [--requests N] [--capacity N] [--working-set-size N] [--seed N]");
            return;
        }
        Map<String, Object> output = Map.of(
                "scenario", options.scenario(), "seed", options.seed(),
                "requests", options.requests(), "capacity", options.capacity(),
                "workingSetSize", options.workingSetSize(),
                "model", "GET trace; cache-aside fill after misses; TTL disabled; no concurrency",
                "results", List.of(simulate(options, "LRU"), simulate(options, "LFU")));
        System.out.println(JsonMapper.builder().build().writeValueAsString(output));
    }

    private static Result simulate(Options options, String policy) {
        SplittableRandom random = new SplittableRandom(options.seed());
        Map<String, Entry> cache = new LinkedHashMap<>();
        double[] latencies = new double[options.requests()];
        long hits = 0;
        long misses = 0;
        long evictions = 0;
        long clock = 0;
        long started = System.nanoTime();
        int hotSize = Math.max(1, (int) Math.floor(options.workingSetSize() * 0.2));
        int coldSize = options.workingSetSize() - hotSize;

        for (int index = 0; index < options.requests(); index++) {
            String key = nextKey(options, random, hotSize, coldSize, index);
            long requestStarted = System.nanoTime();
            Entry entry = cache.get(key);
            if (entry != null) {
                hits++;
                cache.put(key, new Entry(entry.frequency() + 1, ++clock));
            } else {
                misses++;
                if (cache.size() >= options.capacity()) {
                    String victim = "LRU".equals(policy)
                            ? cache.entrySet().stream().min(Comparator.comparingLong(
                                    (Map.Entry<String, Entry> item) -> item.getValue().lastAccess()))
                                    .orElseThrow().getKey()
                            : cache.entrySet().stream().min(Comparator
                                    .comparingLong((Map.Entry<String, Entry> item) -> item.getValue().frequency())
                                    .thenComparingLong(item -> item.getValue().lastAccess()))
                                    .orElseThrow().getKey();
                    cache.remove(victim);
                    evictions++;
                }
                cache.put(key, new Entry(1, ++clock));
            }
            latencies[index] = (System.nanoTime() - requestStarted) / 1_000_000.0;
        }
        long elapsedNanos = System.nanoTime() - started;
        java.util.Arrays.sort(latencies);
        double elapsedMs = elapsedNanos / 1_000_000.0;
        return new Result(policy, options.requests(), hits, misses,
                round(options.requests() == 0 ? 0 : hits * 100.0 / options.requests()), evictions,
                cache.size(), round(elapsedMs), round(elapsedMs == 0 ? 0 : options.requests() * 1000.0 / elapsedMs),
                Map.of("p50", round(percentile(latencies, 50), 4), "p95", round(percentile(latencies, 95), 4)));
    }

    private static String nextKey(Options options, SplittableRandom random,
            int hotSize, int coldSize, int index) {
        if ("hot-set".equals(options.scenario())) {
            if (random.nextDouble() < 0.8) return "key-" + random.nextInt(hotSize);
            return "key-" + (hotSize + random.nextInt(coldSize));
        }
        if ("high-cardinality".equals(options.scenario()) && random.nextDouble() < 0.6) {
            return "unique-" + index;
        }
        return "key-" + random.nextInt(options.workingSetSize());
    }

    private static Options parse(String[] args) {
        Map<String, String> values = new LinkedHashMap<>();
        boolean help = false;
        for (int index = 0; index < args.length; index++) {
            String name = args[index];
            if ("--help".equals(name) || "-h".equals(name)) { help = true; continue; }
            if (!List.of("--scenario", "--requests", "--capacity", "--working-set-size", "--seed").contains(name)
                    || index + 1 >= args.length || args[index + 1].startsWith("--")) {
                throw new IllegalArgumentException("Unknown option or missing value: " + name);
            }
            values.put(name, args[++index]);
        }
        if (help) return new Options("hot-set", 50_000, 100, 1_000, 42, true);
        String scenario = values.getOrDefault("--scenario", "hot-set");
        if (!SCENARIOS.contains(scenario)) throw new IllegalArgumentException("scenario must be one of " + SCENARIOS);
        int capacity = integer(values, "--capacity", 100, 1, 1_000_000);
        int requests = integer(values, "--requests", 50_000, 1, 1_000_000);
        int workingSet = integer(values, "--working-set-size", Math.min(capacity * 10, 1_000_000),
                "hot-set".equals(scenario) ? 2 : 1, 1_000_000);
        long seed = longInteger(values, "--seed", 42, 0, 4_294_967_295L);
        return new Options(scenario, requests, capacity, workingSet, seed, false);
    }

    private static int integer(Map<String, String> values, String key, int fallback, int min, int max) {
        long result = longInteger(values, key, fallback, min, max);
        return (int) result;
    }

    private static long longInteger(Map<String, String> values, String key, long fallback, long min, long max) {
        String raw = values.get(key);
        long result;
        try { result = raw == null ? fallback : Long.parseLong(raw); }
        catch (NumberFormatException error) { throw new IllegalArgumentException(key + " must be an integer"); }
        if (result < min || result > max) throw new IllegalArgumentException(key + " must be between " + min + " and " + max);
        return result;
    }

    private static double percentile(double[] sorted, int percent) {
        if (sorted.length == 0) return 0;
        int index = (int) Math.ceil(percent / 100.0 * sorted.length) - 1;
        return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
    }

    private static double round(double value) { return round(value, 2); }
    private static double round(double value, int digits) {
        double factor = Math.pow(10, digits);
        return Math.round(value * factor) / factor;
    }

    private record Entry(long frequency, long lastAccess) { }
    private record Options(String scenario, int requests, int capacity, int workingSetSize, long seed, boolean help) { }
    private record Result(String policy, int requests, long hits, long misses, double hitRatePercent,
            long evictions, int entries, double elapsedMs, double requestsPerSecond,
            Map<String, Double> latencyMs) { }
}
