export type MetricPoint = {
  at: string
  hitRate: number
  gatewayP95Ms: number
}

export function MetricHistoryPanel({ points }: { points: MetricPoint[] }) {
  const hasSamples = points.length > 0
  return (
    <section className="mb-4 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 sm:p-5" id="history">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div><div className="text-[10px] font-bold tracking-[1.35px] text-slate-400">RECENT TELEMETRY</div><h2 className="mt-1 text-lg font-semibold">Metric history</h2></div>
        <span className="text-xs text-slate-400">{points.length} samples · this browser session</span>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <HistoryChart label="Cluster hit rate" value={hasSamples ? `${points.at(-1)!.hitRate.toFixed(1)}%` : '—'} samples={points.map((point) => ({ at: point.at, value: point.hitRate }))} unit="percent" color="#80c994" />
        <HistoryChart label="Gateway P95 latency" value={hasSamples ? `${points.at(-1)!.gatewayP95Ms.toFixed(1)} ms` : '—'} samples={points.map((point) => ({ at: point.at, value: point.gatewayP95Ms }))} unit="milliseconds" color="#baa9f3" />
      </div>
      {!hasSamples && <div className="mt-3 text-sm text-slate-400">Historical samples will appear after the first successful refresh.</div>}
      <p className="mt-3 text-xs leading-5 text-slate-500">Samples are collected every five seconds while this page is open. They are not stored by the backend and disappear when this tab closes.</p>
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
  const timeLabel = firstTime && lastTime ? `${new Date(firstTime).toLocaleTimeString()} to ${new Date(lastTime).toLocaleTimeString()}` : 'No samples yet'
  return (
    <article className="min-w-0 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
      <div className="flex items-baseline justify-between gap-2 text-xs text-slate-400"><span>{label}</span><strong className="text-lg font-semibold text-slate-100">{value}</strong></div>
      {values.length > 0 ? <svg className="mt-2 block h-20 w-full overflow-visible" viewBox="0 0 100 36" preserveAspectRatio="none" role="img" aria-label={`${label}, ${values.length} ${unit} samples, ${timeLabel}`}>
        <line x1="0" y1="32" x2="100" y2="32" className="stroke-slate-700" strokeWidth=".7" />
        <polyline points={points} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <circle cx={values.length < 2 ? 50 : 100} cy={points.split(' ').at(-1)?.split(',')[1] ?? 31} r="1.8" fill={color} stroke="#121a23" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg> : <div className="mt-2 grid h-20 place-items-center border-b border-slate-700 text-xs text-slate-500">Waiting for gateway telemetry</div>}
      <div className="flex justify-between gap-2 text-[10px] text-slate-500"><span>{firstTime ? new Date(firstTime).toLocaleTimeString() : '—'}</span><span>{lastTime ? new Date(lastTime).toLocaleTimeString() : 'Collecting samples'}</span></div>
    </article>
  )
}
