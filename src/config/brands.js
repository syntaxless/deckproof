/**
 * Brands the app can run as. The same build serves both sites; the brand is
 * picked when the page loads (see the script at the top of index.html):
 *
 *   1. ?brand=point or ?brand=apex in the URL (handy for previews)
 *   2. the site's hostname, matched against `hosts` below
 *   3. VITE_BRAND from the build environment (.env), defaulting to point
 *
 * reps: the sales reps a customer can pick on the order form, e.g.
 *   [{ id: 'sam', name: 'Sam Lee', email: 'sam@example.com' }]. Empty shows
 *   "Not sure / no rep yet" only, and the rep is assigned after ordering.
 * maxUploadMB: largest artwork file accepted.
 *
 * Colours and fonts live in src/ui/theme-<id>.css. Logos go in
 * public/brand/<id>/logo.svg (the white version, for the coloured top bar).
 */
export const BRANDS = {
  point: {
    id: 'point',
    name: 'Point Distribution',
    rep: 'Point rep',
    aRep: 'A Point rep',
    logo: '/brand/point/logo.svg',
    hosts: [],
    reps: [],
    maxUploadMB: 200,
  },
  apex: {
    id: 'apex',
    name: 'Apex Laminates',
    rep: 'Apex rep',
    aRep: 'An Apex rep',
    logo: '/brand/apex/logo.svg',
    hosts: [],
    reps: [],
    maxUploadMB: 250,
  },
  // Summit covers the middle ground: runs bigger than Point's small, quick
  // orders and smaller than Apex's large, slower ones. No branding yet, so it
  // uses a plain placeholder theme.
  summit: {
    id: 'summit',
    name: 'Summit',
    rep: 'Summit rep',
    aRep: 'A Summit rep',
    logo: '/brand/summit/logo.svg',
    hosts: [],
    reps: [],
    maxUploadMB: 250,
  },
};

export const DEFAULT_BRAND = 'point';

export function pickBrand({ query = '', hostname = '', fallback = DEFAULT_BRAND } = {}) {
  const asked = new URLSearchParams(query).get('brand');
  if (asked && BRANDS[asked]) return asked;
  const byHost = Object.values(BRANDS).find((b) => b.hosts.some((h) => hostname === h || hostname.endsWith(`.${h}`)));
  if (byHost) return byHost.id;
  return BRANDS[fallback] ? fallback : DEFAULT_BRAND;
}

/** The brand the page is running as (set on <html data-brand> at load). */
export function currentBrand() {
  const id = typeof document !== 'undefined' ? document.documentElement.dataset.brand : null;
  return BRANDS[id] ?? BRANDS[DEFAULT_BRAND];
}
