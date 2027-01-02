import { useEffect, useState } from 'react';
import {
  BellRing,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Printer,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import {
  AUTHORIZED_EMAIL,
  formatAuthErrorMessage,
  getAuthErrorCode,
  isEmbeddedBrowser,
  signInWithGoogle,
} from '../lib/firebase';

interface LoginViewProps {
  initialError?: string | null;
  onDismissInitialError?: () => void;
}

export function LoginView({ initialError = null, onDismissInitialError }: LoginViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const inEmbeddedBrowser = isEmbeddedBrowser();

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  async function handleCopyUrl() {
    const url = typeof window !== 'undefined' ? window.location.origin : '';
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Clipboard pode não estar disponível em WebViews antigos
    }
  }

  async function handleGoogleLogin(allowRedirect = true) {
    setLoading(true);
    setError(null);
    onDismissInitialError?.();
    try {
      const res = await signInWithGoogle({ allowRedirect });
      if (res.redirected) {
        // Mantém estado de carregando enquanto o navegador redireciona para o Google
        return;
      }
      setLoading(false);
    } catch (err) {
      const code = getAuthErrorCode(err);
      const msg = err instanceof Error ? err.message : '';
      if (
        code !== 'auth/popup-closed-by-user' &&
        code !== 'auth/cancelled-popup-request' &&
        !msg.includes('popup-closed-by-user')
      ) {
        setError(formatAuthErrorMessage(err));
      }
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-white flex flex-col lg:grid lg:grid-cols-12">
      {/* Apresentação limpa em fundo branco */}
      <div className="lg:col-span-6 xl:col-span-7 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 px-6 py-10 sm:px-10 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <Scale className="w-6 h-6 text-blue-700" />
            <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              JurisControle
            </span>
          </div>

          <div className="mt-10 lg:mt-20 max-w-xl">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-slate-900 [text-wrap:balance]">
              Controle jurídico e financeiro no computador e no celular.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed">
              Cadastre clientes com CPF e endereço validados, organize honorários com sinal e parcelas, imprima relatórios em PDF e digitalize documentos direto para o Google Drive.
            </p>
          </div>
        </div>

        <div className="mt-10 lg:mt-16 grid grid-cols-2 sm:grid-cols-4 gap-6 border-t border-slate-100 pt-8">
          <div className="space-y-1.5">
            <BellRing className="w-5 h-5 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">Alertas</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Sinal e parcelas com aviso de vencimento.
            </p>
          </div>
          <div className="space-y-1.5">
            <ExternalLink className="w-5 h-5 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">Link CNJ</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Acesso rápido direto ao tribunal.
            </p>
          </div>
          <div className="space-y-1.5">
            <Camera className="w-5 h-5 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">Scanner</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Digitalização salva no Google Drive.
            </p>
          </div>
          <div className="space-y-1.5">
            <Printer className="w-5 h-5 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">PDF</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Impressão limpa de fichas e relatórios.
            </p>
          </div>
        </div>
      </div>

      {/* Área de login */}
      <div className="lg:col-span-6 xl:col-span-5 bg-slate-50/40 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs">
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Acessar escritório
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Entre com a conta Google autorizada (<span className="font-medium text-slate-800">{AUTHORIZED_EMAIL}</span>) para sincronizar processos, parcelas e digitalizações.
            </p>
          </div>

          {inEmbeddedBrowser && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5 leading-relaxed">
              <p>
                Parece que você abriu o link dentro de outro aplicativo (como WhatsApp ou Instagram). Esses navegadores costumam bloquear ou repetir o login Google. Abra o endereço diretamente no <strong>Google Chrome</strong> ou <strong>Safari</strong>.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="btn-soft-3d min-h-[36px] px-3 py-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    Endereço copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-600" />
                    Copiar endereço
                  </>
                )}
              </button>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 space-y-2.5 leading-relaxed">
              <p>{error}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white border border-red-200 inline-flex items-center gap-1.5 text-xs font-semibold text-red-900 hover:bg-red-50/70 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      Link copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleGoogleLogin(false)}
                  disabled={loading}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-900 hover:bg-red-50/70 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Tentar por janela
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleGoogleLogin(true)}
            disabled={loading}
            className="btn-soft-3d w-full min-h-[48px] px-4 py-3 flex items-center justify-center gap-3 text-sm font-semibold text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            {loading ? 'Conectando...' : 'Entrar com Google'}
          </button>

          <div className="pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p>
              Acesso exclusivo para <span className="font-medium text-slate-700">{AUTHORIZED_EMAIL}</span>. Dados e digitalizações ficam vinculados somente ao Google Drive dessa conta.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
