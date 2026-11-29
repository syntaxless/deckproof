/**
 * Order submission settings.
 *
 * Ordering isn't connected to a backend yet. With `endpoint: null` the
 * "Submit order" step builds the full order package and downloads it as a
 * .zip, which is exactly what will be sent once a backend exists.
 *
 * To connect a backend later, set `endpoint` to a URL that accepts a
 * multipart POST with two parts: `order` (order.json) and `package` (the
 * zip). See docs/ORDERS.md for the payload and the planned flow.
 */
export const ORDER_CONFIG = {
  endpoint: null,
  // Shown on the confirmation screen. {aRep} becomes the brand's rep, e.g. "A Point rep".
  contactNote: '{aRep} will review your proof and confirm pricing before anything is printed.',
};
