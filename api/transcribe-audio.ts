import { GoogleGenAI } from '@google/genai';
import { isPlausibleBase64, verifyBearerIdToken } from './_auth.ts';

interface VercelReq {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const MAX_AUDIO_BASE64_LENGTH = 26 * 1024 * 1024;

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
      message: 'Serviço de transcrição não autorizado. Verifique a chave GEMINI_API_KEY na Vercel.',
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

export default async function handler(req: VercelReq, res: VercelRes): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  try {
    const authHeader = req.headers?.authorization ?? req.headers?.Authorization;
    const authCheck = await verifyBearerIdToken(Array.isArray(authHeader) ? authHeader[0] : authHeader);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.message });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Chave GEMINI_API_KEY não configurada nas variáveis de ambiente da Vercel.',
      });
      return;
    }

    let parsedBody: { audioBase64?: unknown; mimeType?: unknown } = {};
    if (typeof req.body === 'string') {
      try {
        parsedBody = JSON.parse(req.body) as { audioBase64?: unknown; mimeType?: unknown };
      } catch {
        res.status(400).json({ error: 'Corpo da requisição inválido.' });
        return;
      }
    } else if (req.body && typeof req.body === 'object') {
      parsedBody = req.body as { audioBase64?: unknown; mimeType?: unknown };
    }

    if (typeof parsedBody.audioBase64 !== 'string' || parsedBody.audioBase64.trim().length === 0) {
      res.status(400).json({ error: 'Áudio não enviado para transcrição.' });
      return;
    }

    const cleanBase64 = parsedBody.audioBase64.replace(/^data:[^;]+;base64,/i, '').trim();
    if (!cleanBase64 || cleanBase64.length > MAX_AUDIO_BASE64_LENGTH || !isPlausibleBase64(cleanBase64)) {
      res.status(400).json({
        error: 'Arquivo de áudio inválido ou muito grande para transcrição.',
      });
      return;
    }

    const mimeType = normalizeMimeType(parsedBody.mimeType);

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

    res.status(200).json({ transcript });
  } catch (err) {
    const { status, message } = getFriendlyApiError(err);
    res.status(status).json({ error: message });
  }
}
