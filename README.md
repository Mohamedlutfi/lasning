# Låsning

PWA för registreringsnummer vid kvällens låsning (Elgiganten Jönköping). Skanna skyltar med kameran,
lista trailers, bilar, poster och containrar.

Vite + React + TypeScript + Tailwind v4 · vite-plugin-pwa · tesseract.js (OCR lokalt, ingen extern API) · Dexie/IndexedDB.

## Kommandon

```bash
npm install            # kopierar även OCR-filerna till public/tesseract
npm run dev -- --host  # https + nåbar från mobilen i samma wifi
npm test               # enhetstester (Vitest)
npm run build          # produktionsbygge (PWA + service worker)
npm run preview        # testa bygget lokalt
```

## Testa på mobilen

Kameran kräver HTTPS. `npm run dev -- --host` startar med ett självsignerat certifikat
(`@vitejs/plugin-basic-ssl`). Öppna `https://<datorns-ip>:5173` på mobilen (samma wifi),
acceptera certifikatvarningen och tillåt kameran.

PWA-installation och offline-läge kräver ett riktigt certifikat och fungerar först när appen ligger på
GitHub Pages (https). `NO_HTTPS=1 npm run dev` stänger av HTTPS (räcker för datorn, där `localhost` är säker).

## Struktur

- `src/lib/plates.ts` – reglerna för regnummer (normalisering, svenska skyltar, OCR-rättning, ISO 6346) + tester
- `src/lib/ocr.ts` – OCR-kedjan (beskärning, gråskala, kontrast, blockrensning, tesseract)
- `src/lib/tracker.ts` – autolägets "2 gånger i rad" och 8 sekunders spärr
- `src/lib/voice.ts` – röstinmatning (sv-SE, bokstavering)
- `src/data/store.ts` – datalagrets gränssnitt. Komponenterna känner bara till detta;
  `src/data/dexieStore.ts` är IndexedDB-implementationen. All data ligger i telefonen (IndexedDB), ingen server.
- `src/dev/ocrHarness.ts` – ritar syntetiska skyltar och kör dem genom OCR-kedjan (utvecklingsverktyg)

## Typsnitt

Barlow Condensed (via `@fontsource`) och JetBrains Mono (officiella filer i `src/assets/fonts`, OFL) ligger lokalt.
JetBrains Mono används med `font-feature-settings: "zero"` för streckad nolla. Fontsource-versionen saknar
den funktionen, därför ligger de officiella filerna i projektet.

## AI-läsning (Plate Recognizer)

Autoläget låter Plate Recognizer läsa skyltarna. Är träffsäkerheten ≥ 85 % läggs numret till direkt.
Lokal OCR körs fortfarande: den läser containrar (kontrollsiffran validerar dem), avgör om det finns något
i ramen och tar över om AI inte är tillgänglig (ingen nyckel, kvoten slut eller offline).

1. Skapa ett konto på https://platerecognizer.com och kopiera API-nyckeln (Snapshot Cloud, gratisnivå).
2. Lokalt: kopiera `.env.example` till `.env.local` och fyll i `PLATE_RECOGNIZER_TOKEN`. Starta om dev-servern.
3. På GitHub Pages finns ingen server, så AI-läsningen fungerar bara lokalt (se GitHub Pages nedan).

Nyckeln ligger bara på servern (`server/readPlate.ts`, `api/read-plate.ts`), aldrig i appen. För att spara kvot
anropas AI bara när bilden i ramen ändrats (eller efter 4–8 s). Gränsen 85 % ligger i `AI_AUTO_ADD_SCORE` (`src/lib/aiOcr.ts`).

## Containerläge

Välj kategorin **Container** så byter skanningen till containerläge: högre ram, flera rader och lokal OCR som tar bort
korrugeringens lodräta ränder först. Hittar den inget anropas moln-OCR (OCR.space, gratis) som läser all text; appen letar sedan
upp nummer med stämmande ISO 6346-kontrollsiffra och lägger till dem direkt.

Nyckel: skapa en gratis på https://ocr.space/ocrapi och lägg `OCR_SPACE_TOKEN=...` i `.env.local`. Utan nyckel
körs bara den lokala läsningen. Moln-anropen görs bara när bilden i ramen ändrats (eller efter 4–8 s).

## Papperslista och jämförelse

Varje låsning har tre flikar: **Skanna**, **Papper** och **Jämför** (flikraden delar bredden lika, så en fjärde flik får plats).

