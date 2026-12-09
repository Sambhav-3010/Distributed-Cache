import type { NodeInfo } from '../lib/cachegridApi'

type RouteInfo = { nodeId: string; total: number; success: number; failure: number; latency: { avgMs: number; p95Ms: number } }

export function TopologyPanel({ nodes, routesByNode, gatewayRequests }: {
  nodes: NodeInfo[]
  routesByNode: Record<string, RouteInfo>
  gatewayRequests: number
}) {
  const routedTotal = Object.values(routesByNode).reduce((sum, route) => sum + route.total, 0)
  return (
    <section className="panel topology-panel" id="topology">
      <div className="panel-heading">
        <div><div className="eyebrow">REQUEST ROUTING</div><h2>Cluster topology</h2></div>
        <span className="panel-count">{nodes.filter((node) => node.status === 'UP').length} of {nodes.length} nodes healthy</span>
      </div>
      <div className="topology-flow">
        <article className="topology-gateway">
          <span className="topology-icon">G</span>
          <div><span className="topology-label">GATEWAY</span><strong>CacheGrid API</strong><small>{gatewayRequests.toLocaleString()} requests observed</small></div>
        </article>
        <div className="topology-connector" aria-hidden="true"><span>routes to</span><i /></div>
        <div className="topology-node-list" role="group" aria-label="Configured cache nodes and observed route distribution">
          {nodes.length ? nodes.map((node) => {
            const route = routesByNode[node.nodeId]
            const routeShare = routedTotal > 0 && route ? (route.total / routedTotal) * 100 : 0
            return (
              <article className="topology-node" key={node.nodeId}>
                <div className="topology-node-heading">
                  <span className={`topology-node-dot ${node.status === 'UP' ? 'is-up' : 'is-down'}`} aria-hidden="true" />
                  <strong>{node.nodeId}</strong>
                  <span className={`status-badge status-${node.status.toLowerCase()}`}><i />{node.status}</span>
                </div>
                <div className="topology-route-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(routeShare.toFixed(1))} aria-label={`${node.nodeId} share of observed routed operations`}>
                  <span style={{ width: `${Math.max(0, Math.min(100, routeShare))}%` }} />
                </div>
                <div className="topology-node-foot">
                  <span>{route ? `${route.total.toLocaleString()} routed · ${routeShare.toFixed(1)}%` : 'No routed traffic observed'}</span>
                  <span>{route ? `${route.failure} failed` : node.status === 'UP' ? 'Ready' : 'Unavailable'}</span>
                </div>
              </article>
            )
          }) : <div className="topology-empty">No cache nodes are configured.</div>}
        </div>
      </div>
      <p className="topology-note">Route totals are process counters since the gateway started. Lines show configured routing paths; they do not represent live network connections.</p>
    </section>
  )
}
