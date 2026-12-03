const MONTHS = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const DAYS = ['sön', 'mån', 'tis', 'ons', 'tors', 'fre', 'lör']
const pad = (n: number) => String(n).padStart(2, '0')

/** "tors 3 dec 22:14" – namn på en ny låsning. */
export function sessionName(d: Date): string {
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function clock(ts: number): string {
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}
