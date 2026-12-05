import { useCallback, useEffect, useRef, useState } from 'react'
import { store } from '../data/store'
import { FIXED_VEHICLES } from '../config/fixedVehicles'
import { useEntries } from '../data/hooks'
import type { Entry } from '../data/types'
import { CATEGORY_BY_ID, DEFAULT_CATEGORY, pickCategory, type Category } from '../lib/categories'
import { feedbackAdded, feedbackDuplicate, unlockAudio } from '../lib/feedback'
import { candidatesFromText, initOcr, prepareFull, recognizeSparse, rotateCanvas } from '../lib/ocr'
import { decodeImage } from '../lib/rawPreview'
import { useOnline } from '../lib/useOnline'
import { useLayout } from '../lib/settings'
import { ScanTracker } from '../lib/tracker'
import { useAutoScan, type ReadMeta } from '../lib/useAutoScan'
import { AI_AUTO_ADD_SCORE, AI_MESSAGES, CLOUD_TEXT_MESSAGES, AiUnavailable, aiReadPlate } from '../lib/aiOcr'
import { useCamera } from '../lib/useCamera'
import type { ResolvedPlate } from '../lib/plates'
import { CameraIcon, KeyboardIcon, MicIcon, PauseIcon, PlayIcon, TorchIcon } from './Icons'
import { CategoryBar } from './CategoryBar'
import { EntryActions } from './EntryActions'
import { EntrySheet, type EntryMode } from './EntrySheet'
import { FixedChips } from './FixedChips'
import { ListSheet } from './ListSheet'
import { StatusBar } from './StatusBar'
import { useSessionCtx } from './SessionContext'

interface Flash {
  key: number
  kind: 'ok' | 'dup'
  plate: string
  category: Category
}

interface EntryModal {
  mode: EntryMode
  initialValue?: string
  candidates?: string[]
  notice?: string
}

const CAT_KEY = 'lasning.activeCategory'
function loadCategory(): Category {
  try {
    const v = localStorage.getItem(CAT_KEY)
    if (v && v in CATEGORY_BY_ID && CATEGORY_BY_ID[v as Category].selectable) return v as Category
  } catch {
    /* ingen lagring */
  }
  return DEFAULT_CATEGORY
}

