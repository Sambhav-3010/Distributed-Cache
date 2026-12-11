import { useEffect, useState, type FormEvent } from 'react'
import { updateRateLimitPolicy, type RateLimitPolicy } from '../lib/cachegridApi'

const field = 'h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-3 text-sm font-normal tracking-normal text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-950 disabled:opacity-60'
const primary = 'min-h-9 rounded-md bg-emerald-800 px-4 text-xs font-semibold text-emerald-50 hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60'

export function RateLimitPolicyPanel({ policy, onUpdated }: { policy: RateLimitPolicy | null; onUpdated: () => Promise<void> }) {
  const [capacity, setCapacity] = useState(policy ? String(policy.capacity) : '')
  const [refill, setRefill] = useState(policy ? String(policy.refillPerSecond) : '')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!editing) { setCapacity(policy ? String(policy.capacity) : ''); setRefill(policy ? String(policy.refillPerSecond) : '') }
  }, [editing, policy?.capacity, policy?.refillPerSecond])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedCapacity = Number(capacity)
    const parsedRefill = Number(refill)
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) { setError('Capacity must be a whole number greater than zero.'); setMessage(''); return }
    if (!Number.isFinite(parsedRefill) || parsedRefill <= 0) { setError('Refill rate must be greater than zero.'); setMessage(''); return }
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await updateRateLimitPolicy({ capacity: parsedCapacity, refillPerSecond: parsedRefill })
      setCapacity(String(result.policy.capacity)); setRefill(String(result.policy.refillPerSecond)); await onUpdated(); setEditing(false); setMessage('Rate-limit policy updated.')
    } catch (requestError) { setError(requestError instanceof Error ? requestError.message : 'Unable to update the rate-limit policy.') }
    finally { setBusy(false) }
  }
  return <section className="mb-4 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 sm:p-5" id="rate-limits">
    <div className="mb-4 flex items-center justify-between gap-3"><div><div className="text-[10px] font-bold tracking-[1.35px] text-slate-400">GATEWAY CONTROLS</div><h2 className="mt-1 text-lg font-semibold">Rate-limit policy</h2></div><span className="inline-flex items-center gap-2 rounded-full bg-amber-950 px-3 py-1.5 text-xs text-amber-200"><i className="size-2 rounded-full bg-amber-300" />Runtime policy</span></div>
    <p className="mb-4 text-sm leading-5 text-slate-400">{policy ? 'Token bucket applied per client by this gateway process. Changes take effect immediately and reset if the gateway restarts.' : 'Waiting for the gateway to report its active policy.'}</p>
    <form className="grid items-end gap-3 sm:grid-cols-[minmax(150px,.8fr)_minmax(210px,1.2fr)_auto]" onSubmit={(event) => void save(event)}>
      <label className="grid gap-1.5 text-[10px] font-bold tracking-wider text-slate-300">CAPACITY <span className="font-normal tracking-normal text-slate-400">(tokens)</span><input className={field} type="number" min="1" step="1" value={capacity} placeholder="—" disabled={!policy || busy} onChange={(event) => { setCapacity(event.target.value); setEditing(true); setError(''); setMessage('') }} /></label>
      <label className="grid gap-1.5 text-[10px] font-bold tracking-wider text-slate-300">REFILL RATE <span className="font-normal tracking-normal text-slate-400">(tokens per second)</span><input className={field} type="number" min="0.001" step="any" value={refill} placeholder="—" disabled={!policy || busy} onChange={(event) => { setRefill(event.target.value); setEditing(true); setError(''); setMessage('') }} /></label>
      <button className={primary} type="submit" disabled={busy || !policy}>{busy ? 'Saving…' : policy ? 'Apply policy' : 'Waiting for gateway'}</button>
    </form>
    {(error || message) && <div className={`mt-3 rounded-md p-3 text-sm ${error ? 'bg-red-950 text-red-200' : 'bg-emerald-950 text-emerald-200'}`} role="status">{error || message}</div>}
  </section>
}
