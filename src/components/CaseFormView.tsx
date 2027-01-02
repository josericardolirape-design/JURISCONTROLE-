import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import {
  addDaysIso,
  buildInstallmentSchedule,
  COURT_OPTIONS,
  formatCnjNumber,
  formatCpf,
  formatCurrency,
  formatPhone,
  generateProcessUrl,
  getCasePhones,
  getSplitBreakdown,
  getTodayIso,
  inferCourtFromCnj,
  isValidCpf,
  parseCurrencyInput,
  safeExternalUrl,
} from '../lib/legalUtils';
import {
  isLegacyGenericChecklist,
  mergeActionChecklistPreservingReceived,
} from '../lib/docChecklist';
import {
  buildChecklistForAction,
  findActionDef,
  getActionsForCause,
  getDefaultActionForCause,
} from '../lib/tjpeActions';
import {
  CASE_STATUSES,
  CAUSE_TYPES,
  SCHEDULE_INTERVALS,
  SCHEMA_LIMITS,
  TRANSFER_REASONS,
  type CaseFormDraft,
  type CaseStatus,
  type CauseType,
  type ClientDocChecklistItem,
  type ClientPhone,
  type Colleague,
  type CustomInstallmentDraft,
  type Installment,
  type InstallmentSplit,
  type LegalCase,
  type ScheduleInterval,
  MARITAL_STATUSES,
} from '../types/legal';
import { SplitEditor } from './SplitEditor';
import { WhatsAppIcon } from './WhatsAppIcon';

interface CaseFormViewProps {
  defaultCourt: string;
  colleagues: Colleague[];
  clients?: import('../types/legal').ClientRecord[];
  prefillClient?: import('../types/legal').ClientRecord | null;
  editingCase: LegalCase | null;
  editingInstallments: Installment[];
  saving: boolean;
  onCancel: () => void;
  onOpenColleaguesModal: () => void;
  onSubmit: (
    draft: CaseFormDraft,
    regenerateSchedule: boolean,
    customSchedule: CustomInstallmentDraft[],
    nextChecklist?: ClientDocChecklistItem[],
  ) => Promise<void>;
}

function makeInitialDraft(
  defaultCourt: string,
  editingCase: LegalCase | null,
  editingInstallments: Installment[],
  prefillClient?: import('../types/legal').ClientRecord | null,
): CaseFormDraft {
  const today = getTodayIso();
  if (editingCase) {
    const firstParc = editingInstallments
      .filter((i) => i.kind === 'parcela')
      .sort((a, b) => a.number - b.number)[0];
    const existingPhones = getCasePhones(editingCase);
    return {
      clientId: (editingCase as any).clientId || '',
      clientName: editingCase.clientName,
      clientCpf: editingCase.clientCpf,
      clientMaritalStatus: ((editingCase as any).clientMaritalStatus || '') as any,
      clientCep: (editingCase as any).clientCep || '',
      clientAddress: editingCase.clientAddress,
      clientPhone: editingCase.clientPhone,
      clientPhones:
        existingPhones.length > 0
          ? existingPhones
          : [{ label: 'Celular', number: '', isWhatsapp: true }],
      causeType: editingCase.causeType,
      actionType: editingCase.actionType || getDefaultActionForCause(editingCase.causeType),
      processNumber: editingCase.processNumber,
      courtCode: editingCase.courtCode || defaultCourt || 'TJSP',
      processUrl: editingCase.processUrl,
      customUrlLocked: Boolean(editingCase.processUrl),
      hasCourtTransfer: Boolean(editingCase.originCourtCode?.trim()),
      originCourtCode: editingCase.originCourtCode || '',
      originProcessNumber: editingCase.originProcessNumber || '',
      originProcessUrl: editingCase.originProcessUrl || '',
      originCustomUrlLocked: Boolean(editingCase.originProcessUrl),
      transferReason: editingCase.transferReason || '',
      caseValue: editingCase.caseValue,
      feeTotal: editingCase.feeTotal,
      downPayment: editingCase.downPayment,
      downPaymentDate: editingCase.downPaymentDate || today,
      downPaymentPaid: editingCase.downPaymentPaid,
      installmentCount: editingCase.installmentCount,
      firstInstallmentDate:
        firstParc?.dueDate || addDaysIso(editingCase.downPaymentDate || today, 30),
      scheduleInterval: 'mensal',
      status: editingCase.status,
      notes: editingCase.notes,
    };
  }

  const court = defaultCourt || 'TJSP';
  const pc = prefillClient;
  return {
    clientId: pc?.id || '',
    clientName: pc?.name || '',
    clientCpf: pc?.cpf || '',
    clientMaritalStatus: (pc?.maritalStatus || '') as any,
    clientCep: pc?.cep || '',
    clientAddress: pc?.address || '',
    clientPhone: pc?.phone || '',
    clientPhones: (pc?.phones && pc.phones.length > 0) ? pc.phones : (pc?.phone ? [{ label: 'Principal', number: pc.phone, isWhatsapp: true }] : [{ label: 'Celular', number: '', isWhatsapp: true }]),
    causeType: 'Cível',
    actionType: getDefaultActionForCause('Cível'),
    processNumber: '',
    courtCode: court,
    processUrl: generateProcessUrl(court, ''),
    customUrlLocked: false,
    hasCourtTransfer: false,
    originCourtCode: '',
    originProcessNumber: '',
    originProcessUrl: '',
    originCustomUrlLocked: false,
    transferReason: '',
    caseValue: 0,
    feeTotal: 0,
    downPayment: 0,
    downPaymentDate: today,
    downPaymentPaid: true,
    installmentCount: 6,
    firstInstallmentDate: addDaysIso(today, 30),
    scheduleInterval: 'mensal',
    status: 'Em andamento',
    notes: '',
  };
}

