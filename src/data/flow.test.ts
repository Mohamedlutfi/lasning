import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { comparePlates } from '../lib/compare'
import { extractFromTables } from '../lib/extract'
import { normalize, resolvePlate } from '../lib/plates'
import { DexieStore } from './dexieStore'
import type { CheckMark, Entry, PairDecisionRow, PaperItem } from './types'

const once = <T,>(watch: (cb: (v: T) => void) => () => void) =>
  new Promise<T>((resolve) => {
    const un = watch((v) => {
      resolve(v)
      queueMicrotask(un)
    })
  })

/** Hela flödet utan gränssnitt: skanna, läs in papperslista (Excel), jämför, rätta, bocka av. */
describe('flöde: skanna → papper → jämför', () => {
  it('ger rätt IN/UT/KONTROLLERA/STÄMMER och uppdateras när något ändras', async () => {
    const s = new DexieStore('flow-1')
    const session = await s.createSession()
    const sid = session.id

    // 1) Skannat på området (resolvePlate är samma regler som kameraläget)
    for (const raw of ['TCP769', 'FL4199', 'ZBP52B', 'segu 4065098']) {
      const r = resolvePlate(raw, { strict: false })!
      await s.addEntry(sid, r.value, r.kind === 'container' ? 'container' : 'trailer')
    }

    // 2) Papperslista från en Excel-liknande tabell (kolumnen Regnr), med sifferkoder som inte får bli nummer
    const sheet = [
      ['Registrerad', 'Id', 'Regnr'],
      ['2026-12-03 00:56:02', 429857, 'TCP769'],
      ['2026-12-03 01:10:11', '005631', 'FL4I99'], // läsfel: 1 ↔ I
      ['2026-12-03 02:20:33', 429860, 'XYB91M'],
      ['2026-12-03 03:30:44', 429861, 'SEGU4065098'],
    ]
    const imported = extractFromTables([sheet])
    expect(imported.plates).toEqual(['TCP769', 'FL4I99', 'XYB91M', 'SEGU4065098'])
    await s.savePaper(sid, imported.plates, 'replace')

    const load = async () => {
      const [entries, paper, decisions, checks] = await Promise.all([
        once<Entry[]>((cb) => s.watchEntries(sid, cb)),
        once<PaperItem[]>((cb) => s.watchPaper(sid, cb)),
        once<PairDecisionRow[]>((cb) => s.watchDecisions(sid, cb)),
        once<CheckMark[]>((cb) => s.watchChecks(sid, cb)),
      ])
      const result = comparePlates(
        entries.map((e) => ({ id: e.id, plate: e.plate, category: e.category })),
        paper.map((p) => p.plate),
        decisions.map((d) => ({ scanned: d.scanned, paper: d.paper })),
      )
      return { result, checks, entries }
    }

    let { result } = await load()
    expect(result.in.map((i) => i.plate)).toEqual(['ZBP52B'])
    expect(result.out).toEqual(['XYB91M'])
    expect(result.check.map((c) => [c.scanned.plate, c.paper])).toEqual([['FL4199', 'FL4I99']])
    expect(result.match.map((m) => m.plate).sort()).toEqual(['SEGU4065098', 'TCP769'])

    // 3) Ny skanning uppdaterar jämförelsen direkt: XYB91M hittas på området och flyttas till "stämmer"
    await s.addEntry(sid, 'XYB91M', 'trailer')
    ;({ result } = await load())
    expect(result.out).toEqual([])
    expect(result.match.map((m) => m.plate)).toContain('XYB91M')

    // 4) SAMMA rättar det skannade numret till pappersvarianten; paret försvinner
    await s.renameEntryPlate(result.check[0].scanned.id, result.check[0].paper)
    ;({ result } = await load())
    expect(result.check).toEqual([])
    expect(result.match.map((m) => m.plate)).toContain('FL4I99')

    // 5) Bocka av IN och ångra
    await s.setCheck(sid, 'in', normalize('ZBP52B'), true)
    let { checks } = await load()
    expect(checks.find((c) => c.plate === 'ZBP52B')?.done).toBe(true)
    await s.setCheck(sid, 'in', normalize('ZBP52B'), false)
    ;({ checks } = await load())
    expect(checks.find((c) => c.plate === 'ZBP52B')?.done).toBe(false)

    // 6) Ändrad papperslista (ta bort ett nummer) ger nytt resultat
    const paper = await once<PaperItem[]>((cb) => s.watchPaper(sid, cb))
    await s.removePaperItem(paper.find((p) => p.plate === 'TCP769')!.id)
    ;({ result } = await load())
    expect(result.in.map((i) => i.plate)).toContain('TCP769')
  })

  it('OLIKA: paret räknas som ett IN och ett UT', async () => {
    const s = new DexieStore('flow-2')
    const { id: sid } = await s.createSession()
    await s.addEntry(sid, 'FL4199', 'trailer')
    await s.savePaper(sid, ['FL4I99'], 'replace')
    await s.markDifferent(sid, 'FL4199', 'FL4I99')
    const [entries, paper, decisions] = await Promise.all([
      once<Entry[]>((cb) => s.watchEntries(sid, cb)),
      once<PaperItem[]>((cb) => s.watchPaper(sid, cb)),
      once<PairDecisionRow[]>((cb) => s.watchDecisions(sid, cb)),
    ])
    const r = comparePlates(
      entries.map((e) => ({ id: e.id, plate: e.plate, category: e.category })),
      paper.map((p) => p.plate),
      decisions.map((d) => ({ scanned: d.scanned, paper: d.paper })),
    )
    expect(r.check).toEqual([])
    expect(r.in.map((i) => i.plate)).toEqual(['FL4199'])
    expect(r.out).toEqual(['FL4I99'])
  })
})
