import { describe, expect, it } from 'vitest'
import { extractFromTables, extractPlates } from './extract'

describe('extractPlates (fri text / OCR)', () => {
  it('plockar nummer ur en lista med radbrytningar', () => {
    const text = 'TCP769\nTUU66H\nFL4199\n494YNM\nROS89\nSEGU4065098'
    expect(extractPlates(text).sort()).toEqual(['494YNM', 'FL4199', 'ROS89', 'SEGU4065098', 'TCP769', 'TUU66H'])
  })

  it('hittar nummer bland annan text och kolumner', () => {
    const text = 'Incheckade trailers 2026 12 03\nTCP769   Elgiganten   14 30\nXYB91M  Bring  09 15\nSida 1 av 2'
    const r = extractPlates(text)
    expect(r).toContain('TCP769')
    expect(r).toContain('XYB91M')
    expect(r).not.toContain('2026')
  })

  it('slår ihop delade nummer ("ABC 123", "TUU 66 H")', () => {
    expect(extractPlates('ABC 123')).toEqual(['ABC123'])
    expect(extractPlates('TUU 66 H')).toEqual(['TUU66H'])
  })

  it('containernummer delade i delar blir ett nummer', () => {
    expect(extractPlates('SEGU 406509 8')).toEqual(['SEGU4065098'])
    expect(extractPlates('TCLU 515741 2 22G1')).toContain('TCLU5157412')
  })

  it('containernummer med fel kontrollsiffra ignoreras', () => {
    expect(extractPlates('SEGU 406509 9')).not.toContain('SEGU4065099')
  })

  it('datum, tider och vanliga ord blir inga nummer', () => {
    expect(extractPlates('2026-12-03 14:30\nIncheckning Jönköping Lager\nTotalt 12 st')).toEqual([])
  })

  it('dubbletter tas bort', () => {
    expect(extractPlates('TCP769 tcp 769 TCP-769')).toEqual(['TCP769'])
  })

  it('utländska nummer rättas inte', () => {
    expect(extractPlates('FL4199 BH7747 TR8647')).toEqual(['FL4199', 'BH7747', 'TR8647'])
  })
})

describe('extractPlates: papperslayout från webbtools', () => {
  const rows = [
    '2026-11-28 00:56:02  2026-11-28 17:13:50  429857 YJC470',
    '2026-11-28 00:56:31  2026-11-28 19:38:47  429920 UXP794',
    '2026-11-28 01:00:38  2026-11-28 01:00:38  429929 BMOU4490696',
  ]
  it('plockar bara trailernumret ur rader med datum, tider och id', () => {
    const r = extractPlates(rows.join('\n'))
    expect(r).toContain('YJC470')
    expect(r).toContain('UXP794')
    expect(r.every((p) => /[A-Z]/.test(p))).toBe(true)
    expect(r.some((p) => /^OOS|^00/.test(p))).toBe(false)
  })
  it('id och nummer utan mellanrum delas', () => {
    expect(extractPlates('429857YJC470 429921XSD42M')).toEqual(['YJC470', 'XSD42M'])
  })
})

describe('extractPlates: sifferkoder är inga skyltar', () => {
  it('rena siffror rättas aldrig till bokstäver (005602 blir inte OOS602)', () => {
    expect(extractPlates('005602 005631 005657 005423')).toEqual([])
    expect(extractPlates('ID 005602 TUU66H 005631')).toEqual(['TUU66H'])
  })
  it('sifferkod i samma rad som ett nummer påverkar inte numret', () => {
    expect(extractPlates('005602 XSD42M 2026')).toEqual(['XSD42M'])
  })
  it('nummer med riktiga bokstäver rättas fortfarande', () => {
    expect(extractPlates('T0P769')).toEqual(['TOP769'])
  })
})

