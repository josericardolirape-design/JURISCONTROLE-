import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const AUTHORIZED_EMAIL = 'conceicaoneryadv@gmail.com';

export function isAuthorizedEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === AUTHORIZED_EMAIL;
}

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

// Login Google básico (sem escopo do Drive). O escopo do Drive é solicitado apenas quando necessário.
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  login_hint: AUTHORIZED_EMAIL,
  prompt: 'select_account',
});

const REDIRECT_PENDING_KEY = 'juriscontrole_google_redirect_pending';
const REDIRECT_MAX_AGE_MS = 5 * 60 * 1000;

// Cache de token do Google Drive estritamente em memória (nunca em localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveEmail: string | null = null;
let initialAuthError: string | null = null;
let redirectDroppedInSession = false;

onAuthStateChanged(auth, (user: User | null) => {
  if (!user || !isAuthorizedEmail(user.email)) {
    cachedDriveAccessToken = null;
    cachedDriveEmail = null;
  } else {
    initialAuthError = null;
    clearRedirectPendingFlag();
  }
});

function setRedirectPendingFlag(): void {
  try {
    window.sessionStorage.setItem(REDIRECT_PENDING_KEY, String(Date.now()));
  } catch {
    // sessionStorage pode estar bloqueado em abas restritas
  }
}

function readRedirectPendingFlag(): number | null {
  try {
    const raw = window.sessionStorage.getItem(REDIRECT_PENDING_KEY);
    if (!raw) return null;
    const ts = Number(raw);
    return Number.isFinite(ts) ? ts : null;
  } catch {
    return null;
  }
}

function clearRedirectPendingFlag(): void {
  try {
    window.sessionStorage.removeItem(REDIRECT_PENDING_KEY);
  } catch {
    // Ignorar falha de acesso ao sessionStorage
  }
}

export function isEmbeddedBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|TikTok|MicroMessenger|; wv\)|\bwv\b/i.test(ua);
}

export function getAuthErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code: unknown }).code);
  }
  return '';
}

