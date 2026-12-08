// Background worker: sends queued offline sales when Wi-Fi returns.
import { getQueuedSales, markSynced, markFailed } from '../db/indexedDB.js';
import { api } from './api.js';

let syncing = false;   // prevent overlapping runs

export async function trySync() {
  if (syncing) return;
  if (!navigator.onLine) return;                          // no network
  if (!localStorage.getItem('dekutes_token')) return;     // not logged in

  syncing = true;
  try {
    const queued = await getQueuedSales();
    if (queued.length === 0) return;

    // Send everything in a single batch
    const payload = queued.map((q) => ({
      client_txn_id: q.client_txn_id,
      branch_id: q.branch_id,
      counter_id: q.counter_id,
      total_amount: q.total_amount,
      payment_method: q.payment_method,
      items: q.items,
    }));

    const res = await api.syncBatch(payload);
    for (const r of res.results) {
      if (r.status === 'SYNCED') await markSynced(r.client_txn_id);
      else await markFailed(r.client_txn_id);
    }
    console.log(`[Sync] Synced ${res.synced} / ${queued.length}`);
  } catch (e) {
    console.error('[Sync] failed', e);
  } finally {
    syncing = false;
  }
}

// Call once on app start. Wires up listeners and a 30-second timer.
export function startSyncWatcher() {
  window.addEventListener('online', () => trySync());
  setInterval(trySync, 30_000);
  trySync();
}