// Daily sales report — used by the manager dashboard.
import { Router } from 'express';
import { supabase } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/daily', requireAuth, requireRole('MD', 'SUPERVISOR'), async (req, res) => {
  // Default to today's date if none provided
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const start = `${date}T00:00:00Z`;
  const end = `${date}T23:59:59Z`;

  let q = supabase
    .from('transactions')
    .select('transaction_id,total_amount,branch_id,created_at')
    .gte('created_at', start)
    .lte('created_at', end);

  // Supervisors see only their branch
  if (req.user.role === 'SUPERVISOR') q = q.eq('branch_id', req.user.branch_id);

  const { data, error } = await q;
  if (error) return res.status(500).json({ error: error.message });

  const total = data.reduce((s, t) => s + Number(t.total_amount), 0);
  res.json({ date, count: data.length, total_revenue: total, transactions: data });
});

export default router;