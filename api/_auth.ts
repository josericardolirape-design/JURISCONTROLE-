import { createVerify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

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
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function decodeBase64UrlBuffer(segment: string): Buffer | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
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

export type AuthVerificationResult =
  | { ok: true; uid: string; email: string }
  | { ok: false; status: number; message: string };

export async function verifyBearerIdToken(authHeader: unknown): Promise<AuthVerificationResult> {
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
    email?: unknown;
    email_verified?: unknown;
  }>(parts[1]);
  const signature = decodeBase64UrlBuffer(parts[2]);

  if (
    !header ||
    !payload ||
    !signature ||
    header.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    !header.kid
  ) {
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
  const expectedIss = `https://securetoken.google.com/${projectId}`;

  if (
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    typeof payload.auth_time !== 'number' ||
    payload.auth_time > nowSec + 300 ||
    payload.aud !== projectId ||
    payload.iss !== expectedIss ||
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

  return {
    ok: true,
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
  };
}

export function sanitizePromptFileName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\t"`\\<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function isPlausibleBase64(value: string): boolean {
  if (!value) return false;
  return /^[A-Za-z0-9+/=\s]+$/.test(value);
}
