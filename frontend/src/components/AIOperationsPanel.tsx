import { useState } from 'react'
import { askAI, investigateAI, type AIAskResponse, type AIInvestigationResponse } from '../lib/cachegridApi'

const TIME_RANGES = [15, 60, 240, 1440]

export function AIOperationsPanel() {
  const [question, setQuestion] = useState('')
  const [timeRangeMinutes, setTimeRangeMinutes] = useState(15)
  const [answer, setAnswer] = useState<AIAskResponse | null>(null)
  const [investigation, setInvestigation] = useState<AIInvestigationResponse | null>(null)
  const [busy, setBusy] = useState<'ask' | 'investigate' | null>(null)
  const [error, setError] = useState('')

  async function submitAsk() {
    if (!question.trim()) {
      setError('Enter a question about the observed cluster telemetry.')
      return
    }
    setBusy('ask')
    setError('')
    setInvestigation(null)
    try {
      setAnswer(await askAI(question.trim(), timeRangeMinutes))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to reach the AI operations service.')
    } finally {
      setBusy(null)
    }
  }

  async function runInvestigation() {
    setBusy('investigate')
    setError('')
    setAnswer(null)
    try {
      setInvestigation(await investigateAI(timeRangeMinutes))
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to reach the AI operations service.')
    } finally {
      setBusy(null)
    }
  }

  const findings = answer?.findings ?? investigation?.findings ?? []
  const evidence = answer?.evidence ?? investigation?.evidence ?? []
  const limitations = answer?.limitations ?? investigation?.limitations ?? []

  return (
    <section className="panel ai-panel" id="ai-operations">
      <div className="panel-heading">
        <div><div className="eyebrow">EVIDENCE WORKSPACE</div><h2>AI operations</h2></div>
        <span className="analysis-mode-badge">{answer?.analysisMode.replaceAll('_', ' ') ?? 'Evidence only'}</span>
      </div>
      <p className="ai-description">Ask about recent telemetry or summarize recorded anomaly alerts. Results cite observed evidence and state what the current data cannot establish.</p>
      <div className="ai-controls">
        <label className="field-label">TIME WINDOW
          <select value={timeRangeMinutes} onChange={(event) => setTimeRangeMinutes(Number(event.target.value))} disabled={busy !== null}>
            {TIME_RANGES.map((minutes) => <option key={minutes} value={minutes}>{minutes < 60 ? `${minutes} minutes` : minutes === 1440 ? '24 hours' : `${minutes / 60} hours`}</option>)}
          </select>
        </label>
        <label className="field-label ai-question">QUESTION
          <input value={question} maxLength={2000} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void submitAsk() }} placeholder="What anomalies were observed?" disabled={busy !== null} />
        </label>
      </div>
      <div className="ai-actions">
        <button className="button button-primary" type="button" onClick={() => void submitAsk()} disabled={busy !== null}>{busy === 'ask' ? 'Collecting evidence…' : 'Ask about telemetry'}</button>
        <button className="button button-secondary" type="button" onClick={() => void runInvestigation()} disabled={busy !== null}>{busy === 'investigate' ? 'Investigating…' : 'Investigate alerts'}</button>
        <span className="ai-shortcut">Tip: Ctrl/⌘ + Enter to ask</span>
      </div>
      {error && <div className="operation-result is-error" role="alert">{error}</div>}
      {(answer || investigation) && <div className="ai-result" aria-live="polite">
        <div className="ai-result-heading">
          <strong>{investigation ? investigation.summary : answer?.answer}</strong>
          <span>{investigation?.status ?? answer?.analysisMode} · {investigation?.investigationId ?? answer?.investigationId}</span>
        </div>
        {findings.length > 0 && <div className="ai-findings">
          {findings.map((finding, index) => <article className="ai-finding" key={`${finding.statement}-${index}`}>
            <p>{finding.statement}</p>
            <div>{finding.evidenceIds.map((id) => <code key={id}>{id}</code>)}</div>
          </article>)}
        </div>}
        {evidence.length > 0 && <details className="ai-evidence-list">
          <summary>Evidence references ({evidence.length})</summary>
          <ul>{evidence.map((item) => <li key={item.evidenceId}><code>{item.evidenceId}</code><span>{item.kind.replaceAll('_', ' ')} · {new Date(item.observedAt).toLocaleString()}</span></li>)}</ul>
        </details>}
        <div className="ai-limitations"><strong>Limitations</strong><ul>{limitations.map((limitation, index) => <li key={`${limitation}-${index}`}>{limitation}</li>)}</ul></div>
      </div>}
    </section>
  )
}
