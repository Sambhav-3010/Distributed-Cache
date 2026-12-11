import type { NodeInfo } from '../lib/cachegridApi'

type RouteInfo = { nodeId: string; total: number; success: number; failure: number; latency: { avgMs: number; p95Ms: number } }

export function TopologyPanel({ nodes, routesByNode, gatewayRequests }: { nodes: NodeInfo[]; routesByNode: Record<string, RouteInfo>; gatewayRequests: number }) {
  const routedTotal = Object.values(routesByNode).reduce((sum, route) => sum + route.total, 0)
  return (
    <section className="mb-4 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 sm:p-5" id="topology">
      <div className="mb-4 flex items-center justify-between gap-3"><div><div className="text-[10px] font-bold tracking-[1.35px] text-slate-400">REQUEST ROUTING</div><h2 className="mt-1 text-lg font-semibold">Cluster topology</h2></div><span className="rounded-full bg-emerald-950 px-3 py-1.5 text-xs font-semibold text-emerald-200">{nodes.filter((node) => node.status === 'UP').length} of {nodes.length} nodes healthy</span></div>
      <div className="grid items-center gap-3 lg:grid-cols-[minmax(190px,.65fr)_78px_minmax(0,1.5fr)]">
        <article className="flex min-h-24 items-center gap-3 rounded-lg border border-emerald-900 bg-emerald-950/40 p-4"><span className="grid size-10 shrink-0 place-items-center rounded-lg border border-emerald-800 bg-emerald-950 text-base font-bold text-emerald-300">G</span><div className="grid gap-1"><span className="text-[10px] font-bold tracking-widest text-emerald-200/70">GATEWAY</span><strong className="text-sm">CacheGrid API</strong><small className="text-xs text-slate-400">{gatewayRequests.toLocaleString()} requests observed</small></div></article>
        <div className="grid justify-items-center gap-2 text-[10px] text-slate-500" aria-hidden="true"><span>routes to</span><i className="h-px w-full bg-slate-600" /></div>
        <div className="grid gap-2" role="group" aria-label="Configured cache nodes and observed route distribution">
          {nodes.length ? nodes.map((node) => {
            const route = routesByNode[node.nodeId]
            const routeShare = routedTotal > 0 && route ? (route.total / routedTotal) * 100 : 0
            const up = node.status === 'UP'
            return <article className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-3" key={node.nodeId}>
              <div className="flex items-center gap-2 text-sm"><span className={`size-2 shrink-0 rounded-full ${up ? 'bg-emerald-400 shadow-[0_0_0_3px_#1b3828]' : 'bg-red-400 shadow-[0_0_0_3px_#3a2328]'}`} aria-hidden="true" /><strong>{node.nodeId}</strong><span className={`ml-auto rounded-full px-2 py-1 text-[10px] font-semibold ${up ? 'bg-emerald-950 text-emerald-200' : 'bg-red-950 text-red-200'}`}>{node.status}</span></div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-700" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(routeShare.toFixed(1))} aria-label={`${node.nodeId} share of observed routed operations`}><span className="block h-full rounded-full bg-emerald-400 transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, routeShare))}%` }} /></div>
              <div className="mt-2 flex justify-between gap-2 text-[10px] text-slate-400"><span>{route ? `${route.total.toLocaleString()} routed · ${routeShare.toFixed(1)}%` : 'No routed traffic observed'}</span><span>{route ? `${route.failure} failed` : up ? 'Ready' : 'Unavailable'}</span></div>
            </article>
          }) : <div className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">No cache nodes are configured.</div>}
        </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-500">Route totals are process counters since the gateway started. Lines show configured routing paths; they do not represent live network connections.</p>
    </section>
  )
}
