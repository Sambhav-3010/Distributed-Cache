package com.cachegrid.gateway;

import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Service;

@Service
public class GatewayReplicationMetrics {
    private final AtomicLong writesSucceeded = new AtomicLong();
    private final AtomicLong writesFailed = new AtomicLong();
    private final AtomicLong partialWrites = new AtomicLong();
    private final AtomicLong replicaReads = new AtomicLong();

    public void recordWrite(boolean partial) {
        writesFailed.incrementAndGet();
        if (partial) partialWrites.incrementAndGet();
    }

    public void recordWriteSuccess() { writesSucceeded.incrementAndGet(); }
    public void recordReplicaRead() { replicaReads.incrementAndGet(); }

    public Map<String, Long> snapshot() {
        return Map.of("writesSucceeded", writesSucceeded.get(),
                "writesFailed", writesFailed.get(),
                "partialWrites", partialWrites.get(),
                "readsServedFromReplica", replicaReads.get());
    }
}
