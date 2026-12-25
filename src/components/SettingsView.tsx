import { useEffect, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { COURT_OPTIONS } from '../lib/legalUtils';
import { SCHEMA_LIMITS, type Colleague, type UserPreference } from '../types/legal';
import { ColleaguesManager } from './ColleaguesManager';
import { PWAInstallButton } from './PWAInstallButton';
import { SupabaseGuideView } from './SupabaseGuideView';

type SettingsTab = 'geral' | 'colegas' | 'supabase';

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
  const [activeTab, setActiveTab] = useState<SettingsTab>('geral');
  const [officeName, setOfficeName] = useState(preferences?.officeName ?? '');
  const [oabNumber, setOabNumber] = useState(preferences?.oabNumber ?? '');
  const [alertDaysAhead, setAlertDaysAhead] = useState(preferences?.alertDaysAhead ?? 7);
  const [defaultCourt, setDefaultCourt] = useState(preferences?.defaultCourt ?? 'TJSP');
  const [savedOk, setSavedOk] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setOfficeName(preferences?.officeName ?? '');
    setOabNumber(preferences?.oabNumber ?? '');
    setAlertDaysAhead(preferences?.alertDaysAhead ?? 7);
    setDefaultCourt(preferences?.defaultCourt ?? 'TJSP');
  }, [preferences]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSavedOk(false);
    await onSave({ officeName, oabNumber, alertDaysAhead, defaultCourt });
    setSavedOk(true);
    window.setTimeout(() => setSavedOk(false), 2500);
  }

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
                placeholder="Ex.: OAB/SP 123.456"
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