export function formatAuthErrorMessage(err: unknown): string {
  const code = getAuthErrorCode(err);
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'este domínio';
    return `Este endereço (${host}) ainda não está autorizado para login Google. Adicione-o em Firebase → Authentication → Configurações → Domínios autorizados.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site ou abra o JurisControle no Google Chrome.';
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Este navegador está bloqueando cookies ou armazenamento necessários para o login. Ative cookies ou abra no Google Chrome.';
  }
  if (code === 'auth/missing-initial-state' || code === 'auth/internal-error') {
    return 'O navegador apagou a sessão ao retornar do Google. Abra o JurisControle diretamente no Google Chrome e tente novamente.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sem conexão com o serviço de login. Verifique sua internet e tente novamente.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'O login com Google não está habilitado no Firebase Authentication.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'Esta conta já está vinculada a outro método de acesso.';
  }
  if (rawMessage && !code) {
    return rawMessage;
  }
  return code
    ? `Não foi possível concluir o login com o Google (${code}). Tente abrir no Google Chrome.`
    : 'Não foi possível concluir o login com o Google. Tente novamente ou abra no Google Chrome.';
}

export function getInitialAuthError(): string | null {
  return initialAuthError;
}

export function clearInitialAuthError(): void {
  initialAuthError = null;
}

// Captura resultado de eventual redirecionamento no celular e evita loop silencioso
export const redirectAuthReadyPromise: Promise<void> = (async () => {
  const pendingAt = readRedirectPendingFlag();
  try {
    const result = await getRedirectResult(auth);
    if (result) {
      clearRedirectPendingFlag();
      if (!isAuthorizedEmail(result.user.email)) {
        clearDriveAccessToken();
        await signOut(auth).catch(() => {});
        initialAuthError = `Acesso restrito exclusivamente à conta ${AUTHORIZED_EMAIL}. A conta selecionada (${result.user.email || 'desconhecida'}) não tem permissão.`;
        return;
      }
      initialAuthError = null;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedDriveAccessToken = credential.accessToken;
        cachedDriveEmail = result.user.email ?? null;
      }
      return;
    }

    if (pendingAt && Date.now() - pendingAt < REDIRECT_MAX_AGE_MS && !auth.currentUser) {
      clearRedirectPendingFlag();
      redirectDroppedInSession = true;
      initialAuthError =
        'Seu navegador não manteve a sessão ao voltar do Google (comum em navegadores internos ou com bloqueio de cookies entre sites). Abra o JurisControle diretamente no Google Chrome e tente novamente.';
    } else if (pendingAt) {
      clearRedirectPendingFlag();
    }
  } catch (err) {
    clearRedirectPendingFlag();
    redirectDroppedInSession = true;
    const code = getAuthErrorCode(err);
    if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
      initialAuthError = formatAuthErrorMessage(err);
    }
  }
})();

export async function signInWithGoogle(options?: { allowRedirect?: boolean }): Promise<{
  user: User | null;
  accessToken: string | null;
  redirected?: boolean;
}> {
  initialAuthError = null;
  const allowRedirect = options?.allowRedirect !== false;

  try {
    const result = await signInWithPopup(auth, googleProvider);
    clearRedirectPendingFlag();
    if (!isAuthorizedEmail(result.user.email)) {
      clearDriveAccessToken();
      await signOut(auth).catch(() => {});
      throw new Error(
        `Acesso restrito exclusivamente à conta ${AUTHORIZED_EMAIL}. A conta selecionada (${result.user.email || 'desconhecida'}) não tem permissão.`,
      );
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedDriveAccessToken = credential.accessToken;
      cachedDriveEmail = result.user.email ?? null;
    }
    return {
      user: result.user,
      accessToken: cachedDriveAccessToken,
      redirected: false,
    };
  } catch (err) {
    const code = getAuthErrorCode(err);
    const shouldTryRedirect =
      allowRedirect &&
      !redirectDroppedInSession &&
      !isEmbeddedBrowser() &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment');

    if (shouldTryRedirect) {
      setRedirectPendingFlag();
      await signInWithRedirect(auth, googleProvider);
      return { user: null, accessToken: null, redirected: true };
    }
    throw err;
  }
}

export async function authorizeGoogleDrive(loginHint?: string): Promise<{
  accessToken: string;
  email: string | null;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  const effectiveHint =
    loginHint && isAuthorizedEmail(loginHint) ? loginHint : AUTHORIZED_EMAIL;
  provider.setCustomParameters({
    login_hint: effectiveHint,
    prompt: 'select_account',
  });

  const result = await signInWithPopup(auth, provider);
  if (!isAuthorizedEmail(result.user.email)) {
    clearDriveAccessToken();
    await signOut(auth).catch(() => {});
    throw new Error(
      `O Google Drive deste aplicativo é exclusivo da conta ${AUTHORIZED_EMAIL}. Selecione essa conta ao conectar.`,
    );
  }
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Não foi possível obter autorização temporária para o Google Drive.');
  }
  cachedDriveAccessToken = credential.accessToken;
  cachedDriveEmail = result.user.email ?? AUTHORIZED_EMAIL;
  return {
    accessToken: cachedDriveAccessToken,
    email: cachedDriveEmail,
  };
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function getDriveAccountEmail(): string | null {
  return cachedDriveEmail;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveEmail = null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ? '[redacted]' : null,
      email: auth.currentUser?.email ? '[redacted]' : null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId ?? null,
          email: provider.email ? '[redacted]' : null,
        })) || [],
    },
    operationType,
    path,
  };
  // Evita vazar PII no console.
  console.error('Firestore Error:', {
    error: errInfo.error,
    operationType,
    path,
    emailVerified: errInfo.authInfo.emailVerified ?? null,
    isAnonymous: errInfo.authInfo.isAnonymous ?? null,
  });
  throw new Error(JSON.stringify(errInfo));
}

// Conexão Firestore é validada pelos fluxos reais do app (evita leitura desnecessária em /test/connection).
