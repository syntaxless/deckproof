/**
 * Preflight rules: every threshold the artwork review uses lives here.
 *
 * Edit values in this file to change how strict the review is. Each rule
 * says where it came from:
 *   [PD]  stated on pointdistribution.com (page named in docs/PRINT_RULES.md)
 *   [ASM] our assumption, because the reference pages don't give a number.
 *         Confirm these with the factory before launch.
 */
export const PREFLIGHT_RULES = {
  files: {
    // [PD] "300dpi tiff or jpeg (compressed) files in CMYK at actual size".
    // PNG is accepted for convenience. Vector formats are preferred for
    // screen printing but this version can't rasterize them in the browser.
    rasterAccepted: ['image/jpeg', 'image/png', 'image/tiff'],
    rasterTolerated: ['image/webp', 'image/gif', 'image/bmp'],
    // Production files: layered Photoshop (PSD/PSB) and PDF, including
    // PDF/X-4 and .ai files saved with PDF compatibility. Their spot colour
    // separations are read too.
    productionAccepted: ['image/vnd.adobe.photoshop', 'application/pdf', 'application/postscript', 'application/illustrator'],
    vectorExtensions: ['ai', 'eps', 'pdf', 'svg'],
    // [PD] submission page limit is 200 MB. Apex's uploader takes 250 MB.
    // Set per brand in src/config/brands.js (maxUploadMB).
    maxBytes: 200 * 1024 * 1024,
  },

  resolution: {
    // [PD] 300 dpi at actual print size.
    targetDpi: 300,
    // [ASM] small rounding tolerance so 290 dpi still passes.
    passDpi: 285,
    // [PD] "some graphics look fine at about 100 dpi" (e.g. distressed art),
    // so below 150 fails and 150-285 warns. [ASM] for the 150 cutoff.
    failDpi: 150,
    // [PD] upsampling doesn't fix low resolution. [ASM] the detector compares
    // 1-pixel and 2-pixel steps across edges at native resolution. Crisp art
    // scores about 1.6-2.0, art enlarged 2x scores about 1.3, 3x about 1.2.
    sharpnessWarn: 1.4,
  },

  layout: {
    // [ASM] how far the artwork's aspect ratio can differ from the bleed
    // canvas before we warn that it will be cropped or letterboxed.
    // Apex's production rule: files within 1% of the template size.
    aspectTolerance: 0.01,
    // Other artboards production accepts for standard decks. Apex builds spot
    // colour transfers on a 9" x 33" artboard.
    altArtboards: [{ width: 9, length: 33, name: '9" x 33" spot colour transfer' }],
    // Layer names that are template or guide layers. Visible ones print.
    templateLayerPattern: '\\b(guides?|template|die ?lines?|cut ?lines?|trim ?lines?|outlines?|truck ?holes?|info)\\b',
    // [PD] "an extra .25inch of graphic area is required to compensate for
    // the possible shifting". Art must reach this far past the deck edge.
    bleedPastEdge: 0.25,
    // [PD] keep important elements away from the live-area line. [ASM] 0.25"
    // inside the edge. Detail in this band can be trimmed or sanded.
    safeInsideEdge: 0.25,
    // [ASM] share of the danger band covered by high-contrast detail before
    // we warn (0.04 = 4%). Busy all-over patterns are expected to hit this,
    // which is why it is a warning and not a failure.
    edgeDetailWarnShare: 0.04,
    // [ASM] gradient strength (0-255 luminance step) treated as "detail".
    edgeDetailThreshold: 48,
  },

  templateArtifacts: {
    // [PD] Top problem #3: deck outlines and truck holes flattened into the
    // artwork will print. [ASM] the detector thresholds below.
    // Share of outline samples that must show a thin line for a failure.
    outlineHitShare: 0.55,
    // Luminance contrast that counts as a line.
    lineContrast: 40,
    // Number of the 8 truck holes that must show a ring/dot mark.
    holeHits: 6,
    holeContrast: 35,
  },

  color: {
    // [PD] submit in CMYK; RGB has a wider gamut than is printable.
    requireCmyk: false, // RGB is converted, so warn rather than fail.
    // [ASM] share of pixels outside the estimated coated-CMYK gamut that
    // triggers a warning about colour shift.
    outOfGamutWarnShare: 0.02,
  },

  complexity: {
    // [ASM] colour clustering tolerance in RGB distance.
    paletteTolerance: 28,
    // [ASM] the palette is the fewest clusters covering this share of pixels.
    paletteCoverage: 0.985,
    // [ASM] share of pixels in smooth tonal ramps above which the art is
    // treated as having gradients/photos.
    gradientShare: 0.12,
  },

  colorModes: {
    // Business rule (Apex Laminates / Point, decided 2026-11-27): recommend
    // spot colours up to this many flat colours, CMYK process above it or
    // whenever the art has gradients, fades or photos.
    maxSpotColors: 4,
  },

  methods: {
    // [PD] Direct screen: "14 x 7.5 maximum print size between the truck holes".
    directScreenMax: { length: 14, width: 7.5 },
    // [PD] Direct screen is for small 1-2 colour graphics and top prints.
    directScreenMaxColors: 2,
    // [PD] Screen-printed transfer "works best for 1-2 solid full length print colours".
    screenTransferBestColors: 2,
    // [PD] in-stock program minimum. One-off samples are available.
    orderMinimum: 25,
    // Business rule: screen methods are never recommended. Customers can still
    // choose them, and options that need them (specialty inks, foil) say so.
    recommend: 'digital',
  },
};

