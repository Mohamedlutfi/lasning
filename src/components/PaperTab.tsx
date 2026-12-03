import { useEffect, useRef, useState } from 'react'
import { store } from '../data/store'
import { usePaper } from '../data/hooks'
import { readPaperImages } from '../lib/paperOcr'
import { normalize, resolvePlate } from '../lib/plates'
import { readSpreadsheet } from '../lib/spreadsheet'
import { BackIcon, CameraIcon, CloseIcon, ShareIcon, TableIcon } from './Icons'
import { useSessionCtx } from './SessionContext'

interface Draft {
  plates: string[]
  /** Förklaring av var numren kom ifrån. */
  info: string
}

/** Papperslistan från webbtools: fota den eller läs in en Excel-/csv-fil, granska och spara. */
export function PaperTab({ sessionId, onExit }: { sessionId: string; onExit: () => void }) {
  const paper = usePaper(sessionId)
  const { readOnly, openShare } = useSessionCtx()
  const [sessionName, setSessionName] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const camRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const sheetRef = useRef<HTMLInputElement>(null)
  const busy = progress !== ''

  useEffect(() => {
    void store.getSession(sessionId).then((s) => s && setSessionName(s.name))
  }, [sessionId])

  const merge = (plates: string[], info: string) =>
    setDraft((d) => {
      const all = [...new Set([...(d?.plates ?? []), ...plates])]
      return { plates: all, info: d ? `${d.info}\n${info}` : info }
    })

  const onImages = async (list: FileList | null) => {
    const files = list ? [...list] : []
    if (!files.length) return
    setError('')
    try {
      const res = await readPaperImages(files, (i, n, part, parts) => setProgress(`Läser bild ${i} av ${n} (del ${part}/${parts})…`))
      merge(res.plates, `${files.length} bild${files.length > 1 ? 'er' : ''}: ${res.perImage.join(' + ')} nummer hittades (${res.modes.every((m) => m === 'column') ? 'kolumnen Trailerno' : res.modes.some((m) => m === 'column') ? 'delvis kolumnen Trailerno' : 'hela sidans text, ingen rubrik Trailerno hittades'}).`)
    } catch (e) {
      console.error(e)
      const msg = (e as Error)?.message ?? ''
      setError(
        msg === 'raw-no-preview'
          ? 'RAW-bilden innehåller ingen förhandsbild som går att läsa. Exportera den som JPEG och försök igen.'
          : msg.startsWith('unsupported-image')
            ? 'Bildformatet stöds inte i den här webbläsaren. Använd JPEG eller PNG.'
            : 'Kunde inte läsa bilden. Försök igen med en skarpare bild, eller skriv in numren själv.',
      )
    } finally {
      setProgress('')
    }
  }

  const onSheet = async (list: FileList | null) => {
    const file = list?.[0]
    if (!file) return
    setError('')
    setProgress('Läser filen…')
    try {
      const r = await readSpreadsheet(await file.arrayBuffer())
      merge(r.plates, r.mode === 'column' ? `${file.name}: ${r.plates.length} nummer i kolumnen ${r.column ? `”${r.column}”` : 'med regnummer'}.` : `${file.name}: ${r.plates.length} nummer hittades genom att söka i alla celler.`)
    } catch (e) {
      console.error(e)
      setError('Kunde inte läsa filen. Använd .xlsx, .xls eller .csv.')
    } finally {
      setProgress('')
    }
  }

  const save = async (mode: 'add' | 'replace') => {
    if (!draft) return
    await store.savePaper(sessionId, draft.plates, mode)
    setDraft(null)
  }

  return (
    <div className="flex h-full flex-col bg-ink">
      <header className="flex shrink-0 items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button onClick={onExit} aria-label="Tillbaka till startsidan" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
          <BackIcon size={24} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] leading-tight font-extrabold">Papperslista</h1>
          <p className="truncate text-[13px] text-dim">{sessionName} · från webbtools</p>
        </div>
        <button onClick={openShare} aria-label="Dela med vakten" className="btn-ghost tap flex h-[var(--h-bar)] w-[var(--h-bar)] shrink-0 items-center justify-center">
          <ShareIcon size={22} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {busy && (
          <div className="surface flex items-center gap-3 p-4">
            <span className="pulse-dot h-3 w-3 rounded-full bg-accent" />
            <p className="text-[17px] font-semibold">{progress}</p>
          </div>
        )}
        {error && <p className="rounded-[var(--radius)] border border-alarm/50 bg-alarm/10 p-3 text-[15px] font-semibold text-alarm">{error}</p>}

        {draft && !readOnly ? (
          <Review
            draft={draft}
            hasSaved={(paper?.length ?? 0) > 0}
            busy={busy}
            onChange={(plates) => setDraft({ ...draft, plates })}
            onMore={() => camRef.current?.click()}
            onSave={save}
            onCancel={() => setDraft(null)}
          />
        ) : (
          <>
            {readOnly && <p className="surface px-4 py-3 text-[15px] font-semibold text-dim">Låsningen är avslutad. Öppna den igen för att ändra listan.</p>}
            {!readOnly && (
            <section className="grid grid-cols-1 gap-2">
              <button disabled={busy} onClick={() => camRef.current?.click()} className="btn-primary tap flex h-[var(--h-main)] items-center justify-center gap-3 text-[length:calc(var(--fs-btn)+2px)] disabled:opacity-40">
                <CameraIcon size={26} />
                Fota pappret
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button disabled={busy} onClick={() => galleryRef.current?.click()} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center text-[length:var(--fs-btn)] disabled:opacity-40">
                  Välj bilder
                </button>
                <button disabled={busy} onClick={() => sheetRef.current?.click()} className="btn-ghost tap flex h-[var(--h-btn)] items-center justify-center gap-2 text-[length:var(--fs-btn)] disabled:opacity-40">
                  <TableIcon size={22} />
                  Excel / CSV
                </button>
              </div>
            </section>
            )}

            <section>
              <div className="mb-2 flex items-baseline justify-between px-1">
                <h2 className="text-[13px] font-bold tracking-wide text-dim uppercase">Sparad lista</h2>
                <span className="font-mono text-[15px] font-bold text-accent">{paper?.length ?? 0} nummer</span>
              </div>

              {paper && paper.length === 0 && (
                <p className="surface px-4 py-8 text-center text-[16px] leading-snug text-dim">
                  Ingen lista inlagd. Fota papperet från webbtools eller ladda upp en Excel-fil.
                </p>
              )}

              {paper && paper.length > 0 && (
                <>
                  <ul className="flex flex-wrap gap-2">
                    {paper.map((p) => (
                      <li key={p.id} className="surface flex items-center overflow-hidden">
                        <span className="px-3 font-mono text-[18px] font-bold">{p.plate}</span>
                        {!readOnly && <button onClick={() => void store.removePaperItem(p.id)} aria-label={`Ta bort ${p.plate}`} className="tap flex h-[var(--h-btn)] w-14 items-center justify-center border-l border-line text-dim">
                          <CloseIcon size={20} />
                        </button>}
                      </li>
                    ))}
                  </ul>
                  {readOnly ? null : confirmClear ? (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button onClick={() => setConfirmClear(false)} className="btn-ghost tap h-[var(--h-btn)] text-[length:var(--fs-btn)]">
                        Avbryt
                      </button>
                      <button
                        onClick={() => {
                          setConfirmClear(false)
                          void store.clearPaper(sessionId)
                        }}
                        className="tap h-[var(--h-btn)] rounded-[var(--radius)] bg-alarm text-[length:var(--fs-btn)] font-bold text-white"
                      >
                        Rensa allt ({paper.length})
                      </button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmClear(true)} className="tap mt-3 h-[var(--h-btn)] w-full rounded-[var(--radius)] border border-alarm/50 text-[length:var(--fs-btn)] font-bold text-alarm">
                      Rensa hela listan
                    </button>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </div>

      <input ref={camRef} type="file" accept="image/*,.dng" capture="environment" className="hidden" onChange={(e) => { void onImages(e.target.files); e.target.value = '' }} />
      <input ref={galleryRef} type="file" accept="image/*,.dng,.heic,.heif" multiple className="hidden" onChange={(e) => { void onImages(e.target.files); e.target.value = '' }} />
      <input
        ref={sheetRef}
        type="file"
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
        className="hidden"
        onChange={(e) => { void onSheet(e.target.files); e.target.value = '' }}
      />
    </div>
  )
}

/** Granskning: inget sparas förrän användaren bekräftar. */
function Review({
  draft,
  hasSaved,
  busy,
  onChange,
  onMore,
  onSave,
  onCancel,
}: {
  draft: Draft
  hasSaved: boolean
  busy: boolean
  onChange: (plates: string[]) => void
  onMore: () => void
  onSave: (mode: 'add' | 'replace') => void
  onCancel: () => void
}) {
  const [value, setValue] = useState('')
  const [err, setErr] = useState('')

  const add = () => {
    const r = resolvePlate(value, { strict: false })
    if (!r) return setErr('Ogiltigt nummer.')
    if (draft.plates.includes(r.value)) return setErr('Finns redan i listan.')
    onChange([...draft.plates, r.value])
    setValue('')
    setErr('')
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-[22px] leading-tight font-extrabold">Granska – {draft.plates.length} nummer</h2>
        <p className="mt-1 text-[14px] leading-snug whitespace-pre-line text-dim">{draft.info}</p>
        <p className="mt-1 text-[14px] text-dim">Ta bort fel med ✕ och lägg till det som saknas. Inget sparas förrän du bekräftar.</p>
      </div>

      <ul className="flex flex-wrap gap-2">
        {draft.plates.map((p) => (
          <li key={p} className="surface flex items-center overflow-hidden">
            <span className="px-3 font-mono text-[length:calc(var(--fs-btn)+3px)] font-bold">{p}</span>
            <button onClick={() => onChange(draft.plates.filter((x) => x !== p))} aria-label={`Ta bort ${p}`} className="tap flex h-[var(--h-btn)] w-14 items-center justify-center border-l border-line text-alarm">
              <CloseIcon size={22} />
            </button>
          </li>
        ))}
        {draft.plates.length === 0 && <li className="text-[16px] text-dim">Inga nummer hittades. Lägg till dem nedan eller prova en ny bild.</li>}
      </ul>

      <div>
        <div className="flex gap-2">
          <input
            value={value}
            onChange={(e) => {
              setValue(normalize(e.target.value))
              setErr('')
            }}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            placeholder="Lägg till saknat nummer"
            aria-label="Lägg till saknat nummer"
            className="h-[var(--h-btn)] min-w-0 flex-1 rounded-[var(--radius)] border border-line bg-panel px-3 font-mono text-[20px] font-bold uppercase placeholder:font-sans placeholder:text-[15px] placeholder:font-medium placeholder:normal-case placeholder:text-dim focus:border-accent focus:outline-none"
          />
          <button onClick={add} className="btn-ghost tap h-[var(--h-btn)] px-5 text-[length:var(--fs-btn)]">
            Lägg till
          </button>
        </div>
        {err && <p className="mt-1 text-[14px] font-semibold text-alarm">{err}</p>}
      </div>

      <button disabled={busy} onClick={onMore} className="btn-ghost tap flex h-[var(--h-btn)] w-full items-center justify-center gap-2 text-[length:var(--fs-btn)] disabled:opacity-40">
        <CameraIcon size={22} />
        Fota fler sidor
      </button>

      <div className="sticky bottom-0 -mx-3 -mb-4 space-y-2 border-t border-line bg-panel px-3 py-3">
        {hasSaved ? (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => onSave('add')} className="btn-primary tap h-[var(--h-main)] text-[length:var(--fs-btn)]">
              Lägg till
            </button>
            <button onClick={() => onSave('replace')} className="tap h-[var(--h-main)] rounded-[var(--radius)] border-2 border-accent text-[length:var(--fs-btn)] font-bold text-accent">
              Ersätt hela listan
            </button>
          </div>
        ) : (
          <button onClick={() => onSave('replace')} className="btn-primary tap h-[var(--h-main)] w-full text-[length:calc(var(--fs-btn)+2px)]">
            Spara listan ({draft.plates.length})
          </button>
        )}
        <button onClick={onCancel} className="btn-ghost tap h-[var(--h-btn)] w-full text-[length:var(--fs-btn)]">
          Avbryt
        </button>
      </div>
    </section>
  )
}
