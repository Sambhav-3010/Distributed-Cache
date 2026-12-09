import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { deleteCacheEntry, getCacheEntry, getDashboardData, putCacheEntry, type CacheEntry, type DashboardData, type NodeInfo } from './lib/cachegridApi'
import { MetricHistoryPanel, type MetricPoint } from './components/MetricHistoryPanel'
import { RateLimitPolicyPanel } from './components/RateLimitPolicyPanel'
import { TopologyPanel } from './components/TopologyPanel'
import { AIOperationsPanel } from './components/AIOperationsPanel'

const REFRESH_MS = 5_000
const MAX_HISTORY_POINTS = 72
const LAST_CACHE_KEY_STORAGE = 'cachegrid.lastCacheKey'

function readLastCacheKey() {
  try {
    return window.sessionStorage.getItem(LAST_CACHE_KEY_STORAGE) ?? ''
  } catch {
    return ''
  }
}

function rememberCacheKey(key: string) {
  try {
    window.sessionStorage.setItem(LAST_CACHE_KEY_STORAGE, key)
  } catch {
    // Keep cache operations usable if the browser blocks session storage.
  }
}

function explainCacheError(error: unknown) {
  if (!(error instanceof Error)) return 'Cache operation failed.'
  if (error.message.toLowerCase().startsWith('key not found:')) {
    return `${error.message}. It may have expired, been evicted, or the cache node may have restarted.`
  }
  return error.message
}

function formatNumber(value?: number) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value ?? 0)
}

function timeAgo(value?: string | null) {
  if (!value) return 'Never'
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return 'Unknown'
  const seconds = Math.max(0, Math.floor((Date.now() - parsed) / 1000))
  if (seconds < 10) return 'Just now'
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  return `${Math.floor(seconds / 3600)}h ago`
}

function ClockIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></svg> }
function ActivityIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4l2.2-6 4.1 12 2.2-6H21"/></svg> }
function DatabaseIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg> }
function LayersIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/></svg> }

