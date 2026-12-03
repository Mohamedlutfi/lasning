import { useState } from 'react'
import { CATEGORY_BY_ID } from '../lib/categories'
import type { Entry } from '../data/types'
import type { Category } from '../lib/categories'
import { CategoryBar } from './CategoryBar'
import { Modal } from './Modal'

interface Props {
  entry: Entry
  onSetCategory: (c: Category) => void
  onDelete: () => void
  onClose: () => void
}

/** Byt kategori eller ta bort ett nummer. */
export function EntryActions({ entry, onSetCategory, onDelete, onClose }: Props) {
  const [confirm, setConfirm] = useState(false)
  return (
    <Modal onClose={onClose}>
      <div className="space-y-4 p-4">
        <div className="text-center">
          <div className="font-mono text-[var(--fs-plate)] leading-none font-bold">{entry.plate}</div>
          <div className={`mt-1 text-[18px] font-bold ${CATEGORY_BY_ID[entry.category].text}`}>
            {CATEGORY_BY_ID[entry.category].long}
          </div>
        </div>
        <CategoryBar
          value={entry.category}
          onChange={(c) => {
            onSetCategory(c)
            onClose()
          }}
        />
        {confirm ? (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setConfirm(false)} className="tap btn-ghost h-[var(--h-main)] text-[length:var(--fs-btn)]">
              Avbryt
            </button>
            <button
              onClick={() => {
                onDelete()
                onClose()
              }}
              className="tap h-[var(--h-main)] rounded-[var(--radius)] bg-alarm text-[length:var(--fs-btn)] font-bold text-white"
            >
              Ja, ta bort
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setConfirm(true)} className="tap h-[var(--h-main)] rounded-[var(--radius)] border border-alarm/60 text-[length:var(--fs-btn)] font-bold text-alarm">
              Ta bort
            </button>
            <button onClick={onClose} className="btn-primary tap h-[var(--h-main)] text-[length:var(--fs-btn)]">
              Klar
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
