import Dexie, { liveQuery, type EntityTable } from 'dexie'
import type { Store } from './store'
import type {
  AddResult,
  CheckAction,
  CheckMark,
  Entry,
  KnownPlate,
  PairDecisionRow,
  PaperItem,
  PaperMode,
  QuickMark,
  QuickState,
  Session,
  SessionSummary,
  Unsubscribe,
} from './types'
import { SessionClosedError } from './types'
import type { Snapshot } from './snapshot'
import type { Category } from '../lib/categories'
import { sessionName } from '../lib/format'
import { normalize } from '../lib/plates'

export class AppDb extends Dexie {
  sessions!: EntityTable<Session, 'id'>
  entries!: EntityTable<Entry, 'id'>
  known!: EntityTable<KnownPlate, 'plate'>
  paper!: EntityTable<PaperItem, 'id'>
  checks!: EntityTable<CheckMark, 'id'>
  decisions!: EntityTable<PairDecisionRow, 'id'>
  quick!: EntityTable<QuickMark, 'id'>

  constructor(name = 'lasning') {
    super(name)
    this.version(1).stores({
      sessions: 'id, createdAt',
      // Unikt index på [sessionId+plate] garanterar att det aldrig blir dubbletter, oavsett vem som skriver.
      entries: 'id, sessionId, &[sessionId+plate], createdAt',
      known: 'plate',
    })
    // v2: kategorin "Posten" togs bort. Befintliga poster flyttas till Trailer.
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        const legacy = (c: string) => c === 'posten'
        await tx.table('entries').toCollection().modify((e: { category: string }) => {
          if (legacy(e.category)) e.category = 'trailer'
        })
        await tx.table('known').toCollection().modify((k: { category: string }) => {
          if (legacy(k.category)) k.category = 'trailer'
        })
      })
    // v3: pappers-lista, bockar och par-beslut för jämförelsen. Unika index så att inget kan dubbleras.
    this.version(3).stores({
      paper: 'id, sessionId, &[sessionId+plate]',
      checks: 'id, sessionId, &[sessionId+action+plate]',
      decisions: 'id, sessionId, &[sessionId+scanned+paper]',
    })
    // v4: snabbcheck av fasta fordon. Epoq/TIP som tidigare lades i listan flyttas hit (på plats) och tas bort ur listan.
    this.version(4)
      .stores({ quick: 'id, sessionId, &[sessionId+key]' })
      .upgrade(async (tx) => {
        const keyOf = (plate: string) => (/^EPOQ ?(\d)$/.test(plate) ? `epoq-${plate.replace(/\D/g, '')}` : plate === 'TIP TRAILER' ? 'tip' : null)
        const now = Date.now()
        const moved: { id: string; sessionId: string; key: string; state: 'here'; updatedAt: number }[] = []
        await tx.table('entries').toCollection().modify((e: { id: string; sessionId: string; plate: string; category: string }, ref) => {
          const key = e.category === 'epoq' || e.category === 'tip' ? keyOf(e.plate) : null
          if (key) {
            moved.push({ id: crypto.randomUUID(), sessionId: e.sessionId, key, state: 'here', updatedAt: now })
            delete (ref as { value?: unknown }).value // tar bort raden
          }
        })
        if (moved.length) await tx.table('quick').bulkPut(moved)
        await tx.table('known').toCollection().modify((k: { category: string }, ref) => {
          if (k.category === 'epoq' || k.category === 'tip') delete (ref as { value?: unknown }).value
        })
      })
    // v5 (tidigare synk) lade till tabellerna outbox/shares. Appen har ingen server längre: v6 tar bort dem.
    this.version(5).stores({
      outbox: 'id, sessionId, at',
      shares: 'sessionId',
    })
    this.version(6).stores({ outbox: null, shares: null })
  }
}

export class DexieStore implements Store {
  private db: AppDb
  constructor(dbName?: string) {
    this.db = new AppDb(dbName)
  }

  // ---------------------------------------------------------------------------------------
  // Låsningar
  // ---------------------------------------------------------------------------------------

  watchSessions(cb: (s: SessionSummary[]) => void): Unsubscribe {
    const sub = liveQuery(async () => {
      const sessions = await this.db.sessions.orderBy('createdAt').reverse().toArray()
      return Promise.all(
        sessions.map(async (s) => ({
          ...s,
          count: await this.db.entries.where('sessionId').equals(s.id).count(),
        })),
      )
    }).subscribe({ next: cb, error: (e) => console.error('watchSessions', e) })
    return () => sub.unsubscribe()
  }

  getSession(id: string) {
    return this.db.sessions.get(id)
  }

