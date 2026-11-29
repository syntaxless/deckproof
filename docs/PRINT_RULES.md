# Skateboard print rules (reference)

Printing is done by Apex Laminates LLC (Point Distribution's parent company) following Point's guidelines, so Point's public pages are the rule source.

What the preflight checks and why. Distilled from Point Distribution's public pages, read on 2026-11-25:

| Short name | Page |
|---|---|
| Artwork Info | https://pointdistribution.com/artwork-info/ |
| Custom Skateboards | https://pointdistribution.com/custom-skateboards/ |
| Skateboard Manufacturing | https://pointdistribution.com/skateboard_manufacturing/ (`#print_option`, `#deck_spec`) |
| Printing 101 | https://pointdistribution.com/skateboard-printing-101/ |
| Top Problems | https://pointdistribution.com/top-problems-with-custom-skateboard-artwork/ |
| Artwork Templates | https://pointdistribution.com/skateboard_artwork_templates/ |

The numbers live in code at `src/config/preflight-rules.js` (thresholds) and `src/config/shapes.js` (deck shapes). Each value there is tagged `[PD]` when it comes from these pages or `[ASM]` when it's our assumption.

## Decks

- 7 plies of North American hard rock maple unless stated otherwise. Pintails are usually 7-ply, 8 or 9 on a custom run. *(Skateboard Manufacturing)*
- Stock widths for Mellow and Steep concaves: 7.5 to 8.5 in 1/8" steps. XL Street 8.75 and 9.0. Mini 7.5. Old School 10. Pintail longboards 37, 42, 46. *(Skateboard Manufacturing)*
- Concaves: **Mellow** (flat spots past the outer truck holes, for technical skating), **Steep** (steep nose/tail, medium-deep center; best seller), **Old School** (longer wheelbase, around 10" wide), **Flat** (old flat street concave), **Pintail LB**. *(Skateboard Manufacturing)*
- **Not published:** length, wheelbase, nose and tail length, kick angles and truck hole layout for each shape. `shapes.js` uses typical industry values for these. Replace them with the factory's spec sheet.

## Artwork size, bleed and safe area

- Full-bleed artwork is **9" x 34"** and fits every standard deck 8.5" and under. *(Artwork Templates)*
- Wider decks have their own templates (8.75 and 9.0 XL, Old School, cruisers, pintails). Their exact sizes aren't listed on the page. We use deck width + 0.5" and at least 34" (or deck length + 1.5").
- Prints can shift slightly, so the art must reach **0.25" past the deck edge**. Keep text and important elements away from the edge. *(Artwork Templates)*
- If one graphic goes on several widths, size it for the largest deck. Smaller decks just trim more. *(Skateboard Manufacturing, Artwork Templates)*

## Files

- **300 dpi at actual print size, CMYK**, as TIFF or compressed JPEG for digital transfers. *(Artwork Info, Artwork Templates)*
- Vector (.ai, .eps, .pdf made in Illustrator) for screen-printed work. Each colour on its own layer. *(Artwork Info)*
- RGB has a wider gamut than CMYK can print, so submit CMYK. Screens are brighter than print. *(Printing 101, Artwork Info)*
- Spot colours use Pantone Solid Coated. Anything else is converted to the nearest Pantone. *(Printing 101)*
- Up to 200 MB through the submission page. *(Artwork Info)*

## What the app recommends

Business rules set by Point (2026-11-27):

- **Always a digital heat transfer.** Screen printing is never suggested. Experienced artists can still pick a screen-printed transfer or a direct screen print under **Advanced**, and the review checks those methods' limits.
- **Spot colours vs CMYK process** is the recommendation instead:
  - **Spot colours (Pantone Solid Coated)** for art with 4 or fewer flat colours.
  - **CMYK process** for more than 4 colours, or any gradients, fades, shading or photos.
  - The limit is `colorModes.maxSpotColors` in `src/config/preflight-rules.js`.
- Metallic, fluorescent, pearlescent and glow inks and foil can't be printed digitally. Choosing them adds a screen-printed layer, with bigger minimums and a rep's confirmation.

## Print options in the app

| Option | Values | Source |
|---|---|---|
| Shape | Every shape with a template (22) | Artwork Templates |
| Concave | Mellow, Steep, Flat (standard); Mini; XL Street; Cruiser; Old School; Pintail LB | Skateboard Manufacturing |
| Plies | 7 (pintails 7, 8 or 9 on a custom run) | Skateboard Manufacturing |
| Colours | Recommended, Spot (Pantone), CMYK process | Printing 101 |
| Finish | Regular, Transparent, Knockout | Skateboard Manufacturing |
| Background colour | Stocked bottom pass colours (**placeholder list until Point's colours are added**) | Skateboard Manufacturing |
| Veneer | Natural maple, coloured veneers, bamboo (through a rep) | Skateboard Manufacturing |
| Add-ons | Metallic ink, fluorescent/pearlescent/glow ink, foil, wood burn | Artwork Info, Skateboard Manufacturing |
| Top side | Black griptape, bare top, top print (direct screen, up to 7.5" x 14", 1-2 colours) | Deck Printing Options |
| Print method (Advanced) | Digital heat transfer (standard), screen-printed transfer, direct screen | Deck Printing Options |

## Print methods

Every deck is printed with ink bonded to the wood. No stickers, vinyl or wraps. *(Skateboard Manufacturing)*

| Method | Best for | Can't do |
|---|---|---|
| **Digital heat transfer** | Many colours, gradients, photos, fine detail, small runs. No setup fee. About 300 dpi. | Exact Pantone (close only), metallic, pearlescent, fluorescent or glow inks. Knockout only with many limitations. |
| **Screen-printed heat transfer** | 1-2 solid full-length colours, exact Pantone, metallics, knockout, large runs. One screen and setup fee per colour. | Gradients, fades, shading, photos. More than 2 colours usually costs more than digital unless ordering hundreds. |
| **Direct screen print** | Small 1-2 colour graphics and top prints, often over a stocked background colour. | Anything over **14" x 7.5"** between the truck holes. Full-deck art (more than 3x the cost of a transfer). |

Mixing methods (for example a metallic layer over a digital print) is possible with a rep. Expect bigger minimums. *(Skateboard Manufacturing)*

### Finishes

- **Regular:** full white underlay, solid colours.
- **Transparent:** no white underlay. Wood grain shows through light colours and white is bare wood. Preview by setting the art to Multiply over maple.
- **Knockout:** white under each colour and none where the wood shows. Usually screen printed with high minimums.

### Quantities

- In-stock program from 25 decks. Price tiers at 25, 50, 100 and 300+. One-off sample decks are available. *(Skateboard Manufacturing, Custom Skateboards)*
- Custom shapes: 100 decks (two shapes of 50 if they share a laminate). Custom molds: hundreds. *(Skateboard Manufacturing)*

## Top artwork problems *(Top Problems)*

1. **Low resolution.** Looks fine small on screen, pixelates at 8" x 32". Upsizing doesn't help. Re-export from the source, trace solid art as vectors, or rebuild logos.
2. **Wrong size.** Art ignores bleed, live and safe areas, so shifting cuts off text. Use the template.
3. **Template lines flattened into the art.** Deck outlines and truck holes print on the deck. Keep them on a hidden layer, or send a full-bleed file without them.

## What the app checks

| Check | Fails when | Warns when |
|---|---|---|
| File type | Unsupported format or over 200 MB | WebP, GIF or BMP |
| Resolution | Under 150 dpi at print size | 150-285 dpi |
| Real detail | | Edges look enlarged from a smaller file |
| Sized to template | Landscape art | Proportions off by more than 1% (Apex's rule; 9" x 33" spot artboards also pass) |
| Bleed | Art doesn't reach 0.25" past the edge | Art stops at the outline with white in the bleed |
| Safe area | | High-contrast detail within 0.25" inside the edge (shown in red on the flat template) |
| Template lines | Deck outline or truck hole marks found in the art | Visible PSD layers named like guides, templates, die lines or info |
| Spot colour inks | Ink not named after a Pantone colour, "white" or "black" | Uncoated (U) swatch, process colour saved as a spot, or an empty plate |
| Live fonts | | PDF still has live text (not converted to outlines) |
| Colour mode | (optional: RGB) | RGB, with an estimate of colours outside CMYK |
| Transparency | | Soft edges with a knockout finish |
| Colours | Spot colours chosen for art with gradients | Spot colours chosen for more than 4 colours |
| Method fit (Advanced only) | Gradients with screen printing, full-deck art with direct screen | Too many colours for screen |
| Add-ons | | Specialty inks or foil (adds a screen layer) |
| Background colour | | Hidden under full-bleed art with a white underlay |
| Top print | Gradients | More than 2 colours |
| Finish | | Knockout with digital (a plain background colour in the file is treated as bare wood) |

### Not checked automatically (yet)

These need a person or an AI vision pass: whether text is legible, copyrighted or trademarked content, the deck's orientation (which end is the nose), whether "important" detail near the edge is actually important, and how the art looks on transparent wood.
