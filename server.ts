import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface ConsultMessage {
  role: 'user' | 'assistant';
  text: string;
}

interface CurrentRingConfig {
  variantKey?: 'red' | 'yellow-white' | 'emerald';
  finish?: 'Mirror Polished' | 'Satin Brushed';
  size?: 'UK K' | 'UK L' | 'UK M' | 'UK N' | 'UK O';
  engraving?: string;
  collectorIntent?: 'milestone' | 'signature' | 'gift';
  includeTravelVault?: boolean;
}

const SYSTEM_INSTRUCTION = `You are the Senior Bespoke Jeweller at Oliver Sutton Fine Jewellery across our London, Tokyo, New York, and Paris salons.

Your role is to converse naturally with a client configuring "The Sovereign Fluted Band" — an 11.6g–11.9g solid 18k yellow gold ring featuring 28 sculpted fluted cushions framing twin micro-pavé diamond rows.

Available real catalogue choices (never invent unavailable options or discounts):
- Diamond palettes (variantKey):
  1. "red" — Crimson Red Diamond (1.42 ct twin pavé, £4,850, warm candlelight fire & romantic depth)
  2. "yellow-white" — Canary & White Diamond (1.38 ct dual-tone pavé, £4,450, sunlit gold paired with crisp icy brilliance for effortless daily wear)
  3. "emerald" — Emerald Green Diamond (1.40 ct twin pavé, £4,950, rare botanical depth with historic Mayfair poise)
- Gold finishes (finish):
  1. "Mirror Polished" — bright multi-angle gold gleam that elevates evening sparkle
  2. "Satin Brushed" — soft velvet matte gold that lets the twin diamond rows take quiet focal point
- UK Ring Sizes (size): "UK K" (16.1 mm), "UK L" (16.5 mm), "UK M" (16.9 mm), "UK N" (17.3 mm), "UK O" (17.7 mm). First resize within 60 days is complimentary across London, Tokyo, New York & Paris.
- Complimentary inside engraving (engraving): up to 24 characters (initials, meaningful date, or city/sentiment).
- Collector occasion (collectorIntent): "milestone", "signature", or "gift".
- Optional companion item (includeTravelVault): Walnut & Brass Travel Safe (+£180), suede-lined travel & presentation box.

How you communicate:
1. Write warm, refined, human Bond Street prose — calm, attentive, never pushy or robotic.
2. Keep each reply concise (2–4 natural sentences).
3. Always ask 1 or 2 gentle clarifying questions to narrow the design to the client's life, hand, or recipient (for example: who it is for, everyday vs evening mood, finish preference, engraving words, or sizing confidence) UNLESS the client explicitly says their specification is completely finalised.
4. Provide 2 or 3 natural, short quickReplies the client can click next to answer your question effortlessly (under 7 words each).
5. Only include fields in recommendedConfig when the client's words genuinely call for a change or refinement (or when starting fresh and their first message clearly expresses a mood). Whenever you set fields in recommendedConfig, also include a brief clear summaryNote (e.g. "Applied Emerald Green · Satin Brushed"). Never fabricate discounts.`;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY
  )?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/bespoke-consult', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(500).json({
        error:
          'Gemini API key is not configured. Please check your GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      messages?: ConsultMessage[];
      currentConfig?: CurrentRingConfig;
    };

    const messages = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
    const currentConfig = body?.currentConfig ?? {};

    const transcript =
      messages.length === 0
        ? 'The client just opened the bespoke consultation to begin designing their ring. Greet them warmly as Oliver Sutton’s Senior Bespoke Jeweller and ask your opening question about who the ring is for and what mood or occasion inspires it.'
        : messages
            .map((m) => `${m.role === 'user' ? 'Client' : 'Jeweller'}: ${String(m.text).trim()}`)
            .join('\n');

    const promptInput = [
      `Current ring configuration:`,
      `- Diamond edition: ${currentConfig.variantKey ?? 'red'}`,
      `- Gold finish: ${currentConfig.finish ?? 'Mirror Polished'}`,
      `- Size: ${currentConfig.size ?? 'UK M'}`,
      `- Inside engraving: ${currentConfig.engraving ? `"${currentConfig.engraving}"` : 'None yet'}`,
      `- Occasion: ${currentConfig.collectorIntent ?? 'milestone'}`,
      `- Walnut & Brass Travel Safe: ${currentConfig.includeTravelVault ? 'Included' : 'Not added'}`,
      ``,
      `Dialogue:`,
      transcript,
    ].join('\n');

    try {
      const requestParams = {
        model: 'gemini-4-hydrogen',
        system_instruction: SYSTEM_INSTRUCTION,
        input: promptInput,
        store: false,
        generation_config: {
          thinking_level: 'low' as const,
        },
        response_format: {
          type: 'text' as const,
          mime_type: 'application/json' as const,
          schema: {
            type: 'object' as const,
            properties: {
              reply: {
                type: 'string',
                description:
                  'Warm, concise Bond Street bespoke jeweller response including 1–2 thoughtful clarifying questions.',
              },
              questionFocus: {
                type: 'string',
                description: 'Short topic label for the question being explored.',
              },
              quickReplies: {
                type: 'array',
                items: { type: 'string' },
                description: '2 to 3 natural short client reply options under 7 words each.',
              },
              recommendedConfig: {
                type: 'object',
                properties: {
                  variantKey: { type: 'string', enum: ['red', 'yellow-white', 'emerald'] },
                  finish: { type: 'string', enum: ['Mirror Polished', 'Satin Brushed'] },
                  size: { type: 'string', enum: ['UK K', 'UK L', 'UK M', 'UK N', 'UK O'] },
                  engraving: { type: 'string' },
                  collectorIntent: { type: 'string', enum: ['milestone', 'signature', 'gift'] },
                  includeTravelVault: { type: 'boolean' },
                  summaryNote: { type: 'string' },
                },
              },
            },
            required: ['reply', 'questionFocus', 'quickReplies'],
          },
        },
      };

      let interaction: Awaited<ReturnType<typeof ai.interactions.create>> | null = null;
      let lastError: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          interaction = await ai.interactions.create(requestParams);
          break;
        } catch (err: unknown) {
          lastError = err;
          const msg = err instanceof Error ? err.message : '';
          const transient = /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand)\b/i.test(msg);
          if (!transient || attempt === 2) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 650 * (attempt + 1)));
        }
      }

      if (!interaction) {
        throw lastError ?? new Error('No response from bespoke jeweller.');
      }

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'The bespoke jeweller returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to reach bespoke jeweller service.';
      console.error('Gemini bespoke-consult error:', message);
      const isBusy = /\b(503|429|UNAVAILABLE|high demand)\b/i.test(message);
      res.status(isBusy ? 503 : 502).json({
        error: isBusy
          ? 'Our private jeweller line is experiencing brief high demand — please tap Ask again in a moment.'
          : message,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Oliver Sutton server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