/**
 * Print methods. [PD] Skateboard Manufacturing (print options), Deck Printing
 * Options, Skateboard Printing 101.
 */
export const PRINT_METHODS = {
  digital: {
    id: 'digital',
    name: 'Digital heat transfer',
    summary: 'Full-colour print on a transfer sheet, heat-pressed so the ink bonds to the deck. Most artwork is best reproduced this way. No screen setup fees, single samples available.',
    limits: ['Pantone colours are matched closely, not exactly', 'No metallic, pearlescent, fluorescent or glow inks', 'Knockout prints have limitations'],
  },
  screenTransfer: {
    id: 'screenTransfer',
    name: 'Screen-printed heat transfer',
    summary: 'One screen per colour (C, M, Y, K and white for process). For 1-2 solid full-board colours, exact Pantone, metallics and knockouts. Setup fees per screen.',
    limits: ['No gradients, fades or photos', 'Every colour adds a screen and a setup fee'],
  },
  directScreen: {
    id: 'directScreen',
    name: 'Direct screen print',
    summary: 'Ink screened straight onto the deck. For small 1-2 colour graphics and top prints.',
    limits: ['Maximum 14" x 7.5" between the truck holes', 'No full-board prints', 'No fine detail'],
  },
};

/** Spot colour vs CMYK process. [PD] Printing 101, Artwork Info. */
export const COLOR_MODES = {
  spot: {
    id: 'spot',
    name: 'Spot colours (Pantone)',
    summary: 'Each colour is a Pantone Solid Coated swatch. Best for flat graphics with 4 or fewer colours: cleaner, more consistent colour.',
  },
  process: {
    id: 'process',
    name: 'CMYK process',
    summary: 'Colours are built from cyan, magenta, yellow and black. Needed for more than 4 colours, gradients, fades and photos.',
  },
};

/** Opacity / finish options. [PD] Skateboard Manufacturing, print options. */
export const FINISHES = {
  regular: {
    id: 'regular',
    name: 'Regular',
    summary: 'Full white underlay, so colours print solid. Transparent areas print white.',
  },
  transparent: {
    id: 'transparent',
    name: 'Transparent',
    summary: 'No white underlay. Wood grain shows through light colours and white areas are bare wood.',
  },
  knockout: {
    id: 'knockout',
    name: 'Knockout',
    summary: 'White under each colour, none where the wood should show. Usually screen printed with high minimums.',
  },
};

/**
 * Stocked bottom (background) pass colours. [PD] Point offers these but the
 * colour list is on a page we haven't read yet. [ASM] placeholder list:
 * replace names and hex values with Point's stocked colours.
 */
export const BACKGROUNDS = {
  none: { id: 'none', name: 'None (natural maple)', hex: null },
  black: { id: 'black', name: 'Black', hex: '#141414' },
  white: { id: 'white', name: 'White', hex: '#f4f2ec' },
  red: { id: 'red', name: 'Red', hex: '#b3261e' },
  blue: { id: 'blue', name: 'Blue', hex: '#1d4e9e' },
};

/** Veneer / wood options. [PD] Skateboard Manufacturing: available through a rep. */
export const VENEERS = {
  maple: { id: 'maple', name: 'Natural maple', plyColors: ['#d9b98a', '#c9a473', '#e3c79b'], rep: false },
  colored: { id: 'colored', name: 'Coloured veneers', plyColors: ['#d9b98a', '#2b6cb0', '#e3c79b', '#c53030', '#e3c79b', '#2f855a', '#d9b98a'], rep: true },
  bamboo: { id: 'bamboo', name: 'Bamboo', plyColors: ['#d8c48f', '#c8b37a', '#e2d29f'], rep: true },
};

/**
 * Add-ons. [PD] Artwork Info: digital can't print metallic, pearlescent,
 * fluorescent or phosphorescent inks; they need screen-printed transfers.
 * Skateboard Manufacturing: metallic ink and foil are combined with other
 * print types (bigger minimums, extra cost); wood burn through a rep.
 */
export const EXTRAS = {
  metallic: { id: 'metallic', name: 'Metallic ink', needsScreen: true },
  specialty: { id: 'specialty', name: 'Fluorescent, pearlescent or glow ink', needsScreen: true },
  foil: { id: 'foil', name: 'Foil', needsScreen: true },
  woodBurn: { id: 'woodBurn', name: 'Wood burn', needsScreen: false },
};

/** Top-side options. [PD] Direct screen is used for top prints. */
export const TOP_OPTIONS = {
  grip: { id: 'grip', name: 'Black griptape' },
  none: { id: 'none', name: 'No griptape (bare top)' },
  topPrint: { id: 'topPrint', name: 'Top print (direct screen)' },
};
