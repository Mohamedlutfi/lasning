/**
 * Fasta fordon som markeras i fliken SNABB (på plats / ej här). De jämförs inte med papperslistan.
 * Ändra listan här – inga komponenter behöver röras. `id` måste vara stabilt (det sparas), `label` är visningsnamnet.
 *
 * group + n gör att sammanfattningen kan skriva "Epoq 1–4, 6". Fordon utan n (t.ex. Tip-trailer) skrivs för sig.
 */
export interface FixedVehicle {
  id: string
  label: string
  /** Fordon i samma grupp slås ihop i sammanfattningen. */
  group: string
  /** Löpnummer inom gruppen (för intervall som "1–4, 6"). */
  n?: number
}

export const FIXED_VEHICLES: FixedVehicle[] = [
  { id: 'epoq-1', label: 'Epoq 1', group: 'Epoq', n: 1 },
  { id: 'epoq-2', label: 'Epoq 2', group: 'Epoq', n: 2 },
  { id: 'epoq-3', label: 'Epoq 3', group: 'Epoq', n: 3 },
  { id: 'epoq-4', label: 'Epoq 4', group: 'Epoq', n: 4 },
  { id: 'epoq-5', label: 'Epoq 5', group: 'Epoq', n: 5 },
  { id: 'epoq-6', label: 'Epoq 6', group: 'Epoq', n: 6 },
  { id: 'tip', label: 'Tip-trailer', group: 'Tip-trailer' },
]
