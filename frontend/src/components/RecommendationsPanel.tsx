import { useCallback, useEffect, useRef, useState } from 'react'
import {
  applyRecommendation,
  createAIRecommendation,
  getRecommendations,
  reviewRecommendation,
  type Recommendation,
} from '../lib/cachegridApi'

export function RecommendationsPanel() {
  const [recommendations, setRecommendations] = useState<Recommendation[]>([])
  const [timeRangeMinutes, setTimeRangeMinutes] = useState(60)
  const [reviewer, setReviewer] = useState('operator')
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const requestVersion = useRef(0)

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current
    try {
      const result = await getRecommendations()
      if (version === requestVersion.current) {
        setRecommendations(result)
        setError('')
      }
    } catch (requestError) {
      if (version === requestVersion.current) {
        setError(requestError instanceof Error ? requestError.message : 'Unable to load recommendations.')
      }
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => { void refresh() }, 0)
    const timer = window.setInterval(() => void refresh(), 10_000)
    return () => { window.clearTimeout(initialRefresh); window.clearInterval(timer) }
  }, [refresh])

  async function generate() {
    requestVersion.current += 1
    setCreating(true)
    setError('')
    setMessage('')
    try {
      const recommendation = await createAIRecommendation(timeRangeMinutes)
      requestVersion.current += 1
      setRecommendations((current) => [recommendation, ...current.filter((item) => item.recommendationId !== recommendation.recommendationId)].slice(0, 100))
      setMessage('A recommendation is waiting for your review. It has not changed the gateway policy.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to generate a recommendation.')
    } finally {
      setCreating(false)
    }
  }

  async function update(item: Recommendation, action: 'approve' | 'reject' | 'apply') {
    requestVersion.current += 1
    setBusyId(item.recommendationId)
    setError('')
    setMessage('')
    try {
      const updated = action === 'apply'
        ? await applyRecommendation(item.recommendationId)
        : await reviewRecommendation(item.recommendationId, action, reviewer.trim())
      requestVersion.current += 1
      setRecommendations((current) => current.map((candidate) => candidate.recommendationId === updated.recommendationId ? updated : candidate))
      setMessage(action === 'apply' ? 'Approved policy applied to the running gateway.' : action === 'approve' ? 'Recommendation approved. Apply it separately to change the gateway.' : 'Recommendation rejected.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update this recommendation.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="mb-4 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 sm:p-6" id="recommendations">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div><div className="text-[10px] font-bold tracking-[1.35px] text-slate-400">HUMAN REVIEW</div><h2 className="mt-1 text-xl font-semibold">Recommendations</h2></div>
        <span className="rounded-full bg-slate-700 px-3 py-1.5 text-xs text-slate-300">{recommendations.length} recent</span>
      </div>
      <p className="mb-4 text-sm leading-6 text-slate-400">The model can propose a rate-limit policy from observed telemetry. Every proposal stays pending until approved, and approval does not apply it automatically.</p>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(140px,.55fr)_minmax(150px,.65fr)_auto]">
        <label className="grid gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400">EVIDENCE WINDOW
          <select className="min-h-10 rounded-md border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 focus:outline-2 focus:outline-emerald-400" value={timeRangeMinutes} onChange={(event) => setTimeRangeMinutes(Number(event.target.value))} disabled={creating}>
            <option value={15}>15 minutes</option><option value={60}>1 hour</option><option value={240}>4 hours</option><option value={1440}>24 hours</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400">REVIEWER <span className="font-normal tracking-normal text-slate-500">(local mode only)</span>
          <input className="min-h-10 rounded-md border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-2 focus:outline-emerald-400" value={reviewer} maxLength={80} onChange={(event) => setReviewer(event.target.value)} placeholder="Your name" disabled={busyId !== ''} />
        </label>
        <button className="min-h-10 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-600 disabled:cursor-wait disabled:opacity-60" type="button" onClick={() => void generate()} disabled={creating}>{creating ? 'Reviewing telemetry…' : 'Generate proposal'}</button>
      </div>
      {error && <div className="mt-3 rounded-md border border-red-900 bg-red-950/50 p-3 text-sm text-red-200" role="alert">{error}</div>}
      {message && <div className="mt-3 rounded-md border border-emerald-900 bg-emerald-950/50 p-3 text-sm text-emerald-200" role="status">{message}</div>}
      <div className="mt-4 grid gap-3" aria-live="polite">
        {loading ? <div className="rounded-md border border-dashed border-slate-700 p-5 text-center text-sm text-slate-400">Loading recommendations…</div> : recommendations.length ? recommendations.map((item) => (
          <RecommendationCard key={item.recommendationId} item={item} busy={busyId === item.recommendationId} onAction={(action) => void update(item, action)} />
        )) : <div className="rounded-md border border-dashed border-slate-700 p-5 text-center text-sm text-slate-400">No recommendations have been created yet.</div>}
      </div>
    </section>
  )
}

