import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { back } from '../router'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-black font-semibold active:brightness-90',
  secondary: 'bg-card2 text-white active:bg-line',
  ghost: 'bg-transparent text-muted active:bg-card2',
  danger: 'bg-red-600/90 text-white active:bg-red-700',
}

export function Button({ variant = 'secondary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...p} className={`min-h-12 rounded-xl px-4 text-base transition disabled:opacity-40 ${VARIANTS[variant]} ${className}`} />
}

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={`rounded-2xl bg-card p-4 ${onClick ? 'cursor-pointer active:bg-card2' : ''} ${className}`}>
      {children}
    </div>
  )
}

export function Header({ title, backBtn, right }: { title: string; backBtn?: boolean; right?: ReactNode }) {
  return (
    <header className="pt-safe sticky top-0 z-20 bg-bg/95 backdrop-blur">
      <div className="flex min-h-14 items-center gap-2 px-3">
        {backBtn && (
          <button onClick={back} className="-ml-1 h-12 w-12 rounded-full text-2xl text-muted active:bg-card2" aria-label="Назад">
            ‹
          </button>
        )}
        <h1 className="flex-1 truncate text-xl font-bold">{title}</h1>
        {right}
      </div>
    </header>
  )
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-xl space-y-3 px-3 pb-44 pt-2">{children}</div>
}

/**
 * Numeric text field. Keeps the raw string while typing (so "72." or "" are allowed)
 * and reports a number only when it parses.
 */
export function NumField({
  value, onChange, placeholder, className = '', step, allowEmpty,
}: {
  value: number | null | undefined
  onChange: (v: number | null) => void
  placeholder?: string
  className?: string
  step?: 'int' | 'dec'
  allowEmpty?: boolean
}) {
  const fmt = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '' : String(v))
  const [raw, setRaw] = useState(fmt(value))
  useEffect(() => {
    const parsed = parseFloat(raw.replace(',', '.'))
    if (value !== parsed && !(value == null && raw === '')) setRaw(fmt(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      inputMode={step === 'int' ? 'numeric' : 'decimal'}
      value={raw}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const v = e.target.value.replace(',', '.')
        if (!/^\d*\.?\d*$/.test(v)) return
        setRaw(v)
        if (v === '') onChange(allowEmpty ? null : 0)
        else if (!v.endsWith('.')) onChange(parseFloat(v))
      }}
      className={`h-12 w-full rounded-lg bg-card2 text-center text-lg outline-none focus:ring-2 focus:ring-accent ${className}`}
    />
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-muted">{label}</span>
      {children}
    </label>
  )
}

export const inputCls = 'h-12 w-full rounded-lg bg-card2 px-3 text-base outline-none focus:ring-2 focus:ring-accent'

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button onClick={() => onChange(!checked)} className="flex min-h-12 w-full items-center justify-between gap-3 text-left">
      <span>{label}</span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-accent' : 'bg-line'}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${checked ? 'left-[1.375rem]' : 'left-0.5'}`} />
      </span>
    </button>
  )
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div className="pb-safe max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-card" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between bg-card px-4 pb-2 pt-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="h-10 w-10 rounded-full text-xl text-muted active:bg-card2" aria-label="Закрыть">
            ✕
          </button>
        </div>
        <div className="space-y-3 px-4 pb-6">{children}</div>
      </div>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-xl bg-card p-1">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={`min-h-10 flex-1 rounded-lg text-sm ${value === v ? 'bg-card2 font-semibold text-white' : 'text-muted'}`}>
          {l}
        </button>
      ))}
    </div>
  )
}

export const kg = (n: number) => `${Math.round(n * 100) / 100}`
export const tons = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} т` : `${Math.round(n)} кг`)
