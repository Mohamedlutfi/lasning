export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'manual'

/**
 * Skickar text. Först delningsbladet (SMS, WhatsApp …), annars urklipp, och som sista utväg 'manual'
 * (anroparen visar texten i ett fält där man kan markera den).
 */
export async function shareText(text: string, title = 'Låsning'): Promise<ShareOutcome> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ title, text })
      return 'shared'
    } catch (e) {
      // Användaren stängde delningsbladet: gör inget mer.
      if ((e as Error)?.name === 'AbortError') return 'cancelled'
      /* annat fel: prova urklipp */
    }
  }
  return (await copyText(text)) ? 'copied' : 'manual'
}

/** Kopierar till urklipp. Returnerar false om det inte gick (då ska texten visas för markering). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* faller igenom */
  }
  return false
}