function RecommendationCard({ item, busy, onAction }: {
  item: Recommendation
  busy: boolean
  onAction: (action: 'approve' | 'reject' | 'apply') => void
}) {
  const statusClass = item.status.toLowerCase().replaceAll('_', '-')
  return (
    <article className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1"><span className="text-sm font-semibold text-slate-100">Rate-limit policy</span><small className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleString()} · {item.origin}</small></div>
        <span className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${statusClass === 'pending-approval' ? 'bg-amber-950 text-amber-200' : statusClass === 'approved' ? 'bg-blue-950 text-blue-200' : statusClass === 'applied' ? 'bg-emerald-950 text-emerald-200' : 'bg-red-950 text-red-200'}`}>{item.status.replaceAll('_', ' ')}</span>
      </div>
      <p className="my-3 text-sm leading-6 text-slate-300">{item.rationale}</p>
      <div className="flex flex-wrap gap-3 rounded-md border border-slate-800 bg-slate-900 p-3">
        <div className="grid gap-1"><span className="text-[10px] uppercase tracking-wider text-slate-400">Current</span><strong className="text-sm font-medium">{item.currentValue.capacity} tokens · {item.currentValue.refillPerSecond}/sec</strong></div>
        <div className="grid gap-1"><span className="text-[10px] uppercase tracking-wider text-slate-400">Proposed</span><strong className="text-sm font-medium">{item.proposedValue.capacity} tokens · {item.proposedValue.refillPerSecond}/sec</strong></div>
        {item.confidence !== null && <div className="grid gap-1"><span className="text-[10px] uppercase tracking-wider text-slate-400">Model confidence</span><strong className="text-sm font-medium">{Math.round(item.confidence * 100)}%</strong></div>}
      </div>
      {item.expectedBenefit && <p className="mt-3 text-sm leading-5 text-blue-200">{item.expectedBenefit}</p>}
      {item.risks.length > 0 && <div className="mt-3 text-sm leading-5 text-slate-400"><strong className="text-amber-200">Risks to review</strong><ul className="mt-1 list-disc space-y-1 pl-5">{item.risks.map((risk, index) => <li key={`${risk}-${index}`}>{risk}</li>)}</ul></div>}
      {item.evidence.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2"><strong className="mr-1 text-xs text-slate-400">Evidence</strong>{item.evidence.map((reference) => <code className="break-all rounded bg-violet-950 px-2 py-1 font-mono text-xs text-violet-200" key={reference}>{reference}</code>)}</div>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {item.status === 'PENDING_APPROVAL' && <>
          <button className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60" type="button" onClick={() => onAction('approve')} disabled={busy}>{busy ? 'Saving…' : 'Approve'}</button>
          <button className="rounded-md border border-red-800 px-4 py-2 text-sm font-semibold text-red-200 hover:bg-red-950 disabled:opacity-60" type="button" onClick={() => onAction('reject')} disabled={busy}>Reject</button>
        </>}
        {item.status === 'APPROVED' && <button className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-60" type="button" onClick={() => onAction('apply')} disabled={busy}>{busy ? 'Applying…' : 'Apply approved change'}</button>}
        {item.status === 'APPLIED' && <span className="text-xs text-slate-400">Applied {item.appliedAt ? new Date(item.appliedAt).toLocaleString() : ''}</span>}
        {item.status === 'REJECTED' && <span className="text-xs text-slate-400">Rejected by {item.reviewedBy ?? 'operator'}</span>}
        {item.status === 'APPROVED' && <span className="text-xs text-slate-400">Approved by {item.reviewedBy ?? 'operator'}</span>}
      </div>
    </article>
  )
}
