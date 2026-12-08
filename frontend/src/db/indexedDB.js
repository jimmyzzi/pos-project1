// IndexedDB helper for offline sale storage.
// Uses the `idb` package — a tiny wrapper over raw IndexedDB.
import { openDB } from 'idb';

const DB_NAME = 'dekutes-pos';
const STORE = 'sync_queue';

// Opens (or creates) the database. Called every time we need it.
export async function getDB() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      // Runs only on first creation
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'client_txn_id' });
        store.createIndex('status', 'status');
      }
    },
  });
}

// Save a sale that couldn't be sent to the cloud.
export async function saveOfflineSale(sale) {
  const db = await getDB();
  await db.put(STORE, {
    ...sale,
    status: 'QUEUED_OFFLINE',
    created_at: new Date().toISOString(),
  });
}

// Return all sales that haven't been synced yet.
export async function getQueuedSales() {
  const db = await getDB();
  return db.getAllFromIndex(STORE, 'status', 'QUEUED_OFFLINE');
}

// Mark a sale as successfully synced.
export async function markSynced(client_txn_id) {
  const db = await getDB();
  const rec = await db.get(STORE, client_txn_id);
  if (rec) {
    rec.status = 'SYNCED';
    rec.synced_at = new Date().toISOString();
    await db.put(STORE, rec);
  }
}

// Mark a sale as failed (e.g. rejected by the server).
export async function markFailed(client_txn_id) {
  const db = await getDB();
  const rec = await db.get(STORE, client_txn_id);
  if (rec) {
    rec.status = 'FAILED';
    await db.put(STORE, rec);
  }
}

// Return everything (used by the queue counter).
export async function getAllSales() {
  const db = await getDB();
  return db.getAll(STORE);
}