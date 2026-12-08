// Product catalogue + inventory management.
import { Router } from 'express';
import { supabase } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// GET /api/products
// - Supervisor: stock for their own branch
// - MD with ?branch_id=: stock for that branch
// - MD without branch_id: AGGREGATE stock summed across all branches
router.get('/', requireAuth, async (req, res) => {
  const requestedBranch = req.query.branch_id;
  const branch_id = requestedBranch || req.user.branch_id;

  const { data: products, error: pErr } = await supabase.from('products').select('*');
  if (pErr) return res.status(500).json({ error: pErr.message });

  // Branch-specific view
  if (branch_id) {
    const { data: inv } = await supabase
      .from('branch_inventory')
      .select('sku, current_stock_qty, reorder_level')
      .eq('branch_id', branch_id);
    const stockMap = Object.fromEntries((inv || []).map(i => [i.sku, i]));
    return res.json(products.map(p => ({
      ...p,
      current_stock_qty: stockMap[p.sku]?.current_stock_qty ?? 0,
      reorder_level: stockMap[p.sku]?.reorder_level ?? 0,
    })));
  }

  // Aggregate view (MD, no branch selected)
  const { data: allInv, error: invErr } = await supabase
    .from('branch_inventory')
    .select('sku, current_stock_qty, reorder_level');
  if (invErr) return res.status(500).json({ error: invErr.message });

  const agg = {};
  for (const row of allInv || []) {
    if (!agg[row.sku]) agg[row.sku] = { current_stock_qty: 0, reorder_level: 0 };
    agg[row.sku].current_stock_qty += row.current_stock_qty;
    // Use the highest reorder level across branches
    agg[row.sku].reorder_level = Math.max(agg[row.sku].reorder_level, row.reorder_level);
  }

  res.json(products.map(p => ({
    ...p,
    current_stock_qty: agg[p.sku]?.current_stock_qty ?? 0,
    reorder_level: agg[p.sku]?.reorder_level ?? 0,
    aggregated: true,
  })));
});

// POST /api/products — create a new product
router.post('/', requireAuth, requireRole('SUPERVISOR', 'MD'), async (req, res) => {
  const { sku, product_name, unit_price, category, branch_id } = req.body;
  if (!sku || !product_name || !unit_price) {
    return res.status(400).json({ error: 'SKU, name, price required' });
  }

  const { data: prod, error: pErr } = await supabase
    .from('products')
    .upsert({ sku, product_name, unit_price, category })
    .select()
    .single();
  if (pErr) return res.status(500).json({ error: pErr.message });

  // Initialise an inventory row for the branch so the product shows up in POS
  const bid = branch_id || req.user.branch_id;
  if (bid) {
    await supabase.from('branch_inventory').upsert(
      { branch_id: bid, sku, current_stock_qty: 0, reorder_level: 10 },
      { onConflict: 'branch_id,sku' }
    );
  }

  res.status(201).json(prod);
});

// PATCH /api/products/stock — set stock for one SKU
router.patch('/stock', requireAuth, requireRole('SUPERVISOR', 'MD'), async (req, res) => {
  const { sku, branch_id, current_stock_qty, reorder_level } = req.body;
  if (!sku) return res.status(400).json({ error: 'sku is required' });
  if (current_stock_qty == null) return res.status(400).json({ error: 'current_stock_qty is required' });

  // MD must specify a branch; Supervisor defaults to their own
  let bid = branch_id;
  if (!bid) {
    if (req.user.role === 'MD') {
      return res.status(400).json({ error: 'branch_id is required for MD updates' });
    }
    bid = req.user.branch_id;
  }

  const update = { current_stock_qty };
  if (reorder_level != null) update.reorder_level = reorder_level;

  // Try update first
  const { data: updated, error: updErr } = await supabase
    .from('branch_inventory')
    .update(update)
    .eq('branch_id', bid)
    .eq('sku', sku)
    .select();
  if (updErr) return res.status(500).json({ error: updErr.message });

  // If no row existed, create it (so MD can seed stock for a new branch)
  if (!updated || updated.length === 0) {
    const { error: insErr } = await supabase.from('branch_inventory').insert({
      branch_id: bid,
      sku,
      current_stock_qty,
      reorder_level: reorder_level ?? 10,
    });
    if (insErr) return res.status(500).json({ error: insErr.message });
  }

  res.json({ ok: true, branch_id: bid, sku, current_stock_qty });
});

export default router;