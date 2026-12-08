// Manager dashboard — inventory, users, branches, live sales, reports.
import { useEffect, useState } from 'react';
import { api, getUser } from '../services/api.js';
import { subscribeToTransactions } from '../services/realtime.js';

export default function WebDashboard() {
  const user = getUser();

  // --- Branches ---
  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [newBranchName, setNewBranchName] = useState('');

  // --- Data ---
  const [products, setProducts] = useState([]);
  const [liveSales, setLiveSales] = useState([]);
  const [report, setReport] = useState({ total_revenue: 0, count: 0, transactions: [] });
  const [users, setUsers] = useState([]);

  // --- UI state ---
  const [loading, setLoading] = useState(true);
  const [stockEdits, setStockEdits] = useState({});
  const [rowError, setRowError] = useState('');

  // --- Add product form ---
  const [showAddForm, setShowAddForm] = useState(false);
  const [newProduct, setNewProduct] = useState({
    sku: '', product_name: '', unit_price: '', category: '', initial_stock: '', reorder_level: 10,
  });
  const [formError, setFormError] = useState('');

  // --- Add user form ---
  const [showUserForm, setShowUserForm] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', role: 'CASHIER', branch_id: '' });
  const [userError, setUserError] = useState('');
  const [userMsg, setUserMsg] = useState('');

  // True when an MD hasn't picked a branch → editing disabled
  const isMdNoBranch = user.role === 'MD' && !selectedBranch;

  // Load everything. Re-runs whenever the selected branch changes.
  const load = async () => {
    try {
      setLoading(true);
      const [b, p, r, u] = await Promise.all([
        user.role === 'MD' ? api.getBranches() : Promise.resolve([]),
        api.products(selectedBranch || undefined),
        api.dailyReport(),
        api.getUsers(),
      ]);
      setBranches(b);
      setProducts(p);
      setReport(r);
      setUsers(u);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [selectedBranch]);

  // Subscribe to real-time inserts
  useEffect(() => {
    const unsub = subscribeToTransactions((newTxn) => {
      setLiveSales((prev) => [newTxn, ...prev].slice(0, 20));
      setReport((prev) => ({
        ...prev,
        total_revenue: Number(prev.total_revenue) + Number(newTxn.total_amount),
        count: prev.count + 1,
        transactions: [newTxn, ...prev.transactions],
      }));
    });
    return unsub;
  }, []);

  // --- Branch actions ---
  const addBranch = async () => {
    if (!newBranchName) return;
    const b = await api.createBranch({ branch_name: newBranchName, location_campus: 'Campus' });
    setBranches((prev) => [...prev, b]);
    setNewBranchName('');
  };

  const removeBranch = async (id) => {
    if (!confirm('Delete this branch?')) return;
    await api.deleteBranch(id);
    setBranches((prev) => prev.filter((b) => b.branch_id !== id));
  };

  // --- Stock update ---
  const updateStock = async (sku) => {
    setRowError('');
    const qty = Number(stockEdits[sku]);
    if (isNaN(qty)) { setRowError(`Enter a valid number for ${sku}`); return; }
    if (user.role === 'MD' && !selectedBranch) {
      setRowError('Select a specific branch before updating stock.');
      return;
    }
    try {
      await api.updateStock({ sku, current_stock_qty: qty, branch_id: selectedBranch || undefined });
      setProducts((prev) => prev.map((p) => (p.sku === sku ? { ...p, current_stock_qty: qty } : p)));
      setStockEdits((prev) => ({ ...prev, [sku]: '' }));
    } catch (err) {
      setRowError(`Failed: ${err.message}`);
    }
  };

  // --- Create product ---
  const createProduct = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!newProduct.sku || !newProduct.product_name || !newProduct.unit_price) {
      setFormError('SKU, name, and price are required.'); return;
    }
    if (user.role === 'MD' && !selectedBranch) {
      setFormError('Select a specific branch before creating a product.'); return;
    }
    try {
      const sku = newProduct.sku.toUpperCase();
      await api.createProduct({
        sku,
        product_name: newProduct.product_name,
        unit_price: Number(newProduct.unit_price),
        category: newProduct.category || 'General',
        branch_id: selectedBranch || user.branch_id,
      });
      if (newProduct.initial_stock !== '') {
        await api.updateStock({
          sku,
          current_stock_qty: Number(newProduct.initial_stock),
          reorder_level: Number(newProduct.reorder_level),
          branch_id: selectedBranch || user.branch_id,
        });
      }
      const updated = await api.products(selectedBranch || undefined);
      setProducts(updated);
      setShowAddForm(false);
      setNewProduct({ sku: '', product_name: '', unit_price: '', category: '', initial_stock: '', reorder_level: 10 });
    } catch (err) {
      setFormError(err.message || 'Failed to create product.');
    }
  };

  // --- Create user ---
  const createUser = async (e) => {
    e.preventDefault();
    setUserError(''); setUserMsg('');
    if (!newUser.username || !newUser.password) {
      setUserError('Username and password are required.'); return;
    }
    if (user.role === 'MD' && newUser.role !== 'MD' && !newUser.branch_id) {
      setUserError('Select a branch for the new user.'); return;
    }
    try {
      await api.createUser({
        username: newUser.username,
        password: newUser.password,
        role: newUser.role,
        branch_id: user.role === 'SUPERVISOR' ? user.branch_id : newUser.branch_id,
      });
      const updated = await api.getUsers();
      setUsers(updated);
      setUserMsg(`✅ Created ${newUser.username} (${newUser.role})`);
      setNewUser({ username: '', password: '', role: 'CASHIER', branch_id: '' });
      setShowUserForm(false);
    } catch (err) {
      setUserError(err.message);
    }
  };

  const removeUser = async (id) => {
    if (!confirm('Delete this user?')) return;
    await api.deleteUser(id);
    setUsers((prev) => prev.filter((u) => u.user_id !== id));
  };

  // --- Print daily report (physical or Save-as-PDF) ---
  const printReport = () => {
    const win = window.open('', '_blank');
    win.document.write(`
      <html><head><title>Daily Sales Report</title>
      <style>
        body { font-family: Arial; padding: 20px; }
        h1 { font-size: 18px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 1px solid #ccc; padding: 6px; font-size: 12px; }
        th { background: #f0f0f0; }
      </style></head><body>
      <h1>Dekutes POS — Daily Sales Report</h1>
      <p>Date: ${new Date().toLocaleDateString()} | Revenue: KSh ${Number(report.total_revenue).toFixed(2)} | Transactions: ${report.count}</p>
      <table>
        <tr><th>Transaction ID</th><th>Branch</th><th>Amount</th><th>Time</th></tr>
        ${report.transactions.map((t) => `
          <tr>
            <td>${t.transaction_id?.slice(0, 8) || t.transaction_id}</td>
            <td>${t.branch_id?.slice(0, 8)}</td>
            <td>KSh ${Number(t.total_amount).toFixed(2)}</td>
            <td>${new Date(t.created_at).toLocaleTimeString()}</td>
          </tr>`).join('')}
      </table>
      </body></html>`);
    win.document.close();
    win.print();
  };

  const lowStock = products.filter((p) => p.current_stock_qty <= p.reorder_level);

  if (loading) {
    return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">Loading dashboard…</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-8">
      {/* Header */}
      <div className="flex justify-between items-center mb-6 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-bold">{user.role === 'MD' ? 'Enterprise Dashboard' : 'Branch Dashboard'}</h1>
          <p className="text-xs text-slate-400 mt-1">{user.username} · {user.role}</p>
        </div>
        <div className="flex gap-3">
          {user.role === 'MD' && (
            <select value={selectedBranch} onChange={(e) => setSelectedBranch(e.target.value)} className="bg-slate-800 border border-slate-700 rounded px-3 text-sm">
              <option value="">All Branches</option>
              {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
            </select>
          )}
          <button onClick={printReport} className="bg-slate-700 hover:bg-slate-600 px-4 py-2 rounded text-sm">🖨️ Print Daily Report</button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Total Revenue Today</p>
          <p className="text-xl font-bold text-emerald-400">KSh {Number(report.total_revenue).toFixed(2)}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Transactions</p>
          <p className="text-xl font-bold text-sky-400">{report.count}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Low Stock Alerts</p>
          <p className="text-xl font-bold text-rose-400">{lowStock.length} SKUs</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400">Live Sales (Session)</p>
          <p className="text-xl font-bold text-amber-400">{liveSales.length}</p>
        </div>
      </div>

      {/* Branch Management (MD only) */}
      {user.role === 'MD' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 mb-6">
          <h2 className="font-bold mb-3">Branch Management</h2>
          <div className="flex gap-2 mb-3">
            <input value={newBranchName} onChange={(e) => setNewBranchName(e.target.value)} placeholder="New branch name" className="flex-1 bg-slate-800 border border-slate-700 rounded p-2 text-sm" />
            <button onClick={addBranch} className="bg-emerald-600 px-4 rounded text-sm font-semibold">+ Add</button>
          </div>
          {branches.map((b) => (
            <div key={b.branch_id} className="flex justify-between items-center py-2 border-b border-slate-800 text-sm">
              <span>{b.branch_name}</span>
              <button onClick={() => removeBranch(b.branch_id)} className="text-rose-400 text-xs">Remove</button>
            </div>
          ))}
        </div>
      )}

      {/* User Management (MD + Supervisor) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 mb-6">
        <div className="flex justify-between items-center mb-3">
          <h2 className="font-bold">User Management</h2>
          <button onClick={() => setShowUserForm(!showUserForm)} className="bg-emerald-600 hover:bg-emerald-500 px-3 py-1 rounded text-xs font-semibold">
            {showUserForm ? '✕ Cancel' : '+ Add User'}
          </button>
        </div>

        {userMsg && <p className="text-xs text-emerald-400 bg-emerald-950/50 p-2 rounded mb-2">{userMsg}</p>}
        {userError && <p className="text-xs text-rose-400 bg-rose-950/50 p-2 rounded mb-2">{userError}</p>}

        {showUserForm && (
          <form onSubmit={createUser} className="bg-slate-800/60 border border-slate-700 rounded-lg p-4 mb-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Username *</label>
                <input value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} placeholder="cash2" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Password *</label>
                <input type="password" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} placeholder="••••••••" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Role *</label>
                <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm">
                  <option value="CASHIER">Cashier</option>
                  {user.role === 'MD' && <option value="SUPERVISOR">Supervisor</option>}
                </select>
              </div>
              {user.role === 'MD' && newUser.role !== 'MD' && (
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Branch *</label>
                  <select value={newUser.branch_id} onChange={(e) => setNewUser({ ...newUser, branch_id: e.target.value })} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm">
                    <option value="">Select branch…</option>
                    {branches.map((b) => <option key={b.branch_id} value={b.branch_id}>{b.branch_name}</option>)}
                  </select>
                </div>
              )}
            </div>
            <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-2 rounded text-sm">Create User</button>
          </form>
        )}

        <table className="w-full text-sm">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="text-left pb-2">Username</th>
              <th className="text-left pb-2">Role</th>
              <th className="text-left pb-2">Branch</th>
              {user.role === 'MD' && <th className="text-right pb-2">Action</th>}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.user_id} className="border-b border-slate-800/50">
                <td className="py-2 font-mono text-slate-300">{u.username}</td>
                <td className="py-2">
                  <span className={`text-xs px-2 py-0.5 rounded ${u.role === 'MD' ? 'bg-purple-950 text-purple-300' : u.role === 'SUPERVISOR' ? 'bg-sky-950 text-sky-300' : 'bg-slate-800 text-slate-300'}`}>
                    {u.role}
                  </span>
                </td>
                <td className="py-2 text-slate-400 text-xs">{u.branch_id ? u.branch_id.slice(0, 8) + '…' : '—'}</td>
                {user.role === 'MD' && (
                  <td className="py-2 text-right">
                    {u.username !== user.username && (
                      <button onClick={() => removeUser(u.user_id)} className="text-rose-400 text-xs">Remove</button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-3 gap-6">
        <div className="col-span-2 space-y-6">
          {/* Live sales feed */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h2 className="font-bold mb-3">🔴 Live Sales</h2>
            {liveSales.length === 0 ? (
              <p className="text-slate-500 text-sm">Waiting for sales…</p>
            ) : (
              liveSales.map((t) => (
                <div key={t.transaction_id} className="flex justify-between text-sm py-1 border-b border-slate-800/50">
                  <span className="font-mono text-slate-400">{t.transaction_id?.slice(0, 8)}</span>
                  <span className="text-emerald-400">KSh {Number(t.total_amount).toFixed(2)}</span>
                  <span className="text-slate-500">{new Date(t.created_at).toLocaleTimeString()}</span>
                </div>
              ))
            )}
          </div>

          {/* Inventory */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="flex justify-between items-center mb-3">
              <h2 className="font-bold">
                Inventory Management
                {isMdNoBranch && (
                  <span className="ml-2 text-xs bg-sky-950 text-sky-300 border border-sky-800 px-2 py-0.5 rounded">All Branches (Aggregate)</span>
                )}
              </h2>
              <button onClick={() => setShowAddForm(!showAddForm)} disabled={isMdNoBranch && !showAddForm} className="bg-emerald-600 hover:bg-emerald-500 px-3 py-1 rounded text-xs font-semibold disabled:opacity-40">
                {showAddForm ? '✕ Cancel' : '+ Add New Product'}
              </button>
            </div>

            {isMdNoBranch && (
              <div className="bg-amber-950/40 border border-amber-800 text-amber-300 text-xs p-3 rounded mb-3">
                Select a specific branch above to edit stock or create products.
              </div>
            )}

            {rowError && <div className="bg-rose-950/40 border border-rose-800 text-rose-300 text-xs p-2 rounded mb-3">{rowError}</div>}

            {showAddForm && (
              <form onSubmit={createProduct} className="bg-slate-800/60 border border-slate-700 rounded-lg p-4 mb-4 space-y-3">
                <h3 className="text-sm font-bold text-emerald-400">New Product</h3>
                {formError && <p className="text-xs text-rose-400 bg-rose-950/50 p-2 rounded">{formError}</p>}
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="text-xs text-slate-400 block mb-1">SKU *</label><input value={newProduct.sku} onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value })} placeholder="PEN006" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" /></div>
                  <div><label className="text-xs text-slate-400 block mb-1">Product Name *</label><input value={newProduct.product_name} onChange={(e) => setNewProduct({ ...newProduct, product_name: e.target.value })} placeholder="Red Pen" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" /></div>
                  <div><label className="text-xs text-slate-400 block mb-1">Unit Price (KSh) *</label><input type="number" value={newProduct.unit_price} onChange={(e) => setNewProduct({ ...newProduct, unit_price: e.target.value })} placeholder="20" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" /></div>
                  <div><label className="text-xs text-slate-400 block mb-1">Category</label><input value={newProduct.category} onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })} placeholder="Stationery" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" /></div>
                  <div><label className="text-xs text-slate-400 block mb-1">Initial Stock</label><input type="number" value={newProduct.initial_stock} onChange={(e) => setNewProduct({ ...newProduct, initial_stock: e.target.value })} placeholder="100" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" /></div>
                  <div><label className="text-xs text-slate-400 block mb-1">Reorder Level</label><input type="number" value={newProduct.reorder_level} onChange={(e) => setNewProduct({ ...newProduct, reorder_level: e.target.value })} placeholder="10" className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-sm" /></div>
                </div>
                <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-2 rounded text-sm">Create Product</button>
              </form>
            )}

            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="text-left pb-2">SKU</th>
                  <th className="text-left pb-2">Name</th>
                  <th className="text-right pb-2">Stock</th>
                  <th className="text-right pb-2">Update</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.sku} className="border-b border-slate-800/50">
                    <td className="py-2 font-mono text-emerald-400">{p.sku}</td>
                    <td>{p.product_name}</td>
                    <td className={`text-right ${p.current_stock_qty <= p.reorder_level ? 'text-rose-400' : 'text-slate-300'}`}>{p.current_stock_qty}</td>
                    <td className="text-right">
                      <input type="number" value={stockEdits[p.sku] ?? ''} onChange={(e) => setStockEdits((prev) => ({ ...prev, [p.sku]: e.target.value }))} disabled={isMdNoBranch} className="w-20 bg-slate-800 border border-slate-700 rounded p-1 text-xs mr-1 disabled:opacity-40" placeholder="Qty" />
                      <button onClick={() => updateStock(p.sku)} disabled={isMdNoBranch} className="text-xs bg-slate-700 px-2 py-1 rounded disabled:opacity-40">Set</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low stock sidebar */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="font-bold mb-3">Stock Reorder Warnings</h2>
          {lowStock.length === 0 ? <p className="text-slate-500 text-sm">All stock healthy.</p> : lowStock.map((p) => (
            <div key={p.sku} className="bg-slate-800/60 border border-slate-700/60 p-3 rounded-lg mb-2">
              <div className="flex justify-between text-xs">
                <span className="font-mono text-emerald-400">{p.sku}</span>
                <span className="text-rose-400">{p.current_stock_qty} left</span>
              </div>
              <p className="text-sm font-semibold mt-1">{p.product_name}</p>
              <p className="text-xs text-slate-400">Reorder at {p.reorder_level}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}