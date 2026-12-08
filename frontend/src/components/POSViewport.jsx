// Cashier screen: scan → cart → pay (cash / M-Pesa) → receipt.
import { useEffect, useState, useRef } from 'react';
import { api, getUser } from '../services/api.js';
import { saveOfflineSale, getAllSales } from '../db/indexedDB.js';
import { trySync } from '../services/syncService.js';
import Receipt from './Receipt.jsx';

export default function POSViewport() {
  const user = getUser();
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [scan, setScan] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState('');
  const [queuedCount, setQueuedCount] = useState(0);
  const [receipt, setReceipt] = useState(null);
  const [payMode, setPayMode] = useState(null);     // 'CASH' | 'MPESA' | null
  const [mpesaPhone, setMpesaPhone] = useState('');
  const [mpesaStatus, setMpesaStatus] = useState('');
  const [mpesaLoading, setMpesaLoading] = useState(false);
  const scanRef = useRef();

  // Load products + wire up online/offline listeners + queue counter
  useEffect(() => {
    (async () => {
      try {
        setProducts(await api.products());
      } catch {
        // Offline fallback so the cashier can still sell
        setProducts([
          { sku: 'PEN001', product_name: 'Blue Pen', unit_price: 20, current_stock_qty: 500 },
          { sku: 'PAD002', product_name: 'Writing Pad', unit_price: 80, current_stock_qty: 300 },
          { sku: 'LAB003', product_name: 'Lab Coat', unit_price: 1500, current_stock_qty: 25 },
          { sku: 'SNK004', product_name: 'Snack Bar', unit_price: 50, current_stock_qty: 200 },
          { sku: 'DRK005', product_name: 'Bottled Water', unit_price: 60, current_stock_qty: 400 },
        ]);
      }
    })();

    const on = () => { setOnline(true); trySync(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);

    // Refresh queue count every 3 s
    const refresh = async () => {
      const all = await getAllSales();
      setQueuedCount(all.filter((s) => s.status === 'QUEUED_OFFLINE').length);
    };
    refresh();
    const iv = setInterval(refresh, 3000);

    scanRef.current?.focus();   // barcode scanner needs focus
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      clearInterval(iv);
    };
  }, []);

  // Add an item by SKU (called by the scan form or by clicking a product tile)
  const addBySku = (sku) => {
    const p = products.find((x) => x.sku.toLowerCase() === sku.toLowerCase());
    if (!p) {
      setStatus(`❌ SKU ${sku} not found`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => c.sku === p.sku);
      if (existing) {
        return prev.map((c) => (c.sku === p.sku ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { sku: p.sku, product_name: p.product_name, unit_price: p.unit_price, quantity: 1 }];
    });
    setStatus(`✅ Added ${p.product_name}`);
    setScan('');
    scanRef.current?.focus();
  };

  const onScanSubmit = (e) => {
    e.preventDefault();
    if (scan.trim()) addBySku(scan.trim());
  };

  const subtotal = cart.reduce((s, c) => s + c.unit_price * c.quantity, 0);
  const tax = Math.round(subtotal * 0.16);   // 16% VAT
  const total = subtotal + tax;

  // The shared "save this sale" path used by both Cash and M-Pesa
  const finalizeSale = async (payment_method, extra = {}) => {
    const sale = {
      client_txn_id: `txn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      branch_id: user.branch_id,
      counter_id: null,
      total_amount: total,
      payment_method,
      items: cart.map((c) => ({ sku: c.sku, quantity: c.quantity, unit_price: c.unit_price })),
      ...extra,
    };

    if (online) {
      try {
        await api.createSale(sale);
        setStatus('✅ Sale synced to cloud');
      } catch {
        // Network dropped mid-request → save offline
        await saveOfflineSale(sale);
        setStatus('⚠️ Network failed — saved offline');
      }
    } else {
      await saveOfflineSale(sale);
      setStatus('📥 Offline — saved (will sync later)');
    }

    // Show receipt
    setReceipt({ ...sale, items: [...cart], subtotal, tax, total });
    setCart([]);
    setPayMode(null);
    setMpesaPhone('');
    setMpesaStatus('');
  };

  const checkoutCash = () => finalizeSale('CASH');

  const checkoutMpesa = async () => {
    if (!mpesaPhone || cart.length === 0) return;
    setMpesaLoading(true);
    setMpesaStatus('Sending STK push...');

    try {
      const res = await api.mpesaPush({ phone: mpesaPhone, amount: total });
      setMpesaStatus(' Check your phone and enter PIN...');

      // Poll every 3 s for up to 60 s
      const poll = setInterval(async () => {
        const s = await api.mpesaStatus(res.CheckoutRequestID);
        if (s.status === 'SUCCESS') {
          clearInterval(poll);
          setMpesaLoading(false);
          await finalizeSale('MPESA');
        } else if (s.status === 'FAILED') {
          clearInterval(poll);
          setMpesaStatus('❌ Payment failed. Try again.');
          setMpesaLoading(false);
        }
      }, 3000);

      setTimeout(() => { clearInterval(poll); setMpesaLoading(false); }, 60000);
    } catch (err) {
      setMpesaStatus(`❌ ${err.message}`);
      setMpesaLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 p-4">
      {/* Header: online status + queue count */}
      <header className="flex items-center justify-between bg-white p-4 rounded-lg shadow mb-4">
        <div>
          <h1 className="text-xl font-bold">Dekutes POS — Cashier</h1>
          <p className="text-sm text-slate-500">
            {user.username} · Branch {user.branch_id?.slice(0, 8)}…
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`px-3 py-1 rounded-full text-sm font-semibold ${online ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
            {online ? '● Online' : '● Offline Mode'}
          </span>
          <span className="px-3 py-1 rounded-full bg-slate-100 text-sm">Queue: {queuedCount}</span>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-4">
        {/* Left column: scanner + product grid */}
        <div className="col-span-2 bg-white p-4 rounded-lg shadow">
          <form onSubmit={onScanSubmit} className="flex gap-2 mb-4">
            <input
              ref={scanRef}
              id="scan-input"
              autoFocus
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              placeholder="Scan barcode or type SKU (e.g. PEN001)"
              className="flex-1 border rounded p-2"
            />
            <button className="bg-slate-900 text-white px-4 rounded">Add</button>
          </form>

          {status && <div className="text-sm mb-2 text-slate-600">{status}</div>}

          <div className="grid grid-cols-3 gap-2">
            {products.map((p) => (
              <button
                key={p.sku}
                onClick={() => addBySku(p.sku)}
                className="text-left p-3 border rounded hover:bg-slate-50"
              >
                <div className="font-semibold text-sm">{p.product_name}</div>
                <div className="text-xs text-slate-500">{p.sku}</div>
                <div className="text-sm mt-1">KSh {p.unit_price}</div>
                <div className="text-xs text-slate-400">Stock: {p.current_stock_qty}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Right column: cart + payment */}
        <div className="bg-white p-4 rounded-lg shadow flex flex-col">
          <h2 className="font-bold mb-2">Cart</h2>
          <div className="flex-1 overflow-auto space-y-2">
            {cart.length === 0 && <p className="text-slate-400 text-sm">Empty</p>}
            {cart.map((c) => (
              <div key={c.sku} className="flex justify-between text-sm border-b pb-1">
                <span>{c.product_name} × {c.quantity}</span>
                <span>KSh {c.unit_price * c.quantity}</span>
              </div>
            ))}
          </div>

          <div className="border-t pt-2 text-sm space-y-1">
            <div className="flex justify-between"><span>Subtotal</span><span>KSh {subtotal}</span></div>
            <div className="flex justify-between"><span>VAT (16%)</span><span>KSh {tax}</span></div>
            <div className="flex justify-between font-bold text-base"><span>Total</span><span>KSh {total}</span></div>
          </div>

          {/* Initial payment choice */}
          {!payMode && (
            <div className="flex gap-2 mt-3">
              <button onClick={() => setPayMode('CASH')} disabled={!cart.length} className="flex-1 bg-green-600 text-white p-2 rounded disabled:opacity-50">Cash</button>
              <button onClick={() => setPayMode('MPESA')} disabled={!cart.length} className="flex-1 bg-blue-600 text-white p-2 rounded disabled:opacity-50">M-Pesa</button>
            </div>
          )}

          {/* Cash confirmation */}
          {payMode === 'CASH' && (
            <div className="mt-3 space-y-2">
              <p className="text-sm">Confirm Cash Payment of <strong>KSh {total}</strong></p>
              <div className="flex gap-2">
                <button onClick={checkoutCash} className="flex-1 bg-green-600 text-white p-2 rounded">Confirm</button>
                <button onClick={() => setPayMode(null)} className="flex-1 border p-2 rounded">Cancel</button>
              </div>
            </div>
          )}

          {/* M-Pesa phone input + status */}
          {payMode === 'MPESA' && (
            <div className="mt-3 space-y-2">
              <input
                value={mpesaPhone}
                onChange={(e) => setMpesaPhone(e.target.value)}
                placeholder="2547XXXXXXXX"
                className="w-full border rounded p-2 text-sm"
              />
              {mpesaStatus && <p className="text-xs text-slate-600">{mpesaStatus}</p>}
              <div className="flex gap-2">
                <button onClick={checkoutMpesa} disabled={mpesaLoading} className="flex-1 bg-blue-600 text-white p-2 rounded disabled:opacity-50">
                  {mpesaLoading ? 'Processing…' : 'Pay'}
                </button>
                <button onClick={() => { setPayMode(null); setMpesaStatus(''); }} className="flex-1 border p-2 rounded">Cancel</button>
              </div>
            </div>
          )}

          <button onClick={() => setCart([])} className="w-full mt-2 text-xs text-slate-500">Clear Cart</button>
        </div>
      </div>

      {/* Receipt modal */}
      {receipt && <Receipt sale={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}