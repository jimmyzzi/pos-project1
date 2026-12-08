// User management — MD creates Supervisors/Cashiers, Supervisor creates Cashiers.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { supabase } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

// GET — list users. MD sees all; Supervisor sees their branch.
router.get('/', requireAuth, requireRole('MD', 'SUPERVISOR'), async (req, res) => {
  let q = supabase.from('users').select('user_id, username, role, branch_id, created_at');
  if (req.user.role === 'SUPERVISOR') q = q.eq('branch_id', req.user.branch_id);
  const { data, error } = await q.order('created_at');
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// POST — create a user
router.post('/', requireAuth, requireRole('MD', 'SUPERVISOR'), async (req, res) => {
  const { username, password, role, branch_id } = req.body;
  if (!username || !password || !role) {
    return res.status(400).json({ error: 'username, password, role are required' });
  }
  if (!['MD', 'SUPERVISOR', 'CASHIER'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }

  // Supervisors can only create Cashiers in their own branch
  if (req.user.role === 'SUPERVISOR') {
    if (role !== 'CASHIER') {
      return res.status(403).json({ error: 'Supervisors can only create CASHIER accounts' });
    }
    if (branch_id && branch_id !== req.user.branch_id) {
      return res.status(403).json({ error: 'Supervisors can only create users in their own branch' });
    }
  }

  const bid = req.user.role === 'SUPERVISOR' ? req.user.branch_id : branch_id || null;
  if (role !== 'MD' && !bid) {
    return res.status(400).json({ error: 'branch_id is required for non-MD roles' });
  }

  const password_hash = bcrypt.hashSync(password, 10);  // hash before storing

  const { data, error } = await supabase
    .from('users')
    .insert({ username, password_hash, role, branch_id: bid })
    .select('user_id, username, role, branch_id')
    .single();

  if (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Username already exists' });
    return res.status(500).json({ error: error.message });
  }

  res.status(201).json(data);
});

// DELETE — MD only. Guards against self-deletion.
router.delete('/:id', requireAuth, requireRole('MD'), async (req, res) => {
  if (req.params.id === req.user.user_id) {
    return res.status(400).json({ error: 'Cannot delete your own account' });
  }
  const { error } = await supabase.from('users').delete().eq('user_id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

export default router;