function App() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [loadError, setLoadError] = useState('')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [history, setHistory] = useState<MetricPoint[]>([])
  const [eventFilter, setEventFilter] = useState('ALL')
  const [restoreKey] = useState(readLastCacheKey)
  const [key, setKey] = useState(restoreKey)
  const [value, setValue] = useState('')
  const [ttl, setTtl] = useState('')
  const [entry, setEntry] = useState<CacheEntry | null>(null)
  const [cacheMessage, setCacheMessage] = useState('')
  const [cacheError, setCacheError] = useState('')
  const [cacheBusy, setCacheBusy] = useState(false)

  const refresh = useCallback(async (manual = false) => {
    if (manual) setIsRefreshing(true)
    try {
      const nextData = await getDashboardData()
      setData(nextData)
      setHistory((current) => {
        const point = {
          at: nextData.metrics.generatedAt,
          hitRate: nextData.metrics.cluster.hitRate,
          gatewayP95Ms: nextData.metrics.gateway.latency.p95Ms,
        }
        if (current.at(-1)?.at === point.at) return current
        return [...current, point].slice(-MAX_HISTORY_POINTS)
      })
      setLastUpdated(new Date().toISOString())
      setLoadError('')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to reach the gateway')
    } finally {
      if (manual) setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    if (!restoreKey) return
    let cancelled = false
    setCacheBusy(true)
    getCacheEntry(restoreKey)
      .then((restoredEntry) => {
        if (cancelled) return
        setEntry(restoredEntry)
        setValue(restoredEntry.value)
        setCacheMessage('Restored the last cache key from this tab.')
      })
      .catch((error: unknown) => {
        if (!cancelled) setCacheError(explainCacheError(error))
      })
      .finally(() => {
        if (!cancelled) setCacheBusy(false)
      })
    return () => { cancelled = true }
  }, [restoreKey])

  const events = useMemo(() => (data?.events ?? []).filter((event) => eventFilter === 'ALL' || event.severity === eventFilter), [data?.events, eventFilter])
  const nodes = useMemo(() => {
    const metricNodes = new Map((data?.metrics.nodes ?? []).map((node) => [node.nodeId, node]))
    return (data?.status.nodes ?? []).map((node) => ({ ...node, ...metricNodes.get(node.nodeId), cache: node.cache ?? metricNodes.get(node.nodeId)?.cache }))
  }, [data?.metrics.nodes, data?.status.nodes])

  async function runCacheAction(action: 'GET' | 'PUT' | 'DELETE') {
    const cleanKey = key.trim()
    if (!cleanKey) { setCacheError('Enter a key to continue.'); setCacheMessage(''); return }
    rememberCacheKey(cleanKey)
    setCacheBusy(true); setCacheError(''); setCacheMessage(''); setEntry(null)
    try {
      if (action === 'GET') {
        const result = await getCacheEntry(cleanKey)
        setEntry(result); setValue(result.value); setCacheMessage('Entry found in the live cache.')
      } else if (action === 'PUT') {
        const payload: { value: string; ttlSeconds?: number } = { value }
        if (ttl.trim()) {
          const ttlSeconds = Number(ttl)
          if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) throw new Error('TTL must be a positive number of seconds.')
          payload.ttlSeconds = ttlSeconds
        }
        const result = await putCacheEntry(cleanKey, payload.value, payload.ttlSeconds)
        setEntry(result); setCacheMessage('Entry stored successfully.')
      } else {
        await deleteCacheEntry(cleanKey)
        setCacheMessage('Entry deleted successfully.')
      }
      void refresh()
    } catch (error) {
      setCacheError(explainCacheError(error))
    } finally { setCacheBusy(false) }
  }

  const cluster = data?.metrics.cluster
  const replication = data?.replication
  const available = data?.status.healthyNodes ?? 0
  const total = data?.status.totalNodes ?? 0
  const connectionDown = !data && Boolean(loadError)

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="CacheGrid home"><span className="brand-mark"><DatabaseIcon /></span><span>cachegrid<span className="brand-period">.</span></span></a>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <a className="nav-link active" href="#overview" aria-label="Overview"><ActivityIcon />Overview</a>
          <a className="nav-link" href="#cache-explorer" aria-label="Cache explorer"><DatabaseIcon />Cache explorer</a>
          <a className="nav-link" href="#topology" aria-label="Cluster topology"><LayersIcon />Topology</a>
          <a className="nav-link" href="#history" aria-label="Metric history"><ActivityIcon />History</a>
          <a className="nav-link" href="#rate-limits" aria-label="Rate-limit policy"><DatabaseIcon />Rate limits</a>
          <a className="nav-link" href="#ai-operations" aria-label="AI operations"><ActivityIcon />AI operations</a>
          <a className="nav-link" href="#events" aria-label="Event timeline"><ClockIcon />Event timeline</a>
        </nav>
        <div className="sidebar-bottom"><span className="sidebar-dot" />Local environment<span className="sidebar-version">v0.1</span></div>
      </aside>

      <main className="main-content">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Overview</strong></div><div className="topbar-right"><span className={`connection-pill ${connectionDown ? 'offline' : data ? 'online' : ''}`}><i />{connectionDown ? 'Gateway offline' : data ? 'Live connection' : 'Connecting'}</span><button className="icon-button refresh-button" onClick={() => void refresh(true)} disabled={isRefreshing} aria-label="Refresh dashboard" title="Refresh now"><span className={isRefreshing ? 'spin' : ''}>↻</span></button><div className="avatar">CG</div></div></header>

        <div className="page-wrap">
          <section className="page-heading" id="overview"><div><div className="eyebrow">OPERATIONS</div><h1>Cluster overview</h1><p className="page-subtitle">A live view of cache health, traffic, and recent activity.</p></div><div className="updated-label"><ClockIcon />{lastUpdated ? `Updated ${timeAgo(lastUpdated).toLowerCase()}` : 'Waiting for gateway'}</div></section>

          {loadError && <div className={`notice ${connectionDown ? 'notice-error' : 'notice-warn'}`} role="status"><span className="notice-icon">{connectionDown ? '!' : '↻'}</span><div><strong>{connectionDown ? 'Can’t reach the gateway' : 'Some data could not refresh'}</strong><p>{connectionDown ? `${loadError}. Start the cache node and gateway, then refresh.` : `${loadError}. Showing the last available snapshot where possible.`}</p></div>{connectionDown && <code>npm run start:gateway</code>}</div>}

          {!data && !loadError && <div className="loading-panel"><span className="loader" />Connecting to CacheGrid gateway…</div>}

          <section className="metrics-grid" aria-label="Cluster metrics">
            <MetricCard label="Healthy nodes" value={data ? `${available} / ${total}` : '—'} detail={data ? available === total ? 'All configured nodes are healthy' : `${total - available} node${total - available === 1 ? '' : 's'} need attention` : 'Waiting for cluster status'} icon={<LayersIcon />} accent={available === total && total > 0 ? 'green' : available === 0 && total > 0 ? 'red' : 'blue'} />
            <MetricCard label="Cache hit rate" value={cluster ? `${formatNumber(cluster.hitRate)}%` : '—'} detail={cluster ? `${formatNumber(cluster.hitsTotal)} hits · ${formatNumber(cluster.missesTotal)} misses` : 'No traffic data yet'} icon={<ActivityIcon />} accent="violet" />
            <MetricCard label="Cache entries" value={cluster ? formatNumber(cluster.entries) : '—'} detail={cluster ? `${formatNumber(cluster.evictionsTotal)} evictions · ${formatNumber(cluster.expirationsTotal)} expired` : 'Across healthy nodes'} icon={<DatabaseIcon />} accent="amber" />
            <MetricCard label="Gateway P95 latency" value={data ? `${formatNumber(data.metrics.gateway.latency.p95Ms)} ms` : '—'} detail={data ? `${formatNumber(data.metrics.gateway.requestsTotal)} routed requests observed` : 'No requests observed yet'} icon={<ClockIcon />} accent="blue" />
            <MetricCard label="Replication" value={replication?.mode === 'SYNCHRONOUS' ? `${replication.effectiveFactor} copies` : replication ? 'Single copy' : '—'} detail={replication ? replication.mode === 'SINGLE_COPY' ? replication.state === 'INSUFFICIENT_NODES' ? `Only ${replication.effectiveFactor} of ${replication.configuredFactor} copies configured` : 'No replica failover configured' : `${replication.state.toLowerCase()} · ${formatNumber(replication.partialWrites)} partial writes` : 'Waiting for replication status'} icon={<DatabaseIcon />} accent={replication?.mode === 'SYNCHRONOUS' && replication.state === 'HEALTHY' ? 'green' : 'amber'} />
          </section>

          {data && (total === 0 || available < total || (cluster?.staleNodes ?? 0) > 0) && <section className="health-callout" aria-live="polite"><span className="health-callout-symbol">!</span><div><strong>{total === 0 ? 'No cache nodes configured' : available === 0 ? 'Cache is unavailable' : available < total ? 'Cluster needs attention' : 'Node telemetry is incomplete'}</strong><p>{total === 0 ? 'Configure CACHE_NODES on the gateway to add cache nodes.' : available === 0 ? 'The gateway has no healthy node to serve cache requests.' : available < total ? `${total - available} of ${total} configured nodes are not healthy. Requests may fail or have less capacity.` : `${cluster?.staleNodes ?? 0} node metrics snapshots are unavailable.`}</p></div></section>}

          <div className="content-grid">
            <section className="panel nodes-panel" id="nodes"><PanelHeading eyebrow="INFRASTRUCTURE" title="Cache nodes" action={<span className="panel-count">{available} healthy</span>} /><div className="node-list">{nodes.length ? nodes.map((node) => <NodeCard key={node.nodeId} node={node} />) : <EmptyState title="No nodes to show" detail="Configured cache nodes will appear here." />}</div></section>
            <section className="panel traffic-panel"><PanelHeading eyebrow="TRAFFIC" title="Request activity" action={<span className="live-indicator"><i />LIVE</span>} />{cluster ? <><div className="traffic-total">{formatNumber(cluster.requestsTotal)}<span> requests handled by cache nodes</span></div><div className="traffic-meter" aria-label={`${cluster.hitRate}% cache hit rate`}><span style={{ width: `${Math.min(100, Math.max(0, cluster.hitRate))}%` }} /></div><div className="traffic-legend"><span><i className="legend-hit" />Hits <strong>{formatNumber(cluster.hitsTotal)}</strong></span><span><i className="legend-miss" />Misses <strong>{formatNumber(cluster.missesTotal)}</strong></span></div><div className="traffic-divider" /><div className="traffic-foot"><span>Gateway errors</span><strong className={data.metrics.gateway.errorsTotal ? 'text-red' : ''}>{formatNumber(data.metrics.gateway.errorsTotal)}</strong></div><div className="traffic-foot"><span>Rate limited</span><strong>{formatNumber(data.metrics.gateway.rateLimitRejectedTotal)}</strong></div><div className="traffic-foot"><span>Rate limit policy</span><strong>{data.metrics.rateLimits.policy.capacity} tokens · {formatNumber(data.metrics.rateLimits.policy.refillPerSecond)}/sec</strong></div></> : <EmptyState title="Waiting for telemetry" detail="Traffic details appear once the gateway connects." />}</section>
          </div>

          <TopologyPanel
            nodes={nodes}
            routesByNode={data?.metrics.gateway.routesByNode ?? {}}
            gatewayRequests={data?.metrics.gateway.requestsTotal ?? 0}
          />

          <MetricHistoryPanel points={history} />

          <RateLimitPolicyPanel
            policy={data?.metrics.rateLimits.policy ?? null}
            onUpdated={() => refresh(true)}
          />

          <AIOperationsPanel />

          <section className="panel explorer-panel" id="cache-explorer"><PanelHeading eyebrow="TOOLS" title="Cache explorer" action={<span className="panel-hint">Run operations against the live cluster</span>} /><div className="explorer-grid"><label className="field-label">KEY<input value={key} onChange={(event) => setKey(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void runCacheAction('GET') }} placeholder="e.g. session:customer-1042" /></label><label className="field-label">VALUE<input value={value} onChange={(event) => setValue(event.target.value)} placeholder="String value" /></label><label className="field-label ttl-field">TTL <span>(seconds, optional)</span><input value={ttl} onChange={(event) => setTtl(event.target.value)} inputMode="decimal" placeholder="Node default" /></label></div><div className="explorer-actions"><div className="action-buttons"><button className="button button-primary" onClick={() => void runCacheAction('PUT')} disabled={cacheBusy}>{cacheBusy ? 'Working…' : 'Store value'}</button><button className="button button-secondary" onClick={() => void runCacheAction('GET')} disabled={cacheBusy}>Retrieve</button><button className="button button-danger" onClick={() => void runCacheAction('DELETE')} disabled={cacheBusy}>Delete</button></div><div className="operation-note">Values are strings. Blank TTL uses the node default. The last key is remembered in this tab; cache data resets if its node restarts.</div></div>{(cacheError || cacheMessage) && <div className={`operation-result ${cacheError ? 'is-error' : 'is-success'}`} role="status">{cacheError || cacheMessage}</div>}{entry && <div className="entry-details"><div><span>KEY</span><code>{entry.key}</code></div><div><span>NODE</span><code>{entry.nodeId ?? '—'}</code></div><div><span>EXPIRES</span><code>{entry.expiresAt ? new Date(entry.expiresAt).toLocaleString() : 'Never'}</code></div><pre>{entry.value}</pre></div>}</section>

          <section className="panel events-panel" id="events"><PanelHeading eyebrow="OBSERVABILITY" title="Recent events" action={<select className="event-filter" aria-label="Filter events by severity" value={eventFilter} onChange={(event) => setEventFilter(event.target.value)}><option value="ALL">All severities</option><option value="ERROR">Errors</option><option value="WARN">Warnings</option><option value="INFO">Info</option></select>} /><div className="event-table-wrap"><table><thead><tr><th>EVENT</th><th>SEVERITY</th><th>NODE</th><th>TIME</th></tr></thead><tbody>{events.length ? events.slice(0, 12).map((event) => <tr key={event.eventId}><td><div className="event-title">{event.eventType.replaceAll('_', ' ').toLowerCase()}</div><div className="event-message">{event.message}</div></td><td><span className={`severity severity-${event.severity.toLowerCase()}`}><i />{event.severity}</span></td><td className="mono-cell">{event.nodeId ?? 'Cluster'}</td><td className="time-cell" title={new Date(event.occurredAt).toLocaleString()}>{timeAgo(event.occurredAt)}</td></tr>) : <tr><td colSpan={4}><EmptyState title="No matching events" detail={data ? 'New node and cache events will show up here.' : 'Connect the gateway to load the event timeline.'} /></td></tr>}</tbody></table></div></section>

          <footer className="page-footer"><span><span className="footer-mark">C</span>CacheGrid Operations</span><span>Telemetry refreshes every {REFRESH_MS / 1000} seconds · Snapshot metrics reset when services restart</span></footer>
        </div>
      </main>
    </div>
  )
}

