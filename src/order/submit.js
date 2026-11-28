import { ORDER_CONFIG } from '../config/orders.js';
import { buildOrderZip } from './orderPackage.js';

/** Submit an order. Returns { mode: 'download' | 'sent', reference? }. */
export async function submitOrder(order, config = ORDER_CONFIG) {
  const { json, zip } = buildOrderZip(order);
  const fileName = `deck-order-${json.deck.shapeId}-${json.createdAt.slice(0, 10)}.zip`;
  if (!config.endpoint) {
    const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return { mode: 'download', fileName };
  }
  const body = new FormData();
  body.append('order', new Blob([JSON.stringify(json)], { type: 'application/json' }), 'order.json');
  body.append('package', new Blob([zip], { type: 'application/zip' }), fileName);
  const res = await fetch(config.endpoint, { method: 'POST', body });
  if (!res.ok) throw new Error(`Order submission failed (${res.status}).`);
  const data = await res.json().catch(() => ({}));
  return { mode: 'sent', reference: data.reference ?? null };
}
