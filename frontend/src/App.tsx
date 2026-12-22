import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { deleteCacheEntry, getCacheEntry, getDashboardData, putCacheEntry, type CacheEntry, type DashboardData, type NodeInfo } from './lib/cachegridApi'
import { MetricHistoryPanel, type MetricPoint } from './components/MetricHistoryPanel'
import { RateLimitPolicyPanel } from './components/RateLimitPolicyPanel'
import { TopologyPanel } from './components/TopologyPanel'
import { AIOperationsPanel } from './components/AIOperationsPanel'
import { RecommendationsPanel } from './components/RecommendationsPanel'
import { OperatorAccessPanel } from './components/OperatorAccessPanel'

const REFRESH_MS = 5_000
const MAX_HISTORY_POINTS = 72
const LAST_CACHE_KEY_STORAGE = 'cachegrid.lastCacheKey'
const tw = {
  app: 'min-h-screen bg-[#0b1017] text-[15px] text-slate-100 antialiased',
  sidebar: 'fixed inset-y-0 left-0 z-20 flex w-[68px] flex-col border-r border-slate-700 bg-[#101720] px-2 py-[18px] md:w-[68px] lg:w-[205px] lg:px-[15px] lg:py-[26px] xl:w-[232px]',
  brand: 'flex h-[42px] items-center justify-center gap-3 px-0 text-xl font-extrabold tracking-tight lg:justify-start lg:px-2 [&>span:last-child]:hidden lg:[&>span:last-child]:inline',
  brandMark: 'grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-emerald-950 text-emerald-300 [&_svg]:size-[21px] [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.8]',
  brandPeriod: 'text-emerald-400',
  sideLabel: 'mb-3 mt-[46px] hidden px-2.5 text-[10px] font-bold tracking-[1.35px] text-slate-400 lg:block',
  nav: 'mt-[38px] grid max-h-[calc(100vh-185px)] content-start gap-[5px] overflow-y-auto lg:mt-0',
  navLink: 'flex h-11 items-center justify-center gap-3 rounded-lg px-0 text-[0px] font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white lg:justify-start lg:px-3 lg:text-sm [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.7] [&_svg]:[stroke-linecap:round] [&_svg]:[stroke-linejoin:round]',
  navActive: 'bg-[#1a3025] text-emerald-200 lg:bg-[#1a3025]',
  navIcon: 'size-5 shrink-0 fill-none stroke-current stroke-[1.7] [stroke-linecap:round] [stroke-linejoin:round]',
  sideText: 'hidden lg:inline',
  sideBottom: 'mt-auto flex items-center justify-center gap-2 border-t border-slate-800 px-0 py-3 text-[0px] text-slate-300 lg:justify-start lg:px-2 lg:text-xs',
  dot: 'inline-block size-2 rounded-full bg-emerald-400 shadow-[0_0_0_3px_#1b3828]',
  sideVersion: 'ml-auto hidden font-mono text-[11px] text-slate-500 lg:inline',
  main: 'ml-[68px] min-h-screen md:ml-[68px] lg:ml-[205px] xl:ml-[232px]',
  topbar: 'flex h-14 items-center justify-between border-b border-slate-700 bg-[#111923] px-[13px] sm:h-[62px] sm:px-[18px] xl:px-[35px]',
  breadcrumb: 'text-xs text-slate-400 sm:text-[13px] [&_span]:mx-2 [&_span]:text-slate-500 [&_strong]:font-semibold [&_strong]:text-slate-100',
  topRight: 'flex items-center gap-2.5 sm:gap-[17px]',
  connection: 'flex items-center gap-2 text-[0px] text-slate-400 sm:gap-2 sm:text-xs',
  online: 'text-emerald-200 [&_i]:bg-emerald-400 [&_i]:shadow-[0_0_0_3px_#1b3828]',
  offline: 'text-red-200 [&_i]:bg-red-400 [&_i]:shadow-[0_0_0_3px_#3a2328]',
  connectionDot: 'inline-block size-2 shrink-0 rounded-full bg-amber-300 shadow-[0_0_0_3px_#392f1e]',
  iconButton: 'grid size-9 place-items-center rounded-lg border border-slate-700 bg-slate-900 text-xl text-slate-300 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-60',
  spin: 'inline-block animate-spin',
  avatar: 'grid size-8 place-items-center rounded-full bg-emerald-950 text-[11px] font-bold text-emerald-200',
  page: 'mx-auto max-w-[1420px] px-3 py-[22px] sm:px-[18px] sm:py-[25px] xl:px-9 xl:py-[35px]',
  pageHeading: 'mb-6 flex items-start justify-between gap-3 sm:items-end sm:gap-4',
  eyebrow: 'text-[10px] font-bold leading-5 tracking-[1.35px] text-slate-400',
  h1: 'my-1 text-[25px] font-bold tracking-tight sm:text-[29px]',
  subtitle: 'm-0 max-w-[230px] text-xs leading-5 text-slate-400 sm:max-w-none sm:text-sm',
  updated: 'flex items-center gap-2 pb-1 text-[0px] text-slate-400 sm:text-xs [&_svg]:size-[19px] [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.7]',
  panel: 'mb-4 rounded-xl border border-slate-700 bg-slate-900 p-3 text-slate-100 sm:p-5',
  panelHeading: 'mb-4 flex items-center justify-between gap-3 [&_h2]:mt-1 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight',
  panelTitle: 'mt-1 text-lg font-semibold tracking-tight',
  count: 'rounded-full bg-emerald-950 px-3 py-1.5 text-xs font-semibold text-emerald-200',
  metricGrid: 'mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5 xl:grid-cols-5 xl:gap-3.5',
  metric: 'min-h-[116px] rounded-xl border border-slate-700 bg-slate-900 p-3 sm:min-h-[125px] sm:p-[17px_18px]',
  metricTop: 'flex items-center justify-between gap-1 text-[11px] text-slate-300 sm:text-[13px]',
  metricIcon: 'grid size-[31px] shrink-0 place-items-center rounded-lg sm:size-[34px] [&_svg]:size-5 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.7]',
  metricValue: 'my-1 text-[23px] font-bold tracking-tight sm:text-[27px]',
  metricDetail: 'text-[10px] leading-[1.4] text-slate-400 sm:text-xs sm:leading-5',
  contentGrid: 'mb-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(275px,.85fr)]',
  nodeList: 'grid gap-3',
  nodeCard: 'rounded-lg border border-slate-800 bg-slate-950/60 p-3.5',
  nodeTop: 'flex items-center gap-2.5',
  nodeSymbol: 'grid size-9 shrink-0 place-items-center rounded-lg [&_svg]:size-5 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-[1.7]',
  identity: 'grid min-w-0 gap-1 [&_strong]:text-[13px] [&_strong]:font-semibold [&_span]:truncate [&_span]:font-mono [&_span]:text-[11px] [&_span]:text-slate-400',
  status: 'ml-auto flex items-center gap-2 rounded-full px-2 py-1.5 text-[10px] font-semibold sm:text-[11px] [&_i]:size-[7px] [&_i]:rounded-full',
  stats: 'mt-3 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-slate-800 pt-3 sm:grid-cols-4 [&_div]:grid [&_div]:min-w-0 [&_div]:gap-1.5 [&_span]:text-[10px] [&_span]:font-semibold [&_span]:tracking-wide [&_span]:text-slate-400 [&_strong]:truncate [&_strong]:text-xs [&_strong]:font-semibold [&_strong]:text-slate-300',
  statCell: 'grid min-w-0 gap-1.5 [&_span]:text-[10px] [&_span]:font-semibold [&_span]:tracking-wide [&_span]:text-slate-400 [&_strong]:truncate [&_strong]:text-xs [&_strong]:font-semibold [&_strong]:text-slate-300',
  warning: 'mt-2.5 text-[11px] text-red-200',
  traffic: 'rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100',
  live: 'flex items-center gap-2 font-mono text-[11px] text-emerald-200 [&_i]:size-[7px] [&_i]:rounded-full [&_i]:bg-emerald-400',
  trafficTotal: 'my-6 text-[26px] font-bold tracking-tight [&_span]:mt-1 [&_span]:block [&_span]:text-xs [&_span]:font-normal [&_span]:text-slate-400',
  meter: 'h-2 overflow-hidden rounded-lg bg-slate-700 [&_span]:block [&_span]:h-full [&_span]:rounded-lg [&_span]:bg-emerald-400 [&_span]:transition-[width]',
  legend: 'mt-3 flex justify-between text-[11px] text-slate-300 [&_span]:flex [&_span]:items-center [&_span]:gap-1.5 [&_strong]:text-[11px] [&_strong]:text-white [&_i]:size-[7px] [&_i]:rounded-full',
  divider: 'my-4 h-px bg-slate-800',
  foot: 'flex items-center justify-between py-2 text-xs text-slate-300 [&_strong]:text-xs [&_strong]:font-semibold [&_strong]:text-white',
  error: 'mb-4 flex items-center gap-3 rounded-lg border border-red-900 bg-red-950/40 p-3 text-red-200',
  warn: 'mb-4 flex items-center gap-3 rounded-lg border border-amber-900 bg-amber-950/40 p-3 text-amber-200',
  noticeIcon: 'grid size-7 shrink-0 place-items-center rounded-full bg-slate-800 text-base font-bold',
  noticeBase: 'mb-4 flex items-center gap-3 rounded-lg p-3',
  noticeText: 'text-[13px] [&_p]:mt-1 [&_p]:text-xs [&_p]:leading-5 [&_code]:ml-auto [&_code]:font-mono [&_code]:text-[11px]',
  callout: 'mb-4 flex gap-3 rounded-lg border border-amber-900 bg-amber-950/40 p-3 text-amber-200 [&_strong]:text-[13px] [&_p]:mt-1 [&_p]:text-xs [&_p]:leading-5',
  explorerGrid: 'grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.1fr_1.4fr_.75fr]',
  label: 'grid gap-1.5 text-[10px] font-bold tracking-wider text-slate-300 [&_span]:font-normal [&_span]:tracking-normal [&_span]:text-slate-400 [&_input]:h-10 [&_input]:w-full [&_input]:rounded-md [&_input]:border [&_input]:border-slate-700 [&_input]:bg-slate-950 [&_input]:px-3 [&_input]:text-[13px] [&_input]:font-normal [&_input]:tracking-normal [&_input]:text-slate-100 [&_input]:placeholder:text-slate-500 [&_input:focus]:border-emerald-500 [&_input:focus]:outline-none [&_input:focus]:ring-2 [&_input:focus]:ring-emerald-950 [&_select]:h-10 [&_select]:w-full [&_select]:rounded-md [&_select]:border [&_select]:border-slate-700 [&_select]:bg-slate-950 [&_select]:px-3 [&_select]:text-[13px] [&_select]:font-normal [&_select]:tracking-normal [&_select]:text-slate-100',
  field: 'h-10 rounded-md border border-slate-700 bg-slate-950 px-3 text-[13px] font-normal tracking-normal text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-950',
  buttons: 'flex gap-2',
  primary: 'min-h-9 rounded-md bg-emerald-800 px-4 text-xs font-semibold text-emerald-50 hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60',
  secondary: 'min-h-9 rounded-md border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60',
  danger: 'min-h-9 rounded-md border border-red-900 bg-red-950 px-4 text-xs font-semibold text-red-200 hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-60',
  operation: 'mt-3 rounded-md p-3 text-sm',
  entry: 'mt-3 grid grid-cols-2 gap-3 rounded-md border border-slate-700 p-3 sm:grid-cols-[1.6fr_1fr_1.5fr] [&_div]:grid [&_div]:min-w-0 [&_div]:gap-1.5 [&_span]:text-[10px] [&_span]:font-semibold [&_span]:text-slate-400 [&_code]:break-all [&_code]:font-mono [&_code]:text-xs [&_code]:text-slate-300 [&_pre]:col-span-full [&_pre]:m-0 [&_pre]:whitespace-pre-wrap [&_pre]:break-all [&_pre]:rounded-md [&_pre]:bg-slate-950 [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs',
  events: 'overflow-x-auto',
  table: 'w-full border-collapse text-left [&_thead]:bg-slate-800/70 [&_th]:px-2 [&_th]:py-2.5 [&_th]:text-[10px] [&_th]:font-bold [&_th]:tracking-wider [&_th]:text-slate-400 [&_td]:border-t [&_td]:border-slate-800 [&_td]:px-2 [&_td]:py-3 [&_td]:text-xs [&_td]:align-middle [&_td]:text-slate-300',
  empty: 'px-3 py-6 text-center text-slate-400 [&_strong]:block [&_strong]:text-xs [&_strong]:text-slate-300 [&_p]:mt-1 [&_p]:text-[11px]',
  footer: 'flex flex-col items-start justify-between gap-3 pt-4 text-[11px] text-slate-500 sm:flex-row sm:items-center [&>span:first-child]:flex [&>span:first-child]:items-center [&>span:first-child]:gap-2',
  footerMark: 'grid size-5 place-items-center rounded-md bg-emerald-950 text-xs font-bold text-emerald-300',
} as const
const styles: Record<string, string> = {
  'app-shell': tw.app, sidebar: tw.sidebar, brand: tw.brand, 'brand-mark': tw.brandMark,
  'brand-period': tw.brandPeriod, 'sidebar-label': tw.sideLabel, 'side-nav': tw.nav,
  'nav-link': tw.navLink, active: tw.navActive, 'sidebar-bottom': tw.sideBottom,
  'sidebar-dot': tw.dot, 'sidebar-version': tw.sideVersion, 'main-content': tw.main,
  topbar: tw.topbar, breadcrumb: tw.breadcrumb, 'topbar-right': tw.topRight,
  'connection-pill': `${tw.connection} [&_i]:size-2 [&_i]:rounded-full`, online: tw.online, offline: tw.offline,
  'icon-button': tw.iconButton, spin: tw.spin, avatar: tw.avatar, 'page-wrap': tw.page,
  'page-heading': tw.pageHeading, eyebrow: tw.eyebrow, 'page-subtitle': tw.subtitle,
  'updated-label': tw.updated, notice: tw.noticeBase, 'notice-error': 'border border-red-900 bg-red-950/40 text-red-200', 'notice-warn': 'border border-amber-900 bg-amber-950/40 text-amber-200',
  'notice-icon': tw.noticeIcon, 'loading-panel': 'mb-4 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900 p-5 text-sm text-slate-300',
  loader: 'size-[18px] animate-spin rounded-full border-2 border-emerald-950 border-t-emerald-400',
  'metrics-grid': tw.metricGrid, 'metric-card': tw.metric, 'metric-top': tw.metricTop,
  'metric-icon': tw.metricIcon, green: 'bg-emerald-950 text-emerald-300', red: 'bg-red-950 text-red-300', blue: 'bg-blue-950 text-blue-300', violet: 'bg-violet-950 text-violet-300', amber: 'bg-amber-950 text-amber-300',
  'metric-value': tw.metricValue, 'metric-detail': tw.metricDetail,
  'health-callout': tw.callout, 'health-callout-symbol': tw.noticeIcon, 'content-grid': tw.contentGrid,
  panel: tw.panel, 'panel-heading': tw.panelHeading, 'panel-count': tw.count, 'node-list': tw.nodeList,
  'node-card': tw.nodeCard, 'node-top': tw.nodeTop, 'node-symbol': tw.nodeSymbol,
  'node-good': 'bg-emerald-950 text-emerald-300', 'node-bad': 'bg-red-950 text-red-300',
  'node-identity': tw.identity, 'status-badge': tw.status,
  'status-up': 'bg-emerald-950 text-emerald-200 [&_i]:bg-emerald-400',
  'status-down': 'bg-red-950 text-red-200 [&_i]:bg-red-400',
  'status-unknown': 'bg-slate-700 text-slate-300 [&_i]:bg-slate-400',
  'node-stats': tw.stats, 'node-warning': tw.warning, 'traffic-panel': tw.traffic,
  'live-indicator': tw.live, 'traffic-total': tw.trafficTotal, 'traffic-meter': tw.meter,
  'traffic-legend': tw.legend, 'legend-hit': 'bg-emerald-400', 'legend-miss': 'bg-amber-300',
  'traffic-divider': tw.divider, 'traffic-foot': tw.foot, 'text-red': 'text-red-300',
  'explorer-panel': tw.panel, 'panel-hint': 'text-xs text-slate-400', 'explorer-grid': tw.explorerGrid,
  'field-label': tw.label, 'ttl-field': 'sm:col-span-2 xl:col-span-1',
  'explorer-actions': 'mt-3 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center',
  'action-buttons': tw.buttons, button: '', 'button-primary': tw.primary,
  'button-secondary': tw.secondary, 'button-danger': tw.danger,
  'operation-note': 'text-xs leading-5 text-slate-400', 'operation-result': tw.operation,
  'is-success': 'bg-emerald-950 text-emerald-200', 'is-error': 'bg-red-950 text-red-200',
  'entry-details': tw.entry, 'event-filter': 'h-9 rounded-md border border-slate-700 bg-slate-800 px-2 text-xs text-slate-200',
  'event-table-wrap': tw.events, 'event-title': 'font-semibold text-slate-100',
  table: tw.table,
  'event-message': 'mt-1 max-w-[180px] truncate text-[11px] text-slate-400 sm:max-w-[450px]',
  severity: 'inline-flex items-center gap-1.5 rounded px-2 py-1.5 font-mono text-[10px] [&_i]:size-[7px] [&_i]:rounded-full',
  'severity-error': 'bg-red-950 text-red-200 [&_i]:bg-red-400', 'severity-warn': 'bg-amber-950 text-amber-200 [&_i]:bg-amber-300',
  'severity-info': 'bg-blue-950 text-blue-200 [&_i]:bg-blue-300', 'severity-debug': 'bg-slate-700 text-slate-300 [&_i]:bg-slate-400',
  'mono-cell': 'font-mono text-[11px] text-slate-400', 'time-cell': 'whitespace-nowrap text-[11px] text-slate-400',
  'empty-state': tw.empty, 'empty-symbol': 'mx-auto mb-2 grid size-8 place-items-center rounded-full border border-slate-700 text-lg text-emerald-300',
  'page-footer': tw.footer, 'footer-mark': tw.footerMark,
}
function cn(classNames: string) {
  return classNames.split(/\s+/).filter(Boolean).map((className) => styles[className] ?? '').filter(Boolean).join(' ')
}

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
    const initialRefresh = window.setTimeout(() => { void refresh() }, 0)
    const timer = window.setInterval(() => { void refresh() }, REFRESH_MS)
    return () => { window.clearTimeout(initialRefresh); window.clearInterval(timer) }
  }, [refresh])

  useEffect(() => {
    if (!restoreKey) return
    let cancelled = false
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
  const nodes = (() => {
    const metricNodes = new Map((data?.metrics.nodes ?? []).map((node) => [node.nodeId, node]))
    return (data?.status.nodes ?? []).map((node) => ({ ...node, ...metricNodes.get(node.nodeId), cache: node.cache ?? metricNodes.get(node.nodeId)?.cache }))
  })()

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
    <div className={cn("app-shell")}>
      <aside className={cn("sidebar")}>
        <a className={cn("brand")} href="#overview" aria-label="CacheGrid home"><span className={cn("brand-mark")}><DatabaseIcon /></span><span>cachegrid<span className={cn("brand-period")}>.</span></span></a>
        <div className={cn("sidebar-label")}>WORKSPACE</div>
        <nav className={cn("side-nav")} aria-label="Main navigation">
          <a className={cn("nav-link active")} href="#overview" aria-label="Overview"><ActivityIcon />Overview</a>
          <a className={cn("nav-link")} href="#cache-explorer" aria-label="Cache explorer"><DatabaseIcon />Cache explorer</a>
          <a className={cn("nav-link")} href="#topology" aria-label="Cluster topology"><LayersIcon />Topology</a>
          <a className={cn("nav-link")} href="#history" aria-label="Metric history"><ActivityIcon />History</a>
          <a className={cn("nav-link")} href="#rate-limits" aria-label="Rate-limit policy"><DatabaseIcon />Rate limits</a>
          <a className={cn("nav-link")} href="#ai-operations" aria-label="AI operations"><ActivityIcon />AI operations</a>
          <a className={cn("nav-link")} href="#recommendations" aria-label="Recommendations"><LayersIcon />Recommendations</a>
          <a className={cn("nav-link")} href="#events" aria-label="Event timeline"><ClockIcon />Event timeline</a>
        </nav>
        <div className={cn("sidebar-bottom")}><span className={cn("sidebar-dot")} />Local environment<span className={cn("sidebar-version")}>v0.1</span></div>
      </aside>

      <main className={cn("main-content")}>
        <header className={cn("topbar")}><div className={cn("breadcrumb")}>Workspace <span>/</span> <strong>Overview</strong></div><div className={cn("topbar-right")}><span className={cn(`connection-pill ${connectionDown ? 'offline' : data ? 'online' : ''}`)}><i />{connectionDown ? 'Gateway offline' : data ? 'Live connection' : 'Connecting'}</span><button className={cn("icon-button refresh-button")} onClick={() => void refresh(true)} disabled={isRefreshing} aria-label="Refresh dashboard" title="Refresh now"><span className={isRefreshing ? tw.spin : ""}>↻</span></button><div className={cn("avatar")}>CG</div></div></header>

        <div className={cn("page-wrap")}>
          <section className={cn("page-heading")} id="overview"><div><div className={cn("eyebrow")}>OPERATIONS</div><h1 className={tw.h1}>Cluster overview</h1><p className={cn("page-subtitle")}>A live view of cache health, traffic, and recent activity.</p></div><div className={cn("updated-label")}><ClockIcon />{lastUpdated ? `Updated ${timeAgo(lastUpdated).toLowerCase()}` : 'Waiting for gateway'}</div></section>

          {loadError && <div className={cn(`notice ${connectionDown ? 'notice-error' : 'notice-warn'}`)} role="status"><span className={cn("notice-icon")}>{connectionDown ? '!' : '↻'}</span><div className={tw.noticeText}><strong>{connectionDown ? 'Can’t reach the gateway' : 'Some data could not refresh'}</strong><p>{connectionDown ? `${loadError}. Start the cache node and gateway, then refresh.` : `${loadError}. Showing the last available snapshot where possible.`}</p></div>{connectionDown && <code className="ml-auto font-mono text-[11px]">npm run start:gateway</code>}</div>}

          {!data && !loadError && <div className={cn("loading-panel")}><span className={cn("loader")} />Connecting to CacheGrid gateway…</div>}

          <section className={cn("metrics-grid")} aria-label="Cluster metrics">
            <MetricCard label="Healthy nodes" value={data ? `${available} / ${total}` : '—'} detail={data ? available === total ? 'All configured nodes are healthy' : `${total - available} node${total - available === 1 ? '' : 's'} need attention` : 'Waiting for cluster status'} icon={<LayersIcon />} accent={available === total && total > 0 ? 'green' : available === 0 && total > 0 ? 'red' : 'blue'} />
            <MetricCard label="Cache hit rate" value={cluster ? `${formatNumber(cluster.hitRate)}%` : '—'} detail={cluster ? `${formatNumber(cluster.hitsTotal)} hits · ${formatNumber(cluster.missesTotal)} misses` : 'No traffic data yet'} icon={<ActivityIcon />} accent="violet" />
            <MetricCard label="Cache entries" value={cluster ? formatNumber(cluster.entries) : '—'} detail={cluster ? `${formatNumber(cluster.evictionsTotal)} evictions · ${formatNumber(cluster.expirationsTotal)} expired` : 'Across healthy nodes'} icon={<DatabaseIcon />} accent="amber" />
            <MetricCard label="Gateway P95 latency" value={data ? `${formatNumber(data.metrics.gateway.latency.p95Ms)} ms` : '—'} detail={data ? `${formatNumber(data.metrics.gateway.requestsTotal)} routed requests observed` : 'No requests observed yet'} icon={<ClockIcon />} accent="blue" />
            <MetricCard label="Replication" value={replication?.mode === 'SYNCHRONOUS' ? `${replication.effectiveFactor} copies` : replication ? 'Single copy' : '—'} detail={replication ? replication.mode === 'SINGLE_COPY' ? replication.state === 'INSUFFICIENT_NODES' ? `Only ${replication.effectiveFactor} of ${replication.configuredFactor} copies configured` : 'No replica failover configured' : `${replication.state.toLowerCase()} · ${formatNumber(replication.partialWrites)} partial writes` : 'Waiting for replication status'} icon={<DatabaseIcon />} accent={replication?.mode === 'SYNCHRONOUS' && replication.state === 'HEALTHY' ? 'green' : 'amber'} />
          </section>

          {data && (total === 0 || available < total || (cluster?.staleNodes ?? 0) > 0) && <section className={cn("health-callout")} aria-live="polite"><span className={cn("health-callout-symbol")}>!</span><div><strong>{total === 0 ? 'No cache nodes configured' : available === 0 ? 'Cache is unavailable' : available < total ? 'Cluster needs attention' : 'Node telemetry is incomplete'}</strong><p>{total === 0 ? 'Configure CACHE_NODES on the gateway to add cache nodes.' : available === 0 ? 'The gateway has no healthy node to serve cache requests.' : available < total ? `${total - available} of ${total} configured nodes are not healthy. Requests may fail or have less capacity.` : `${cluster?.staleNodes ?? 0} node metrics snapshots are unavailable.`}</p></div></section>}

          <div className={cn("content-grid")}>
            <section className={cn("panel nodes-panel")} id="nodes"><PanelHeading eyebrow="INFRASTRUCTURE" title="Cache nodes" action={<span className={cn("panel-count")}>{available} healthy</span>} /><div className={cn("node-list")}>{nodes.length ? nodes.map((node) => <NodeCard key={node.nodeId} node={node} />) : <EmptyState title="No nodes to show" detail="Configured cache nodes will appear here." />}</div></section>
            <section className={cn("panel traffic-panel")}><PanelHeading eyebrow="TRAFFIC" title="Request activity" action={<span className={cn("live-indicator")}><i />LIVE</span>} />{cluster ? <><div className={cn("traffic-total")}>{formatNumber(cluster.requestsTotal)}<span> requests handled by cache nodes</span></div><div className={cn("traffic-meter")} aria-label={`${cluster.hitRate}% cache hit rate`}><span style={{ width: `${Math.min(100, Math.max(0, cluster.hitRate))}%` }} /></div><div className={cn("traffic-legend")}><span><i className={cn("legend-hit")} />Hits <strong>{formatNumber(cluster.hitsTotal)}</strong></span><span><i className={cn("legend-miss")} />Misses <strong>{formatNumber(cluster.missesTotal)}</strong></span></div><div className={cn("traffic-divider")} /><div className={cn("traffic-foot")}><span>Gateway errors</span><strong className={data.metrics.gateway.errorsTotal ? 'text-red-300' : ''}>{formatNumber(data.metrics.gateway.errorsTotal)}</strong></div><div className={cn("traffic-foot")}><span>Rate limited</span><strong>{formatNumber(data.metrics.gateway.rateLimitRejectedTotal)}</strong></div><div className={cn("traffic-foot")}><span>Rate limit policy</span><strong>{data.metrics.rateLimits.policy.capacity} tokens · {formatNumber(data.metrics.rateLimits.policy.refillPerSecond)}/sec</strong></div></> : <EmptyState title="Waiting for telemetry" detail="Traffic details appear once the gateway connects." />}</section>
          </div>

          <TopologyPanel
            nodes={nodes}
            routesByNode={data?.metrics.gateway.routesByNode ?? {}}
            gatewayRequests={data?.metrics.gateway.requestsTotal ?? 0}
          />

          <MetricHistoryPanel points={history} />

          <RateLimitPolicyPanel
            key={`${data?.metrics.rateLimits.policy.id ?? 'default'}:${data?.metrics.rateLimits.policy.capacity ?? ''}:${data?.metrics.rateLimits.policy.refillPerSecond ?? ''}`}
            policy={data?.metrics.rateLimits.policy ?? null}
            onUpdated={() => refresh(true)}
          />

          <OperatorAccessPanel />

          <AIOperationsPanel />

          <RecommendationsPanel />

          <section className={cn("panel explorer-panel")} id="cache-explorer"><PanelHeading eyebrow="TOOLS" title="Cache explorer" action={<span className={cn("panel-hint")}>Run operations against the live cluster</span>} /><div className={cn("explorer-grid")}><label className={cn("field-label")}>KEY<input value={key} onChange={(event) => setKey(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void runCacheAction('GET') }} placeholder="e.g. session:customer-1042" /></label><label className={cn("field-label")}>VALUE<input value={value} onChange={(event) => setValue(event.target.value)} placeholder="String value" /></label><label className={cn("field-label ttl-field")}>TTL <span>(seconds, optional)</span><input value={ttl} onChange={(event) => setTtl(event.target.value)} inputMode="decimal" placeholder="Node default" /></label></div><div className={cn("explorer-actions")}><div className={cn("action-buttons")}><button className={cn("button button-primary")} onClick={() => void runCacheAction('PUT')} disabled={cacheBusy}>{cacheBusy ? 'Working…' : 'Store value'}</button><button className={cn("button button-secondary")} onClick={() => void runCacheAction('GET')} disabled={cacheBusy}>Retrieve</button><button className={cn("button button-danger")} onClick={() => void runCacheAction('DELETE')} disabled={cacheBusy}>Delete</button></div><div className={cn("operation-note")}>Values are strings. Blank TTL uses the node default. The last key is remembered in this tab; cache data resets if its node restarts.</div></div>{(cacheError || cacheMessage) && <div className={cn(`operation-result ${cacheError ? 'is-error' : 'is-success'}`)} role="status">{cacheError || cacheMessage}</div>}{entry && <div className={cn("entry-details")}><div><span>KEY</span><code>{entry.key}</code></div><div><span>NODE</span><code>{entry.nodeId ?? '—'}</code></div><div><span>EXPIRES</span><code>{entry.expiresAt ? new Date(entry.expiresAt).toLocaleString() : 'Never'}</code></div><pre>{entry.value}</pre></div>}</section>

          <section className={cn("panel events-panel")} id="events"><PanelHeading eyebrow="OBSERVABILITY" title="Recent events" action={<select className={cn("event-filter")} aria-label="Filter events by severity" value={eventFilter} onChange={(event) => setEventFilter(event.target.value)}><option value="ALL">All severities</option><option value="ERROR">Errors</option><option value="WARN">Warnings</option><option value="INFO">Info</option></select>} /><div className={cn("event-table-wrap")}><table className={cn("table")}><thead><tr><th>EVENT</th><th>SEVERITY</th><th>NODE</th><th>TIME</th></tr></thead><tbody>{events.length ? events.slice(0, 12).map((event) => <tr key={event.eventId}><td><div className={cn("event-title")}>{event.eventType.replaceAll('_', ' ').toLowerCase()}</div><div className={cn("event-message")}>{event.message}</div></td><td><span className={cn(`severity severity-${event.severity.toLowerCase()}`)}><i />{event.severity}</span></td><td className={cn("mono-cell")}>{event.nodeId ?? 'Cluster'}</td><td className={cn("time-cell")} title={new Date(event.occurredAt).toLocaleString()}>{timeAgo(event.occurredAt)}</td></tr>) : <tr><td colSpan={4}><EmptyState title="No matching events" detail={data ? 'New node and cache events will show up here.' : 'Connect the gateway to load the event timeline.'} /></td></tr>}</tbody></table></div></section>

          <footer className={cn("page-footer")}><span><span className={cn("footer-mark")}>C</span>CacheGrid Operations</span><span>Telemetry refreshes every {REFRESH_MS / 1000} seconds · Snapshot metrics reset when services restart</span></footer>
        </div>
      </main>
    </div>
  )
}

