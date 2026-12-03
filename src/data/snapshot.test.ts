import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { DexieStore } from './dexieStore'
import { LINK_PREFIX, MAX_LINK_CHARS, parseSnapshot, snapshotFromLinkData, snapshotToLink } from './snapshot'
import { SessionClosedError } from './types'

async function filled(name: string) {
  const s = new DexieStore(name)
  const { id } = await s.createSession()
  await s.addEntry(id, 'TCP769', 'trailer')
  await s.addEntry(id, 'FL4199', 'bil')
  await s.addEntry(id, 'SEGU4065098', 'container')
  await s.savePaper(id, ['TCP769', 'XYB91M'], 'replace')
  await s.setCheck(id, 'out', 'XYB91M', true)
  await s.markDifferent(id, 'FL4199', 'FL4I99')
  await s.setQuick(id, 'epoq-1', 'here')
  return { s, id }
}

describe('överföring utan server', () => {
  it('länk: samma innehåll kommer tillbaka', async () => {
    const { s, id } = await filled('snap-1')
    const snap = await s.exportSession(id)
    const link = await snapshotToLink(snap, 'https://x.github.io/lasning/#/l/abc/jamfor')
    expect(link.startsWith('https://x.github.io/lasning/' + LINK_PREFIX)).toBe(true)
    const back = await snapshotFromLinkData(link.slice(link.indexOf(LINK_PREFIX) + LINK_PREFIX.length))
    expect(back).toEqual(snap)
  })

  it('en hel natts lista ryms i en länk', async () => {
    const s = new DexieStore('snap-big')
    const { id } = await s.createSession()
    const letters = 'ABCDEFGHJKMNPRSTUVXYZ'
    for (let i = 0; i < 120; i++) await s.addEntry(id, `${letters[i % 21]}${letters[(i * 7) % 21]}${letters[(i * 3) % 21]}${100 + i}`, 'trailer')
    await s.savePaper(id, Array.from({ length: 100 }, (_, i) => `${letters[(i * 5) % 21]}${letters[(i * 11) % 21]}${letters[(i * 13) % 21]}${200 + i}`), 'replace')
    const link = await snapshotToLink(await s.exportSession(id), 'https://x.github.io/lasning/')
    expect(link.length).toBeLessThan(MAX_LINK_CHARS)
  })

  it('trasig eller klippt länk ger null', async () => {
    expect(await snapshotFromLinkData('inte-en-lank')).toBeNull()
    const { s, id } = await filled('snap-2')
    const link = await snapshotToLink(await s.exportSession(id), 'https://x/')
    expect(await snapshotFromLinkData(link.slice(link.indexOf(LINK_PREFIX) + LINK_PREFIX.length, -20))).toBeNull()
  })

  it('ny låsning: allt följer med, ingen dubblering vid en andra import', async () => {
    const { s, id } = await filled('snap-3')
    const snap = await s.exportSession(id)
    const r = new DexieStore('snap-3-mottagare')
    const first = await r.importSnapshot(snap)
    expect(first.added).toBe(3)
    const copy = await r.exportSession(first.id)
    const pairs = (x: typeof snap) => x.entries.map((e) => `${e.plate}:${e.category}`).sort()
    expect(pairs(copy)).toEqual(pairs(snap))
    expect(copy.paper).toEqual(snap.paper)
    expect(copy.checks).toEqual(snap.checks)
    expect(copy.decisions).toEqual(snap.decisions)
    expect(copy.quick).toEqual(snap.quick)
    expect(copy.name).toBe(snap.name)
    // samma sak igen in i samma låsning: inget nytt
    const again = await r.importSnapshot(snap, first.id)
    expect(again.added).toBe(0)
    expect((await r.exportSession(first.id)).entries).toHaveLength(3)
  })

  it('ihopslagning: nya nummer läggs till, avbockade förblir avbockade', async () => {
    const a = new DexieStore('snap-4a')
    const { id } = await a.createSession()
    await a.addEntry(id, 'TCP769', 'trailer')
    await a.setCheck(id, 'in', 'TCP769', true)
    const b = new DexieStore('snap-4b')
    const { id: idB } = await b.createSession()
    await b.addEntry(idB, 'TCP769', 'trailer')
    await b.addEntry(idB, 'ZBP52B', 'trailer')
    await b.setCheck(idB, 'in', 'TCP769', false)
    const r = await a.importSnapshot(await b.exportSession(idB), id)
    expect(r.added).toBe(1)
    const merged = await a.exportSession(id)
    expect(merged.entries.map((e) => e.plate).sort()).toEqual(['TCP769', 'ZBP52B'])
    expect(merged.checks.find((c) => c.plate === 'TCP769')?.done).toBe(true)
  })

  it('avslutad låsning kan inte slås ihop med', async () => {
    const { s, id } = await filled('snap-5')
    const snap = await s.exportSession(id)
    await s.endSession(id)
    await expect(s.importSnapshot(snap, id)).rejects.toBeInstanceOf(SessionClosedError)
  })

  it('parseSnapshot avvisar främmande och skadad data', () => {
    expect(parseSnapshot(null)).toBeNull()
    expect(parseSnapshot({ app: 'annat', v: 1 })).toBeNull()
    const s = parseSnapshot({ app: 'lasning', v: 1, name: 'x', entries: [{ plate: 'ABC123', category: 'raket' }, { plate: 'DEF456', category: 'bil' }], paper: [5, 'GHI789'], checks: [{ action: 'x', plate: 'A' }], quick: [] })
    expect(s?.entries).toHaveLength(1)
    expect(s?.paper).toEqual(['GHI789'])
    expect(s?.checks).toEqual([])
  })
})