function MetricCard({ label, value, detail, icon, accent }: { label: string; value: string; detail: string; icon: ReactNode; accent: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${accent}`}>{icon}</span></div><div className="metric-value">{value}</div><div className="metric-detail">{detail}</div></article>
}

function PanelHeading({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return <div className="panel-heading"><div><div className="eyebrow">{eyebrow}</div><h2>{title}</h2></div>{action}</div>
}

function NodeCard({ node }: { node: NodeInfo }) {
  const status = node.status.toLowerCase()
  return <article className="node-card"><div className="node-top"><span className={`node-symbol ${status === 'up' ? 'node-good' : 'node-bad'}`}><DatabaseIcon /></span><div className="node-identity"><strong>{node.nodeId}</strong><span>{node.baseUrl ?? 'Cache node'}</span></div><span className={`status-badge status-${status}`}><i />{node.status}</span></div><div className="node-stats"><div><span>ENTRIES</span><strong>{formatNumber(node.metrics?.entries)}</strong></div><div><span>HIT RATE</span><strong>{formatNumber(lookupHitRate(node.metrics))}%</strong></div><div><span>POLICY</span><strong>{node.cache?.evictionPolicy ?? '—'}</strong></div><div><span>LAST HEARTBEAT</span><strong>{timeAgo(node.lastHeartbeatAt)}</strong></div></div>{node.status !== 'UP' && <div className="node-warning">{node.lastError ?? 'Node is not responding to health checks.'}</div>}</article>
}

function lookupHitRate(metrics?: NodeInfo['metrics']) {
  const hits = metrics?.hitsTotal ?? 0
  const misses = metrics?.missesTotal ?? 0
  return hits + misses ? Math.round((hits / (hits + misses)) * 1000) / 10 : 0
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><span className="empty-symbol">↗</span><strong>{title}</strong><p>{detail}</p></div>
}

export default App
