import type { ReactNode } from 'react'

/** Överlagring. `align` styr om panelen sitter nere (tumzon) eller uppe (när tangentbord behövs). */
export function Modal({
  children,
  onClose,
  align = 'bottom',
}: {
  children: ReactNode
  onClose: () => void
  align?: 'bottom' | 'top'
}) {
  return (
    <div className={`fixed inset-0 z-50 flex ${align === 'bottom' ? 'items-end' : 'items-start'} bg-slate-900/45`} onClick={onClose}>
      <div
        className={`sheet-up surface max-h-full w-full overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] ${
          align === 'bottom' ? 'rounded-b-none border-b-0' : 'rounded-t-none border-t-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}
