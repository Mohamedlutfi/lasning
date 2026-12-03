import { afterEach, describe, expect, it, vi } from 'vitest'
import { shareText } from './share'

const stub = (nav: Record<string, unknown>) => vi.stubGlobal('navigator', nav)
afterEach(() => vi.unstubAllGlobals())

describe('shareText', () => {
  it('använder delningsbladet när det finns', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    stub({ share })
    expect(await shareText('hej')).toBe('shared')
    expect(share).toHaveBeenCalledWith({ title: 'Låsning', text: 'hej' })
  })

  it('avbruten delning är inget fel och kopierar inte', async () => {
    const writeText = vi.fn()
    stub({ share: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' })), clipboard: { writeText } })
    expect(await shareText('hej')).toBe('cancelled')
    expect(writeText).not.toHaveBeenCalled()
  })

  it('utan delning kopieras texten', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stub({ clipboard: { writeText } })
    expect(await shareText('hej')).toBe('copied')
    expect(writeText).toHaveBeenCalledWith('hej')
  })

  it('delning som misslyckas på annat sätt faller tillbaka på urklipp', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stub({ share: vi.fn().mockRejectedValue(new Error('NotAllowedError')), clipboard: { writeText } })
    expect(await shareText('hej')).toBe('copied')
  })

  it('utan delning och urklipp visas texten för markering', async () => {
    stub({})
    expect(await shareText('hej')).toBe('manual')
    stub({ clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    expect(await shareText('hej')).toBe('manual')
  })
})
