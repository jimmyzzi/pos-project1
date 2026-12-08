import { Router } from 'express';
import { supabase } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
const router = Router();

// Add or Update Stock
router.post('/stock', requireAuth, requireRole('MD', 'SUPERVISOR'), async (req, res) => {
  const { branch_id, sku, quantity } = req.body;
  const { error } = await supabase.rpc('increment_stock', { 
    p_branch_id: branch_id, p_sku: sku, p_qty: quantity 
  });
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// MD Only: Add Branch
router.post('/branches', requireAuth, requireRole('MD'), async (req, res) => {
  const { branch_name, location } = req.body;
  const { data, error } = await supabase.from('branches').insert({ branch_name, location_campus: location }).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// MD Only: Remove Branch (and its inventory)
router.delete('/branches/:id', requireAuth, requireRole('MD'), async (req, res) => {
  const { error } = await supabase.from('branches').delete().eq('branch_id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

export default router;