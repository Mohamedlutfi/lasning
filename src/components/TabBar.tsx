import type { ReactNode } from 'react'

export interface TabDef<T extends string> {
  id: T
  label: string
  icon: ReactNode
  /** Liten siffra på fliken (t.ex. antal kvar). */
  badge?: number
  badgeTone?: 'accent' | 'alert'
}

interface Props<T extends string> {
  tabs: TabDef<T>[]
  value: T
  onChange: (id: T) => void
}

/** Flikrad längst ner. Flikarna delar bredden lika, så att en fjärde (SNABB) får plats utan ändringar. */
export function TabBar<T extends string>({ tabs, value, onChange }: Props<T>) {
  return (
    <nav className="flex shrink-0 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]" role="tablist" aria-label="Avsnitt">
      {tabs.map((t) => {
        const on = t.id === value
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={`tap relative flex h-[var(--h-tab)] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[12px] font-bold tracking-wide uppercase ${
              on ? 'text-accent' : 'text-dim'
            }`}
          >
            {on && <span className="absolute inset-x-5 top-0 h-[3px] rounded-b bg-accent" />}
            {t.icon}
            <span className="truncate">{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span
                className={`absolute top-1.5 left-1/2 ml-2.5 min-w-[20px] rounded-full px-1.5 py-0.5 text-center font-mono text-[11px] leading-none font-bold text-white ${
                  t.badgeTone === 'alert' ? 'bg-alarm' : 'bg-accent'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        )
      })}
    </nav>
  )
}
