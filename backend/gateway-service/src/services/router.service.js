import { createHash } from "node:crypto";
import { ServiceUnavailableError } from "@cachegrid/common/errors";

export class RouterService {
  #registry;
  #nextIndex = 0;

  constructor({ registry }) {
    this.#registry = registry;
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
