import { createHash } from "node:crypto";
import { ServiceUnavailableError } from "@cachegrid/common/errors";

export class RouterService {
  #registry;
  #nextIndex = 0;
  #replicationFactor;

  constructor({ registry, replicationFactor = 1 }) {
    this.#registry = registry;
    this.#replicationFactor = Math.max(1, Number(replicationFactor) || 1);
  }

  get replicationFactor() {
    return this.#replicationFactor;
  }

  getReplicaNodes(key) {
    const nodes = this.#registry.getNodes();
    const ranked = nodes
      .map((node) => ({
        node,
        score: createHash("sha256")
          .update(`${String(key)}\0${node.nodeId}`)
          .digest("hex"),
      }))
      .sort((left, right) => right.score.localeCompare(left.score));

    return ranked
      .slice(0, Math.min(this.#replicationFactor, ranked.length))
      .map(({ node }) => node);
  }

  selectNode({ key, excludeNodeId = null } = {}) {
    const healthy = this.#registry
      .getHealthyNodes()
      .filter((node) => node.nodeId !== excludeNodeId);

    if (healthy.length === 0) {
      throw new ServiceUnavailableError();
    }

    if (key !== undefined && key !== null) {
      const normalizedKey = String(key);
      return healthy
        .map((node) => ({
          node,
          score: createHash("sha256")
            .update(`${normalizedKey}\0${node.nodeId}`)
            .digest("hex"),
        }))
        .reduce((selected, candidate) =>
          candidate.score > selected.score ? candidate : selected,
        ).node;
    }

    const selected = healthy[this.#nextIndex % healthy.length];
    this.#nextIndex = (this.#nextIndex + 1) % healthy.length;
    return selected;
  }
}
