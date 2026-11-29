# Deck Proof

Customers upload skateboard artwork, pick any Point Distribution deck shape, choose print options, and see:

- a **3D proof** of the art on the deck (graphic, top, angle and side views, optional trucks and wheels)
- a **flat template proof** with the trim line, bleed, safe area, truck holes and any at-risk detail marked
- an **artwork review**: print ready or not, spot colours vs CMYK process, and every production issue with a fix
- a **Submit order** step that packages the art, proofs, specs and review (see `docs/ORDERS.md`)

Everything runs in the browser. Nothing is uploaded to a server.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # preflight and shape unit tests
npm run build    # static site in dist/
```

Use the "Or try" buttons to load sample artwork: print-ready art, a 2-colour logo, and a file with the common problems.

## Where things live

| Path | What |
|---|---|
| `src/config/shapes.js` | **Deck shape catalog.** Add or edit shapes here: size, wheelbase, nose/tail, concave, kicks, end profile, bleed canvas, truck hole pattern. A shape can also use an explicit outline polygon from a vector file. |
| `src/config/preflight-rules.js` | **Preflight thresholds and every print option** (methods, spot/CMYK, finishes, background colours, veneers, add-ons, top side). Every value is tagged with where it came from. |
| `src/config/orders.js` | Order submission settings (backend endpoint, off for now). |
| `src/config/brands.js` | **Brands.** The app runs as Point Distribution, Apex Laminates or Summit (placeholder look until it has branding). Pick per site with `VITE_BRAND` in `.env` or a hostname list, or preview with `?brand=apex`. |
| `src/ui/theme-point.css`, `src/ui/theme-apex.css`, `src/ui/theme-summit.css` | **Brand themes.** All colours and fonts for each brand. Logos go in `public/brand/<brand>/`, licensed fonts in `public/fonts/`. |
| `docs/ORDERS.md` | Order package format and the backend plan. |
| `docs/PRINT_RULES.md` | The print rules distilled from the reference pages, and what each check does. |
| `src/analysis/preflight.js` | Runs the checks and recommends a method. Pure JS, no DOM. |
| `src/analysis/metrics.js` | Image measurements: palette, gradients, sharpness, CMYK gamut estimate, content bounds. |
| `src/analysis/decode.js` | Reads JPEG, PNG, TIFF (incl. CMYK) and SVG, plus colour mode and dpi from the file header. |
| `src/analysis/separations.js`, `decodeProduction.js` | Production files: PSD/PSB (spot channels or Pantone-named layers), TIFF spot channels, PDF/X-4 and PDF-compatible AI (Separation inks, live fonts). |
| `guide.html`, `public/examples/` | Artwork guide and the example files zip (rebuild with `node scripts/make-examples.mjs`). |
| `src/config/privateShapes.js` | Private shapes unlocked by a shape code (add with `node scripts/add-private-shape.mjs`). |
| `src/render/` | three.js deck model and textures. |
| `src/ui/` | Report, flat proof, sample art, styles. |

## How the proof is built

The art is centered on the shape's full-bleed canvas (9" x 34" for decks 8.5" and under), image top = nose. "Fill deck" scales it to cover the canvas, "Show whole image" fits it inside. The 3D deck is generated from the shape data: outline, concave, nose and tail kicks, 7-ply edge, and drilled truck holes. Finishes are simulated: regular (white underlay), transparent (multiply over maple), knockout (wood where the art is empty).

Proof colours are approximate. A browser can't show CMYK print colour exactly.

## Known limits

- EPS files can't be previewed. AI files work when saved with PDF compatibility on.
- PDF previews use page 1. Raster images inside a PDF aren't checked for resolution yet.
- Deck lengths, wheelbases, kicks and the XL, old school and pintail artboards are estimates until the Illustrator templates are traced in. Shapes take an exact `outline` polygon for that.
- The stocked background colours are a placeholder list.
- Logos and licensed fonts (Gotham; Pricemart Sign, DDC Hardware, Proxima Nova) aren't added yet. Free stand-in fonts are used and the logo spot stays empty.
- The checks are heuristics. A person should still sign off on each proof.

## Deploy

Merging to `main` runs `.github/workflows/pages.yml`: tests, build, then publish `dist/` to GitHub Pages at https://deckproof.itschefff.com (the domain is set by `public/CNAME`). In the repo's Settings > Pages, "Source" must be **GitHub Actions**.