  watchSession(id: string, cb: (s: Session | undefined) => void): Unsubscribe {
    const sub = liveQuery(() => this.db.sessions.get(id)).subscribe({ next: cb, error: (e) => console.error('watchSession', e) })
    return () => sub.unsubscribe()
  }

  async createSession(now = new Date()): Promise<Session> {
    const t = now.getTime()
    const session: Session = { id: crypto.randomUUID(), name: sessionName(now), createdAt: t, updatedAt: t }
    await this.db.sessions.add(session)
    return session
  }

  async endSession(id: string) {
    await this.db.transaction('rw', [this.db.sessions], async () => {
      const now = Date.now()
      await this.db.sessions.update(id, { endedAt: now, updatedAt: now })
    })
  }

  async reopenSession(id: string) {
    await this.db.transaction('rw', [this.db.sessions], async () => {
      await this.db.sessions.update(id, { endedAt: undefined, updatedAt: Date.now() })
    })
  }

  /** Avslutade låsningar är skrivskyddade. */
  private async assertOpen(sessionId: string) {
    if ((await this.db.sessions.get(sessionId))?.endedAt) throw new SessionClosedError()
  }

  async deleteSession(id: string) {
    const { sessions, entries, paper, checks, decisions, quick } = this.db
    await this.db.transaction('rw', [sessions, entries, paper, checks, decisions, quick], async () => {
      for (const t of [entries, paper, checks, decisions, quick]) await t.where('sessionId').equals(id).delete()
      await sessions.delete(id)
    })
  }

  // ---------------------------------------------------------------------------------------
  // Skannade nummer
  // ---------------------------------------------------------------------------------------

  watchEntries(sessionId: string, cb: (e: Entry[]) => void): Unsubscribe {
    const sub = liveQuery(() => this.db.entries.where('sessionId').equals(sessionId).sortBy('createdAt')).subscribe({
      next: cb,
      error: (e) => console.error('watchEntries', e),
    })
    return () => sub.unsubscribe()
  }

  async addEntry(sessionId: string, plate: string, category: Category): Promise<AddResult> {
    await this.assertOpen(sessionId)
    const find = () => this.db.entries.where('[sessionId+plate]').equals([sessionId, plate]).first()
    try {
      return await this.db.transaction('rw', [this.db.entries, this.db.known], async (): Promise<AddResult> => {
        const existing = await find()
        if (existing) return { status: 'exists', entry: existing }
        const now = Date.now()
        const entry: Entry = { id: crypto.randomUUID(), sessionId, plate, category, createdAt: now, updatedAt: now }
        await this.db.entries.add(entry)
        await this.db.known.put({ plate, category, updatedAt: now })
        return { status: 'added', entry }
      })
    } catch (e) {
      // Om en annan skrivning hann före: unika indexet stoppar dubbletten.
      if ((e as Error)?.name === 'ConstraintError') {
        const existing = await find()
        if (existing) return { status: 'exists', entry: existing }
      }
      throw e
    }
  }

  async setEntryCategory(entryId: string, category: Category) {
    const owner = await this.db.entries.get(entryId)
    if (owner) await this.assertOpen(owner.sessionId)
    await this.db.transaction('rw', [this.db.entries, this.db.known], async () => {
      const entry = await this.db.entries.get(entryId)
      if (!entry) return
      const now = Date.now()
      await this.db.entries.update(entryId, { category, updatedAt: now })
      await this.db.known.put({ plate: entry.plate, category, updatedAt: now })
    })
  }

  async deleteEntry(entryId: string) {
    const owner = await this.db.entries.get(entryId)
    if (owner) await this.assertOpen(owner.sessionId)
    await this.db.transaction('rw', [this.db.entries], async () => {
      const entry = await this.db.entries.get(entryId)
      if (!entry) return
      await this.db.entries.delete(entryId)
    })
  }

  async getKnownCategory(plate: string) {
    return (await this.db.known.get(plate))?.category
  }

  async renameEntryPlate(entryId: string, newPlate: string) {
    const owner = await this.db.entries.get(entryId)
    if (owner) await this.assertOpen(owner.sessionId)
    await this.db.transaction('rw', [this.db.entries, this.db.known], async () => {
      const entry = await this.db.entries.get(entryId)
      if (!entry || entry.plate === newPlate) return
      const clash = await this.db.entries.where('[sessionId+plate]').equals([entry.sessionId, newPlate]).first()
      const now = Date.now()
      if (clash) {
        await this.db.entries.delete(entryId)
        return
      }
      await this.db.entries.update(entryId, { plate: newPlate, updatedAt: now })
      await this.db.known.put({ plate: newPlate, category: entry.category, updatedAt: now })
    })
  }

  // ---------------------------------------------------------------------------------------
  // Pappers-listan
  // ---------------------------------------------------------------------------------------

