// M-Pesa Daraja integration — STK Push + callback + status polling.
import { Router } from 'express';
import axios from 'axios';
import { supabase } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const BASE_URL = process.env.MPESA_ENV === 'live'
  ? 'https://api.safaricom.co.ke'
  : 'https://sandbox.safaricom.co.ke';

// Safaricom requires an OAuth token, valid for ~1 hour.
async function getAccessToken() {
  const auth = Buffer.from(
    `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`
  ).toString('base64');
  const { data } = await axios.get(
    `${BASE_URL}/oauth/v1/generate?grant_type=client_credentials`,
    { headers: { Authorization: `Basic ${auth}` } }
  );
  return data.access_token;
}

// POST /api/mpesa/stk-push — sends a payment prompt to the customer's phone.
router.post('/stk-push', requireAuth, async (req, res) => {
  const { phone, amount, transaction_id } = req.body;
  if (!phone || !amount) return res.status(400).json({ error: 'Phone and amount required' });

  try {
    const token = await getAccessToken();

    // Timestamp format: YYYYMMDDHHmmss
    const timestamp = new Date().toISOString().replace(/[-T:Z.]/g, '').slice(0, 14);

    // Password = base64(shortcode + passkey + timestamp)
    const password = Buffer.from(
      `${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${timestamp}`
    ).toString('base64');

    const { data } = await axios.post(
      `${BASE_URL}/mpesa/stkpush/v1/processrequest`,
      {
        BusinessShortCode: process.env.MPESA_SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: Math.ceil(amount),
        PartyA: phone.replace(/^0/, '254'),
        PartyB: process.env.MPESA_SHORTCODE,
        PhoneNumber: phone.replace(/^0/, '254'),
        CallBackURL: process.env.MPESA_CALLBACK_URL,
        AccountReference: transaction_id || 'DekutesPOS',
        TransactionDesc: 'Campus Shop Purchase',
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    // Record the request so we can look it up later
    await supabase.from('mpesa_transactions').insert({
      checkout_request_id: data.CheckoutRequestID,
      merchant_request_id: data.MerchantRequestID,
      transaction_id: transaction_id || null,
      phone,
      amount,
      status: 'PENDING',
    });

    res.json({ CheckoutRequestID: data.CheckoutRequestID, message: 'STK push sent' });
  } catch (err) {
    console.error('M-Pesa error:', err.response?.data || err.message);
    res.status(500).json({ error: err.response?.data?.errorMessage || err.message });
  }
});

// POST /api/mpesa/callback — Safaricom calls this when the customer finishes
// entering their PIN. Public route (no auth) because Safaricom has no JWT.
router.post('/payment-result', async (req, res) => {
  const stk = req.body?.Body?.stkCallback;
  if (!stk) return res.json({ ok: true });

  const status = stk.ResultCode === 0 ? 'SUCCESS' : 'FAILED';
  await supabase
    .from('mpesa_transactions')
    .update({ status, result_desc: stk.ResultDesc })
    .eq('checkout_request_id', stk.CheckoutRequestID);

  res.json({ ok: true });
});

// GET /api/mpesa/status/:id — polled by the frontend
router.get('/status/:checkoutId', requireAuth, async (req, res) => {
  const { data } = await supabase
    .from('mpesa_transactions')
    .select('status, result_desc')
    .eq('checkout_request_id', req.params.checkoutId)
    .maybeSingle();
  res.json(data || { status: 'NOT_FOUND' });
});

export default router;
