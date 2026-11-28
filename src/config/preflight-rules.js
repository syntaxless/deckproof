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
    vectorExtensions: ['ai', 'eps', 'pdf', 'svg'],
    // [PD] submission page limit is 200 MB.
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
    aspectTolerance: 0.03,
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

  methods: {
    // [PD] Direct screen: "14 x 7.5 maximum print size between the truck holes".
    directScreenMax: { length: 14, width: 7.5 },
    // [PD] Direct screen is for small 1-2 colour graphics.
    directScreenMaxColors: 2,
    // [PD] Screen-printed transfer "works best for 1-2 solid full length print colours".
    screenTransferBestColors: 2,
    // [PD] >2 colours: digital is usually cheaper "unless you are doing 100s".
    // [ASM] quantities at which screen setup fees pay off.
    screenTransferMinQty: 100,
    screenTransferManyColorsMinQty: 300,
    screenTransferMaxColors: 5,
    // [PD] in-stock program minimum.
    orderMinimum: 25,
  },
};

/**
 * Print methods offered, with what each can and can't do. [PD] Skateboard
 * Manufacturing (print options) and Skateboard Printing 101.
 */
export const PRINT_METHODS = {
  digital: {
    id: 'digital',
    name: 'Digital heat transfer',
    summary:
      'Full-colour digital print on a transfer sheet, heat-pressed onto the deck. No screen setup fees.',
    goodFor: ['Many colours', 'Gradients, fades and shading', 'Photos and fine detail', 'Small runs and samples'],
    limits: [
      'Pantone colours are matched closely, not exactly',
      'No metallic, pearlescent, fluorescent or glow inks',
      'Knockout prints are possible but limited',
    ],
  },
  screenTransfer: {
    id: 'screenTransfer',
    name: 'Screen-printed heat transfer',
    summary:
      'Each colour is screened onto a transfer sheet, then heat-pressed. One screen per colour, with setup fees.',
    goodFor: ['1-2 solid colours', 'Exact Pantone matching', 'Metallic and specialty inks', 'Knockout prints', 'Large runs'],
    limits: ['No gradients, fades or photos', 'Every extra colour adds a screen and a setup fee'],
  },
  directScreen: {
    id: 'directScreen',
    name: 'Direct screen print',
    summary: 'Ink screened straight onto the deck. Best for small one or two colour graphics and top prints.',
    goodFor: ['Small 1-2 colour logos', 'Top-side prints', 'Graphics over a stocked background colour'],
    limits: ['Maximum 14" x 7.5" between the truck holes', 'Not for full-bleed graphics', 'Not for fine detail'],
  },
};

/** Opacity / finish options. [PD] Skateboard Manufacturing, print options. */
export const FINISHES = {
  regular: {
    id: 'regular',
    name: 'Regular (white underlay)',
    summary: 'Full white underlay, so colours print solid. Transparent areas print white.',
  },
  transparent: {
    id: 'transparent',
    name: 'Transparent (wood shows through)',
    summary: 'No white underlay. Wood grain shows through light colours, and white areas are bare wood.',
  },
  knockout: {
    id: 'knockout',
    name: 'Knockout (wood where art is empty)',
    summary: 'White under each colour, none where the wood should show. Usually screen printed.',
  },
};
