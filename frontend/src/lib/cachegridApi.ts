const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '')

export type CacheInfo = { capacity?: number; defaultTtlSeconds?: number; evictionPolicy?: string }
export type NodeInfo = {
  nodeId: string
  baseUrl?: string
  status: 'UP' | 'DOWN' | 'UNKNOWN' | string
  lastHeartbeatAt?: string | null
  consecutiveFailures?: number
  lastError?: string | null
  cache?: CacheInfo | null
  metrics?: { entries?: number; requestsTotal?: number; hitsTotal?: number; missesTotal?: number; evictionsTotal?: number; expirationsTotal?: number } | null
}
export type ClusterStatus = { generatedAt: string; clusterId: string; totalNodes: number; healthyNodes: number; nodes: NodeInfo[] }
export type ClusterMetrics = {
  generatedAt: string
  cluster: { entries: number; requestsTotal: number; hitsTotal: number; missesTotal: number; errorsTotal: number; evictionsTotal: number; expirationsTotal: number; hitRate: number; latency: { avgMs: number; p95Ms: number }; staleNodes: number }
  gateway: { requestsTotal: number; errorsTotal: number; rateLimitRejectedTotal: number; latency: { avgMs: number; p95Ms: number } }
  rateLimits: { policy: { capacity: number; refillPerSecond: number }; allowed: number; rejected: number }
  nodes: NodeInfo[]
}
export type CacheEvent = { eventId: string; eventType: string; occurredAt: string; severity: string; nodeId?: string | null; message: string; attributes?: Record<string, unknown> }
export type CacheEntry = { key: string; value: string; nodeId?: string; createdAt?: string; lastAccessedAt?: string; expiresAt?: string | null; frequency?: number }
export type ReplicationStatus = {
  generatedAt: string
  mode: 'SYNCHRONOUS' | 'SINGLE_COPY'
  configuredFactor: number
  effectiveFactor: number
  totalNodes: number
  healthyNodes: number
  state: 'HEALTHY' | 'DEGRADED' | 'INSUFFICIENT_NODES'
  writesSucceeded: number
  writesFailed: number
  partialWrites: number
  readsServedFromReplica: number
}
export type DashboardData = { status: ClusterStatus; metrics: ClusterMetrics; replication: ReplicationStatus; events: CacheEvent[] }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { accept: 'application/json', ...(init?.body ? { 'content-type': 'application/json' } : {}), ...init?.headers },
  })
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`
    try {
      const body = await response.json()
      message = body?.message ?? body?.error?.message ?? message
    } catch { /* Keep the HTTP status as the useful fallback. */ }
    throw new Error(message)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function getDashboardData(): Promise<DashboardData> {
  const [status, metrics, replication, eventResponse] = await Promise.all([
    request<ClusterStatus>('/cluster/status'),
    request<ClusterMetrics>('/cluster/metrics'),
    request<ReplicationStatus>('/cluster/replication'),
    request<{ events: CacheEvent[] }>('/cluster/events?limit=30'),
  ])
  return { status, metrics, replication, events: eventResponse.events ?? [] }
}

export function getCacheEntry(key: string) {
  return request<CacheEntry>(`/cache/${encodeURIComponent(key)}`)
}

export function putCacheEntry(key: string, value: string, ttlSeconds?: number) {
  return request<CacheEntry>(`/cache/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ value, ...(ttlSeconds === undefined ? {} : { ttlSeconds }) }),
  })
}

export function deleteCacheEntry(key: string) {
  return request<void>(`/cache/${encodeURIComponent(key)}`, { method: 'DELETE' })
}
