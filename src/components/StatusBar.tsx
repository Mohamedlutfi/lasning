import { BackIcon, ShareIcon } from './Icons'

interface Props {
  mode: 'auto' | 'pause' | 'loading' | 'error'
  /** Vilken läsare som används i autoläget. */
  engine: 'ai' | 'ocr'
  count: number
  onBack: () => void
  onShare: () => void
  onOpenList: () => void
}

const MODE = {
  auto: { text: 'text-ok', dot: 'bg-ok pulse-dot' },
  loading: { text: 'text-dim', dot: 'bg-dim pulse-dot' },
  error: { text: 'text-alarm', dot: 'bg-alarm' },
  pause: { text: 'text-trailer-dk', dot: 'bg-trailer' },
} as const

export function StatusBar({ mode, engine, count, onBack, onShare, onOpenList }: Props) {
  const m = MODE[mode]
  const label = mode === 'auto' ? (engine === 'ai' ? 'Auto · AI' : 'Auto') : mode === 'loading' ? 'Laddar' : mode === 'error' ? 'Fel' : 'Pausad'
  return (
    <div className="flex shrink-0 items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-[14px] font-bold">
      <button onClick={onBack} aria-label="Tillbaka till startsidan" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
        <BackIcon size={24} />
      </button>

      <div className={`surface flex h-[var(--h-bar)] shrink-0 items-center gap-2 px-3.5 whitespace-nowrap ${m.text}`}>
        <span className={`inline-block h-2.5 w-2.5 rounded-full ${m.dot}`} />
        {label}
      </div>

      <button onClick={onOpenList} className="surface tap flex h-[var(--h-bar)] min-w-0 flex-1 items-center justify-center gap-2">
        <span key={count} className="bump inline-block font-mono text-[22px] leading-none font-extrabold text-fg">
          {count}
        </span>
        <span className="truncate text-dim">skannade</span>
      </button>

      <button onClick={onShare} aria-label="Dela med vakten" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
        <ShareIcon size={22} />
      </button>
    </div>
  )
}
