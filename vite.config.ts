/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { readPlate } from './server/readPlate.ts'
import { readText } from './server/readText.ts'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { VitePWA } from 'vite-plugin-pwa'

/** Kör /api/* lokalt (bara för utveckling; på GitHub Pages finns ingen server). Läser nycklarna från .env.local. */
function aiDevApi(): Plugin {
  const routes: Record<string, { env: string; run: (img: Buffer, token: string) => Promise<{ status: number; body: unknown }> }> = {
    '/api/read-plate': { env: 'PLATE_RECOGNIZER_TOKEN', run: readPlate },
    '/api/read-text': { env: 'OCR_SPACE_TOKEN', run: readText },
  }
  const mount = (middlewares: any, mode: string) => {
    const env = loadEnv(mode, process.cwd(), '')
    for (const [path, r] of Object.entries(routes)) {
      middlewares.use(path, async (req: any, res: any) => {
        res.setHeader('Content-Type', 'application/json')
        if (req.method !== 'POST') {
          res.statusCode = 405
          return void res.end('{"error":"method"}')
        }
        const token = env[r.env]
        if (!token) {
          res.statusCode = 503
          return void res.end('{"error":"not-configured"}')
        }
        try {
          const chunks: Buffer[] = []
          for await (const c of req) chunks.push(c as Buffer)
          const t0 = Date.now()
          const out = await r.run(Buffer.concat(chunks), token)
          console.log(`[${path}] ${out.status} ${JSON.stringify(out.body).slice(0, 160)} ${Date.now() - t0} ms`)
          res.statusCode = out.status
          res.end(JSON.stringify(out.body))
        } catch (e) {
          // Klienten avbröt anropet (t.ex. sidan stängdes): får aldrig fälla dev-servern.
          if (!res.headersSent) {
            res.statusCode = 499
            res.end('{"error":"aborted"}')
          }
        }
      })
    }
  }
  return {
    name: 'ai-dev-api',
    configureServer: (server) => mount(server.middlewares, server.config.mode),
    configurePreviewServer: (server) => mount(server.middlewares, server.config.mode),
  }
}

// GitHub Pages lägger appen under /<repo>/. Bygg då med t.ex. VITE_BASE=/lasning/ (se README). Annars gäller roten.
const base = process.env.VITE_BASE ?? '/'

export default defineConfig({
  base,
  plugins: [
    aiDevApi(),
    react(),
    tailwindcss(),
    // Själv-signerat HTTPS-certifikat för test på mobil i lokalnätet (kameran kräver HTTPS).
    // (NO_HTTPS=1 stänger av det, t.ex. för test i datorns webbläsare där localhost räcker.)
    ...(process.env.NO_HTTPS === '1' ? [] : [basicSsl()]),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Låsning – registreringsnummer',
        short_name: 'Låsning',
        description: 'Skanna regnummer på trailers, bilar och containrar vid kvällens låsning.',
        lang: 'sv',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // OCR-motorn och språkdatan förcachas så att skanning fungerar offline efter första besöket.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm,gz,webmanifest}'],
        maximumFileSizeToCacheInBytes: 30 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { host: true },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'worker/**/*.test.ts'] },
})
