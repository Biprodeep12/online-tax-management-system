import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { seedDatabase } from './db/seed.js';
import { rateLimit } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import incomeRoutes from './routes/income.js';
import taxRoutes from './routes/tax.js';
import returnRoutes from './routes/returns.js';
import paymentRoutes from './routes/payments.js';
import documentRoutes from './routes/documents.js';
import noticeRoutes from './routes/notices.js';
import officerRoutes from './routes/officer.js';
import adminRoutes from './routes/admin.js';

seedDatabase();

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use('/api', rateLimit({ windowMs: 60_000, max: 300 }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'OITMS API',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/income', incomeRoutes);
app.use('/api/tax', taxRoutes);
app.use('/api/returns', returnRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/officer', officerRoutes);
app.use('/api/admin', adminRoutes);

// Serve built Vite React frontend in production (Render single-service deployment)
if (fs.existsSync(env.clientDistDir)) {
  app.use(express.static(env.clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(env.clientDistDir, 'index.html'));
  });
}

app.use(errorHandler);

app.listen(env.port, () => {
  console.log(`OITMS server running on http://localhost:${env.port} (${env.nodeEnv})`);
});
