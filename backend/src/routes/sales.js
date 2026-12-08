// Handles sale creation (online single + offline batch sync).
import { Router } from 'express';
import { supabase } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// POST /api/sales — one sale from an online cashier
router.post('/', requireAuth, requireRole('CASHIER'), async (req, res) => {
  try {
    const result = await processTransaction(req.body, req.user);
    res.status(201).json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/sales/sync-batch — an array of offline sales
router.post('/sync-batch', requireAuth, async (req, res) => {
  const { sales } = req.body;
  if (!Array.isArray(sales) || sales.length === 0) {
    return res.status(400).json({ error: 'Empty batch' });
  }

  const results = [];
  for (const sale of sales) {
    try {
      const r = await processTransaction(sale, req.user);
      results.push({ client_txn_id: sale.client_txn_id, status: 'SYNCED', transaction_id: r.transaction_id });
    } catch (e) {
      results.push({ client_txn_id: sale.client_txn_id, status: 'FAILED', error: e.message });
    }
  }

  res.json({ synced: results.filter(r => r.status === 'SYNCED').length, results });
});

// Shared by both routes. Inserts the transaction, its items, and decrements stock.
async function processTransaction(payload, user) {
  const { client_txn_id, branch_id, counter_id, total_amount, payment_method, items } = payload;

  // IDEMPOTENCY: if we've already seen this client_txn_id, return the existing one.
  // This prevents duplicates when a batch is retried (e.g. the response was lost).
  const { data: existing } = await supabase
    .from('transactions')
    .select('transaction_id')
    .eq('client_txn_id', client_txn_id)
    .maybeSingle();
  if (existing) return { transaction_id: existing.transaction_id, idempotent: true };

  // Insert the main transaction row
  const { data: txn, error: txnErr } = await supabase
    .from('transactions')
    .insert({
      client_txn_id,
      branch_id: branch_id || user.branch_id,
      counter_id,
      cashier_id: user.user_id,
      total_amount,
      payment_method,
      synced_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (txnErr) throw new Error(txnErr.message);

  // Insert each line item
  const itemRows = items.map(it => ({
    transaction_id: txn.transaction_id,
    sku: it.sku,
    quantity: it.quantity,
    unit_price: it.unit_price,
  }));
  const { error: itemsErr } = await supabase.from('transaction_items').insert(itemRows);
  if (itemsErr) throw new Error(itemsErr.message);

  // Decrement stock per item (never below zero)
  for (const it of items) {
    const { data: inv } = await supabase
      .from('branch_inventory')
      .select('branch_inventory_id, current_stock_qty')
      .eq('branch_id', branch_id || user.branch_id)
      .eq('sku', it.sku)
      .maybeSingle();
    if (inv) {
      await supabase
        .from('branch_inventory')
        .update({ current_stock_qty: Math.max(0, inv.current_stock_qty - it.quantity) })
        .eq('branch_inventory_id', inv.branch_inventory_id);
    }
  }

  return { transaction_id: txn.transaction_id };
}

export default router;