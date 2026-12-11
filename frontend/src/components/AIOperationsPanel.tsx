import { useState } from 'react'
import { askAI, investigateAI, type AIAskResponse, type AIInvestigationResponse } from '../lib/cachegridApi'

const TIME_RANGES = [15, 60, 240, 1440]
const field = 'h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-3 text-sm font-normal tracking-normal text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-950 disabled:opacity-60'
const label = 'grid gap-1.5 text-[10px] font-bold tracking-wider text-slate-300'
const primary = 'min-h-9 rounded-md bg-emerald-800 px-4 text-xs font-semibold text-emerald-50 hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60'
const secondary = 'min-h-9 rounded-md border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60'

export function AIOperationsPanel() {
  const [question, setQuestion] = useState('')
  const [timeRangeMinutes, setTimeRangeMinutes] = useState(15)
  const [answer, setAnswer] = useState<AIAskResponse | null>(null)
  const [investigation, setInvestigation] = useState<AIInvestigationResponse | null>(null)
  const [busy, setBusy] = useState<'ask' | 'investigate' | null>(null)
  const [error, setError] = useState('')
  async function submitAsk() {
    if (!question.trim()) { setError('Enter a question about the observed cluster telemetry.'); return }
    setBusy('ask'); setError(''); setInvestigation(null)
    try { setAnswer(await askAI(question.trim(), timeRangeMinutes)) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to reach the AI operations service.') }
    finally { setBusy(null) }
  }
  async function runInvestigation() {
    setBusy('investigate'); setError(''); setAnswer(null)
    try { setInvestigation(await investigateAI(timeRangeMinutes)) }
    catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to reach the AI operations service.') }
    finally { setBusy(null) }
  }
  const findings = answer?.findings ?? investigation?.findings ?? []
  const evidence = answer?.evidence ?? investigation?.evidence ?? []
  const limitations = answer?.limitations ?? investigation?.limitations ?? []
  return <section className="mb-4 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 sm:p-5" id="ai-operations">
    <div className="mb-4 flex items-center justify-between gap-3"><div><div className="text-[10px] font-bold tracking-[1.35px] text-slate-400">EVIDENCE WORKSPACE</div><h2 className="mt-1 text-lg font-semibold">AI operations</h2></div><span className="rounded-full border border-violet-900 bg-violet-950 px-3 py-1.5 text-xs text-violet-200">{answer?.analysisMode.replaceAll('_', ' ') ?? 'Evidence only'}</span></div>
    <p className="mb-4 text-sm leading-5 text-slate-400">Ask about recent telemetry or summarize recorded anomaly alerts. Results cite observed evidence and state what the current data cannot establish.</p>
    <div className="grid gap-3 md:grid-cols-[minmax(160px,.45fr)_minmax(240px,1.55fr)]">
      <label className={label}>TIME WINDOW<select className={field} value={timeRangeMinutes} onChange={(event) => setTimeRangeMinutes(Number(event.target.value))} disabled={busy !== null}>{TIME_RANGES.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutes` : minutes === 1440 ? '24 hours' : `${minutes / 60} hours`}</option>)}</select></label>
      <label className={label}>QUESTION<input className={field} value={question} maxLength={2000} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void submitAsk() }} placeholder="What anomalies were observed?" disabled={busy !== null} /></label>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2"><button className={primary} type="button" onClick={() => void submitAsk()} disabled={busy !== null}>{busy === 'ask' ? 'Collecting evidence…' : 'Ask about telemetry'}</button><button className={secondary} type="button" onClick={() => void runInvestigation()} disabled={busy !== null}>{busy === 'investigate' ? 'Investigating…' : 'Investigate alerts'}</button><span className="ml-auto text-xs text-slate-500">Tip: Ctrl/⌘ + Enter to ask</span></div>
    {error && <div className="mt-3 rounded-md bg-red-950 p-3 text-sm text-red-200" role="alert">{error}</div>}
    {(answer || investigation) && <div className="mt-4 rounded-lg border border-violet-950 bg-slate-950/70 p-4" aria-live="polite">
      <div className="grid gap-2"><strong className="text-sm leading-6">{investigation ? investigation.summary : answer?.answer}</strong><span className="break-all font-mono text-xs text-violet-300">{investigation?.status ?? answer?.analysisMode} · {investigation?.investigationId ?? answer?.investigationId}</span></div>
      {findings.length > 0 && <div className="mt-3 grid gap-2">{findings.map((finding, index) => <article className="rounded-md border border-slate-800 bg-slate-900 p-3" key={`${finding.statement}-${index}`}><p className="text-sm leading-5 text-slate-300">{finding.statement}</p><div className="mt-2 flex flex-wrap gap-1.5">{finding.evidenceIds.map((id) => <code className="break-all rounded bg-violet-950 px-2 py-1 font-mono text-xs text-violet-200" key={id}>{id}</code>)}</div></article>)}</div>}
      {evidence.length > 0 && <details className="mt-3 text-sm text-slate-300"><summary className="cursor-pointer">Evidence references ({evidence.length})</summary><ul className="mt-2 grid gap-2 pl-5">{evidence.map((item) => <li className="flex flex-wrap items-center gap-2" key={item.evidenceId}><code className="break-all rounded bg-violet-950 px-2 py-1 font-mono text-xs text-violet-200">{item.evidenceId}</code><span className="text-xs text-slate-400">{item.kind.replaceAll('_', ' ')} · {new Date(item.observedAt).toLocaleString()}</span></li>)}</ul></details>}
      <div className="mt-3 border-t border-slate-800 pt-3 text-xs leading-5 text-slate-400"><strong className="text-slate-300">Limitations</strong><ul className="mt-1 list-disc space-y-1 pl-5">{limitations.map((limitation, index) => <li key={`${limitation}-${index}`}>{limitation}</li>)}</ul></div>
    </div>}
  </section>
}
