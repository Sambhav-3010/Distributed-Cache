package com.cachegrid.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import com.cachegrid.common.EventStore;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

class ReplicaRepairQueueTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void pendingOperationSurvivesRestartAndClearsAfterEveryOwnerIsRepaired() {
        GatewayProperties properties = new GatewayProperties();
        properties.setReplicaRepairPersistencePath(temporaryDirectory.resolve("repairs.json").toString());
        ReplicaRepairQueue first = new ReplicaRepairQueue(properties, JsonMapper.builder().build(), new EventStore(50));
        first.enqueue("customer:42", "PUT", "value", 30.0, Set.of("node-2", "node-3"));

        ReplicaRepairQueue restarted = new ReplicaRepairQueue(properties, JsonMapper.builder().build(), new EventStore(50));
        ReplicaRepairQueue.PendingRepair repair = restarted.pending().getFirst();
        restarted.repaired(repair.key(), repair.operationId(), "node-2");
        assertThat(restarted.pending().getFirst().nodeIds()).containsExactly("node-3");

        restarted.repaired(repair.key(), repair.operationId(), "node-3");

        assertThat(restarted.pending()).isEmpty();
    }
}
