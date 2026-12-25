import { useState } from 'react';
import { BellRing, Camera, ExternalLink, Printer, Scale, ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

export function LoginView() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      const msg = err instanceof Error ? err.message : 'Não foi possível iniciar sessão.';
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        setError(
          `Este endereço (${window.location.hostname}) ainda não está autorizado para login Google. Adicione-o em Firebase → Authentication → Configurações → Domínios autorizados.`,
        );
      } else if (!msg.includes('popup-closed-by-user') && code !== 'auth/popup-closed-by-user') {
        setError('Não foi possível concluir o login com o Google. Tente novamente ou permita pop-ups.');
      }
    } finally {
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
              Entre com sua conta Google para sincronizar processos, parcelas e digitalizações com segurança.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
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
              Dados privados e isolados por conta autenticada. As digitalizações enviadas usam apenas o Google Drive autorizado por você.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