export function Scanner({ sessionId, onExit }: { sessionId: string; onExit: () => void }) {
  const entries = useEntries(sessionId)
  const [sessionName, setSessionName] = useState('')
  const [category, setCategory] = useState<Category>(loadCategory)
  const [userPaused, setUserPaused] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [dragY, setDragY] = useState<number | null>(null)
  const [picked, setPicked] = useState<Entry | null>(null)
  const [entryModal, setEntryModal] = useState<EntryModal | null>(null)
  const [lastRead, setLastRead] = useState<(ResolvedPlate & { score?: number }) | null>(null)
  const [ai, setAi] = useState(true)
  const [cloudText, setCloudText] = useState(true)
  const [vertical, setVertical] = useState(false)
  const [notice, setNotice] = useState('')
  const [aiInfo, setAiInfo] = useState('')
  const [lastCat, setLastCat] = useState<Category | undefined>()
  const [flash, setFlash] = useState<Flash | null>(null)
  const [ocr, setOcr] = useState<'loading' | 'ready' | 'error'>('loading')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(!document.hidden)

  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const trackerRef = useRef(new ScanTracker())
  const flashTimer = useRef<number | undefined>(undefined)
  const categoryRef = useRef(category)
  categoryRef.current = category

  const { openShare, openExport, quick } = useSessionCtx()
  const online = useOnline()
  const [layout, setLayout] = useLayout()
  const cam = useCamera(videoRef)
  const count = (entries?.length ?? 0) + quick.filter((q) => q.state === 'here').length

  // --- Grundläggande uppsättning ---------------------------------------------------
  useEffect(() => {
    void store.getSession(sessionId).then((s) => (s ? setSessionName(s.name) : onExit()))
  }, [sessionId, onExit])

  const loadOcr = useCallback(() => {
    setOcr('loading')
    initOcr().then(
      () => setOcr('ready'),
      (e) => {
        console.error('OCR kunde inte laddas', e)
        setOcr('error')
      },
    )
  }, [])
  useEffect(loadOcr, [loadOcr])

  useEffect(() => {
    const on = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])

  // Håll skärmen tänd medan man skannar.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const get = () => {
      navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {})
    }
    get()
    const on = () => document.visibilityState === 'visible' && get()
    document.addEventListener('visibilitychange', on)
    return () => {
      document.removeEventListener('visibilitychange', on)
      void lock?.release().catch(() => {})
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(CAT_KEY, category)
    } catch {
      /* ignorera */
    }
  }, [category])

  // Förutsedd kategori för senast lästa nummer (minnet från tidigare låsningar).
  useEffect(() => {
    setLastCat(undefined)
    if (!lastRead) return
    let live = true
    void store.getKnownCategory(lastRead.value).then((c) => live && setLastCat(c))
    return () => {
      live = false
    }
  }, [lastRead?.value]) // eslint-disable-line react-hooks/exhaustive-deps

  // --- Lägga till nummer ------------------------------------------------------------
  const showFlash = (f: Omit<Flash, 'key'>) => {
    setFlash({ ...f, key: Date.now() })
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(null), 1500)
  }

  /** Gemensam väg in för autoläge och knappen LÄGG TILL. Returnerar utfallet. */
  const commit = useCallback(
    async (r: ResolvedPlate, explicit?: Category): Promise<'added' | 'exists'> => {
      const remembered = await store.getKnownCategory(r.value)
      const cat = explicit ?? pickCategory(r.kind, remembered, categoryRef.current)
      const res = await store.addEntry(sessionId, r.value, cat)
      trackerRef.current.markHandled(r.value, Date.now())
      if (res.status === 'added') {
        feedbackAdded()
        showFlash({ kind: 'ok', plate: r.value, category: cat })
      } else {
        feedbackDuplicate()
        showFlash({ kind: 'dup', plate: r.value, category: res.entry.category })
      }
      return res.status
    },
    [sessionId],
  )

  const onRead = useCallback(
    (r: ResolvedPlate | null, meta: ReadMeta) => {
      const now = Date.now()
      if (meta.source === 'cloud') {
        // Containernummer från moln-OCR: kontrollsiffran är redan validerad, så lägg till direkt.
        if (!r) return
        setLastRead(r)
        if (trackerRef.current.ready(r.value, now)) void commit(r)
        return
      }
      if (meta.source === 'ai') {
        if (!r) return
        const score = meta.score ?? 0
        setLastRead({ ...r, score })
        // AI säker nog (>= 85 %): lägg till direkt, ingen andra avläsning behövs.
        if (score >= AI_AUTO_ADD_SCORE && trackerRef.current.ready(r.value, now)) void commit(r)
        return
      }
      if (r) setLastRead((prev) => (prev?.value === r.value && prev.score === undefined ? prev : r))
      const hit = trackerRef.current.feed(r?.value ?? null, now)
      if (hit && r) void commit(r)
    },
    [commit],
  )

  const onUnavailable = useCallback((reason: AiUnavailable['reason'], which: 'plate' | 'text') => {
    if (which === 'plate') setAi(false)
    else setCloudText(false)
    setNotice((which === 'plate' ? AI_MESSAGES : CLOUD_TEXT_MESSAGES)[reason])
    window.setTimeout(() => setNotice(''), 9000)
  }, [])

  // --- Autoläge -----------------------------------------------------------------------
  const overlayOpen = sheetOpen || dragY !== null || !!picked || !!entryModal || busy
  const scanMode = category === 'container' ? 'container' : 'plate'
  useEffect(() => setAiInfo(''), [scanMode])
  const scanning = cam.status === 'live' && ocr === 'ready' && !userPaused && !overlayOpen && visible
  useAutoScan({ videoRef, containerRef, frameRef, active: scanning, mode: scanMode, vertical: vertical && scanMode === 'container', ai, cloudText, onUnavailable, onAiInfo: setAiInfo, onRead })

  const failed = cam.status === 'error' || ocr === 'error'
  const mode = failed ? 'error' : userPaused || overlayOpen ? 'pause' : ocr === 'loading' || cam.status === 'starting' ? 'loading' : 'auto'

  const togglePause = () => {
    unlockAudio()
    trackerRef.current.reset()
    setUserPaused((p) => !p)
  }

  // --- Foto (reserv) ------------------------------------------------------------------
  const onPhoto = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      const bmp = await decodeImage(file)
      // 1) AI läser hela bilden och ger EN skylt (den som är tydligast). Bäst på bilar och trailers.
      if (ai && category !== 'container') {
        try {
          const small = document.createElement('canvas')
          const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
          small.width = Math.round(bmp.width * k)
          small.height = Math.round(bmp.height * k)
          small.getContext('2d')!.drawImage(bmp, 0, 0, small.width, small.height)
          const blob = await new Promise<Blob | null>((r) => small.toBlob(r, 'image/jpeg', 0.85))
          const r = blob ? await aiReadPlate(blob) : null
          if (r?.plate) {
            bmp.close()
            setEntryModal({ mode: 'photo', initialValue: r.plate, candidates: [r.plate] })
            return
          }
        } catch (e) {
          if (e instanceof AiUnavailable) onUnavailable(e.reason, 'plate')
          // annars: tillfälligt fel, lokal läsning tar över
        }
      }
      // 2) Lokal läsning. Hela bilden innehåller mycket annan text, så bara de 3 mest troliga förslagen visas.
      const canvas = prepareFull(bmp, bmp.width, bmp.height, document.createElement('canvas'))
      bmp.close()
      let all = candidatesFromText((await recognizeSparse(canvas)).text)
      if (category === 'container' && !all.some((c) => c.kind === 'container')) {
        // Stående containernummer: prova bilden vriden 90° åt båda håll.
        for (const dir of [1, -1] as const) {
          const rot = rotateCanvas(canvas, document.createElement('canvas'), dir)
          const more = candidatesFromText((await recognizeSparse(rot)).text)
          if (more.some((c) => c.kind === 'container')) {
            all = more
            break
          }
        }
      }
      const wantContainer = category === 'container'
      const ranked = [...all].sort((a, b) => Number(b.kind === 'container') * (wantContainer ? 1 : -1) - Number(a.kind === 'container') * (wantContainer ? 1 : -1))
      const cands = ranked.slice(0, 3).map((c) => c.value)
      setEntryModal({
        mode: 'photo',
        initialValue: cands[0] ?? '',
        candidates: cands,
        notice: cands.length ? (all.length > 3 ? `Hittade ${all.length} möjliga nummer. Visar de 3 troligaste.` : undefined) : 'Hittade inget nummer i bilden. Skriv in det själv eller försök igen.',
      })
    } catch (e) {
      console.error(e)
      setEntryModal({ mode: 'photo', notice: 'Kunde inte läsa bilden. Skriv in numret själv.' })
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // --- Dra upp listan -----------------------------------------------------------------
  const startY = useRef<{ y: number; moved: boolean } | null>(null)
  const dragHandlers: React.HTMLAttributes<HTMLElement> = {
    onPointerDown: (e) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      startY.current = { y: e.clientY, moved: false }
      setDragY(0)
    },
    onPointerMove: (e) => {
      const s = startY.current
      if (!s) return
      const dy = e.clientY - s.y
      if (Math.abs(dy) > 6) s.moved = true
      setDragY(dy)
    },
    onPointerUp: (e) => {
      const s = startY.current
      startY.current = null
      setDragY(null)
      if (!s) return
      const dy = e.clientY - s.y
      if (!s.moved) setSheetOpen((o) => !o)
      else if (!sheetOpen && dy < -50) setSheetOpen(true)
      else if (sheetOpen && dy > 70) setSheetOpen(false)
    },
    onPointerCancel: () => {
      startY.current = null
      setDragY(null)
    },
  }

  // --- Vy ---------------------------------------------------------------------------------
  const lastInList = !!lastRead && !!entries?.some((e) => e.plate === lastRead.value)
  const lastCatShown: Category | undefined = lastRead ? (lastRead.kind === 'container' ? 'container' : (lastCat ?? category)) : undefined

  const engineOn = scanMode === 'container' ? cloudText : ai
  const cornerClasses = [
    'left-[-1px] top-[-1px] rounded-tl-[12px] border-l-[3px] border-t-[3px]',
    'right-[-1px] top-[-1px] rounded-tr-[12px] border-r-[3px] border-t-[3px]',
    'left-[-1px] bottom-[-1px] rounded-bl-[12px] border-l-[3px] border-b-[3px]',
    'right-[-1px] bottom-[-1px] rounded-br-[12px] border-r-[3px] border-b-[3px]',
  ]

  return (
    <div className="flex h-full flex-col bg-ink">
      <StatusBar mode={mode} engine={engineOn ? 'ai' : 'ocr'} count={count} onBack={onExit} onShare={openShare} onOpenList={() => setSheetOpen(true)} />

      {/* Kameran är ett eget kort mellan statusraden och kontrollerna */}
      <div className="min-h-0 flex-1 px-3 pb-2">
        <div ref={containerRef} className="relative h-full overflow-hidden rounded-2xl border border-line bg-black">
          <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />

          {/* Ram att hålla skylten i */}
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 px-[5%]">
            <p className="mb-2 text-center text-[13px] font-semibold text-white/85 drop-shadow">
              {userPaused ? 'Pausad' : scanMode === 'container' ? (vertical ? 'Håll det stående numret i ramen' : 'Håll containernumret i ramen') : 'Håll skylten i ramen'}
            </p>
            <div
              key={flash?.key ?? 0}
              ref={frameRef}
              className={`reticle relative ${flash ? (flash.kind === 'ok' ? 'reticle--ok' : 'reticle--dup') : ''}`}
              style={
                scanMode === 'container' && vertical
                  ? { height: '52vh', maxHeight: '60%', aspectRatio: '0.36 / 1', margin: '0 auto' }
                  : { aspectRatio: scanMode === 'container' ? '2.3 / 1' : '3.4 / 1' }
              }
            >
              {cornerClasses.map((c) => (
                <span key={c} className={`corner ${c}`} />
              ))}
              {scanning && <span className="sweep" />}
            </div>
            {engineOn && (
              <p className="mt-2 text-center font-mono text-[11px] text-white/55 [@media(max-height:720px)]:hidden">
                {scanMode === 'container' ? 'OCR' : 'AI'} · {aiInfo || 'väntar på bild…'}
              </p>
            )}
          </div>

          {/* Bekräftelse vid träff */}
          {flash && (
            <div
              key={flash.key}
              className={`stamp pointer-events-none absolute top-1/2 left-1/2 z-10 rounded-xl px-6 py-3 text-center shadow-2xl ${
                flash.kind === 'ok' ? CATEGORY_BY_ID[flash.category].bg : 'bg-alarm text-white'
              }`}
            >
              <div className={`font-mono leading-none font-extrabold whitespace-nowrap ${flash.plate.length > 8 ? 'text-[28px]' : 'text-[42px] tracking-wide'}`}>{flash.plate}</div>
              <div className="mt-1.5 text-[16px] leading-none font-bold">
                {flash.kind === 'ok' ? `${CATEGORY_BY_ID[flash.category].label} · tillagd` : 'Finns redan'}
              </div>
            </div>
          )}

          <button
            onClick={() => setLayout(layout === 'glove' ? 'normal' : 'glove')}
            aria-label={layout === 'glove' ? 'Byt till vanlig layout' : 'Byt till handskläge'}
            aria-pressed={layout === 'glove'}
            className={`tap absolute bottom-3 left-3 z-10 flex h-14 items-center rounded-xl px-4 text-[15px] font-bold ${layout === 'glove' ? 'bg-accent text-white' : 'border border-line bg-panel/95 text-fg shadow'}`}
          >
            {layout === 'glove' ? 'Handske ✓' : 'Handske'}
          </button>
          {!online && (
            <span className="absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-alarm/60 bg-panel/90 px-2.5 py-1.5 text-[13px] leading-tight font-bold whitespace-nowrap text-alarm">
              Offline – AI av, lokal läsning
            </span>
          )}

          {scanMode === 'container' && (
            <button
              onClick={() => setVertical((v) => !v)}
              aria-pressed={vertical}
              className={`tap absolute top-3 left-3 z-10 flex h-11 min-h-0 items-center gap-2 rounded-xl px-3 text-[14px] font-bold ${
                vertical ? 'bg-accent text-white' : 'border border-line bg-panel/95 text-fg shadow'
              }`}
            >
              <span aria-hidden className={`inline-block rounded-[3px] border-2 border-current ${vertical ? 'h-4 w-2.5' : 'h-2.5 w-4'}`} />
              {vertical ? 'Stående' : 'Liggande'}
            </button>
          )}

          {notice && (
            <div className="absolute inset-x-3 top-3 z-20 rounded-xl border border-line bg-panel/95 p-3 text-[15px] leading-snug font-semibold text-fg shadow-lg">{notice}</div>
          )}

          {cam.torchSupported && (
            <button
              onClick={cam.toggleTorch}
              aria-label="Ficklampa"
              aria-pressed={cam.torchOn}
              className={`tap absolute right-3 bottom-3 z-10 flex h-14 w-14 items-center justify-center rounded-xl ${
                cam.torchOn ? 'bg-accent text-white' : 'border border-line bg-panel/95 text-fg shadow'
              }`}
            >
              <TorchIcon />
            </button>
          )}

          {/* Fel- och laddvyer */}
          {failed && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-ink/95 p-6 text-center">
              <h2 className="text-[26px] leading-tight font-extrabold">
                {cam.status === 'error' ? 'Kameran startade inte' : 'Läsmotorn startade inte'}
              </h2>
              <p className="max-w-sm text-[16px] leading-snug text-dim">
                {cam.status === 'error' ? cam.error : 'OCR-filerna kunde inte laddas. Kontrollera anslutningen och försök igen.'}
              </p>
              <button onClick={cam.status === 'error' ? cam.retry : loadOcr} className="btn-primary tap h-[var(--h-btn)] w-full max-w-sm text-[length:var(--fs-btn)]">
                Försök igen
              </button>
              <button onClick={() => fileRef.current?.click()} className="btn-ghost tap h-[var(--h-btn)] w-full max-w-sm text-[length:var(--fs-btn)]">
                Fota skylt
              </button>
            </div>
          )}

          {busy && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/85">
              <p className="pulse-dot text-[22px] font-bold">Läser skylt…</p>
            </div>
          )}
        </div>
      </div>

      {/* Kontroller: allt inom räckhåll för tummen */}
      <div className="shrink-0 space-y-2 border-t border-line bg-panel px-3 pt-2.5 pb-3">
        {/* Senast läst + lägg till manuellt */}
        <div className="flex items-center gap-3 rounded-[var(--radius)] border border-line bg-ink p-2 pl-3.5">
          <div className="min-w-0 flex-1">
            {lastRead ? (
              <>
                <div className={`font-mono leading-none font-extrabold whitespace-nowrap ${lastRead.value.length > 8 ? 'text-[24px]' : 'text-[length:var(--fs-plate)]'}`}>{lastRead.value}</div>
                <div className="mt-1 flex items-center gap-2 text-[14px] leading-none font-bold" style={{ color: lastCatShown ? CATEGORY_BY_ID[lastCatShown].hexText : undefined }}>
                  {lastCatShown && CATEGORY_BY_ID[lastCatShown].label}
                  {lastRead.corrected && <span className="font-mono text-[11px] text-dim">rättat</span>}
                  {lastRead.score !== undefined && (
                    <span className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${lastRead.score >= AI_AUTO_ADD_SCORE ? 'bg-ok/15 text-ok' : 'bg-alarm/15 text-alarm'}`}>
                      AI {Math.round(lastRead.score * 100)} %
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="text-[16px] leading-snug font-semibold text-dim">{ocr === 'loading' ? 'Laddar läsmotor…' : 'Rikta kameran mot skylten'}</div>
            )}
          </div>
          <button
            disabled={!lastRead || lastInList}
            onClick={() => lastRead && void commit(lastRead)}
            className={`tap h-[var(--h-btn)] shrink-0 rounded-[var(--radius)] px-4 text-[length:var(--fs-btn)] font-bold ${
              !lastRead || lastInList ? 'bg-raised text-dim' : 'btn-primary'
            }`}
          >
            {lastInList ? 'I listan ✓' : 'Lägg till'}
          </button>
        </div>

        <CategoryBar value={category} onChange={setCategory} />
        <FixedChips sessionId={sessionId} />

        <div className="flex gap-2">
          <button
            onClick={togglePause}
            className={`tap flex h-[var(--h-main)] flex-1 items-center justify-center gap-2.5 text-[length:calc(var(--fs-btn)+4px)] font-extrabold ${
              userPaused ? 'rounded-[var(--radius)] bg-ok text-ink' : 'btn-primary'
            }`}
          >
            {userPaused ? <PlayIcon size={26} /> : <PauseIcon size={26} />}
            {userPaused ? 'Starta' : 'Paus'}
          </button>
          {[
            { label: 'Röst', icon: <MicIcon />, on: () => setEntryModal({ mode: 'voice' }) },
            { label: 'Skriv', icon: <KeyboardIcon />, on: () => setEntryModal({ mode: 'manual' }) },
            { label: 'Fota skylt', icon: <CameraIcon />, on: () => fileRef.current?.click() },
          ].map((b) => (
            <button key={b.label} onClick={b.on} aria-label={b.label} className="btn-ghost tap flex h-[var(--h-main)] w-[var(--h-icon)] shrink-0 items-center justify-center">
              {b.icon}
            </button>
          ))}
        </div>

        <div {...dragHandlers} role="button" aria-label="Dra upp listan" className="flex h-5 touch-none items-center justify-center">
          <span className="h-1 w-10 rounded-full bg-line" />
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void onPhoto(e.target.files?.[0])}
      />

      <ListSheet
        title={sessionName}
        entries={entries ?? []}
        fixed={FIXED_VEHICLES.filter((v) => quick.some((q) => q.key === v.id && q.state === 'here'))}
        onFixedRemove={(id) => void store.setQuick(sessionId, id, null)}
        open={sheetOpen}
        dragY={dragY}
        onClose={() => setSheetOpen(false)}
        onPick={setPicked}
        onExport={openExport}
        dragHandlers={dragHandlers}
      />

      {picked && (
        <EntryActions
          entry={entries?.find((e) => e.id === picked.id) ?? picked}
          onSetCategory={(c) => void store.setEntryCategory(picked.id, c)}
          onDelete={() => void store.deleteEntry(picked.id)}
          onClose={() => setPicked(null)}
        />
      )}

      {entryModal && (
        <EntrySheet
          {...entryModal}
          activeCategory={category}
          onSubmit={(plate, cat) => commit({ value: plate, kind: plate.length === 11 && cat === 'container' ? 'container' : 'plate', corrected: false }, cat)}
          onClose={() => setEntryModal(null)}
        />
      )}
    </div>
  )
}
