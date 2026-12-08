// Creates the three demo users with real bcrypt hashes.
// Idempotent: safe to re-run (uses upsert on username).
import bcrypt from 'bcryptjs';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_KEY in .env');
  process.exit(1);
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const BRANCH_MAIN = '11111111-1111-1111-1111-111111111111';

const seedUsers = [
  { username: 'md',    role: 'MD',         branch_id: null,        password: 'password123' },
  { username: 'sup1',  role: 'SUPERVISOR', branch_id: BRANCH_MAIN, password: 'password123' },
  { username: 'cash1', role: 'CASHIER',    branch_id: BRANCH_MAIN, password: 'password123' },
];

async function main() {
  console.log('🔐 Seeding users...\n');

  for (const u of seedUsers) {
    // Hash with cost factor 10 (recommended for bcrypt)
    const password_hash = bcrypt.hashSync(u.password, 10);

    // Sanity: never insert a hash we can't verify
    if (!bcrypt.compareSync(u.password, password_hash)) {
      console.error(`❌ hash mismatch for ${u.username}`);
      process.exitCode = 1;
      return;
    }

    const { data, error } = await supabase
      .from('users')
      .upsert(
        { username: u.username, password_hash, role: u.role, branch_id: u.branch_id },
        { onConflict: 'username' }
      )
      .select('username, role')
      .single();

    if (error) {
      console.error(`❌ ${u.username}: ${error.message}`);
      process.exitCode = 1;
      return;
    }

    console.log(`✅ ${data.username.padEnd(6)} (${data.role})`);
  }

  console.log('\n🎉 Done. Login: md / sup1 / cash1 — password123');
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exitCode = 1;
});