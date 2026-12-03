import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { DexieStore } from './dexieStore'
import type { CheckMark, Entry, PairDecisionRow, PaperItem, QuickMark, SessionSummary } from './types'

let n = 0
const fresh = () => new DexieStore(`test-${n++}`)
const snapshot = <T,>(watch: (cb: (v: T) => void) => () => void) =>
  new Promise<T>((resolve) => {
    const un = watch((v) => {
      resolve(v)
      queueMicrotask(un)
    })
  })

describe('DexieStore', () => {
  it('skapar låsning med datum och tid som namn', async () => {
    const s = fresh()
    const session = await s.createSession(new Date(2026, 11, 3, 22, 14))
    expect(session.name).toBe('tors 3 dec 22:14')
    expect((await s.getSession(session.id))?.id).toBe(session.id)
  })

  it('lägger till och räknar nummer', async () => {
    const s = fresh()
    const a = await s.createSession()
    expect((await s.addEntry(a.id, 'ABC123', 'bil')).status).toBe('added')
    const list = await snapshot<SessionSummary[]>((cb) => s.watchSessions(cb))
    expect(list[0].count).toBe(1)
  })

  it('ger aldrig dubbletter, inte ens vid samtidiga skrivningar', async () => {
    const s = fresh()
    const a = await s.createSession()
    const results = await Promise.all(Array.from({ length: 8 }, () => s.addEntry(a.id, 'ABC123', 'bil')))
    expect(results.filter((r) => r.status === 'added')).toHaveLength(1)
    expect(results.filter((r) => r.status === 'exists')).toHaveLength(7)
    expect(await snapshot<Entry[]>((cb) => s.watchEntries(a.id, cb))).toHaveLength(1)
  })

  it('samma nummer får finnas i olika låsningar', async () => {
    const s = fresh()
    const a = await s.createSession()
    const b = await s.createSession()
    expect((await s.addEntry(a.id, 'ABC123', 'bil')).status).toBe('added')
    expect((await s.addEntry(b.id, 'ABC123', 'bil')).status).toBe('added')
  })

  it('kommer ihåg kategori över låsningar och när den ändras', async () => {
    const s = fresh()
    const a = await s.createSession()
    expect(await s.getKnownCategory('TCP769')).toBeUndefined()
    const { entry } = await s.addEntry(a.id, 'TCP769', 'trailer')
    expect(await s.getKnownCategory('TCP769')).toBe('trailer')
    await s.setEntryCategory(entry.id, 'container')
    expect(await s.getKnownCategory('TCP769')).toBe('container')
  })

  it('tar bort nummer och låsning (med alla nummer)', async () => {
    const s = fresh()
    const a = await s.createSession()
    const { entry } = await s.addEntry(a.id, 'ABC123', 'bil')
    await s.addEntry(a.id, 'XYZ789', 'bil')
    await s.deleteEntry(entry.id)
    expect(await snapshot<Entry[]>((cb) => s.watchEntries(a.id, cb))).toHaveLength(1)
    await s.deleteSession(a.id)
    expect(await s.getSession(a.id)).toBeUndefined()
    expect(await snapshot<Entry[]>((cb) => s.watchEntries(a.id, cb))).toHaveLength(0)
    // Efter borttagning kan numret läggas till igen i en ny låsning
    const b = await s.createSession()
    expect((await s.addEntry(b.id, 'ABC123', 'bil')).status).toBe('added')
  })

  it('migrerar den borttagna kategorin "posten" till trailer', async () => {
    const name = `test-mig-${n++}`
    const old = new Dexie(name)
    old.version(1).stores({ sessions: 'id, createdAt', entries: 'id, sessionId, &[sessionId+plate], createdAt', known: 'plate' })
    await old.table('sessions').add({ id: 's1', name: 'x', createdAt: 1, updatedAt: 1 })
    await old.table('entries').add({ id: 'e1', sessionId: 's1', plate: 'ABC123', category: 'posten', createdAt: 1, updatedAt: 1 })
    await old.table('known').put({ plate: 'ABC123', category: 'posten', updatedAt: 1 })
    old.close()
    const s = new DexieStore(name)
    expect(await s.getKnownCategory('ABC123')).toBe('trailer')
    expect((await snapshot<Entry[]>((cb) => s.watchEntries('s1', cb)))[0].category).toBe('trailer')
  })

  describe('pappers-lista och jämförelse', () => {
    it('sparar, lägger till utan dubbletter, ersätter och rensar', async () => {
      const s = fresh()
      const a = await s.createSession()
      expect(await s.savePaper(a.id, ['tcp 769', 'FL4199', 'TCP769'], 'add')).toEqual({ added: 2 })
      expect(await s.savePaper(a.id, ['FL4199', 'XYB91M'], 'add')).toEqual({ added: 1 })
      const list = await snapshot<PaperItem[]>((cb) => s.watchPaper(a.id, cb))
      expect(list.map((p) => p.plate)).toEqual(['FL4199', 'TCP769', 'XYB91M'])
      await s.savePaper(a.id, ['ZBP52B'], 'replace')
      expect((await snapshot<PaperItem[]>((cb) => s.watchPaper(a.id, cb))).map((p) => p.plate)).toEqual(['ZBP52B'])
      const [item] = await snapshot<PaperItem[]>((cb) => s.watchPaper(a.id, cb))
      await s.removePaperItem(item.id)
      expect(await snapshot<PaperItem[]>((cb) => s.watchPaper(a.id, cb))).toHaveLength(0)
      await s.savePaper(a.id, ['AAA111'], 'add')
      await s.clearPaper(a.id)
      expect(await snapshot<PaperItem[]>((cb) => s.watchPaper(a.id, cb))).toHaveLength(0)
    })

    it('pappers-listor är separata per låsning', async () => {
      const s = fresh()
      const a = await s.createSession()
      const b = await s.createSession()
      await s.savePaper(a.id, ['TCP769'], 'add')
      await s.savePaper(b.id, ['TCP769', 'FL4199'], 'add')
      expect(await snapshot<PaperItem[]>((cb) => s.watchPaper(a.id, cb))).toHaveLength(1)
    })

    it('bockar sparas och kan tas bort', async () => {
      const s = fresh()
      const a = await s.createSession()
      await s.setCheck(a.id, 'in', 'ABC123', true)
      await s.setCheck(a.id, 'in', 'ABC123', true) // samma rad, ingen dubblett
      await s.setCheck(a.id, 'out', 'ABC123', true)
      let rows = await snapshot<CheckMark[]>((cb) => s.watchChecks(a.id, cb))
      expect(rows).toHaveLength(2)
      await s.setCheck(a.id, 'in', 'ABC123', false)
      rows = await snapshot<CheckMark[]>((cb) => s.watchChecks(a.id, cb))
      expect(rows.find((r) => r.action === 'in')?.done).toBe(false)
      expect(rows.find((r) => r.action === 'out')?.done).toBe(true)
    })

    it('OLIKA sparas en gång per par', async () => {
      const s = fresh()
      const a = await s.createSession()
      await s.markDifferent(a.id, 'FL4199', 'FL4I99')
      await s.markDifferent(a.id, 'FL4199', 'FL4I99')
      expect(await snapshot<PairDecisionRow[]>((cb) => s.watchDecisions(a.id, cb))).toHaveLength(1)
    })

    it('SAMMA: rättar numret, och tar bort det felaktiga om det rättade redan finns', async () => {
      const s = fresh()
      const a = await s.createSession()
      const { entry } = await s.addEntry(a.id, 'FL4199', 'trailer')
      await s.renameEntryPlate(entry.id, 'FL4I99')
      expect((await snapshot<Entry[]>((cb) => s.watchEntries(a.id, cb))).map((e) => e.plate)).toEqual(['FL4I99'])
      expect(await s.getKnownCategory('FL4I99')).toBe('trailer')

      const x = await s.addEntry(a.id, 'ABC123', 'bil')
      const y = await s.addEntry(a.id, 'ABC1Z3', 'bil')
      await s.renameEntryPlate(y.entry.id, 'ABC123') // finns redan -> inga dubbletter
      const plates = (await snapshot<Entry[]>((cb) => s.watchEntries(a.id, cb))).map((e) => e.plate).sort()
      expect(plates).toEqual(['ABC123', 'FL4I99'])
      expect(x.status).toBe('added')
    })

    it('att ta bort en låsning tar med pappers-lista, bockar och beslut', async () => {
      const s = fresh()
      const a = await s.createSession()
      await s.savePaper(a.id, ['TCP769'], 'add')
      await s.setCheck(a.id, 'in', 'X', true)
      await s.markDifferent(a.id, 'A', 'B')
      await s.deleteSession(a.id)
      expect(await snapshot<PaperItem[]>((cb) => s.watchPaper(a.id, cb))).toHaveLength(0)
      expect(await snapshot<CheckMark[]>((cb) => s.watchChecks(a.id, cb))).toHaveLength(0)
      expect(await snapshot<PairDecisionRow[]>((cb) => s.watchDecisions(a.id, cb))).toHaveLength(0)
    })
  })

  describe('snabbcheck och avslutad låsning', () => {
    it('markerar, byter och avmarkerar ett fordon', async () => {
      const s = fresh()
      const a = await s.createSession()
      await s.setQuick(a.id, 'epoq-1', 'here')
      await s.setQuick(a.id, 'epoq-1', 'absent')
      let rows = await snapshot<QuickMark[]>((cb) => s.watchQuick(a.id, cb))
      expect(rows).toHaveLength(1)
      expect(rows[0].state).toBe('absent')
      await s.setQuick(a.id, 'epoq-1', null)
      rows = await snapshot<QuickMark[]>((cb) => s.watchQuick(a.id, cb))
      expect(rows).toHaveLength(0)
    })

    it('alla på plats och nollställ', async () => {
      const s = fresh()
      const a = await s.createSession()
      await s.setQuick(a.id, 'epoq-2', 'absent')
      await s.setQuickMany(a.id, ['epoq-1', 'epoq-2', 'tip'], 'here')
      let rows = await snapshot<QuickMark[]>((cb) => s.watchQuick(a.id, cb))
      expect(rows).toHaveLength(3)
      expect(rows.every((r) => r.state === 'here')).toBe(true)
      await s.clearQuick(a.id)
      rows = await snapshot<QuickMark[]>((cb) => s.watchQuick(a.id, cb))
      expect(rows).toHaveLength(0)
    })

    it('snabbcheck är separat per låsning och försvinner med låsningen', async () => {
      const s = fresh()
      const a = await s.createSession()
      const b = await s.createSession()
      await s.setQuick(a.id, 'tip', 'here')
      expect(await snapshot<QuickMark[]>((cb) => s.watchQuick(b.id, cb))).toHaveLength(0)
      await s.deleteSession(a.id)
      expect(await snapshot<QuickMark[]>((cb) => s.watchQuick(a.id, cb))).toHaveLength(0)
    })

    it('avslutad låsning är skrivskyddad, och kan öppnas igen', async () => {
      const s = fresh()
      const a = await s.createSession()
      const { entry } = await s.addEntry(a.id, 'ABC123', 'bil')
      await s.endSession(a.id)
      expect((await s.getSession(a.id))?.endedAt).toBeTypeOf('number')
      const closed = { name: 'SessionClosedError' }
      await expect(s.addEntry(a.id, 'XYZ789', 'bil')).rejects.toMatchObject(closed)
      await expect(s.deleteEntry(entry.id)).rejects.toMatchObject(closed)
      await expect(s.setEntryCategory(entry.id, 'trailer')).rejects.toMatchObject(closed)
      await expect(s.savePaper(a.id, ['AAA111'], 'add')).rejects.toMatchObject(closed)
      await expect(s.setCheck(a.id, 'in', 'ABC123', true)).rejects.toMatchObject(closed)
      await expect(s.setQuick(a.id, 'tip', 'here')).rejects.toMatchObject(closed)
      await expect(s.markDifferent(a.id, 'A', 'B')).rejects.toMatchObject(closed)
      expect(await snapshot<Entry[]>((cb) => s.watchEntries(a.id, cb))).toHaveLength(1)

      await s.reopenSession(a.id)
      expect((await s.getSession(a.id))?.endedAt).toBeUndefined()
      expect((await s.addEntry(a.id, 'XYZ789', 'bil')).status).toBe('added')
    })

    it('migrerar gamla Epoq/TIP-poster från listan till snabbcheck (på plats)', async () => {
      const name = `test-mig4-${n++}`
      const old = new Dexie(name)
      old.version(1).stores({ sessions: 'id, createdAt', entries: 'id, sessionId, &[sessionId+plate], createdAt', known: 'plate' })
      old.version(3).stores({ paper: 'id, sessionId, &[sessionId+plate]', checks: 'id, sessionId, &[sessionId+action+plate]', decisions: 'id, sessionId, &[sessionId+scanned+paper]' })
      await old.table('sessions').add({ id: 's1', name: 'x', createdAt: 1, updatedAt: 1 })
      const row = (id: string, plate: string, category: string) => ({ id, sessionId: 's1', plate, category, createdAt: 1, updatedAt: 1 })
      await old.table('entries').bulkAdd([row('e1', 'EPOQ 3', 'epoq'), row('e2', 'TIP TRAILER', 'tip'), row('e3', 'ABC123', 'bil')])
      await old.table('known').bulkPut([{ plate: 'EPOQ 3', category: 'epoq', updatedAt: 1 }, { plate: 'ABC123', category: 'bil', updatedAt: 1 }])
      old.close()
      const s = new DexieStore(name)
      expect((await snapshot<Entry[]>((cb) => s.watchEntries('s1', cb))).map((e) => e.plate)).toEqual(['ABC123'])
      const quick = await snapshot<QuickMark[]>((cb) => s.watchQuick('s1', cb))
      expect(quick.map((q) => q.key).sort()).toEqual(['epoq-3', 'tip'])
      expect(quick.every((q) => q.state === 'here')).toBe(true)
      expect(await s.getKnownCategory('EPOQ 3')).toBeUndefined()
      expect(await s.getKnownCategory('ABC123')).toBe('bil')
    })
  })
})
