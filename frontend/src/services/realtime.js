// Supabase Realtime: pushes new transactions to the dashboard as they happen.
import { createClient } from '@supabase/supabase-js';

// Uses the ANON key — safe in the browser because it's public.
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// Returns an unsubscribe function the component can call on unmount.
export function subscribeToTransactions(onInsert) {
  const channel = supabase
    .channel('live-sales')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'transactions' },
      (payload) => onInsert(payload.new)
    )
    .subscribe();
  return () => supabase.removeChannel(channel);
}