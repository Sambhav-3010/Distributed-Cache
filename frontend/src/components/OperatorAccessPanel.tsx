import { useState } from 'react'

const STORAGE_KEY = 'cachegrid.operatorCredential'

export function OperatorAccessPanel() {
  const [credential, setCredential] = useState(() => sessionStorage.getItem(STORAGE_KEY) ?? '')

  function update(value: string) {
    setCredential(value)
    if (value) sessionStorage.setItem(STORAGE_KEY, value)
    else sessionStorage.removeItem(STORAGE_KEY)
  }

  return (
    <section className="mb-4 rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 sm:p-5" id="operator-access">
      <div className="mb-2 text-[10px] font-bold tracking-[1.35px] text-slate-400">OPERATOR ACCESS</div>
      <label className="grid max-w-xl gap-1.5 text-xs font-semibold text-slate-300">
        Operator credential
        <input
          autoComplete="off"
          className="h-10 rounded-md border border-slate-700 bg-slate-950 px-3 text-sm font-normal text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-950"
          onChange={(event) => update(event.target.value)}
          placeholder="Required only when gateway operator auth is enabled"
          type="password"
          value={credential}
        />
      </label>
      <p className="mt-2 text-xs text-slate-400">Sent only with operator policy and recommendation actions; kept in this tab’s session storage.</p>
    </section>
  )
}
