import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function resolveProjectId(): string {
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) return fromEnv;

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      return parsed.projectId.trim();
    }
  } catch {
    // Segue para retorno vazio caso o arquivo não esteja acessível
  }

  return '';
}

function getFirebaseAdminAuth() {
  const projectId = resolveProjectId();
  if (!projectId) {
    throw new Error('FIREBASE_PROJECT_ID_MISSING');
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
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
  if (!token || token.length < 20) {
    return {
      ok: false,
      status: 401,
      message: 'Sessão inválida. Entre novamente na sua conta Google.',
    };
  }

  try {
    const adminAuth = getFirebaseAdminAuth();
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      return {
        ok: false,
        status: 403,
        message: 'É necessário ter um e-mail verificado para usar este recurso.',
      };
    }
    return {
      ok: true,
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : '',
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'FIREBASE_PROJECT_ID_MISSING') {
      return {
        ok: false,
        status: 500,
        message: 'Configuração de autenticação do servidor incompleta.',
      };
    }
    return {
      ok: false,
      status: 401,
      message: 'Sua sessão expirou ou é inválida. Entre novamente para continuar.',
    };
  }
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
