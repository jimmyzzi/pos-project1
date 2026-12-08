// Handles POST /api/auth/login — the only route where a user provides a password.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { supabase } from '../db.js';

const router = Router();

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  // 1. Find the user by username
  const { data: users, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', username)
    .limit(1);

  if (error || !users?.length) {
    // Generic message — don't reveal whether the username exists
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  // 2. Compare the supplied password against the stored hash
  const user = users[0];
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

  // 3. Sign a JWT valid for 12 hours
  const token = jwt.sign(
    {
      user_id: user.user_id,
      username: user.username,
      role: user.role,
      branch_id: user.branch_id,
    },
    process.env.JWT_SECRET,
    { expiresIn: '12h' }
  );

  res.json({
    token,
    user: {
      user_id: user.user_id,
      username: user.username,
      role: user.role,
      branch_id: user.branch_id,
    },
  });
});

export default router;