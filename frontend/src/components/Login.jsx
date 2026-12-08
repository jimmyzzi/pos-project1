// Simple controlled form. State starts empty — no auto-fill.
import { useState } from 'react';
import { api, setSession } from '../services/api.js';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErr('');
    try {
      const { token, user } = await api.login(username, password);
      setSession(token, user);   // save to localStorage
      onLogin(user);             // tell App to switch screens
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900">
      <form onSubmit={submit} className="bg-white p-8 rounded-xl shadow-xl w-96">
        <h1 className="text-2xl font-bold mb-1">Dekutes POS</h1>
        <p className="text-slate-500 text-sm mb-6">Campus Retail ERP</p>

        {err && <div className="bg-red-100 text-red-700 p-2 rounded mb-3 text-sm">{err}</div>}

        <label className="block text-sm mb-1">Username</label>
        <input
          className="w-full border rounded p-2 mb-3"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />

        <label className="block text-sm mb-1">Password</label>
        <input
          type="password"
          className="w-full border rounded p-2 mb-4"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <button
          disabled={loading}
          className="w-full bg-slate-900 text-white p-2 rounded hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? 'Signing in…' : 'Sign In'}
        </button>

        <p className="text-xs text-slate-400 mt-4">
          Demo accounts — md / sup1 / cash1 · password123
        </p>
      </form>
    </div>
  );
}