  watchPaper(sessionId: string, cb: (items: PaperItem[]) => void): Unsubscribe {
    const sub = liveQuery(async () => (await this.db.paper.where('sessionId').equals(sessionId).toArray()).sort((a, b) => a.plate.localeCompare(b.plate))).subscribe({
      next: cb,
      error: (e) => console.error('watchPaper', e),
    })
    return () => sub.unsubscribe()
  }

  async savePaper(sessionId: string, plates: string[], mode: PaperMode) {
    await this.assertOpen(sessionId)
    const unique = [...new Set(plates.map(normalize).filter(Boolean))]
    return this.db.transaction('rw', [this.db.paper], async () => {
      const now = Date.now()
      if (mode === 'replace') {
        await this.db.paper.where('sessionId').equals(sessionId).delete()
      }
      const existing = new Set((await this.db.paper.where('sessionId').equals(sessionId).toArray()).map((p) => p.plate))
      const fresh = unique.filter((p) => !existing.has(p))
      await this.db.paper.bulkAdd(fresh.map((plate) => ({ id: crypto.randomUUID(), sessionId, plate, createdAt: now, updatedAt: now })))
      return { added: fresh.length }
    })
  }

  async removePaperItem(id: string) {
    const owner = await this.db.paper.get(id)
    if (owner) await this.assertOpen(owner.sessionId)
    await this.db.transaction('rw', [this.db.paper], async () => {
      const row = await this.db.paper.get(id)
      if (!row) return
      await this.db.paper.delete(id)
    })
  }

  async clearPaper(sessionId: string) {
    await this.assertOpen(sessionId)
    await this.db.transaction('rw', [this.db.paper], async () => {
      await this.db.paper.where('sessionId').equals(sessionId).delete()
    })
  }

  // ---------------------------------------------------------------------------------------
  // Jämförelsens tillstånd
  // ---------------------------------------------------------------------------------------

  watchChecks(sessionId: string, cb: (checks: CheckMark[]) => void): Unsubscribe {
    const sub = liveQuery(() => this.db.checks.where('sessionId').equals(sessionId).toArray()).subscribe({ next: cb, error: (e) => console.error('watchChecks', e) })
    return () => sub.unsubscribe()
  }

  async setCheck(sessionId: string, action: CheckAction, plate: string, done: boolean) {
    await this.assertOpen(sessionId)
    await this.db.transaction('rw', [this.db.checks], async () => {
      const row = await this.db.checks.where('[sessionId+action+plate]').equals([sessionId, action, plate]).first()
      const now = Date.now()
      if (row) await this.db.checks.update(row.id, { done, updatedAt: now })
      else await this.db.checks.add({ id: crypto.randomUUID(), sessionId, action, plate, done, updatedAt: now })
    })
  }

  watchDecisions(sessionId: string, cb: (rows: PairDecisionRow[]) => void): Unsubscribe {
    const sub = liveQuery(() => this.db.decisions.where('sessionId').equals(sessionId).toArray()).subscribe({ next: cb, error: (e) => console.error('watchDecisions', e) })
    return () => sub.unsubscribe()
  }

  async markDifferent(sessionId: string, scanned: string, paper: string) {
    await this.assertOpen(sessionId)
    await this.db.transaction('rw', [this.db.decisions], async () => {
      const row = await this.db.decisions.where('[sessionId+scanned+paper]').equals([sessionId, scanned, paper]).first()
      if (!row) await this.db.decisions.add({ id: crypto.randomUUID(), sessionId, scanned, paper, createdAt: Date.now() })
    })
  }

  // ---------------------------------------------------------------------------------------
  // Snabbcheck
  // ---------------------------------------------------------------------------------------

  watchQuick(sessionId: string, cb: (marks: QuickMark[]) => void): Unsubscribe {
    const sub = liveQuery(() => this.db.quick.where('sessionId').equals(sessionId).toArray()).subscribe({ next: cb, error: (e) => console.error('watchQuick', e) })
    return () => sub.unsubscribe()
  }

  async setQuick(sessionId: string, key: string, state: QuickState | null) {
    await this.assertOpen(sessionId)
    await this.db.transaction('rw', [this.db.quick], async () => {
      const row = await this.db.quick.where('[sessionId+key]').equals([sessionId, key]).first()
      const now = Date.now()
      if (state === null) {
        if (row) await this.db.quick.delete(row.id)
        return
      }
      if (row) await this.db.quick.update(row.id, { state, updatedAt: now })
      else await this.db.quick.add({ id: crypto.randomUUID(), sessionId, key, state, updatedAt: now })
    })
  }

