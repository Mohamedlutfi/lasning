/**
 * Datalagrets gränssnitt. Komponenterna importerar BARA härifrån – aldrig Dexie.
 * Allt sparas lokalt i telefonen (IndexedDB). Ingen server behövs.
 */
import type { Category } from '../lib/categories'
import type { AddResult, CheckAction, CheckMark, Entry, PairDecisionRow, PaperItem, PaperMode, QuickMark, QuickState, Session, SessionSummary, Unsubscribe } from './types'
import { DexieStore } from './dexieStore'
import type { Snapshot } from './snapshot'

export interface Store {
  /** Prenumererar på alla låsningar (nyast först). Anropar cb direkt och vid varje ändring. */
  watchSessions(cb: (sessions: SessionSummary[]) => void): Unsubscribe
  /** Prenumererar på en låsnings nummer (äldst först). */
  watchEntries(sessionId: string, cb: (entries: Entry[]) => void): Unsubscribe
  getSession(id: string): Promise<Session | undefined>
  watchSession(id: string, cb: (session: Session | undefined) => void): Unsubscribe
  /** Avslutar låsningen: all ändring avvisas (SessionClosedError) tills den öppnas igen. */
  endSession(id: string): Promise<void>
  reopenSession(id: string): Promise<void>
  /** Skapar en låsning med datum och tid som namn. */
  createSession(now?: Date): Promise<Session>
  deleteSession(id: string): Promise<void>
  /**
   * Lägger till ett nummer. Dubbletter är omöjliga: finns numret redan i låsningen
   * returneras status 'exists' och ingenting ändras.
   */
  addEntry(sessionId: string, plate: string, category: Category): Promise<AddResult>
  setEntryCategory(entryId: string, category: Category): Promise<void>
  deleteEntry(entryId: string): Promise<void>
  /** Kategorin ett nummer haft tidigare (över alla låsningar). */
  getKnownCategory(plate: string): Promise<Category | undefined>
  /**
   * Rättar ett skannat nummer (SAMMA i jämförelsen). Finns det rättade numret redan i låsningen
   * tas det felaktiga bort i stället, så att det aldrig blir dubbletter.
   */
  renameEntryPlate(entryId: string, newPlate: string): Promise<void>

  // --- Pappers-listan (från webbtools) ---------------------------------------------------
  watchPaper(sessionId: string, cb: (items: PaperItem[]) => void): Unsubscribe
  /** Sparar nummer på pappers-listan. 'replace' tömmer listan först. Dubbletter räknas en gång. */
  savePaper(sessionId: string, plates: string[], mode: PaperMode): Promise<{ added: number }>
  removePaperItem(id: string): Promise<void>
  clearPaper(sessionId: string): Promise<void>

  // --- Jämförelsens tillstånd -----------------------------------------------------------
  watchChecks(sessionId: string, cb: (checks: CheckMark[]) => void): Unsubscribe
  setCheck(sessionId: string, action: CheckAction, plate: string, done: boolean): Promise<void>
  watchDecisions(sessionId: string, cb: (rows: PairDecisionRow[]) => void): Unsubscribe
  markDifferent(sessionId: string, scanned: string, paper: string): Promise<void>

  // --- Snabbcheck av fasta fordon (jämförs inte med papperslistan) --------------------------
  watchQuick(sessionId: string, cb: (marks: QuickMark[]) => void): Unsubscribe
  /** state null = avmarkera. */
  setQuick(sessionId: string, key: string, state: QuickState | null): Promise<void>
  setQuickMany(sessionId: string, keys: string[], state: QuickState): Promise<void>
  clearQuick(sessionId: string): Promise<void>

  // --- Säkerhetskopia och överföring (fil/länk, ingen server) --------------------------------
  exportSession(sessionId: string): Promise<Snapshot>
  /** Skapar en ny låsning av ögonblicksbilden, eller slår ihop den med `into`. Nummer som redan finns dubbleras aldrig. */
  importSnapshot(snap: Snapshot, into?: string): Promise<{ id: string; added: number }>
}

export const store: Store = new DexieStore()
