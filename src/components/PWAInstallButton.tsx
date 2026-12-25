import { useState } from 'react';
import { Download, Monitor, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header' | 'settings';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <p className="text-xs font-medium text-emerald-700">
          O JurisControle já está instalado neste dispositivo.
        </p>
      );
    }
    return null;
  }

  async function handleClick() {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  }

  const shouldRenderTrigger =
    variant === 'settings' || isInstallable || isIOS;

  if (!shouldRenderTrigger) {
    return null;
  }

  return (
    <>
      {variant === 'sidebar' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-blue-700 hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Instalar app</span>
        </button>
      )}

      {variant === 'header' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          aria-label="Instalar aplicativo"
          className="btn-soft-3d min-h-[38px] lg:min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">Instalar</span>
        </button>
      )}

      {variant === 'settings' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="btn-soft-3d min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          {isInstallable ? 'Instalar agora neste aparelho' : 'Ver como instalar no PC e celular'}
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Instalar JurisControle
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fica como aplicativo na tela inicial e abre sem barra do navegador.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-700">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-semibold text-slate-900 flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-blue-700" />
                  PC (Chrome ou Edge)
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Clique no ícone de <strong>Instalar</strong> no canto direito da barra de endereço (ou no menu <strong>⋮ → Salvar e compartilhar → Instalar página como app</strong>).
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-semibold text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-blue-700" />
                  Celular Android (Chrome)
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Toque em <strong>⋮</strong> no canto superior direito e escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-semibold text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-blue-700" />
                  iPhone / iPad (Safari)
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  Toque em <strong>Compartilhar</strong> na barra inferior do Safari e depois em <strong>Adicionar à Tela de Início</strong>.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="btn-primary-3d w-full min-h-[42px] text-sm font-semibold cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
