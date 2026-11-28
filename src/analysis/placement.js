/**
 * Where the artwork sits on the deck.
 *
 * The artwork is centered on the shape's bleed canvas. Image top = nose.
 *   cover:   scaled so it fills the whole bleed canvas (edges may be cropped)
 *   contain: scaled so all of it is visible (bleed may be left uncovered)
 */
export function computePlacement(pixelWidth, pixelHeight, shape, fit = 'cover') {
  const { width: bw, length: bl } = shape.bleed;
  const sx = bw / pixelWidth;
  const sy = bl / pixelHeight;
  const inchesPerPixel = fit === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy);
  const artWidth = pixelWidth * inchesPerPixel;
  const artLength = pixelHeight * inchesPerPixel;
  // Fraction of the image that falls outside the bleed canvas (cover), and
  // fraction of the bleed canvas the image does not reach (contain).
  const croppedShare = 1 - (Math.min(artWidth, bw) * Math.min(artLength, bl)) / (artWidth * artLength);
  const uncoveredShare = 1 - (Math.min(artWidth, bw) * Math.min(artLength, bl)) / (bw * bl);
  return {
    fit,
    inchesPerPixel,
    dpi: 1 / inchesPerPixel,
    artWidth,
    artLength,
    croppedShare,
    uncoveredShare,
    pixelWidth,
    pixelHeight,
  };
}

/** Deck inches -> image pixel coordinates (at the given pixel size). */
export function deckToImage(placement, x, y, imgW = placement.pixelWidth, imgH = placement.pixelHeight) {
  const k = imgW / placement.pixelWidth;
  const ipp = placement.inchesPerPixel / k;
  return [imgW / 2 + x / ipp, imgH / 2 - y / ipp];
}

/** Image pixel -> deck inches. */
export function imageToDeck(placement, px, py, imgW = placement.pixelWidth, imgH = placement.pixelHeight) {
  const k = imgW / placement.pixelWidth;
  const ipp = placement.inchesPerPixel / k;
  return [(px - imgW / 2) * ipp, (imgH / 2 - py) * ipp];
}
