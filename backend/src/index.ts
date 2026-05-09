import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import receiptsRouter from './routes/receipts';

dotenv.config();

const app = express();
const PORT = process.env.PORT ?? 3001;

app.use(express.json());

const UPLOADS_DIR = path.resolve(__dirname, '..', '..', 'uploads');
app.use('/uploads', express.static(UPLOADS_DIR));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/receipts', receiptsRouter);

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
