import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_AUDIO_BASE64_LENGTH = 26 * 1024 * 1024; // ~19 MB de áudio binário

// Transcrição de áudio requer v1beta (SDK >= 3.0 usa v1 por padrão).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const MIME_MAP: Record<string, string> = {
  'audio/webm': 'audio/webm',
  'audio/ogg': 'audio/ogg',
  'audio/mp4': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/aac': 'audio/aac',
  'audio/mpeg': 'audio/mp3',
  'audio/mp3': 'audio/mp3',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/flac': 'audio/flac',
  'audio/3gpp': 'audio/3gpp',
  'audio/3gpp2': 'audio/3gpp2',
};

function normalizeMimeType(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return 'audio/webm';
  const base = raw.split(';')[0].trim().toLowerCase();
  return MIME_MAP[base] ?? 'audio/webm';
}

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const statusRaw =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 500;
  const msg = err instanceof Error ? err.message : String(err);

  if (statusRaw === 429 || /rate limit|quota|429/i.test(msg)) {
    return {
      status: 429,
      message: 'Limite temporário de transcrições atingido. Aguarde alguns instantes e tente novamente.',
    };
  }
  if (statusRaw === 401 || statusRaw === 403 || /api key|permission|unauth/i.test(msg)) {
    return {
      status: 403,
      message: 'Serviço de transcrição não autorizado. Verifique a chave configurada no servidor.',
    };
  }
  if (statusRaw === 400 || /invalid|unsupported|mime/i.test(msg)) {
    return {
      status: 400,
      message: 'Formato de áudio não suportado para transcrição.',
    };
  }
  return {
    status: 502,
    message: 'Não foi possível transcrever o áudio agora. O arquivo continua salvo; tente novamente.',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '28mb' }));

  app.post('/api/transcribe-audio', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'Transcrição indisponível neste servidor: chave da API não configurada.',
        });
        return;
      }

      const body = (req.body ?? {}) as { audioBase64?: unknown; mimeType?: unknown };
      if (typeof body.audioBase64 !== 'string' || body.audioBase64.trim().length === 0) {
        res.status(400).json({ error: 'Áudio não enviado para transcrição.' });
        return;
      }

      // Remove eventual prefixo data:audio/...;base64,
      const cleanBase64 = body.audioBase64.replace(/^data:[^;]+;base64,/i, '').trim();
      if (!cleanBase64 || cleanBase64.length > MAX_AUDIO_BASE64_LENGTH) {
        res.status(400).json({
          error: 'Arquivo de áudio muito grande para transcrição (limite aproximado de 18 MB).',
        });
        return;
      }

      const mimeType = normalizeMimeType(body.mimeType);

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: cleanBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text:
              'Transcreva fielmente todo o áudio em português do Brasil. ' +
              'Retorne apenas o texto transcrito com pontuação natural, preservando nomes, datas, horários, números de processo e valores citados. ' +
              'Se houver trecho inaudível, indique [inaudível]. Não inclua introduções, títulos ou comentários extras.',
          },
        ],
        store: false,
      });

      const transcript = (interaction.output_text ?? '').trim();
      if (!transcript) {
        res.status(422).json({
          error: 'Não foi possível identificar fala clara neste áudio.',
        });
        return;
      }

      res.json({ transcript });
    } catch (err) {
      const { status, message } = getFriendlyApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`JurisControle server listening on http://${HOST}:${PORT}`);
  });
}

void startServer();
