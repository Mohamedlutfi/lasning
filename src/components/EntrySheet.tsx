import { useEffect, useRef, useState } from 'react'
import { store } from '../data/store'
import { pickCategory, type Category } from '../lib/categories'
import { normalize, resolvePlate } from '../lib/plates'
import { isVoiceSupported, parseSpoken, startListening } from '../lib/voice'
import { CategoryBar } from './CategoryBar'
import { MicIcon } from './Icons'
import { Modal } from './Modal'

export type EntryMode = 'manual' | 'voice' | 'photo'

interface Props {
  mode: EntryMode
  activeCategory: Category
  initialValue?: string
  /** Förslag från en fotad skylt. */
  candidates?: string[]
  notice?: string
  onSubmit: (plate: string, category: Category) => Promise<'added' | 'exists'>
  onClose: () => void
}

const TITLES: Record<EntryMode, string> = {
  manual: 'Skriv in nummer',
  voice: 'Säg numret',
  photo: 'Fotad skylt',
}

/** Gemensam bekräftelsevy för manuell inmatning, röst och foto. */
export function EntrySheet({ mode, activeCategory, initialValue = '', candidates = [], notice, onSubmit, onClose }: Props) {
  const [value, setValue] = useState(initialValue)
  const [userCat, setUserCat] = useState<Category | null>(null)
  const [remembered, setRemembered] = useState<Category>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // röst
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [voiceMsg, setVoiceMsg] = useState('')
  const stopRef = useRef<(() => void) | null>(null)

  const resolved = resolvePlate(value, { strict: false })
  const norm = normalize(value)
  const looksContainer = /^[A-Z]{4}\d{7}$/.test(norm)
  const problem =
    norm && !resolved
      ? looksContainer || /^[A-Z]{3}[UJZ]\d/.test(norm)
        ? 'Ogiltigt containernummer – kontrollsiffran stämmer inte.'
        : 'Numret är för kort eller för långt.'
      : ''

  useEffect(() => {
    setRemembered(undefined)
    if (!resolved) return
    let live = true
    void store.getKnownCategory(resolved.value).then((c) => live && setRemembered(c))
    return () => {
      live = false
    }
  }, [resolved?.value]) // eslint-disable-line react-hooks/exhaustive-deps

  const kind = resolved?.kind ?? 'plate'
  const category = kind === 'container' ? 'container' : (userCat ?? pickCategory(kind, remembered, activeCategory))

  const listen = () => {
    stopRef.current?.()
    setVoiceMsg('')
    setHeard('')
    setListening(true)
    stopRef.current = startListening({
      onText: (text, final) => {
        setHeard(text)
        const parsed = parseSpoken(text)
        if (parsed) setValue(parsed)
        if (final) setError('')
      },
      onEnd: () => setListening(false),
      onError: (m) => setVoiceMsg(m),
    })
  }

  useEffect(() => {
    if (mode === 'voice' && isVoiceSupported()) listen()
    return () => stopRef.current?.()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!resolved || busy) return
    setBusy(true)
    const res = await onSubmit(resolved.value, category)
    setBusy(false)
    if (res === 'added') onClose()
    else {
      setError('FINNS REDAN i den här låsningen')
    }
  }

  return (
    <Modal onClose={onClose} align="top">
      <div className="space-y-4 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          <h2 className="text-[26px] leading-tight font-extrabold">{TITLES[mode]}</h2>
          <button onClick={onClose} className="tap btn-ghost px-5 text-[length:var(--fs-btn)]">
            Stäng
          </button>
        </div>

        {mode === 'voice' && (
          <div className="space-y-2">
            {isVoiceSupported() ? (
              <button
                onClick={listening ? () => stopRef.current?.() : listen}
                className={`tap flex h-24 w-full items-center justify-center gap-4 rounded-[var(--radius)] text-[26px] font-bold ${
                  listening ? 'bg-alarm text-white' : 'btn-primary'
                }`}
              >
                <span className={listening ? 'pulse-dot' : ''}>
                  <MicIcon size={44} />
                </span>
                {listening ? 'Lyssnar… tryck för stopp' : 'Tryck och tala'}
              </button>
            ) : (
              <p className="border-2 border-line p-3 text-xl text-dim">
                Röstinmatning stöds inte i den här webbläsaren. Skriv in numret eller använd kameran.
              </p>
            )}
            {heard && (
              <p className="font-mono text-base font-bold text-dim">
                HÖRDE: <span className="text-white">“{heard}”</span>
              </p>
            )}
            {voiceMsg && <p className="text-xl font-bold text-alarm">{voiceMsg}</p>}
            <p className="text-lg text-dim">Säg t.ex. “A B C ett två tre” eller “Adam Bertil Cesar”.</p>
          </div>
        )}

        {mode === 'photo' && (
          <div className="space-y-2">
            {notice && <p className="text-xl font-bold text-alarm">{notice}</p>}
            {candidates.length > 0 && (
              <>
                <p className="text-lg font-bold tracking-wide text-dim uppercase">Hittade – tryck på rätt nummer</p>
                <div className="flex flex-wrap gap-2">
                  {candidates.map((c) => (
                    <button
                      key={c}
                      onClick={() => {
                        setValue(c)
                        setError('')
                      }}
                      className={`tap rounded-[var(--radius)] border-2 px-4 font-mono text-[26px] font-bold ${
                        normalize(value) === c ? 'border-accent bg-accent text-white' : 'border-line bg-raised'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <div>
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value.toUpperCase().replace(/[\s-]/g, ''))
              setError('')
            }}
            onKeyDown={(e) => e.key === 'Enter' && void submit()}
            autoFocus={mode === 'manual'}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            placeholder="ABC123"
            aria-label="Registreringsnummer"
            className="h-24 w-full rounded-[var(--radius)] border-2 border-accent/70 bg-ink px-3 text-center font-mono text-[46px] font-bold tracking-widest text-white uppercase placeholder:text-white/15 focus:border-accent focus:outline-none"
          />
          <div className="mt-1 min-h-7 text-xl font-bold">
            {error ? (
              <span className="text-alarm">{error}</span>
            ) : problem ? (
              <span className="text-alarm">{problem}</span>
            ) : resolved?.kind === 'container' ? (
              <span className="text-container">Container – giltigt nummer ✓</span>
            ) : resolved?.corrected ? (
              <span className="text-accent">Rättat till {resolved.value}</span>
            ) : null}
          </div>
        </div>

        <CategoryBar
          value={resolved ? category : null}
          onChange={setUserCat}
          disabled={kind === 'container' ? ['trailer', 'bil'] : []}
        />

        <button
          onClick={submit}
          disabled={!resolved || busy}
          className="btn-primary tap h-[var(--h-main)] w-full text-[length:calc(var(--fs-btn)+3px)] disabled:opacity-30"
        >
          Lägg till
        </button>
      </div>
    </Modal>
  )
}