- **Papper:** listan från webbtools läses in genom att fota papperet (OCR, hel sida, PSM 6, nedskalad till max 1800 px) eller genom en
  `.xlsx`/`.xls`/`.csv`-fil (SheetJS, laddas först när en fil väljs). Allt granskas före sparning; sedan "Lägg till" eller "Ersätt hela listan".
- **Jämför:** `src/lib/compare.ts` är en ren funktion. Checka IN = skannat men inte på papperet, Checka UT = på papperet men inte skannat,
  Kontrollera = troliga läsfel (Levenshtein ≤ 1 eller förväxlingsbara tecken 0/O, 1/I/L, 5/S, 8/B, 2/Z), Stämmer = i båda.
  Bockar och SAMMA/OLIKA-beslut sparas per låsning.
- `src/lib/extract.ts` plockar ut nummer ur text och kalkylblad med samma regler som skanningen.

## SNABB, delning och avslut

- **Fasta fordon:** Epoq 1–6 och Tip-trailer är knappar i Skanna (ett tryck lägger dem i listan, ett till tar bort dem). Listan ligger i `src/config/fixedVehicles.ts`.
  De jämförs inte med papperslistan.
- **Skicka till vakten:** `src/lib/summary.ts` bygger texten och utskriftsdata. Skickas via `navigator.share`, annars urklipp, annars ett fält att markera i.
- **Avsluta låsning:** låser alla ändringar (datalagret kastar `SessionClosedError`) och kan öppnas igen.

## GitHub Pages

Appen är en statisk SPA (hash-routing) och kan läggas på GitHub Pages. Bygg med sökvägen till repot:

```bash
VITE_BASE=/<repo-namn>/ npm run build   # dist/ publiceras på https://<användare>.github.io/<repo-namn>/
```

Begränsningar: Pages har ingen server, så `api/read-plate` och `api/read-text` (AI-nycklarna) fungerar inte där. Appen faller då
tillbaka på lokal OCR. Sätt `VITE_API_BASE` till en egen server om du vill ha AI på den publicerade sidan.
Lägg aldrig API-nycklar i frontend-bygget.
Publicering sker automatiskt: `.github/workflows/pages.yml` kör tester och bygger vid varje push till `main`. Slå på det en gång under
Settings → Pages → Source: **GitHub Actions**. Då hamnar appen på `https://<användare>.github.io/<repo>/`.

## Lagring och överföring (utan server)

- **Lagring:** allt sparas i telefonen (IndexedDB) och fungerar offline. Webbläsaren kan rensa data om telefonen blir full eller om du
  rensar webbplatsdata, så skicka eller spara låsningar du vill behålla (se nedan).
- **Skicka låsningen** (Jämför → "Skicka låsningen"): skapar en länk (med QR-kod när den är kort) eller en fil `*.lasning.json`.
  Listorna ligger inbakade i länkens `#`-del och skickas aldrig till någon server. Länken delas via delningsbladet eller kopieras.
- **Ta emot** (startsidan → "Ta emot låsning"): öppna länken, klistra in den eller välj filen. Du ser innehållet först och väljer
  **ny låsning** eller **slå ihop med pågående**. Vid ihopslagning behålls allt som redan finns, nya nummer läggs till (inga dubbletter)
  och en avbockad rad förblir avbockad.
- Detta är en kopia, inte live. Behöver vakten en uppdatering skickar du igen.
- Logik och tester: `src/data/snapshot.ts`, `DexieStore.exportSession/importSnapshot`, `src/data/snapshot.test.ts`.

## AI-läsning på den publicerade sidan (valfritt)

GitHub Pages har ingen server, så nycklarna får inte ligga i appen. `worker/` är en liten Cloudflare Worker (gratis) som håller nycklarna och
bara svarar sidan på `ALLOWED_ORIGIN`. Från mappen `worker/`:

```bash
npx wrangler login
npx wrangler secret put PLATE_RECOGNIZER_TOKEN
npx wrangler secret put OCR_SPACE_TOKEN      # valfri, för containrar
npx wrangler deploy                           # skriver ut adressen https://lasning-ai.<konto>.workers.dev
```

Lägg adressen som variabel `VITE_API_BASE` under repots Settings → Secrets and variables → Actions → Variables, och kör om workflowet.
Utan variabeln används lokal OCR.