  async setQuickMany(sessionId: string, keys: string[], state: QuickState) {
    await this.assertOpen(sessionId)
    await this.db.transaction('rw', [this.db.quick], async () => {
      const now = Date.now()
      for (const key of keys) {
        const row = await this.db.quick.where('[sessionId+key]').equals([sessionId, key]).first()
        if (row) await this.db.quick.update(row.id, { state, updatedAt: now })
        else await this.db.quick.add({ id: crypto.randomUUID(), sessionId, key, state, updatedAt: now })
      }
    })
  }

  async clearQuick(sessionId: string) {
    await this.assertOpen(sessionId)
    await this.db.transaction('rw', [this.db.quick], async () => {
      await this.db.quick.where('sessionId').equals(sessionId).delete()
    })
  }

  // ---------------------------------------------------------------------------------------
  // Säkerhetskopia och överföring mellan telefoner (ingen server)
  // ---------------------------------------------------------------------------------------

  async exportSession(sessionId: string): Promise<Snapshot> {
    const { sessions, entries, paper, checks, decisions, quick } = this.db
    const session = await sessions.get(sessionId)
    if (!session) throw new Error('Låsningen finns inte')
    const [e, p, c, d, q] = await Promise.all([
      entries.where('sessionId').equals(sessionId).sortBy('createdAt'),
      paper.where('sessionId').equals(sessionId).toArray(),
      checks.where('sessionId').equals(sessionId).toArray(),
      decisions.where('sessionId').equals(sessionId).toArray(),
      quick.where('sessionId').equals(sessionId).toArray(),
    ])
    return {
      v: 1,
      app: 'lasning',
      name: session.name,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      savedAt: Date.now(),
      entries: e.map((x) => ({ plate: x.plate, category: x.category, createdAt: x.createdAt })),
      paper: p.map((x) => x.plate).sort(),
      checks: c.map((x) => ({ action: x.action, plate: x.plate, done: x.done })),
      decisions: d.map((x) => ({ scanned: x.scanned, paper: x.paper })),
      quick: q.map((x) => ({ key: x.key, state: x.state })),
    }
  }

  async importSnapshot(snap: Snapshot, into?: string): Promise<{ id: string; added: number }> {
    const { sessions, entries, paper, checks, decisions, quick, known } = this.db
    if (into) await this.assertOpen(into)
    return this.db.transaction('rw', [sessions, entries, paper, checks, decisions, quick, known], async () => {
      const now = Date.now()
      let sid = into
      if (!sid) {
        sid = crypto.randomUUID()
        await sessions.add({ id: sid, name: snap.name, createdAt: snap.createdAt, updatedAt: now, endedAt: snap.endedAt })
      }
      const id = sid
      let added = 0
      // Nummer som redan finns lämnas orörda (unika index = inga dubbletter).
      const have = new Set((await entries.where('sessionId').equals(id).toArray()).map((x) => x.plate))
      for (const e of snap.entries) {
        if (have.has(e.plate)) continue
        have.add(e.plate)
        await entries.add({ id: crypto.randomUUID(), sessionId: id, plate: e.plate, category: e.category, createdAt: e.createdAt, updatedAt: now })
        await known.put({ plate: e.plate, category: e.category, updatedAt: now })
        added++
      }
      const havePaper = new Set((await paper.where('sessionId').equals(id).toArray()).map((x) => x.plate))
      for (const plate of snap.paper) {
        if (havePaper.has(plate)) continue
        havePaper.add(plate)
        await paper.add({ id: crypto.randomUUID(), sessionId: id, plate, createdAt: now, updatedAt: now })
      }
      // Bock: "klar" vinner över "inte klar", så att en kollega aldrig av misstag ångrar ett jobb som är gjort.
      for (const c of snap.checks) {
        const row = await checks.where('[sessionId+action+plate]').equals([id, c.action, c.plate]).first()
        if (!row) await checks.add({ id: crypto.randomUUID(), sessionId: id, action: c.action, plate: c.plate, done: c.done, updatedAt: now })
        else if (c.done && !row.done) await checks.update(row.id, { done: true, updatedAt: now })
      }
      for (const d of snap.decisions) {
        const row = await decisions.where('[sessionId+scanned+paper]').equals([id, d.scanned, d.paper]).first()
        if (!row) await decisions.add({ id: crypto.randomUUID(), sessionId: id, scanned: d.scanned, paper: d.paper, createdAt: now })
      }
      for (const q of snap.quick) {
        const row = await quick.where('[sessionId+key]').equals([id, q.key]).first()
        if (!row) await quick.add({ id: crypto.randomUUID(), sessionId: id, key: q.key, state: q.state, updatedAt: now })
        else if (q.state === 'here' && row.state !== 'here') await quick.update(row.id, { state: 'here', updatedAt: now })
      }
      return { id, added }
    })
  }
}
