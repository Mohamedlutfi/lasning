import { extractFromTables, type SheetExtract } from './extract'

/**
 * Läser .xlsx, .xls och .csv med SheetJS och letar efter regnummer i alla blad.
 * SheetJS laddas först när en fil faktiskt väljs, så att appen startar snabbt.
 */
export async function readSpreadsheet(data: ArrayBuffer): Promise<SheetExtract> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(data, { type: 'array' })
  const tables = wb.SheetNames.map((name) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' }))
  return extractFromTables(tables)
}
