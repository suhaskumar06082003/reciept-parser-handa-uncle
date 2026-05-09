import { Router, Request, Response, ErrorRequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import path from 'path';
import fs from 'fs';
import Anthropic, { RateLimitError, APIConnectionTimeoutError } from '@anthropic-ai/sdk';
import { z } from 'zod';
import { insertReceipt, getReceipt, updateReceipt, listReceipts, UpdateReceiptSchema } from '../db';

// ---------------------------------------------------------------------------
// Multer
// ---------------------------------------------------------------------------

const UPLOADS_DIR = path.resolve(__dirname, '..', '..', '..', 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const uid = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uid}${path.extname(file.originalname).toLowerCase()}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/png') {
      cb(null, true);
    } else {
      cb(new Error('Only JPG and PNG files are accepted'));
    }
  },
});

// ---------------------------------------------------------------------------
// Anthropic
// ---------------------------------------------------------------------------

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are a receipt parser. Extract structured data from the receipt image and return ONLY valid JSON — no markdown fences, no explanation, no extra text before or after.

Return exactly this shape:
{
  "merchant": "store or restaurant name (empty string if unreadable)",
  "date": "YYYY-MM-DD (ISO 8601), empty string if not found",
  "line_items": [
    { "name": "item description", "amount": 0.00 }
  ],
  "total": 0.00,
  "confidence": "high" | "medium" | "low",
  "notes": "explain anything uncertain: blurry text, missing info, unusual format, etc."
}

Rules:
- line_items must contain ONLY individually priced items. Do NOT include subtotals, tax, tip, gratuity, or discounts as line items — those belong in total only.
- total is the final amount charged (after tax, tip, and discounts).
- All monetary amounts are plain numbers with no currency symbols.
- If a field cannot be determined, use an empty string for strings or 0 for numbers.
- confidence reflects your overall certainty across all extracted fields.`;

const LLMResponseSchema = z.object({
  merchant: z.string(),
  date: z.string(),
  line_items: z.array(z.object({ name: z.string(), amount: z.number() })),
  total: z.number(),
  confidence: z.enum(['high', 'medium', 'low']),
  notes: z.string(),
});

type LLMResponse = z.infer<typeof LLMResponseSchema>;

// ---------------------------------------------------------------------------
// POST /api/receipts
// ---------------------------------------------------------------------------

const router = Router();

router.post('/', upload.single('image'), async (req: Request, res: Response): Promise<void> => {
  if (!req.file) {
    res.status(400).json({ error: 'Image file is required (field name: image)' });
    return;
  }

  const filePath = req.file.path;
  const mediaType = req.file.mimetype as 'image/jpeg' | 'image/png';
  let parsed: LLMResponse;
  let rawText: string;

  try {
    const imageBase64 = fs.readFileSync(filePath).toString('base64');

    const message = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: mediaType, data: imageBase64 },
            },
            { type: 'text', text: 'Parse this receipt.' },
          ],
        },
      ],
    });

    rawText = message.content
      .map((b) => ('text' in b ? b.text : ''))
      .join('');

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      console.error('[LLM] Response was not valid JSON:\n', rawText);
      res.status(422).json({ error: 'Could not parse receipt', raw: rawText });
      return;
    }

    const validation = LLMResponseSchema.safeParse(rawJson);
    if (!validation.success) {
      console.error('[LLM] Response failed schema validation:\n', rawText);
      res.status(422).json({ error: 'Could not parse receipt', raw: rawText });
      return;
    }

    parsed = validation.data;
  } catch (err) {
    if (err instanceof RateLimitError) {
      res.status(502).json({ error: 'AI service rate limit reached. Please wait a moment and try again.' });
      return;
    }
    if (err instanceof APIConnectionTimeoutError) {
      res.status(502).json({ error: 'AI service timed out. Please try again.' });
      return;
    }
    console.error('[Anthropic]', err instanceof Error ? err.message : err);
    res.status(502).json({ error: 'AI service unavailable. Please try again.' });
    return;
  }

  const receipt = insertReceipt({
    image_path: filePath,
    merchant: parsed.merchant || null,
    date: parsed.date || null,
    line_items: parsed.line_items,
    total: parsed.total,
    raw_llm_output: rawText,
  });

  res.status(201).json(receipt);
});

// ---------------------------------------------------------------------------
// GET /api/receipts
// ---------------------------------------------------------------------------

router.get('/', (_req: Request, res: Response): void => {
  const rows = listReceipts().map(({ id, merchant, date, total, created_at }) => ({
    id,
    merchant,
    date,
    total,
    created_at,
  }));
  res.json(rows);
});

// ---------------------------------------------------------------------------
// GET /api/receipts/:id
// ---------------------------------------------------------------------------

router.get('/:id', (req: Request, res: Response): void => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const receipt = getReceipt(id);
  if (!receipt) {
    res.status(404).json({ error: 'Receipt not found' });
    return;
  }

  res.json(receipt);
});

// ---------------------------------------------------------------------------
// PATCH /api/receipts/:id
// ---------------------------------------------------------------------------

router.patch('/:id', (req: Request, res: Response): void => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const validation = UpdateReceiptSchema.strict().safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({ error: 'Invalid request body', issues: validation.error.issues });
    return;
  }

  if (!getReceipt(id)) {
    res.status(404).json({ error: 'Receipt not found' });
    return;
  }

  res.json(updateReceipt(id, validation.data));
});

// ---------------------------------------------------------------------------
// Error handler (catches multer errors and fileFilter rejections)
// ---------------------------------------------------------------------------

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'File exceeds 10 MB limit' });
    return;
  }
  if (err instanceof MulterError || err instanceof Error) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: 'Unexpected error' });
};

router.use(errorHandler);

export default router;
