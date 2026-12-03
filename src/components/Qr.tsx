import QRCode from 'qrcode'
import { useEffect, useState } from 'react'

/** QR-kod som SVG. Alltid svart på vitt med marginal, så att den går att läsa även i ett mörkt gränssnitt. */
export function Qr({ text, size = 220 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState('')
  useEffect(() => {
    let live = true
    void QRCode.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } }).then((s) => live && setSvg(s))
    return () => {
      live = false
    }
  }, [text])
  return (
    <div
      role="img"
      aria-label="QR-kod för att gå med i låsningen"
      className="mx-auto overflow-hidden rounded-xl bg-white"
      style={{ width: size, height: size }}
      // SVG:n genereras lokalt av qrcode-biblioteket av en text vi själva byggt (ingen användarstyrd HTML)
      dangerouslySetInnerHTML={{ __html: svg.replace('<svg ', `<svg width="${size}" height="${size}" `) }}
    />
  )
}
