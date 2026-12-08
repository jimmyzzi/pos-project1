// Creates a single shared Supabase client used by all routes.
// We use the SERVICE KEY (not anon key) so the backend can bypass Row Level Security.
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  {
    auth: {
      autoRefreshToken: false,   // backend has no user session to refresh
      persistSession: false,     // don't write session to disk
    },
    db: { schema: 'public' },
  }
);