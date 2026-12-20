import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { COURT_OPTIONS } from '../lib/legalUtils';
import { SCHEMA_LIMITS, type UserPreference } from '../types/legal';

interface SettingsViewProps {
  preferences: UserPreference | null;
  saving: boolean;
  onSave: (prefs: {
    officeName: string;
    oabNumber: string;
    alertDaysAhead: number;
    defaultCourt: string;
  }) => Promise<void>;
}

export function SettingsView({ preferences, saving, onSave }: SettingsViewProps) {
  const [officeName, setOfficeName] = useState(preferences?.officeName ?? '');
  const [oabNumber, setOabNumber] = useState(preferences?.oabNumber ?? '');
  const [alertDaysAhead, setAlertDaysAhead] = useState(preferences?.alertDaysAhead ?? 7);
  const [defaultCourt, setDefaultCourt] = useState(preferences?.defaultCourt ?? 'TJSP');
  const [savedOk, setSavedOk] = useState(false);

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
    </form>
  );
}
