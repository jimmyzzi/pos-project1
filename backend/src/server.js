// Entry point — wires up all routes.
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import salesRoutes from './routes/sales.js';
import productRoutes from './routes/products.js';
import reportRoutes from './routes/reports.js';
import branchRoutes from './routes/branches.js';
import mpesaRoutes from './routes/mpesa.js';
import userRoutes from './routes/users.js';

dotenv.config();
const app = express();

app.use(cors( { origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*',
  credentials: true } ));                               // allow the frontend to call us
app.use(express.json({ limit: '5mb' }));       // parse JSON bodies

app.get('/health', (_, res) => res.json({ ok: true }));   // quick liveness check

app.use('/api/auth', authRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/products', productRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/mpesa', mpesaRoutes);
app.use('/api/users', userRoutes);

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Dekutes API running on http://localhost:${PORT}`));