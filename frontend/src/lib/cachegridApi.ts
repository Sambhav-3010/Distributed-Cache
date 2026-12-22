const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '')
const AI_API_BASE = (import.meta.env.VITE_AI_API_BASE_URL ?? '/ai/api/v1/ai').replace(/\/$/, '')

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
  gateway: {
    requestsTotal: number
    errorsTotal: number
    rateLimitRejectedTotal: number
    latency: { avgMs: number; p95Ms: number }
    routesByNode: Record<string, { nodeId: string; total: number; success: number; failure: number; latency: { avgMs: number; p95Ms: number } }>
  }
  rateLimits: { policy: RateLimitPolicy; allowed: number; rejected: number }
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
export type RateLimitPolicy = { id: string; capacity: number; refillPerSecond: number; storage: 'redis' | 'process-local' }
export type EvidenceFinding = { statement: string; evidenceIds: string[] }
export type AIAskResponse = {
  analysisMode: string
  investigationId: string
  answer: string
  findings: EvidenceFinding[]
  evidence: { evidenceId: string; kind: string; observedAt: string }[]
  limitations: string[]
}
export type AIInvestigationResponse = {
  status: string
  investigationId: string
  generatedAt: string
  summary: string
  findings: EvidenceFinding[]
  evidence: { evidenceId: string; kind: string; observedAt: string }[]
  limitations: string[]
}
export type Recommendation = {
  recommendationId: string
  actionType: string
  origin: 'AI' | 'OPERATOR'
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'APPLIED'
  currentValue: { capacity: number; refillPerSecond: number }
  proposedValue: { capacity: number; refillPerSecond: number }
  appliedValue?: { capacity: number; refillPerSecond: number }
  rationale: string
  expectedBenefit: string
  confidence: number | null
  risks: string[]
  evidence: string[]
  createdAt: string
  approvedAt: string | null
  rejectedAt: string | null
  appliedAt: string | null
  reviewedBy: string | null
}

async function request<T>(path: string, init?: RequestInit, baseUrl = API_BASE): Promise<T> {
  const operatorAction = baseUrl === API_BASE && (
    path === '/rate-limits/policies/default'
    || /^\/recommendations\/[^/]+\/(approve|reject|apply)$/.test(path)
  )
  const operatorCredential = operatorAction ? sessionStorage.getItem('cachegrid.operatorCredential') : null
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      accept: 'application/json',
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(operatorCredential ? { authorization: `Bearer ${operatorCredential}` } : {}),
      ...init?.headers,
    },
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

export function updateRateLimitPolicy(policy: Pick<RateLimitPolicy, 'capacity' | 'refillPerSecond'>) {
  return request<{ policy: RateLimitPolicy; requestId: string }>('/rate-limits/policies/default', {
    method: 'PUT',
    body: JSON.stringify(policy),
  })
}

export function askAI(question: string, timeRangeMinutes: number) {
  return request<AIAskResponse>('/ask', {
    method: 'POST',
    body: JSON.stringify({ question, timeRangeMinutes }),
  }, AI_API_BASE)
}

export function investigateAI(timeRangeMinutes: number) {
  return request<AIInvestigationResponse>('/investigations', {
    method: 'POST',
    body: JSON.stringify({ timeRangeMinutes }),
  }, AI_API_BASE)
}

export function createAIRecommendation(timeRangeMinutes: number) {
  return request<Recommendation>('/recommendations', {
    method: 'POST',
    body: JSON.stringify({ timeRangeMinutes }),
  }, AI_API_BASE)
}

export async function getRecommendations() {
  const result = await request<{ recommendations: Recommendation[] }>('/recommendations?limit=100')
  return result.recommendations
}

export function reviewRecommendation(id: string, action: 'approve' | 'reject', reviewer: string) {
  return request<Recommendation>(`/recommendations/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    body: JSON.stringify({ reviewer }),
  })
}

export function applyRecommendation(id: string) {
  return request<Recommendation>(`/recommendations/${encodeURIComponent(id)}/apply`, { method: 'POST' })
}
