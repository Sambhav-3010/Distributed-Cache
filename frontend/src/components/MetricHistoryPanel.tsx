export type MetricPoint = {
  at: string
  hitRate: number
  gatewayP95Ms: number
}

export function MetricHistoryPanel({ points }: { points: MetricPoint[] }) {
  const hasSamples = points.length > 0
  return (
    <section className="panel history-panel" id="history">
      <div className="panel-heading">
        <div><div className="eyebrow">RECENT TELEMETRY</div><h2>Metric history</h2></div>
        <span className="panel-hint">{points.length} samples · this browser session</span>
      </div>
      <div className="history-grid">
        <HistoryChart
          label="Cluster hit rate"
          value={hasSamples ? `${points.at(-1)!.hitRate.toFixed(1)}%` : '—'}
          samples={points.map((point) => ({ at: point.at, value: point.hitRate }))}
          unit="percent"
          color="var(--green)"
        />
        <HistoryChart
          label="Gateway P95 latency"
          value={hasSamples ? `${points.at(-1)!.gatewayP95Ms.toFixed(1)} ms` : '—'}
          samples={points.map((point) => ({ at: point.at, value: point.gatewayP95Ms }))}
          unit="milliseconds"
          color="var(--violet)"
        />
      </div>
      {!hasSamples && <EmptyHistory />}
      <p className="history-note">Samples are collected every five seconds while this page is open. They are not stored by the backend and disappear when this tab closes.</p>
    </section>
  )
}

function HistoryChart({ label, value, samples, unit, color }: { label: string; value: string; samples: { at: string; value: number }[]; unit: string; color: string }) {
  const values = samples.map((sample) => sample.value)
  const minimum = values.length ? Math.min(...values) : 0
  const maximum = values.length ? Math.max(...values) : 0
  const spread = maximum - minimum || Math.max(Math.abs(maximum) * 0.1, 1)
  const points = values.map((sample, index) => {
    const x = values.length < 2 ? 50 : (index / (values.length - 1)) * 100
    const y = 31 - ((sample - minimum) / spread) * 26
    return `${x},${y}`
  }).join(' ')
  const firstTime = samples[0]?.at
  const lastTime = samples.at(-1)?.at
  const timeLabel = firstTime && lastTime
    ? `${new Date(firstTime).toLocaleTimeString()} to ${new Date(lastTime).toLocaleTimeString()}`
    : 'No samples yet'

  return (
    <article className="history-chart">
      <div className="history-chart-top"><span>{label}</span><strong>{value}</strong></div>
      {values.length > 0 ? (
        <svg className="history-sparkline" viewBox="0 0 100 36" preserveAspectRatio="none" role="img" aria-label={`${label}, ${values.length} ${unit} samples, ${timeLabel}`}>
          <line x1="0" y1="32" x2="100" y2="32" />
          <polyline points={points} style={{ stroke: color }} />
          <circle cx={values.length < 2 ? 50 : 100} cy={points.split(' ').at(-1)?.split(',')[1] ?? 31} r="1.8" style={{ fill: color }} />
        </svg>
      ) : <div className="history-empty-line">Waiting for gateway telemetry</div>}
      <div className="history-chart-foot"><span>{firstTime ? new Date(firstTime).toLocaleTimeString() : '—'}</span><span>{lastTime ? new Date(lastTime).toLocaleTimeString() : 'Collecting samples'}</span></div>
    </article>
  )
}

function EmptyHistory() {
  return <div className="history-empty">Historical samples will appear after the first successful refresh.</div>
}
