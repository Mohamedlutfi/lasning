export type Category = 'trailer' | 'bil' | 'container'

export interface CategoryMeta {
  id: Category
  /** Text på knappen. */
  label: string
  /** Kort namn för trånga ytor (räknare). */
  short: string
  /** Fullständigt namn i listor. */
  long: string
  /** Tailwind-klasser (skrivs ut i klartext så att Tailwind hittar dem). */
  bg: string // fylld yta, svart text
  text: string // färgad text på svart
  border: string
  hex: string
  /** Mörkare ton för text på ljus bakgrund. */
  hexText: string
  selectable: boolean
}

export const CATEGORIES: CategoryMeta[] = [
  { id: 'trailer', label: 'Trailer', short: 'Trailer', long: 'Trailer', bg: 'bg-trailer text-black', text: 'text-trailer-dk', border: 'border-trailer', hex: '#F4B740', hexText: '#8f5d00', selectable: true },
  { id: 'bil', label: 'Bil', short: 'Bil', long: 'Bil', bg: 'bg-bil text-black', text: 'text-bil-dk', border: 'border-bil', hex: '#4CC9F0', hexText: '#0b6f93', selectable: true },
  { id: 'container', label: 'Container', short: 'Cont.', long: 'Container', bg: 'bg-container text-black', text: 'text-container-dk', border: 'border-container', hex: '#F08A4B', hexText: '#b8480f', selectable: true },
]

export const SELECTABLE_CATEGORIES = CATEGORIES.filter((c) => c.selectable)

export const CATEGORY_BY_ID: Record<Category, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<Category, CategoryMeta>

export const DEFAULT_CATEGORY: Category = 'trailer'

/**
 * Vilken kategori ett nytt nummer får:
 * containernummer alltid Container, annars det numret haft förut, annars den aktiva.
 */
export function pickCategory(kind: 'plate' | 'container', remembered: Category | undefined, active: Category): Category {
  if (kind === 'container') return 'container'
  return remembered ?? active
}
