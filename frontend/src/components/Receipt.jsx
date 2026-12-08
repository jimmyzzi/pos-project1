// Renders a printable receipt. Uses window.print() so it works with
// any connected printer (thermal or standard) OR "Save as PDF".
import { useRef } from 'react';

export default function Receipt({ sale, onClose }) {
  const printRef = useRef();

  const handlePrint = () => {
    // Open a hidden window, inject the receipt HTML, and call print().
    const content = printRef.current.innerHTML;
    const win = window.open('', '_blank', 'width=300,height=600');
    win.document.write(`
      <html><head><title>Receipt</title>
      <style>
        body { font-family: monospace; font-size: 12px; width: 280px; margin: 0 auto; }
        .center { text-align: center; }
        .line { border-top: 1px dashed #000; margin: 4px 0; }
        table { width: 100%; } td { padding: 2px 0; }
        .right { text-align: right; }
      </style></head><body>${content}</body></html>
    `);
    win.document.close();
    win.print();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white p-6 rounded-lg w-80 max-h-[90vh] overflow-auto">
        {/* The part that gets printed */}
        <div ref={printRef}>
          <div className="center">
            <h2>DEKUTES POS</h2>
            <p>Main Campus Shop</p>
            <p>{new Date().toLocaleString()}</p>
          </div>
          <div className="line" />
          <table>
            <tbody>
              {sale.items.map((it) => (
                <tr key={it.sku}>
                  <td>{it.product_name} ×{it.quantity}</td>
                  <td className="right">KSh {it.unit_price * it.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="line" />
          <div className="center">
            <p><strong>Total: KSh {sale.total}</strong></p>
            <p>Payment: {sale.payment_method}</p>
            <p>Thank you!</p>
          </div>
        </div>

        <div className="flex gap-2 mt-4">
          <button onClick={handlePrint} className="flex-1 bg-slate-900 text-white p-2 rounded text-sm">
            🖨️ Print
          </button>
          <button onClick={onClose} className="flex-1 border p-2 rounded text-sm">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}