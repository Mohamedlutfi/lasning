import { describe, expect, it } from 'vitest'
import { parseSpoken } from './voice'

describe('parseSpoken', () => {
  it('bokstäver och siffror som ord', () => {
    expect(parseSpoken('A B C ett två tre')).toBe('ABC123')
    expect(parseSpoken('a b c 1 2 3')).toBe('ABC123')
  })
  it('bokstaveringsalfabetet', () => {
    expect(parseSpoken('Adam Bertil Cesar')).toBe('ABC')
    expect(parseSpoken('Tore Urban Urban sex sex Helge')).toBe('TUU66H')
    expect(parseSpoken('Xerxes Yngve Bertil nio ett Martin')).toBe('XYB91M')
  })
  it('blandat och sammanskrivet', () => {
    expect(parseSpoken('Adam B Cesar 1 2 tre')).toBe('ABC123')
    expect(parseSpoken('abc123')).toBe('ABC123')
    expect(parseSpoken('ABC 123.')).toBe('ABC123')
  })
  it('ordet "noll" och "åtta"', () => {
    expect(parseSpoken('Filip Lars noll åtta')).toContain('08')
    expect(parseSpoken('fyra nio fyra Yngve Niklas Martin')).toBe('494YNM')
  })
  it('ignorerar utfyllnadsord', () => {
    expect(parseSpoken('A B C och ett två tre')).toBe('ABC123')
  })
})