describe('extractPlates: sammanklistrade kolumner (OCR utan mellanrum)', () => {
  it('plockar numret ur början av ett långt ord (nummer + datum utan mellanrum)', () => {
    expect(extractPlates('GZA9801203 CYR1171201 HX83301202')).toEqual(['GZA980', 'CYR117', 'HX8330'])
  })
  it('rör inte vanliga långa ord', () => {
    expect(extractPlates('INCHECKADE TRAILERS ELGIGANTEN')).toEqual([])
  })
  it('containrar på papper kräver exakt kontrollsiffra (ingen rättning)', () => {
    expect(extractPlates('SEGU4O65098')).not.toContain('SEGU4065098')
    expect(extractPlates('SEGU4065098')).toEqual(['SEGU4065098'])
  })
})

describe('extractFromTables: sifferkoder', () => {
  it('celler med bara siffror blir aldrig regnummer', () => {
    const rows = [['Id', 'Regnr'], [5602, 'TCP769'], ['005631', 'FL4199'], [5657, 'XYB91M']]
    expect(extractFromTables([rows]).plates).toEqual(['TCP769', 'FL4199', 'XYB91M'])
    expect(extractFromTables([[['005602'], ['005631'], ['005657']]]).plates).toEqual([])
  })
})

describe('extractFromTables: bara trailer-kolumnen', () => {
  it('läser bara Trailerno när bil-kolumnen också innehåller nummer', () => {
    const rows = [
      ['Id', 'Bilnr', 'Trailerno', 'Tid'],
      [1, 'ABC123', 'TCP769', '2026-12-03 00:56:02'],
      [2, 'DEF456', 'FL4199', '2026-12-03 01:10:11'],
      [3, 'GHI789', 'ZBP52B', '2026-12-03 02:20:33'],
    ]
    const r = extractFromTables([rows])
    expect(r.column).toBe('Trailerno')
    expect(r.plates).toEqual(['TCP769', 'FL4199', 'ZBP52B'])
  })
  it('rubrik "Trailer" på andra raden och flera blad', () => {
    const a = [['Rapport'], ['Trailer', 'Bil'], ['TCP769', 'ABC123']]
    const b = [['Trailer nr'], ['XYB91M']]
    expect(extractFromTables([a, b]).plates).toEqual(['TCP769', 'XYB91M'])
  })
  it('utan trailer-rubrik gäller de vanliga reglerna', () => {
    expect(extractFromTables([[['Regnr'], ['TCP769']]]).plates).toEqual(['TCP769'])
  })
})

describe('extractFromTables (kalkylblad)', () => {
  it('använder kolumnen med rätt rubrik i första hand', () => {
    const rows = [
      ['Datum', 'Regnr', 'Kommentar'],
      ['2026-12-03', 'TCP769', 'ABC123 gammal'],
      ['2026-12-03', 'FL4199', ''],
      ['2026-12-03', 'ZBP52B', 'OK'],
    ]
    const r = extractFromTables([rows])
    expect(r.mode).toBe('column')
    expect(r.column).toBe('Regnr')
    expect(r.plates).toEqual(['TCP769', 'FL4199', 'ZBP52B'])
  })

  it('hittar kolumnen utan rubrik om de flesta celler är nummer', () => {
    const rows = [['a', 'TCP769'], ['b', 'FL4199'], ['c', 'ZBP52B'], ['d', 'XYB91M']]
    const r = extractFromTables([rows])
    expect(r.mode).toBe('column')
    expect(r.plates).toEqual(['TCP769', 'FL4199', 'ZBP52B', 'XYB91M'])
  })

  it('söker i alla celler och alla blad när ingen kolumn är tydlig', () => {
    const r = extractFromTables([[['Lista', 'TCP769 och FL4199']], [['x', 'y'], ['XYB91M']]])
    expect(r.mode).toBe('all-cells')
    expect(r.plates.sort()).toEqual(['FL4199', 'TCP769', 'XYB91M'])
  })

  it('samlar nummer från flera blad och tar bort dubbletter', () => {
    const sheet = (...p: string[]) => [['Regnummer'], ...p.map((x) => [x])]
    const r = extractFromTables([sheet('TCP769', 'FL4199'), sheet('FL4199', 'XYB91M')])
    expect(r.plates).toEqual(['TCP769', 'FL4199', 'XYB91M'])
  })

  it('tomt blad ger inga nummer', () => {
    expect(extractFromTables([[]]).plates).toEqual([])
  })
})
