import type { Category } from '../lib/categories'

/** Alla poster har UUID + tidsstämplar så att de är entydiga vid överföring mellan telefoner. */
export interface Session {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  /** Satt när låsningen är avslutad (skrivskyddad). Går att öppna igen. */
  endedAt?: number
}

export interface SessionSummary extends Session {
  count: number
}

export interface Entry {
  id: string
  sessionId: string
  /** Normaliserat nummer (versaler, utan mellanslag). Unikt per låsning. */
  plate: string
  category: Category
  createdAt: number
  updatedAt: number
}

/** Kategori ett nummer senast haft (används för automatisk kategori nästa gång). */
export interface KnownPlate {
  plate: string
  category: Category
  updatedAt: number
}

export type AddResult = { status: 'added'; entry: Entry } | { status: 'exists'; entry: Entry }

export type Unsubscribe = () => void

/** Ett nummer på pappers-listan (webbtools). Unikt per låsning. */
export interface PaperItem {
  id: string
  sessionId: string
  /** Normaliserat nummer. */
  plate: string
  createdAt: number
  updatedAt: number
}

export type CheckAction = 'in' | 'out'

/** Bock på en rad i jämförelsen: numret är klart i webbtools. */
export interface CheckMark {
  id: string
  sessionId: string
  action: CheckAction
  plate: string
  done: boolean
  updatedAt: number
}

/** Användaren har markerat ett läsfel-par som OLIKA (ska vara ett IN och ett UT). */
export interface PairDecisionRow {
  id: string
  sessionId: string
  scanned: string
  paper: string
  createdAt: number
}

export type PaperMode = 'add' | 'replace'

export type QuickState = 'here' | 'absent'

/** Snabbcheck av ett fast fordon (Epoq, Tip-trailer …). Ingen rad = ej markerad. */
export interface QuickMark {
  id: string
  sessionId: string
  /** Fordonets id i src/config/fixedVehicles.ts */
  key: string
  state: QuickState
  updatedAt: number
}

/** Kastas när man försöker ändra en avslutad låsning. */
export class SessionClosedError extends Error {
  constructor() {
    super('session-closed')
    this.name = 'SessionClosedError'
  }
}
