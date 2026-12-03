import { formatStamp, type SummaryInput, type SummarySection } from '../lib/summary'

interface Props {
  input: SummaryInput
  sessionName: string
  sections: SummarySection[]
  onClose: () => void
}

/**
 * Utskriftsvänlig vy: svart på vitt, tabell med kryssrutor så att vakten kan bocka av på papper.
 * "Skriv ut" öppnar webbläsarens utskriftsdialog (där man kan välja PDF).
 */
export function PrintView({ input, sessionName, sections, onClose }: Props) {
  return (
    <div className="print-overlay fixed inset-0 z-[100] overflow-y-auto bg-white text-black">
      <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-neutral-300 bg-neutral-100 p-3">
        <button onClick={onClose} className="tap rounded-lg border border-neutral-400 bg-white px-5 text-[17px] font-bold text-black">
          Stäng
        </button>
        <button onClick={() => window.print()} className="tap rounded-lg bg-black px-6 text-[17px] font-bold text-white">
          Skriv ut / spara som PDF
        </button>
      </div>

      <div className="mx-auto max-w-3xl p-6 font-sans text-black">
        <h1 className="text-[28px] leading-tight font-extrabold">LÅSNING {formatStamp(input.date)}</h1>
        {sessionName && <p className="mt-0.5 text-[15px] text-neutral-600">{sessionName}</p>}

        {sections.map((s, i) => (
          <section key={i} className="mt-6 break-inside-avoid">
            {s.kind === 'note' ? (
              <p className="text-[16px] italic">{s.rows[0].main}</p>
            ) : (
              <>
                <h2 className="mb-1 border-b-2 border-black pb-1 text-[20px] font-extrabold">
                  {s.title}
                  {s.count !== undefined && <span className="ml-2 font-mono text-[16px] font-bold">({s.count})</span>}
                </h2>
                <table className="w-full border-collapse text-[17px]">
                  <tbody>
                    {s.rows.map((r, j) => (
                      <tr key={j} className="border-b border-neutral-300">
                        {s.kind === 'in' || s.kind === 'out' ? (
                          <>
                            <td className="w-12 py-2 pr-3 align-middle">
                              <span className="inline-block h-6 w-6 border-2 border-black" aria-label="Avbockad" />
                            </td>
                            <td className="py-2 font-mono text-[20px] font-bold">{r.main}</td>
                            <td className="py-2 text-right text-neutral-700">{r.detail ?? ''}</td>
                          </>
                        ) : (
                          <td className="py-2" colSpan={3}>
                            {r.main}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </section>
        ))}

        <p className="mt-8 border-t border-neutral-400 pt-3 font-mono text-[15px]">
          Skannade: {input.scannedCount} | På papper: {input.paperCount}
        </p>
      </div>
    </div>
  )
}
