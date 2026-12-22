package com.cachegrid.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

class EventStoreTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void recentEventsSurviveRestartWithinConfiguredBound() {
        Path path = temporaryDirectory.resolve("events.json");
        JsonMapper jsonMapper = JsonMapper.builder().build();
        EventStore first = new EventStore(2, path.toString(), jsonMapper);
        first.add("ONE", "INFO", "test", null, null, "first", Map.of());
        first.add("TWO", "WARN", "test", null, null, "second", Map.of());
        first.add("THREE", "INFO", "test", null, null, "third", Map.of());

        EventStore restarted = new EventStore(2, path.toString(), jsonMapper);

        assertThat(restarted.list(10, null, null, null))
                .extracting(EventRecord::eventType)
                .containsExactly("THREE", "TWO");
        assertThat(restarted.list(10, null, "ONE", null)).isEmpty();
    }

    @Test
    void persistedEventAttributesRemainSanitized() {
        Path path = temporaryDirectory.resolve("sanitized-events.json");
        JsonMapper jsonMapper = JsonMapper.builder().build();
        EventStore first = new EventStore(2, path.toString(), jsonMapper);
        first.add("POLICY_CHANGE", "INFO", "gateway", null, null, "updated", Map.of("apiKey", "secret"));

        EventStore restarted = new EventStore(2, path.toString(), jsonMapper);

        assertThat(restarted.list(1, null, null, null).getFirst().attributes())
                .containsEntry("apiKey", "[REDACTED]");
    }
}
