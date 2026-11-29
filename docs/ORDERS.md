# Orders (plan)

Customers can already press **Submit order** after reviewing their proof. Until a backend exists, this builds the full order package and downloads it as a `.zip` for the customer to send to their Point rep. Setting `endpoint` in `src/config/orders.js` switches it to posting the same package to a server.

## The order package

```
deck-order-<shape>-<date>.zip
  order.json                 customer, deck, print specs, review (schema below)
  artwork/<original file>    the bottom artwork exactly as uploaded
  artwork/top-<file>         top print artwork, if any
  proofs/proof-graphic.png   3D proof, graphic side
  proofs/proof-angle.png     3D proof, angled
  proofs/proof-top.png       3D proof, top side
  proofs/proof-flat-template.png  flat template with trim, bleed, safe area and flagged detail
```

`order.json` (schemaVersion 1):

```jsonc
{
  "schemaVersion": 1,
  "createdAt": "2026-11-28T04:33:00.000Z",
  "brand": "point",
  "customer": { "name": "", "email": "", "company": "", "phone": "", "website": "", "rep": "", "notes": "" },
  "deck": { "shapeId": "std-8.25", "shapeName": "8.25\" Standard", "template": "8.25 Standard Deck",
            "concave": "Steep", "plies": 7, "width": 8.25, "length": 31.75, "wheelbase": 14.125,
            "dimensionsEstimated": true },
  "print": { "method": "digital", "colorMode": "spot", "recommendedColorMode": "spot",
             "finish": "regular", "background": "none", "veneer": "maple", "extras": [],
             "top": "grip", "fit": "cover", "quantity": 25, "palette": ["#111111"], "dpi": 300 },
  "review": { "status": "warn", "printReady": true, "checks": [{ "id": "", "status": "", "title": "", "detail": "" }] },
  "files": { "artwork": "art.tif", "topArtwork": null, "proofs": ["proof-graphic.png"] }
}
```

The customer must tick "I approve this artwork" before submitting. A "Not print ready" proof can still be submitted, flagged for the rep.

## Backend (to decide later)

A small backend, kept separate from the static site on GitHub Pages:

1. `POST /orders` accepts `order` (JSON) and `package` (zip), stores the zip in file storage, saves the order row, and returns `{ reference }`.
2. Emails the customer a confirmation and notifies Point/Apex with a link to the package.
3. An admin view lists orders with their proofs, and lets a rep approve, request changes, or quote.

Open questions for Point: who receives orders, whether pricing or payment happens online, and which order system (if any) this should feed.
