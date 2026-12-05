import { SELECTABLE_CATEGORIES, type Category } from '../lib/categories'
import { feedbackTap } from '../lib/feedback'

interface Props {
  value: Category | null
  onChange: (c: Category) => void
  /** Låsta kategorier visas nedtonade (t.ex. när containernummer alltid blir Container). */
  disabled?: Category[]
}

/** Segmenterad kategoriväljare. Vald kategori fylls med sin färg. */
export function CategoryBar({ value, onChange, disabled = [] }: Props) {
  return (
    <div className="grid grid-cols-3 gap-1.5 rounded-[var(--radius)] border border-line bg-ink p-1" role="radiogroup" aria-label="Kategori">
      {SELECTABLE_CATEGORIES.map((c) => {
        const selected = value === c.id
        const off = disabled.includes(c.id)
        return (
          <button
            key={c.id}
            role="radio"
            aria-checked={selected}
            disabled={off}
            onClick={() => {
              feedbackTap()
              onChange(c.id)
            }}
            style={selected ? { background: c.hex, color: '#0f172a' } : { color: c.hexText }}
            className={`tap h-[var(--h-cat)] rounded-[10px] text-[length:var(--fs-btn)] font-bold ${selected ? '' : 'bg-transparent'} ${off ? 'opacity-30' : ''}`}
          >
            {c.label}
          </button>
        )
      })}
    </div>
  )
}