function MetricCard({ label, value, detail, icon, accent }: { label: string; value: string; detail: string; icon: ReactNode; accent: string }) {
  return <article className={cn("metric-card")}><div className={cn("metric-top")}><span>{label}</span><span className={cn(`metric-icon ${accent}`)}>{icon}</span></div><div className={cn("metric-value")}>{value}</div><div className={cn("metric-detail")}>{detail}</div></article>
}

function PanelHeading({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return <div className={cn("panel-heading")}><div><div className={cn("eyebrow")}>{eyebrow}</div><h2>{title}</h2></div>{action}</div>
}

function NodeCard({ node }: { node: NodeInfo }) {
  const status = node.status.toLowerCase()
  return <article className={cn("node-card")}><div className={cn("node-top")}><span className={cn(`node-symbol ${status === 'up' ? 'node-good' : 'node-bad'}`)}><DatabaseIcon /></span><div className={cn("node-identity")}><strong>{node.nodeId}</strong><span>{node.baseUrl ?? 'Cache node'}</span></div><span className={cn(`status-badge status-${status}`)}><i />{node.status}</span></div><div className={cn("node-stats")}><div><span>ENTRIES</span><strong>{formatNumber(node.metrics?.entries)}</strong></div><div><span>HIT RATE</span><strong>{formatNumber(lookupHitRate(node.metrics))}%</strong></div><div><span>POLICY</span><strong>{node.cache?.evictionPolicy ?? '—'}</strong></div><div><span>LAST HEARTBEAT</span><strong>{timeAgo(node.lastHeartbeatAt)}</strong></div></div>{node.status !== 'UP' && <div className={cn("node-warning")}>{node.lastError ?? 'Node is not responding to health checks.'}</div>}</article>
}

function lookupHitRate(metrics?: NodeInfo['metrics']) {
  const hits = metrics?.hitsTotal ?? 0
  const misses = metrics?.missesTotal ?? 0
  return hits + misses ? Math.round((hits / (hits + misses)) * 1000) / 10 : 0
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className={cn("empty-state")}><span className={cn("empty-symbol")}>↗</span><strong>{title}</strong><p>{detail}</p></div>
}

export default App
