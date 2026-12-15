# Convertisseur local

Comment fonctionne l'outil : [article en français](https://www.custom-digital-services.com/blog/convertisseur-fichiers-webassembly-navigateur/?utm_source=github&utm_medium=readme&utm_campaign=convertisseur-local) · How it works: [English article](https://www.custom-digital-services.com/en-us/blog/convertisseur-fichiers-webassembly-navigateur/?utm_source=github&utm_medium=readme&utm_campaign=convertisseur-local)

Universal file converter that runs **100% in your browser**: PDF, images, Word, Excel. Your files never leave your device. No upload, no server, no account. GDPR-friendly by design.

Un convertisseur de fichiers universel qui fonctionne **100% dans votre navigateur** : PDF, images, Word, Excel. Vos fichiers ne quittent jamais votre appareil. Aucun envoi, aucun serveur, aucun compte.

## Why / Pourquoi

Cloud converters (iLovePDF, Smallpdf, CloudConvert...) upload your documents to third-party servers, even if they delete them after a few hours. For sensitive documents (legal, accounting, health, HR), the file has still left your device, transited networks and been stored by a third party. This tool performs every conversion locally with WebAssembly and browser APIs: nothing is ever sent anywhere.

## Conversions (v2)

| From | To |
|---|---|
| PDF | PNG / JPG (per page), merge, split, MD / DOCX / TXT (labeled preview fidelity) |
| PNG / JPG / WebP / AVIF / TIFF / GIF / BMP / SVG | PNG / JPG / WebP / AVIF / TIFF / GIF / BMP, PDF |
| Markdown | HTML / PDF / DOCX / TXT / EPUB |
| HTML | MD / TXT / EPUB |
| DOCX | PDF (preview), MD (preview) |
| XLSX | CSV / JSON / HTML / PDF (medium fidelity) |
| CSV | XLSX / JSON |
| YAML / XML / JSON | JSON / YAML / XML / CSV (flat) |
| TXT | PDF / MD |

Text-based PDF/DOCX outputs are honestly labeled "preview" fidelity: they preserve text and structure, not layout.

Google Drive shortcuts contain no document. The app suggests an export for each shortcut type. Les raccourcis Google Drive ne contiennent pas le document. L’application indique le format d’export adapté à chaque raccourci.

| Shortcut / Raccourci | Export |
|---|---|
| Google Docs (.gdoc) | DOCX |
| Google Sheets (.gsheet) | XLSX / CSV |
| Google Slides (.gslides) | PDF |
| Google Drawings (.gdraw) | PNG / PDF |

JSON and YAML require UTF-8. For CSV, TXT, Markdown and HTML, the app recognizes UTF-8 and UTF-16 byte order marks. Without a mark, it tries UTF-8 first and reports a Windows-1252 fallback. When converting tables to JSON, it flags renamed or added columns. Empty CSV header fields and blank columns between XLSX fields keep their positions. The first line determines the CSV separator, with a comma as the default. YAML exports use signed exponents such as `1.0e+3` for YAML 1.1 and 1.2 readers.

XML output uses UTF-8. A single JSON value such as `1.10` becomes `<root>1.10</root>`. A top-level array uses `<item>` elements inside `<root>`. The app blocks downloads for invalid tag names, undeclared namespace prefixes, forbidden characters such as form feeds, or multiple root elements.

Les fichiers JSON et YAML doivent être en UTF-8. Pour les fichiers CSV, TXT, Markdown et HTML, l’application reconnaît les marques d’ordre des octets UTF-8 et UTF-16. Sans marque, elle essaie d’abord l’UTF-8 et signale tout repli sur Windows-1252. Lors de la conversion de tableaux en JSON, elle signale les colonnes renommées ou ajoutées. Les champs vides de l’en-tête CSV et les colonnes vides entre deux colonnes XLSX gardent leur position. La première ligne détermine le séparateur CSV, avec la virgule par défaut. Les exports YAML utilisent des exposants signés comme `1.0e+3` pour les lecteurs YAML 1.1 et 1.2.

Le XML produit est en UTF-8. Une valeur JSON isolée comme `1.10` devient `<root>1.10</root>`. Un tableau à la racine du JSON produit des éléments `<item>` dans `<root>`. L’application bloque le téléchargement si le XML contient des noms de balises invalides, des préfixes non déclarés, des caractères interdits comme les sauts de page ou plusieurs éléments racines.

Deliberately out of scope: faithful-layout PDF to DOCX (no viable open source WASM library exists), real PDF compression (Ghostscript/MuPDF are AGPL), HEIC (HEVC patents), pandoc (GPL), video and audio.

## Tech

- Vite + React 19 + TypeScript strict + Tailwind CSS v4, fully static, no backend
- Every conversion runs in a Web Worker; WASM codecs are lazy-loaded per conversion
- PWA: works offline after the first load
- Strict CSP with no external `connect-src`: the "no upload" claim is technically enforced

## Development

```bash
npm install
npm run dev          # dev server
npm run test         # unit tests (Vitest)
npm run build        # build dist for Playwright / préparer dist pour Playwright
npm run test:e2e     # end-to-end tests (Playwright)
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit
npm run check:licenses  # dependency license allowlist (no AGPL/LGPL)
```

## License

MIT. Dependency policy: only MIT / Apache-2.0 / BSD / MPL-2.0 (and equivalent permissive) licenses are allowed, enforced by `npm run check:licenses` in CI. See the third-party licenses page in the app for attributions.

## About

Built and maintained by [Kevin Tomas](https://www.custom-digital-services.com/?utm_source=github&utm_medium=readme&utm_campaign=convertisseur-local), freelance Power Platform and Microsoft AI consultant (Custom Digital Services).
Try it online: [www.custom-digital-services.com/outils/convertisseur](https://www.custom-digital-services.com/outils/convertisseur/?utm_source=github&utm_medium=readme&utm_campaign=convertisseur-local). More free tools: [www.custom-digital-services.com/outils](https://www.custom-digital-services.com/outils/?utm_source=github&utm_medium=readme&utm_campaign=convertisseur-local)
