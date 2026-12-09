import { useEffect, useState, type FormEvent } from 'react'
import { updateRateLimitPolicy, type RateLimitPolicy } from '../lib/cachegridApi'

export function RateLimitPolicyPanel({ policy, onUpdated }: { policy: RateLimitPolicy | null; onUpdated: () => Promise<void> }) {
  const [capacity, setCapacity] = useState(policy ? String(policy.capacity) : '')
  const [refill, setRefill] = useState(policy ? String(policy.refillPerSecond) : '')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!editing) {
      setCapacity(policy ? String(policy.capacity) : '')
      setRefill(policy ? String(policy.refillPerSecond) : '')
    }
  }, [editing, policy?.capacity, policy?.refillPerSecond])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsedCapacity = Number(capacity)
    const parsedRefill = Number(refill)
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
      setError('Capacity must be a whole number greater than zero.')
      setMessage('')
      return
    }
    if (!Number.isFinite(parsedRefill) || parsedRefill <= 0) {
      setError('Refill rate must be greater than zero.')
      setMessage('')
      return
    }

    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await updateRateLimitPolicy({ capacity: parsedCapacity, refillPerSecond: parsedRefill })
      setCapacity(String(result.policy.capacity))
      setRefill(String(result.policy.refillPerSecond))
      await onUpdated()
      setEditing(false)
      setMessage('Rate-limit policy updated.')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update the rate-limit policy.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel rate-policy-panel" id="rate-limits">
      <div className="panel-heading">
        <div><div className="eyebrow">GATEWAY CONTROLS</div><h2>Rate-limit policy</h2></div>
        <span className="policy-live-badge"><i />Runtime policy</span>
      </div>
      <p className="policy-description">{policy ? 'Token bucket applied per client by this gateway process. Changes take effect immediately and reset if the gateway restarts.' : 'Waiting for the gateway to report its active policy.'}</p>
      <form className="policy-form" onSubmit={(event) => void save(event)}>
        <label className="field-label">CAPACITY <span>(tokens)</span>
          <input type="number" min="1" step="1" value={capacity} placeholder="—" disabled={!policy || busy} onChange={(event) => { setCapacity(event.target.value); setEditing(true); setError(''); setMessage('') }} />
        </label>
        <label className="field-label">REFILL RATE <span>(tokens per second)</span>
          <input type="number" min="0.001" step="any" value={refill} placeholder="—" disabled={!policy || busy} onChange={(event) => { setRefill(event.target.value); setEditing(true); setError(''); setMessage('') }} />
        </label>
        <button className="button button-primary policy-save" type="submit" disabled={busy || !policy}>{busy ? 'Saving…' : policy ? 'Apply policy' : 'Waiting for gateway'}</button>
      </form>
      {(error || message) && <div className={`operation-result ${error ? 'is-error' : 'is-success'}`} role="status">{error || message}</div>}
    </section>
  )
}
