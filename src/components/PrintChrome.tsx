import { useEffect } from 'react';
import {
  buildDynamicPrintCss,
  getEffectivePrintSettings,
  resolvePrintPath,
} from '../lib/printLayout';
import type { UserPreference } from '../types/legal';

interface PrintChromeProps {
  preferences: UserPreference | null;
  moduleLabel: string;
  referenceLabel?: string;
}

/**
 * Aplica em TODAS as impressões (@media print) o layout configurado pelo escritório:
 * - Logo no topo
 * - Marca d'água (texto ou logo)
 * - Numeração de páginas (via CSS @page)
 * - Caminho da impressão discreto com nitidez reduzida a 50% (opacity: 0.5)
 */
export function PrintChrome({
  preferences,
  moduleLabel,
  referenceLabel = 'Geral',
}: PrintChromeProps) {
  const settings = getEffectivePrintSettings(preferences?.printSettings);
  const officeName = preferences?.officeName?.trim() || 'JurisControle';
  const oab = preferences?.oabNumber?.trim() ? `OAB ${preferences.oabNumber.trim()}` : '';
  const watermarkLabel = settings.watermarkText || officeName;
  const resolvedPath = resolvePrintPath(settings.printPathTemplate, {
    moduleLabel,
    reference: referenceLabel,
  });

  useEffect(() => {
    const styleId = 'juriscontrole-dynamic-print-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildDynamicPrintCss(settings);
    return () => {
      // mantém atualizado enquanto o app estiver montado
    };
  }, [settings]);

  return (
    <>
      {/* Cabeçalho fixo em todas as páginas impressas */}
      <div className="print-office-header print-only">
        <div className="flex items-center justify-between gap-4 border-b border-slate-300 pb-2">
          <div className="flex items-center gap-3 min-w-0">
            {settings.showLogo && settings.logoDataUrl && (
              <img
                src={settings.logoDataUrl}
                alt="Logo do escritório"
                className="max-h-10 max-w-[140px] object-contain shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 leading-tight truncate">
                {officeName}
                {oab ? <span className="font-normal text-slate-600"> · {oab}</span> : null}
              </p>
              {settings.printHeaderText && (
                <p className="text-[10px] text-slate-500 leading-tight truncate">
                  {settings.printHeaderText}
                </p>
              )}
            </div>
          </div>
          <p className="text-[10px] text-slate-500 text-right shrink-0 whitespace-nowrap">
            {moduleLabel} · {new Date().toLocaleDateString('pt-BR')}
          </p>
        </div>
      </div>

      {/* Marca d'água central discreta em todas as páginas */}
      {settings.watermarkEnabled && (
        <div className="print-watermark print-only" aria-hidden="true">
          {settings.watermarkMode === 'logo' && settings.logoDataUrl ? (
            <img
              src={settings.logoDataUrl}
              alt=""
              style={{ opacity: settings.watermarkOpacity / 100 }}
              className="max-w-[340px] max-h-[200px] object-contain -rotate-[28deg]"
            />
          ) : (
            <span
              style={{ opacity: settings.watermarkOpacity / 100 }}
              className="text-5xl font-extrabold tracking-widest uppercase text-slate-900 -rotate-[32deg] select-none text-center max-w-[80vw] break-words"
            >
              {watermarkLabel}
            </span>
          )}
        </div>
      )}

      {/* Rodapé discreto com caminho da impressão em nitidez reduzida a 50% */}
      {settings.showPrintPath && resolvedPath && (
        <div className="print-office-footer print-only">
          <div className="border-t border-slate-200 pt-1.5 flex items-center justify-between gap-4">
            <span
              className="text-[8.5pt] font-mono text-slate-700 truncate"
              style={{ opacity: 0.5 }}
            >
              {resolvedPath}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
