import { createVerify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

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
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;

function resolveProjectId(): string {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) return fromEnv;

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ...(typeof __dirname !== 'undefined'
      ? [path.resolve(__dirname, '..', 'firebase-applet-config.json')]
      : []),
  ];

  for (const configPath of candidates) {
    try {
      const raw = readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as { projectId?: unknown };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    } catch {
      // Tenta próximo caminho
    }
  }

  return '';
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function decodeBase64UrlBuffer(segment: string): Buffer | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    return Buffer.from(padded, 'base64');
  } catch {
    return null;
  }
}

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`CERTS_FETCH_FAILED_${res.status}`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(21600, Math.max(300, Number(maxAgeMatch[1]))) : 3600;
  cachedCerts = certs;
  cachedCertsExpiresAt = now + ttlSec * 1000;
  return certs;
}

async function verifyBearerIdToken(
  authHeader: unknown,
): Promise<{ ok: true; uid: string } | { ok: false; status: number; message: string }> {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      message: 'Faça login no JurisControle para usar este recurso.',
    };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return {
      ok: false,
      status: 401,
      message: 'Sessão inválida. Entre novamente na sua conta Google.',
    };
  }

  const projectId = resolveProjectId();
  if (!projectId) {
    return {
      ok: false,
      status: 500,
      message: 'Configuração de autenticação do servidor incompleta (FIREBASE_PROJECT_ID).',
    };
  }

  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(parts[0]);
  const payload = decodeBase64UrlJson<{
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    email_verified?: unknown;
  }>(parts[1]);
  const signature = decodeBase64UrlBuffer(parts[2]);

  if (!header || !payload || !signature || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return {
      ok: false,
      status: 401,
      message: 'Sessão inválida. Entre novamente na sua conta Google.',
    };
  }

  let certPem: string | undefined;
  try {
    let certs = await getGooglePublicCerts(false);
    certPem = certs[header.kid];
    if (!certPem) {
      certs = await getGooglePublicCerts(true);
      certPem = certs[header.kid];
    }
  } catch {
    return {
      ok: false,
      status: 502,
      message: 'Não foi possível validar sua sessão agora. Tente novamente em instantes.',
    };
  }

  if (!certPem) {
    return {
      ok: false,
      status: 401,
      message: 'Sua sessão expirou ou é inválida. Entre novamente para continuar.',
    };
  }

  try {
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    if (!verifier.verify(certPem, signature)) {
      return {
        ok: false,
        status: 401,
        message: 'Sua sessão expirou ou é inválida. Entre novamente para continuar.',
      };
    }
  } catch {
    return {
      ok: false,
      status: 401,
      message: 'Sua sessão expirou ou é inválida. Entre novamente para continuar.',
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    typeof payload.auth_time !== 'number' ||
    payload.auth_time > nowSec + 300 ||
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128
  ) {
    return {
      ok: false,
      status: 401,
      message: 'Sua sessão expirou ou é inválida. Entre novamente para continuar.',
    };
  }

  if (payload.email_verified !== true) {
    return {
      ok: false,
      status: 403,
      message: 'É necessário ter um e-mail verificado para usar este recurso.',
    };
  }

  return { ok: true, uid: payload.sub };
}

function isPlausibleBase64(value: string): boolean {
  if (!value) return false;
  return /^[A-Za-z0-9+/=\s]+$/.test(value);
}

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

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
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

    // Import dinâmico evita FUNCTION_INVOCATION_FAILED caso o ambiente tenha restrição de módulo.
    const { GoogleGenAI } = await import('@google/genai');

    // Transcrição de áudio requer v1beta (SDK >= 3.0 usa v1 por padrão).
    const audioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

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
