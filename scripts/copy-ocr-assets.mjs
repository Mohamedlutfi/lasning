// Kopierar OCR-filer (worker, wasm-kärna, språkdata) till public/tesseract
// så att appen aldrig behöver hämta något från en CDN och fungerar offline.
import { cpSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(root, 'public/tesseract')
const nm = resolve(root, 'node_modules')

const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
]

if (!existsSync(resolve(nm, 'tesseract.js'))) {
  console.log('[ocr-assets] node_modules saknas, hoppar över')
  process.exit(0)
}
mkdirSync(out, { recursive: true })
for (const [from, to] of files) cpSync(resolve(nm, from), resolve(out, to))
console.log(`[ocr-assets] ${files.length} filer kopierade till public/tesseract`)