function itemKey(item: Pick<CustomInstallmentDraft, 'kind' | 'number'>): string {
  return `${item.kind}-${item.number}`;
}

export function CaseFormView({
  defaultCourt,
  colleagues,
  clients = [],
  prefillClient = null,
  editingCase,
  editingInstallments,
  saving,
  onCancel,
  onOpenColleaguesModal,
  onSubmit,
}: CaseFormViewProps) {
  const [draft, setDraft] = useState<CaseFormDraft>(() =>
    makeInitialDraft(defaultCourt, editingCase, editingInstallments, prefillClient),
  );
  const [regenerateSchedule, setRegenerateSchedule] = useState(!editingCase);
  const [error, setError] = useState<string | null>(null);

  // Ajustes individuais por parcela (datas personalizadas e rateio)
  const [customDates, setCustomDates] = useState<Record<string, string>>({});
  const [customSplits, setCustomSplits] = useState<
    Record<string, { isSplit: boolean; splits: InstallmentSplit[] }>
  >({});
  const [expandedSplitKey, setExpandedSplitKey] = useState<string | null>(null);

  // Rateio padrão para aplicar a todas as parcelas em 1 clique
  const [defaultSplitEnabled, setDefaultSplitEnabled] = useState(false);
  const [defaultSplits, setDefaultSplits] = useState<InstallmentSplit[]>([]);
  const [firstDateLocked, setFirstDateLocked] = useState<boolean>(() => Boolean(editingCase));
  const [syncChecklist, setSyncChecklist] = useState<boolean>(() =>
    Boolean(
      editingCase &&
        (!editingCase.actionType?.trim() || isLegacyGenericChecklist(editingCase.docChecklist)),
    ),
  );
  const [syncChecklistTouched, setSyncChecklistTouched] = useState(false);
  const [customTransferReason, setCustomTransferReason] = useState<boolean>(() => {
    const r = editingCase?.transferReason?.trim() || '';
    return Boolean(r && !TRANSFER_REASONS.slice(0, -1).includes(r as (typeof TRANSFER_REASONS)[number]));
  });

  useEffect(() => {
    setDraft(makeInitialDraft(defaultCourt, editingCase, editingInstallments, prefillClient));
    setRegenerateSchedule(!editingCase);
    setError(null);
    setCustomDates({});
    setCustomSplits({});
    setExpandedSplitKey(null);
    setDefaultSplitEnabled(false);
    setDefaultSplits([]);
    setFirstDateLocked(Boolean(editingCase));
    setSyncChecklist(
      Boolean(
        editingCase &&
          (!editingCase.actionType?.trim() || isLegacyGenericChecklist(editingCase.docChecklist)),
      ),
    );
    setSyncChecklistTouched(false);
    const r = editingCase?.transferReason?.trim() || '';
    setCustomTransferReason(
      Boolean(r && !TRANSFER_REASONS.slice(0, -1).includes(r as (typeof TRANSFER_REASONS)[number])),
    );
  }, [defaultCourt, editingCase, editingInstallments]);

  const baseSchedule = useMemo(
    () =>
      buildInstallmentSchedule({
        feeTotal: draft.feeTotal,
        downPayment: draft.downPayment,
        downPaymentDate: draft.downPaymentDate,
        downPaymentPaid: draft.downPaymentPaid,
        installmentCount: draft.installmentCount,
        firstInstallmentDate: draft.firstInstallmentDate,
        scheduleInterval: draft.scheduleInterval,
      }),
    [
      draft.feeTotal,
      draft.downPayment,
      draft.downPaymentDate,
      draft.downPaymentPaid,
      draft.installmentCount,
      draft.firstInstallmentDate,
      draft.scheduleInterval,
    ],
  );

  const mergedSchedule = useMemo<CustomInstallmentDraft[]>(() => {
    return baseSchedule.map((item) => {
      const k = itemKey(item);
      const splitInfo = customSplits[k];
      return {
        ...item,
        dueDate: customDates[k] || item.dueDate,
        isSplit: splitInfo ? splitInfo.isSplit : false,
        splits: splitInfo ? splitInfo.splits : [],
      };
    });
  }, [baseSchedule, customDates, customSplits]);

  const previewTotal = useMemo(
    () => mergedSchedule.reduce((s, item) => s + item.amount, 0),
    [mergedSchedule],
  );

  const previewSplitSummary = useMemo(() => {
    let lawyerTotal = 0;
    let colleaguesTotal = 0;
    let splitCount = 0;
    for (const item of mergedSchedule) {
      const hasSplit = item.isSplit && item.splits.length > 0;
      const bd = getSplitBreakdown(item.amount, hasSplit ? item.splits : []);
      lawyerTotal += bd.lawyerAmount;
      colleaguesTotal += bd.colleaguesAmount;
      if (hasSplit) splitCount += 1;
    }
    return { lawyerTotal, colleaguesTotal, splitCount };
  }, [mergedSchedule]);

  const hasCustomDates = Object.keys(customDates).length > 0;

  const cpfDigits = draft.clientCpf.replace(/\D/g, '');
  const cpfValid = cpfDigits.length === 11 && isValidCpf(draft.clientCpf);
  const externalPreview = safeExternalUrl(draft.processUrl);
  const originExternalPreview = safeExternalUrl(draft.originProcessUrl);

  function updateField<K extends keyof CaseFormDraft>(key: K, value: CaseFormDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function updatePhoneItem(index: number, patch: Partial<ClientPhone>) {
    setDraft((prev) => {
      const next = prev.clientPhones.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item,
      );
      const wa = next.find((p) => p.isWhatsapp)?.number || next[0]?.number || '';
      return { ...prev, clientPhones: next, clientPhone: wa };
    });
  }

  function setWhatsappIndex(index: number) {
    setDraft((prev) => {
      const next = prev.clientPhones.map((item, idx) => ({
        ...item,
        isWhatsapp: idx === index,
      }));
      const wa = next[index]?.number || next[0]?.number || '';
      return { ...prev, clientPhones: next, clientPhone: wa };
    });
  }

  function addPhoneItem() {
    setDraft((prev) => {
      if (prev.clientPhones.length >= SCHEMA_LIMITS.MAX_PHONES) return prev;
      return {
        ...prev,
        clientPhones: [
          ...prev.clientPhones,
          {
            label: prev.clientPhones.length === 1 ? 'Recado' : 'Outro',
            number: '',
            isWhatsapp: prev.clientPhones.every((p) => !p.isWhatsapp),
          },
        ],
      };
    });
  }

  function removePhoneItem(index: number) {
    setDraft((prev) => {
      const remaining = prev.clientPhones.filter((_, idx) => idx !== index);
      let next = remaining.length > 0 ? remaining : [{ label: 'Celular', number: '', isWhatsapp: true }];
      if (!next.some((p) => p.isWhatsapp)) {
        next = next.map((p, idx) => ({ ...p, isWhatsapp: idx === 0 }));
      }
      const wa = next.find((p) => p.isWhatsapp)?.number || next[0]?.number || '';
      return { ...prev, clientPhones: next, clientPhone: wa };
    });
  }

  function handleProcessNumberChange(raw: string) {
    const formatted = formatCnjNumber(raw);
    const inferred = inferCourtFromCnj(formatted);
    setDraft((prev) => {
      const nextCourt = inferred || prev.courtCode;
      const nextUrl = prev.customUrlLocked ? prev.processUrl : generateProcessUrl(nextCourt, formatted);
      return {
        ...prev,
        processNumber: formatted,
        courtCode: nextCourt,
        processUrl: nextUrl,
      };
    });
  }

  function handleCourtChange(nextCourt: string) {
    setDraft((prev) => ({
      ...prev,
      courtCode: nextCourt,
      processUrl: prev.customUrlLocked ? prev.processUrl : generateProcessUrl(nextCourt, prev.processNumber),
    }));
  }

  function handleRegenerateUrl() {
    setDraft((prev) => ({
      ...prev,
      customUrlLocked: false,
      processUrl: generateProcessUrl(prev.courtCode, prev.processNumber),
    }));
  }

  function handleToggleCourtTransfer(enabled: boolean) {
    if (!enabled) {
      setDraft((prev) => ({ ...prev, hasCourtTransfer: false }));
      return;
    }
    setDraft((prev) => {
      const nextOriginCourt =
        prev.originCourtCode.trim() || (prev.courtCode === 'TJPE' ? 'TJSP' : 'TJPE');
      const nextOriginUrl = prev.originCustomUrlLocked
        ? prev.originProcessUrl
        : prev.originProcessUrl.trim() || generateProcessUrl(nextOriginCourt, prev.originProcessNumber);
      const nextReason = prev.transferReason.trim() || TRANSFER_REASONS[0];
      return {
        ...prev,
        hasCourtTransfer: true,
        originCourtCode: nextOriginCourt,
        originProcessUrl: nextOriginUrl,
        transferReason: nextReason,
      };
    });
  }

  function handleOriginProcessNumberChange(raw: string) {
    const formatted = formatCnjNumber(raw);
    const inferred = inferCourtFromCnj(formatted);
    setDraft((prev) => {
      const nextOriginCourt = inferred || prev.originCourtCode || 'TJPE';
      const nextOriginUrl = prev.originCustomUrlLocked
        ? prev.originProcessUrl
        : generateProcessUrl(nextOriginCourt, formatted);
      return {
        ...prev,
        originProcessNumber: formatted,
        originCourtCode: nextOriginCourt,
        originProcessUrl: nextOriginUrl,
      };
    });
  }

  function handleOriginCourtChange(nextOriginCourt: string) {
    setDraft((prev) => ({
      ...prev,
      originCourtCode: nextOriginCourt,
      originProcessUrl: prev.originCustomUrlLocked
        ? prev.originProcessUrl
        : generateProcessUrl(nextOriginCourt, prev.originProcessNumber),
    }));
  }

  function handleRegenerateOriginUrl() {
    setDraft((prev) => {
      const court = prev.originCourtCode || 'TJPE';
      return {
        ...prev,
        originCustomUrlLocked: false,
        originProcessUrl: generateProcessUrl(court, prev.originProcessNumber),
      };
    });
  }

  function applyDefaultSplitToAll() {
    const next: Record<string, { isSplit: boolean; splits: InstallmentSplit[] }> = {};
    for (const item of baseSchedule) {
      next[itemKey(item)] = {
        isSplit: defaultSplitEnabled && defaultSplits.length > 0,
        splits: defaultSplitEnabled ? defaultSplits.map((s) => ({ ...s })) : [],
      };
    }
    setCustomSplits(next);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (draft.clientName.trim().length < SCHEMA_LIMITS.MIN_CLIENT_NAME) {
      setError('Informe ao menos o nome completo do cliente para salvar o cadastro.');
      return;
    }
    const trimmedCpf = draft.clientCpf.trim();
    if (trimmedCpf) {
      if (!SCHEMA_LIMITS.CPF_PATTERN.test(trimmedCpf)) {
        setError('Se informar o CPF, preencha no formato 000.000.000-00 (ou deixe em branco para completar depois).');
        return;
      }
      if (!isValidCpf(trimmedCpf)) {
        setError('O CPF digitado não é válido. Confira os dígitos ou deixe em branco para completar depois.');
        return;
      }
    }
    if (draft.processUrl.trim() && !SCHEMA_LIMITS.URL_PATTERN.test(draft.processUrl.trim())) {
      setError('O link do processo deve começar com https:// ou http://.');
      return;
    }
    if (
      draft.hasCourtTransfer &&
      draft.originProcessUrl.trim() &&
      !SCHEMA_LIMITS.URL_PATTERN.test(draft.originProcessUrl.trim())
    ) {
      setError('O link do tribunal de origem deve começar com https:// ou http://.');
      return;
    }
    if (draft.downPayment > draft.feeTotal && draft.feeTotal > 0) {
      setError('O sinal não pode ser maior que o valor total dos honorários.');
      return;
    }

    // Valida se algum rateio ultrapassa 100%
    if (regenerateSchedule) {
      for (const item of mergedSchedule) {
        if (item.isSplit) {
          const sum = item.splits.reduce((s, r) => s + (r.percentage || 0), 0);
          if (sum > 100) {
            setError(`A soma do rateio em "${item.label}" ultrapassa 100% (${sum}%).`);
            return;
          }
        }
      }
    }

    const nextChecklist =
      editingCase && syncChecklist
        ? mergeActionChecklistPreservingReceived(
            editingCase.docChecklist,
            draft.causeType,
            draft.actionType,
          )
        : undefined;

    await onSubmit(draft, regenerateSchedule, mergedSchedule, nextChecklist);
  }

  return (
    <form onSubmit={(e) => void handleFormSubmit(e)} className="max-w-4xl mx-auto space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar
        </button>

        <button
          type="submit"
          disabled={saving}
          className="btn-primary-3d min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Salvando...' : editingCase ? 'Salvar alterações' : 'Cadastrar processo'}
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="space-y-6">
          {/* 1. Dados do cliente */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              1. Dados do cliente
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Buscar cliente cadastrado (digite iniciais/nome)
                </label>
                <input
                  type="text"
                  list="clientes-cadastrados-list"
                  value={draft.clientName}
                  onChange={(e) => {
                    const name = e.target.value;
                    const match = clients.find(c => (c.name || '').toLowerCase() === name.toLowerCase());
                    if (match) {
                      updateField('clientId', match.id);
                      updateField('clientName', match.name || '');
                      updateField('clientCpf', match.cpf || '');
                      updateField('clientMaritalStatus', (match.maritalStatus || '') as any);
                      updateField('clientCep', match.cep || '');
                      updateField('clientAddress', match.address || '');
                      updateField('clientPhone', match.phone || '');
                      const phones = (match.phones && match.phones.length > 0) ? match.phones : (match.phone ? [{ label: 'Principal', number: match.phone, isWhatsapp: true }] : []);
                      if (phones.length > 0) updateField('clientPhones', phones as any);
                    } else {
                      updateField('clientId', '');
                      updateField('clientName', name);
                    }
                  }}
                  placeholder="Digite o nome para buscar cliente cadastrado..."
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
                <datalist id="clientes-cadastrados-list">
                  {clients.map(c => <option key={c.id} value={c.name} />)}
                </datalist>
                <p className="mt-1 text-[11px] text-slate-500">Selecione um cliente cadastrado para preencher os dados automaticamente. Voc? tamb?m pode digitar um nome novo.</p>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nome completo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.MAX_CLIENT_NAME}
                  value={draft.clientName}
                  onChange={(e) => { updateField('clientId', ''); updateField('clientName', e.target.value); }}
                  placeholder="Ex.: Maria Aparecida da Silva"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">CPF</label>
                  {cpfDigits.length === 11 && (
                    <span className={`text-[11px] font-medium ${cpfValid ? 'text-emerald-700' : 'text-red-700'}`}>
                      {cpfValid ? 'CPF válido' : 'CPF inválido'}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.clientCpf}
                  onChange={(e) => updateField('clientCpf', formatCpf(e.target.value))}
                  placeholder="000.000.000-00"
                  className={`w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border rounded-lg focus:outline-none focus:ring-1 ${
                    cpfDigits.length === 11 && !cpfValid
                      ? 'border-red-400 focus:border-red-600 focus:ring-red-600'
                      : 'border-slate-300 focus:border-blue-600 focus:ring-blue-600'
                  }`}
                />
              </div>

              <div className="sm:col-span-2 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700">
                    Telefones do cliente (marque qual é o WhatsApp)
                  </label>
                  {draft.clientPhones.length < SCHEMA_LIMITS.MAX_PHONES && (
                    <button
                      type="button"
                      onClick={addPhoneItem}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar outro telefone
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {draft.clientPhones.map((phone, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2 ${
                        phone.isWhatsapp
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-slate-50/60 border-slate-200'
                      }`}
                    >
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.MAX_PHONE}
                        value={phone.label}
                        onChange={(e) => updatePhoneItem(idx, { label: e.target.value })}
                        placeholder="Ex.: Celular, Trabalho, Recado"
                        aria-label={`Descrição do telefone ${idx + 1}`}
                        className="sm:w-36 min-h-[40px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                      <input
                        type="tel"
                        value={phone.number}
                        onChange={(e) => updatePhoneItem(idx, { number: formatPhone(e.target.value) })}
                        placeholder="(00) 00000-0000"
                        aria-label={`Número do telefone ${idx + 1}`}
                        className="flex-1 min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setWhatsappIndex(idx)}
                          className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            phone.isWhatsapp
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white border border-slate-300 text-slate-600 hover:border-emerald-500 hover:text-emerald-700'
                          }`}
                        >
                          <WhatsAppIcon className="w-3.5 h-3.5" />
                          {phone.isWhatsapp ? 'WhatsApp ativo' : 'Usar no WhatsApp'}
                        </button>
                        {draft.clientPhones.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePhoneItem(idx)}
                            aria-label={`Remover telefone ${idx + 1}`}
                            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Estado civil</label>
                <select
                  value={(draft as any).clientMaritalStatus || ''}
                  onChange={(e) => updateField('clientMaritalStatus' as any, e.target.value as any)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                >
                  <option value="">Selecione</option>
                  {MARITAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">CEP (v?lido)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={(draft as any).clientCep || ''}
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, '').slice(0,8);
                    const cep = d.length <= 5 ? d : `${d.slice(0,5)}-${d.slice(5)}`;
                    updateField('clientCep' as any, cep as any);
                  }}
                  placeholder="00000-000"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Endere?o completo</label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.MAX_ADDRESS}
                  value={draft.clientAddress}
                  onChange={(e) => updateField('clientAddress', e.target.value)}
                  placeholder="Rua, n?mero, complemento, bairro, cidade - UF"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
                <p className="mt-1 text-[11px] text-slate-500">Se faltar CPF, telefone, endere?o, CEP, CNJ ou honor?rios, voc? pode salvar agora e completar depois.</p>
              </div>
            </div>
          </section>

          {/* 2. Processo e link automático */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              2. Causa, processo e link automático
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Tipo da causa *
                </label>
                <select
                  value={draft.causeType}
                  onChange={(e) => {
                    const nextCause = e.target.value as CauseType;
                    setDraft((prev) => ({
                      ...prev,
                      causeType: nextCause,
                      actionType: getDefaultActionForCause(nextCause),
                    }));
                    if (editingCase && !syncChecklistTouched) {
                      setSyncChecklist(true);
                    }
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {CAUSE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Status do processo
                </label>
                <select
                  value={draft.status}
                  onChange={(e) => updateField('status', e.target.value as CaseStatus)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {CASE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {draft.status === 'Inicial' && (
                  <p className="mt-1 text-[11px] text-blue-700">
                    Fase inicial: o número do processo (CNJ) pode ficar em branco e ser preenchido quando sair.
                  </p>
                )}
                {draft.status === 'Encerrado' && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    Atenção: após salvar como Encerrado, o registro ficará bloqueado para edição.
                  </p>
                )}
              </div>

              {(() => {
                const causeActions = getActionsForCause(draft.causeType);
                const matchesPreset = causeActions.some((a) => a.label === draft.actionType);
                const activeDef = findActionDef(draft.causeType, draft.actionType);
                return (
                  <div className="sm:col-span-2 space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      {draft.courtCode === 'TJPE'
                        ? 'Ação específica (classe TJPE / PJe)'
                        : 'Ação específica (classe processual · ref. TJPE / PJe)'}
                    </label>
                    <select
                      value={matchesPreset ? draft.actionType : '__custom__'}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          updateField('actionType', '');
                        } else {
                          updateField('actionType', val);
                        }
                        if (editingCase && !syncChecklistTouched) {
                          setSyncChecklist(true);
                        }
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    >
                      {causeActions.map((act) => (
                        <option key={act.id} value={act.label}>
                          {act.label}
                        </option>
                      ))}
                      <option value="__custom__">Outra ação (digitar livremente)</option>
                    </select>
                    {!matchesPreset && (
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.MAX_ACTION_TYPE}
                        value={draft.actionType}
                        onChange={(e) => updateField('actionType', e.target.value)}
                        placeholder="Digite o nome específico da ação processual..."
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    )}
                    {activeDef && (
                      <p className="text-[11px] text-slate-500">
                        <strong className="text-slate-700">{activeDef.courtHint}</strong>
                        {' · '}
                        Checklist automático da inicial com{' '}
                        <strong className="text-blue-700">
                          {buildChecklistForAction(draft.causeType, draft.actionType).length} itens
                        </strong>{' '}
                        (incluindo links para gerar procuração, contrato e declarações em Word).
                      </p>
                    )}
                    {editingCase &&
                      (!editingCase.actionType?.trim() ||
                        isLegacyGenericChecklist(editingCase.docChecklist) ||
                        draft.causeType !== editingCase.causeType ||
                        draft.actionType !== editingCase.actionType) && (
                        <label className="flex items-start gap-2 pt-1.5 text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={syncChecklist}
                            onChange={(e) => {
                              setSyncChecklistTouched(true);
                              setSyncChecklist(e.target.checked);
                            }}
                            className="mt-0.5 w-4 h-4 rounded border-amber-400 text-blue-700 focus:ring-blue-600 shrink-0"
                          />
                          <span className="leading-snug">
                            <strong>Atualizar checklist da inicial para esta ação</strong>
                            <span className="block text-[11px] text-amber-900">
                              Substitui o checklist antigo pelo checklist específico acima (itens já marcados como recebidos serão preservados).
                            </span>
                          </span>
                        </label>
                      )}
                  </div>
                );
              })()}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Número do processo (CNJ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.processNumber}
                  onChange={(e) => handleProcessNumberChange(e.target.value)}
                  placeholder="0000000-00.0000.0.00.0000"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {draft.hasCourtTransfer ? 'Tribunal atual (destino)' : 'Tribunal'}
                </label>
                <select
                  value={draft.courtCode}
                  onChange={(e) => handleCourtChange(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {COURT_OPTIONS.map((court) => (
                    <option key={court.code} value={court.code}>
                      {court.code} ({court.system})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    {draft.hasCourtTransfer
                      ? `Link automático do tribunal atual (${draft.courtCode})`
                      : 'Link automático para acessar o processo'}
                  </label>
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={handleRegenerateUrl}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Regerar link
                    </button>
                    {externalPreview && (
                      <a
                        href={externalPreview}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                      >
                        Testar acesso
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                <input
                  type="url"
                  maxLength={SCHEMA_LIMITS.MAX_PROCESS_URL}
                  value={draft.processUrl}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      customUrlLocked: true,
                      processUrl: e.target.value,
                    }))
                  }
                  placeholder="https://..."
                  className="w-full min-h-[44px] px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Ao digitar o número CNJ, o sistema identifica o tribunal e monta a URL de consulta automaticamente.
                </p>
              </div>

              {/* Remessa / processo iniciado em outro tribunal (ex.: TJPE -> TJSP) */}
              <div className="sm:col-span-2 pt-2 border-t border-slate-100 space-y-3">
                <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.hasCourtTransfer}
                    onChange={(e) => handleToggleCourtTransfer(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
                  />
                  <span className="leading-snug">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-blue-700" />
                      Este processo começou em outro tribunal (ex.: TJPE → TJSP)
                    </span>
                    <span className="block text-[11px] text-slate-500 mt-0.5">
                      Mantém o link do tribunal atual ({draft.courtCode}) como principal e salva o tribunal de origem como segundo link rápido.
                    </span>
                  </span>
                </label>

                {draft.hasCourtTransfer && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Tribunal de origem
                      </label>
                      <select
                        value={draft.originCourtCode || 'TJPE'}
                        onChange={(e) => handleOriginCourtChange(e.target.value)}
                        className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      >
                        {COURT_OPTIONS.map((court) => (
                          <option key={court.code} value={court.code}>
                            {court.code} ({court.system})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Motivo da remessa / vínculo
                      </label>
                      <select
                        value={
                          customTransferReason
                            ? 'Outro'
                            : TRANSFER_REASONS.slice(0, -1).includes(
                                draft.transferReason as (typeof TRANSFER_REASONS)[number],
                              )
                              ? draft.transferReason
                              : 'Outro'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === 'Outro') {
                            setCustomTransferReason(true);
                            updateField('transferReason', '');
                          } else {
                            setCustomTransferReason(false);
                            updateField('transferReason', val);
                          }
                        }}
                        className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      >
                        {TRANSFER_REASONS.map((reason) => (
                          <option key={reason} value={reason}>
                            {reason}
                          </option>
                        ))}
                      </select>
                    </div>

                    {(customTransferReason ||
                      !TRANSFER_REASONS.slice(0, -1).includes(
                        draft.transferReason as (typeof TRANSFER_REASONS)[number],
                      )) && (
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          maxLength={SCHEMA_LIMITS.MAX_TRANSFER_REASON}
                          value={draft.transferReason}
                          onChange={(e) => updateField('transferReason', e.target.value)}
                          placeholder="Descreva o motivo (ex.: declínio territorial, carta precatória...)"
                          className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                        />
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Número do processo na origem (CNJ — {draft.originCourtCode || 'TJPE'})
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draft.originProcessNumber}
                        onChange={(e) => handleOriginProcessNumberChange(e.target.value)}
                        placeholder="0000000-00.0000.0.00.0000 (opcional)"
                        className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          Link automático do tribunal de origem ({draft.originCourtCode || 'TJPE'})
                        </label>
                        <div className="flex items-center gap-3 text-xs">
                          <button
                            type="button"
                            onClick={handleRegenerateOriginUrl}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Regerar link
                          </button>
                          {originExternalPreview && (
                            <a
                              href={originExternalPreview}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                            >
                              Testar acesso
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                      <input
                        type="url"
                        maxLength={SCHEMA_LIMITS.MAX_PROCESS_URL}
                        value={draft.originProcessUrl}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            originCustomUrlLocked: true,
                            originProcessUrl: e.target.value,
                          }))
                        }
                        placeholder="https://..."
                        className="w-full min-h-[42px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* 3. Honorários, sinal e parcelas */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              3. Honorários, sinal e parcelamento
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Total de honorários / contrato (R$)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatCurrency(draft.feeTotal)}
                  onChange={(e) => updateField('feeTotal', parseCurrencyInput(e.target.value))}
                  className="w-full sm:max-w-xs min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Valor total combinado com o cliente para o escritório (descontado o sinal, o restante é dividido nas parcelas abaixo).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Valor do sinal / entrada (R$)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatCurrency(draft.downPayment)}
                  onChange={(e) => updateField('downPayment', parseCurrencyInput(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Data do sinal
                </label>
                <input
                  type="date"
                  value={draft.downPaymentDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setDraft((prev) => ({
                      ...prev,
                      downPaymentDate: nextDate,
                      firstInstallmentDate:
                        !firstDateLocked && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)
                          ? addDaysIso(nextDate, 30)
                          : prev.firstInstallmentDate,
                    }));
                    if (!firstDateLocked && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
                      setCustomDates({});
                    }
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={draft.downPaymentPaid}
                    onChange={(e) => updateField('downPaymentPaid', e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Sinal já foi pago pelo cliente
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Quantidade de parcelas (0 a 60)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={draft.installmentCount}
                  onChange={(e) =>
                    updateField(
                      'installmentCount',
                      Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                    )
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Periodicidade dos vencimentos
                </label>
                <select
                  value={draft.scheduleInterval}
                  onChange={(e) => {
                    updateField('scheduleInterval', e.target.value as ScheduleInterval);
                    setCustomDates({});
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {SCHEDULE_INTERVALS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 sm:max-w-xs mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Vencimento da 1ª parcela
                  </label>
                  {/^\d{4}-\d{2}-\d{2}$/.test(draft.downPaymentDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        updateField('firstInstallmentDate', addDaysIso(draft.downPaymentDate, 30));
                        setFirstDateLocked(false);
                        setCustomDates({});
                      }}
                      className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      +30 dias após o sinal
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={draft.firstInstallmentDate}
                  onChange={(e) => {
                    updateField('firstInstallmentDate', e.target.value);
                    setFirstDateLocked(true);
                    setCustomDates({});
                  }}
                  className="w-full sm:max-w-xs min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Por padrão, vence 30 dias após a data do sinal/entrada (e pode ser ajustada aqui ou em cada bloco abaixo).
                </p>
              </div>

              {/* Rateio padrão rápido */}
              {(!editingCase || regenerateSchedule) && (
                <div className="sm:col-span-2 pt-3 border-t border-slate-100 space-y-3">
                  <SplitEditor
                    amount={
                      baseSchedule.find((i) => i.kind === 'parcela')?.amount ??
                      baseSchedule[0]?.amount ??
                      0
                    }
                    isSplit={defaultSplitEnabled}
                    splits={defaultSplits}
                    colleagues={colleagues}
                    onChange={(nextSplit, nextList) => {
                      setDefaultSplitEnabled(nextSplit);
                      setDefaultSplits(nextList);
                    }}
                    onOpenColleaguesModal={onOpenColleaguesModal}
                    checkboxLabel="Definir rateio padrão com advogado(a) colega (pode personalizar cada parcela abaixo)"
                  />

                  {defaultSplitEnabled && defaultSplits.length > 0 && baseSchedule.length > 0 && (
                    <button
                      type="button"
                      onClick={applyDefaultSplitToAll}
                      className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      Aplicar este rateio a todas as {baseSchedule.length} parcelas
                    </button>
                  )}
                </div>
              )}

              <div className="sm:col-span-2 pt-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Observações do processo
                </label>
                <textarea
                  rows={3}
                  maxLength={SCHEMA_LIMITS.MAX_NOTES}
                  value={draft.notes}
                  onChange={(e) => updateField('notes', e.target.value)}
                  placeholder="Vara, juiz, datas de audiência ou anotações sobre o acordo de honorários..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {editingCase && (
              <div className="pt-3 border-t border-slate-100">
                <label className="inline-flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regenerateSchedule}
                    onChange={(e) => setRegenerateSchedule(e.target.checked)}
                    className="w-4 h-4 mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>
                    Recriar cronograma de parcelas e sinal com base nos novos valores acima
                    <span className="block text-xs text-slate-500">
                      Desmarque se quiser manter as baixas já registradas nas parcelas existentes.
                    </span>
                  </span>
                </label>
              </div>
            )}
          </section>

          {/* 4. Blocos individuais de parcelas (uma abaixo da outra) */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-blue-700 shrink-0" />
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    4. Parcelas, vencimentos e rateio
                  </h2>
                </div>
                <p className="text-xs text-slate-500">
                  Datas pré-agendadas a cada 30 dias (ou periodicidade escolhida). Altere a data e defina quem recebe o rateio em cada bloco.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasCustomDates && (
                  <button
                    type="button"
                    onClick={() => setCustomDates({})}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Restaurar datas
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenColleaguesModal}
                  className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  Cadastrar advogado / OAB
                </button>
              </div>
            </div>

            {!regenerateSchedule && editingCase ? (
              <p className="py-4 text-sm text-slate-600">
                As {editingInstallments.length} parcelas atuais serão preservadas sem alterar baixas já feitas. Para ajustar a data ou o rateio de uma parcela específica, abra o processo e clique em <strong>Editar</strong> na parcela desejada.
              </p>
            ) : mergedSchedule.length === 0 ? (
              <p className="py-8 text-sm text-slate-500 text-center">
                Informe o total de honorários, sinal ou número de parcelas na seção 3 para gerar os blocos de pagamento.
              </p>
            ) : (
              <>
                <div className="space-y-3">
                  {mergedSchedule.map((item) => {
                    const k = itemKey(item);
                    const isOpen = expandedSplitKey === k;
                    const hasSplit = item.isSplit && item.splits.length > 0;
                    const breakdown = getSplitBreakdown(item.amount, hasSplit ? item.splits : []);
                    return (
                      <div
                        key={k}
                        className={`rounded-xl border p-4 space-y-3 transition-colors ${
                          hasSplit
                            ? 'border-blue-200 bg-blue-50/20'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-slate-900">
                              {item.label}
                            </span>
                            <span
                              className={`text-xs font-medium ${
                                item.paid ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              · {item.paid ? 'Pago' : 'A vencer'}
                            </span>
                          </div>
                          <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                            {formatCurrency(item.amount)}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Data de vencimento
                            </label>
                            <input
                              type="date"
                              value={item.dueDate}
                              onChange={(e) =>
                                setCustomDates((prev) => ({ ...prev, [k]: e.target.value }))
                              }
                              aria-label={`Vencimento de ${item.label}`}
                              className="min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => setExpandedSplitKey(isOpen ? null : k)}
                            className={`btn-soft-3d min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                              hasSplit ? 'text-blue-800' : 'text-slate-700'
                            }`}
                          >
                            <Users className="w-3.5 h-3.5" />
                            {isOpen
                              ? 'Fechar rateio'
                              : hasSplit
                                ? `Alterar rateio (${breakdown.colleaguesPct}% colegas)`
                                : 'Configurar rateio'}
                            {isOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {/* Resumo visível de quem vai receber esta parcela */}
                        <div className="pt-2.5 border-t border-slate-100 text-xs space-y-1">
                          {hasSplit ? (
                            <>
                              <p className="font-medium text-slate-800 tabular-nums">
                                Sua parte: <strong>{breakdown.lawyerPct}%</strong> (
                                <span className="font-mono">{formatCurrency(breakdown.lawyerAmount)}</span>)
                              </p>
                              <div className="space-y-0.5 text-slate-700">
                                {item.splits.map((s, idx) => (
                                  <p key={`${s.colleagueId}-${idx}`} className="tabular-nums">
                                    Rateio para <strong>{s.name}</strong>
                                    {s.oabNumber ? ` · OAB ${s.oabNumber}` : ''}:{' '}
                                    <span className="font-mono font-medium">
                                      {s.percentage}% ({formatCurrency((item.amount * s.percentage) / 100)})
                                    </span>
                                  </p>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="text-slate-500 tabular-nums">
                              Sem rateio · 100% para seu escritório (
                              <span className="font-mono text-slate-700 font-medium">
                                {formatCurrency(item.amount)}
                              </span>
                              )
                            </p>
                          )}
                        </div>

                        {isOpen && (
                          <div className="pt-2">
                            <SplitEditor
                              amount={item.amount}
                              isSplit={item.isSplit}
                              splits={item.splits}
                              colleagues={colleagues}
                              onChange={(nextSplit, nextList) =>
                                setCustomSplits((prev) => ({
                                  ...prev,
                                  [k]: { isSplit: nextSplit, splits: nextList },
                                }))
                              }
                              onOpenColleaguesModal={onOpenColleaguesModal}
                              checkboxLabel="Ratear esta parcela entre colegas"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Totais consolidados do cronograma */}
                <div className="mt-2 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">Total programado ({mergedSchedule.length} itens)</p>
                    <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                      {formatCurrency(previewTotal)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">Sua parte (escritório)</p>
                    <p className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums">
                      {formatCurrency(previewSplitSummary.lawyerTotal)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                    <p className="text-xs text-slate-500">
                      Repasse colegas ({previewSplitSummary.splitCount} rateada{previewSplitSummary.splitCount === 1 ? '' : 's'})
                    </p>
                    <p className="mt-1 font-mono text-base font-bold text-blue-800 tabular-nums">
                      {formatCurrency(previewSplitSummary.colleaguesTotal)}
                    </p>
                  </div>
                </div>
              </>
            )}
          </section>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={saving}
          className="btn-primary-3d w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Salvando...' : editingCase ? 'Salvar alterações' : 'Cadastrar processo'}
        </button>
      </div>
    </form>
  );
}