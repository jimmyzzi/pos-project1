// Branch CRUD — MD only.
import { Router } from 'express';
import { supabase } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, requireRole('MD'), async (req, res) => {
  const { data, error } = await supabase.from('branches').select('*').order('created_at');
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.post('/', requireAuth, requireRole('MD'), async (req, res) => {
  const { branch_name, location_campus } = req.body;
  if (!branch_name) return res.status(400).json({ error: 'Branch name required' });
  const { data, error } = await supabase
    .from('branches')
    .insert({ branch_name, location_campus })
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

router.delete('/:branchId', requireAuth, requireRole('MD'), async (req, res) => {
  const { error } = await supabase.from('branches').delete().eq('branch_id', req.params.branchId);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

export default router;