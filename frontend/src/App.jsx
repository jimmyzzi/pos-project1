// Top-level routing: decides whether to show Login, POS, or Dashboard.
import { useEffect, useState } from 'react';
import Login from './components/Login.jsx';
import POSViewport from './components/POSViewport.jsx';
import WebDashboard from './components/WebDashboard.jsx';
import { getUser, clearSession } from './services/api.js';
import { startSyncWatcher } from './services/syncService.js';

export default function App() {
  // Start with whatever user is saved in localStorage (session persistence)
  const [user, setUser] = useState(getUser());

  // When a user is logged in, start the background sync watcher
  useEffect(() => {
    if (user) startSyncWatcher();
  }, [user]);

  // No user → show login
  if (!user) return <Login onLogin={setUser} />;

  const logout = () => {
    clearSession();
    setUser(null);
  };

  return (
    <div>
      <button
        onClick={logout}
        className="fixed top-2 right-2 z-50 bg-red-600 text-white text-xs px-3 py-1 rounded"
      >
        Logout
      </button>

      {/* Role-based view: cashiers see POS, managers see dashboard */}
      {user.role === 'CASHIER' && <POSViewport />}
      {(user.role === 'MD' || user.role === 'SUPERVISOR') && <WebDashboard />}
    </div>
  );
}