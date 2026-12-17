# Cache policy workload simulator

This Java CLI compares the LRU and LFU policies against the same seeded request
trace. It is intended to answer a practical question before
choosing a policy: how does each one behave for a representative workload and
capacity?

Build it from `backend/java/` and run the executable jar:

```bash
mvn -pl workload-simulator -am package
java -jar workload-simulator/target/cachegrid-workload-simulator-0.1.0-SNAPSHOT.jar --scenario hot-set --requests 50000 --capacity 100 --seed 42
```

Scenarios:

- `hot-set`: 80% of reads target 20% of the reusable keys; the rest target the
  remaining keys.
- `uniform`: reads are spread evenly across the reusable key set.
- `high-cardinality`: 60% of reads use a key seen only once; the rest read from
  the reusable key set.

The output is JSON with hit/miss counts, hit rate, evictions, final entry count,
local elapsed time, throughput and sampled per-operation P50/P95 latency. Use
the same seed and parameters when comparing runs. The simulator replays the
trace from the same seed for both policies.

The model represents a single cache-aside workload: a miss immediately fills
the cache with that key's value. TTL is disabled and requests are sequential.
The runtime and latency figures describe this local Java simulation;
they are not estimates of network or production service latency. Results show
behavior under the selected synthetic trace and do not establish one policy as
universally better.
