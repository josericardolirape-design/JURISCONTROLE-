import { useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  Printer,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { COURT_OPTIONS } from '../lib/legalUtils';
import {
  compressLogoFileToDataUrl,
  DEFAULT_PRINT_SETTINGS,
  getEffectivePrintSettings,
  resolvePrintPath,
} from '../lib/printLayout';
import {
  SCHEMA_LIMITS,
  type Colleague,
  type PrintSettings,
  type UserPreference,
} from '../types/legal';
import { ColleaguesManager } from './ColleaguesManager';
import { PWAInstallButton } from './PWAInstallButton';
import { SupabaseGuideView } from './SupabaseGuideView';

type SettingsTab = 'geral' | 'impressao' | 'colegas' | 'supabase';

interface SettingsViewProps {
  preferences: UserPreference | null;
  colleagues: Colleague[];
  caseCount: number;
  installmentCount: number;
  saving: boolean;
  onSave: (prefs: {
    officeName: string;
    oabNumber: string;
    alertDaysAhead: number;
    defaultCourt: string;
    printSettings: PrintSettings;
  }) => Promise<void>;
  onCreateColleague: (data: { name: string; oabNumber: string }) => Promise<Colleague>;
  onUpdateColleague: (id: string, data: { name: string; oabNumber: string }) => Promise<void>;
  onDeleteColleague: (id: string) => Promise<void>;
  onDeleteAllData: () => Promise<void>;
}

export function SettingsView({
  preferences,
  colleagues,
  caseCount,
  installmentCount,
  saving,
  onSave,
  onCreateColleague,
  onUpdateColleague,
  onDeleteColleague,
  onDeleteAllData,
}: SettingsViewProps) {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>('geral');
  const [officeName, setOfficeName] = useState(preferences?.officeName ?? '');
  const [oabNumber, setOabNumber] = useState(preferences?.oabNumber ?? '');
  const [alertDaysAhead, setAlertDaysAhead] = useState(preferences?.alertDaysAhead ?? 7);
  const [defaultCourt, setDefaultCourt] = useState(preferences?.defaultCourt ?? 'TJPE');
  const [printSettings, setPrintSettings] = useState<PrintSettings>(() =>
    getEffectivePrintSettings(preferences?.printSettings),
  );
  const [logoError, setLogoError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setOfficeName(preferences?.officeName ?? '');
    setOabNumber(preferences?.oabNumber ?? '');
    setAlertDaysAhead(preferences?.alertDaysAhead ?? 7);
    setDefaultCourt(preferences?.defaultCourt ?? 'TJPE');
    setPrintSettings(getEffectivePrintSettings(preferences?.printSettings));
  }, [preferences]);

  function updatePrint<K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) {
    setPrintSettings((prev) => ({ ...prev, [key]: value }));
  }

  async function handleLogoPicked(files: FileList | null) {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (logoInputRef.current) logoInputRef.current.value = '';
    setLogoError(null);
    try {
      const dataUrl = await compressLogoFileToDataUrl(file);
      updatePrint('logoDataUrl', dataUrl);
      updatePrint('showLogo', true);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Não foi possível carregar o logo.');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavedOk(false);
    await onSave({
      officeName,
      oabNumber,
      alertDaysAhead,
      defaultCourt,
      printSettings,
    });
    setSavedOk(true);
    window.setTimeout(() => setSavedOk(false), 2500);
  }

  const previewPath = resolvePrintPath(printSettings.printPathTemplate, {
    moduleLabel: 'Dossiê do Processo',
    reference: 'Maria da Silva',
  });
  const previewWatermark = printSettings.watermarkText.trim() || officeName.trim() || 'CONFIDENCIAL';

  return (
    <div className="space-y-5">
      {/* Navegação interna de Configurações */}
      <div className="overflow-x-auto -mx-1 px-1 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('geral')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'geral'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Geral
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('impressao')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === 'impressao'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            Layout de impressão
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('colegas')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'colegas'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Colegas ({colleagues.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('supabase')}
            className={`min-h-[38px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'supabase'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Supabase / Vercel
          </button>
        </div>
      </div>

      {activeTab === 'supabase' ? (
        <SupabaseGuideView />
      ) : activeTab === 'colegas' ? (
        <div className="max-w-xl">
          <ColleaguesManager
            colleagues={colleagues}
            onCreate={onCreateColleague}
            onUpdate={onUpdateColleague}
            onDelete={onDeleteColleague}
          />
        </div>
      ) : activeTab === 'impressao' ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
        >
          {/* Controles do layout */}
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Layout de saída de todas as impressões
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Vale automaticamente para todas as impressões em PDF (dossiê, processos e financeiro) e para os documentos Word (.docx) gerados com dados do cliente.
              </p>
            </div>

            {/* 1. Logo da empresa */}
            <div className="space-y-3 pb-4 border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">Logo da empresa / escritório</h3>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printSettings.showLogo}
                    onChange={(e) => updatePrint('showLogo', e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Exibir no cabeçalho
                </label>
              </div>

              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleLogoPicked(e.target.files)}
              />

              <div className="flex flex-wrap items-center gap-3">
                <div className="w-40 h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden px-2">
                  {printSettings.logoDataUrl ? (
                    <img
                      src={printSettings.logoDataUrl}
                      alt="Logo atual"
                      className="max-h-14 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400">Sem logo</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-blue-700" />
                    {printSettings.logoDataUrl ? 'Trocar logo' : 'Enviar logo'}
                  </button>
                  {printSettings.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => updatePrint('logoDataUrl', '')}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-xl cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Remover
                    </button>
                  )}
                </div>
              </div>
              {logoError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {logoError}
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                Formatos aceitos: PNG, JPG ou WebP. A imagem é otimizada automaticamente para caber leve na conta e sair nítida no PDF e no Word.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Linha discreta abaixo do nome no cabeçalho (opcional)
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.MAX_PRINT_HEADER_TEXT}
                  value={printSettings.printHeaderText}
                  onChange={(e) => updatePrint('printHeaderText', e.target.value)}
                  placeholder="Ex.: Av. Exemplo, 100 - Recife/PE · Tel.: (81) 99999-0000"
                  className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {/* 2. Marca d'água */}
            <div className="space-y-3 pb-4 border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">Marca d&apos;água</h3>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={printSettings.watermarkEnabled}
                    onChange={(e) => updatePrint('watermarkEnabled', e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Ativar marca d&apos;água
                </label>
              </div>

              {printSettings.watermarkEnabled && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => updatePrint('watermarkMode', 'texto')}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        printSettings.watermarkMode === 'texto'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Texto
                    </button>
                    <button
                      type="button"
                      disabled={!printSettings.logoDataUrl}
                      onClick={() => updatePrint('watermarkMode', 'logo')}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-40 ${
                        printSettings.watermarkMode === 'logo'
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      Usar logo como marca d&apos;água
                    </button>
                  </div>

                  {printSettings.watermarkMode === 'texto' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Texto da marca d&apos;água
                      </label>
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.MAX_WATERMARK_TEXT}
                        value={printSettings.watermarkText}
                        onChange={(e) => updatePrint('watermarkText', e.target.value)}
                        placeholder={officeName.trim() || 'Ex.: CONFIDENCIAL ou nome do escritório'}
                        className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">Intensidade (transparência)</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {printSettings.watermarkOpacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={SCHEMA_LIMITS.MIN_WATERMARK_OPACITY}
                      max={SCHEMA_LIMITS.MAX_WATERMARK_OPACITY}
                      value={printSettings.watermarkOpacity}
                      onChange={(e) => updatePrint('watermarkOpacity', Number(e.target.value))}
                      className="w-full accent-blue-700"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3. Numeração de páginas e Caminho da impressão (discreto, 50% nitidez) */}
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printSettings.showPageNumbers}
                  onChange={(e) => updatePrint('showPageNumbers', e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-700 shrink-0"
                />
                <span>
                  <strong className="text-slate-900">Exibir número de páginas</strong>
                  <span className="block text-slate-500">
                    Exibe &ldquo;Página 1 de N&rdquo; no rodapé direito de cada página impressa e nos arquivos Word.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={printSettings.showPrintPath}
                  onChange={(e) => updatePrint('showPrintPath', e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-700 shrink-0"
                />
                <span>
                  <strong className="text-slate-900">Exibir caminho da impressão do arquivo</strong>
                  <span className="block text-slate-500">
                    Sai discreto no rodapé esquerdo com <strong>nitidez reduzida a 50%</strong> (meia transparência).
                  </span>
                </span>
              </label>

              {printSettings.showPrintPath && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Formato do caminho de impressão
                  </label>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.MAX_PRINT_PATH_TEMPLATE}
                    value={printSettings.printPathTemplate}
                    onChange={(e) => updatePrint('printPathTemplate', e.target.value)}
                    placeholder={DEFAULT_PRINT_SETTINGS.printPathTemplate}
                    className="w-full min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Variáveis disponíveis: <code>{'{modulo}'}</code>, <code>{'{referencia}'}</code> e <code>{'{data}'}</code>.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <span className="text-xs font-medium text-emerald-700">
                {savedOk ? 'Layout de impressão salvo.' : ''}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-soft-3d min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                  Testar impressão
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary-3d min-h-[42px] inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Salvando...' : 'Salvar layout'}
                </button>
              </div>
            </div>
          </section>

          {/* Pré-visualização ao vivo (folha A4) */}
          <aside className="xl:col-span-5 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700">
              Pré-visualização da folha A4
            </p>
            <div className="relative bg-white border border-slate-300 rounded-xl shadow-sm aspect-[210/297] p-6 flex flex-col justify-between overflow-hidden">
              {/* Marca d'água na prévia */}
              {printSettings.watermarkEnabled && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  {printSettings.watermarkMode === 'logo' && printSettings.logoDataUrl ? (
                    <img
                      src={printSettings.logoDataUrl}
                      alt=""
                      style={{ opacity: printSettings.watermarkOpacity / 100 }}
                      className="max-w-[65%] max-h-[35%] object-contain -rotate-[28deg]"
                    />
                  ) : (
                    <span
                      style={{ opacity: printSettings.watermarkOpacity / 100 }}
                      className="text-2xl sm:text-3xl font-extrabold tracking-widest uppercase text-slate-900 -rotate-[32deg] select-none text-center px-4"
                    >
                      {previewWatermark}
                    </span>
                  )}
                </div>
              )}

              {/* Cabeçalho da prévia */}
              <div className="relative z-10 flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  {printSettings.showLogo && printSettings.logoDataUrl && (
                    <img
                      src={printSettings.logoDataUrl}
                      alt="Logo"
                      className="max-h-7 max-w-[90px] object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-900 truncate">
                      {officeName.trim() || 'JurisControle'}
                      {oabNumber.trim() ? ` · OAB ${oabNumber.trim()}` : ''}
                    </p>
                    {printSettings.printHeaderText && (
                      <p className="text-[9px] text-slate-500 truncate">
                        {printSettings.printHeaderText}
                      </p>
                    )}
                  </div>
                </div>
                <span className="text-[8px] text-slate-400 shrink-0">
                  {new Date().toLocaleDateString('pt-BR')}
                </span>
              </div>

              {/* Corpo ilustrativo da folha */}
              <div className="relative z-10 flex-1 py-6 space-y-2.5">
                <div className="h-3 w-2/3 bg-slate-200/80 rounded mx-auto" />
                <div className="space-y-1.5 pt-3">
                  <div className="h-2 w-full bg-slate-100 rounded" />
                  <div className="h-2 w-11/12 bg-slate-100 rounded" />
                  <div className="h-2 w-full bg-slate-100 rounded" />
                  <div className="h-2 w-4/5 bg-slate-100 rounded" />
                </div>
                <div className="space-y-1.5 pt-3">
                  <div className="h-2 w-full bg-slate-100 rounded" />
                  <div className="h-2 w-5/6 bg-slate-100 rounded" />
                  <div className="h-2 w-2/3 bg-slate-100 rounded" />
                </div>
              </div>

              {/* Rodapé da prévia */}
              <div className="relative z-10 border-t border-slate-200 pt-2 flex items-center justify-between gap-2 text-[8.5px]">
                <span
                  className="font-mono text-slate-700 truncate"
                  style={{ opacity: 0.5 }}
                >
                  {printSettings.showPrintPath ? previewPath : ''}
                </span>
                <span className="text-slate-500 whitespace-nowrap shrink-0">
                  {printSettings.showPageNumbers ? 'Página 1 de 2' : ''}
                </span>
              </div>
            </div>
          </aside>
        </form>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="max-w-xl bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Preferências do escritório
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ajuste a janela de alerta de vencimentos e o tribunal padrão para novos cadastros.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nome do escritório / advogado
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.MAX_OFFICE_NAME}
                value={officeName}
                onChange={(e) => setOfficeName(e.target.value)}
                placeholder="Ex.: Rocha & Associados Advocacia"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Registro OAB
              </label>
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.MAX_OAB}
                value={oabNumber}
                onChange={(e) => setOabNumber(e.target.value)}
                placeholder="Ex.: OAB/PE 123.456"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Alertar vencimentos com antecedência (dias)
                </label>
                <input
                  type="number"
                  min={SCHEMA_LIMITS.MIN_ALERT_DAYS}
                  max={SCHEMA_LIMITS.MAX_ALERT_DAYS}
                  value={alertDaysAhead}
                  onChange={(e) =>
                    setAlertDaysAhead(
                      Math.max(
                        SCHEMA_LIMITS.MIN_ALERT_DAYS,
                        Math.min(SCHEMA_LIMITS.MAX_ALERT_DAYS, Number(e.target.value) || 7),
                      ),
                    )
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tribunal padrão
                </label>
                <select
                  value={defaultCourt}
                  onChange={(e) => setDefaultCourt(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {COURT_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.system})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <span className="text-xs font-medium text-emerald-700">
              {savedOk ? 'Preferências salvas com sucesso.' : ''}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-3d min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Salvando...' : 'Salvar preferências'}
            </button>
          </div>

          {/* Instalação no PC e celular */}
          <div className="pt-5 border-t border-slate-100 space-y-2.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Instalar no PC e celular</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Adicione o JurisControle como aplicativo na área de trabalho ou na tela inicial do celular.
              </p>
            </div>
            <PWAInstallButton variant="settings" />
          </div>

          {/* Limpeza opcional dos registros salvos na conta */}
          <div className="pt-5 border-t border-slate-100 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Limpar registros salvos</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Remove todos os processos ({caseCount}) e parcelas ({installmentCount}) da sua conta para começar em branco.
              </p>
            </div>

            {caseCount === 0 && installmentCount === 0 ? (
              <p className="text-xs text-slate-500">Nenhum processo ou valor registrado no momento.</p>
            ) : confirmClear ? (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-red-900">
                  Confirmar exclusão definitiva de {caseCount} processo{caseCount === 1 ? '' : 's'} e {installmentCount} parcela{installmentCount === 1 ? '' : 's'}?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    disabled={clearing}
                    className="btn-soft-3d min-h-[36px] px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={() => {
                      setClearing(true);
                      void onDeleteAllData().finally(() => {
                        setClearing(false);
                        setConfirmClear(false);
                      });
                    }}
                    className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-xl cursor-pointer disabled:opacity-60"
                  >
                    {clearing ? 'Limpando...' : 'Confirmar limpeza'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="btn-soft-3d min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 hover:text-red-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Apagar todos os processos e valores
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
