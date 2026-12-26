import { useMemo, useState } from 'react';
import { Check, Edit3, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { formatCurrency } from '../lib/legalUtils';
import {
  SCHEMA_LIMITS,
  type Colleague,
  type Installment,
  type LegalCase,
} from '../types/legal';

export interface ColleaguesManagerProps {
  colleagues: Colleague[];
  cases?: LegalCase[];
  installments?: Installment[];
  onCreate: (data: { name: string; oabNumber: string }) => Promise<Colleague>;
  onUpdate: (id: string, data: { name: string; oabNumber: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onApplySplit?: (params: {
    colleague: Colleague;
    targetInstallments: Installment[];
    percentage: number;
    clientName: string;
  }) => Promise<{ updatedCount: number; skippedOverLimitCount: number }>;
}

export function ColleaguesManager({
  colleagues,
  cases = [],
  installments = [],
  onCreate,
  onUpdate,
  onDelete,
  onApplySplit,
}: ColleaguesManagerProps) {
  const [name, setName] = useState('');
  const [oabNumber, setOabNumber] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Vinculação direta de rateio por nome do beneficiário/cliente
  const [linkColleagueId, setLinkColleagueId] = useState('');
  const [beneficiarySearch, setBeneficiarySearch] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [splitPct, setSplitPct] = useState('30');
  const [scopeMode, setScopeMode] = useState<'abertas' | 'todas'>('abertas');
  const [linking, setLinking] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const canLinkSplit = Boolean(onApplySplit) && cases.length > 0 && colleagues.length > 0;

  const activeColleagueId = useMemo(() => {
    if (linkColleagueId && colleagues.some((c) => c.id === linkColleagueId)) return linkColleagueId;
    return colleagues[0]?.id || '';
  }, [linkColleagueId, colleagues]);

  const matchingCases = useMemo(() => {
    const q = beneficiarySearch.trim().toLowerCase();
    const list = cases
      .filter((c) => {
        if (!q) return true;
        return (
          c.clientName.toLowerCase().includes(q) ||
          (c.processNumber || '').toLowerCase().includes(q) ||
          (c.causeType || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.clientName.localeCompare(b.clientName, 'pt-BR'));
    return list.slice(0, 12);
  }, [cases, beneficiarySearch]);

  const selectedCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) || null,
    [cases, selectedCaseId],
  );

  const targetInstallments = useMemo(() => {
    if (!selectedCase) return [];
    return installments.filter(
      (i) => i.caseId === selectedCase.id && (scopeMode === 'todas' || !i.paid),
    );
  }, [installments, selectedCase, scopeMode]);

  const numericPct = Math.max(0, Math.min(100, Number(splitPct.replace(',', '.')) || 0));
  const targetTotalAmount = useMemo(
    () => targetInstallments.reduce((s, i) => s + i.amount, 0),
    [targetInstallments],
  );
  const previewColleagueValue = Number(((targetTotalAmount * numericPct) / 100).toFixed(2));
  const previewOfficeValue = Math.max(0, Number((targetTotalAmount - previewColleagueValue).toFixed(2)));

  function resetForm() {
    setName('');
    setOabNumber('');
    setEditingId(null);
    setError(null);
  }

  function startEdit(col: Colleague) {
    setEditingId(col.id);
    setName(col.name);
    setOabNumber(col.oabNumber);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanName = name.trim();
    const cleanOab = oabNumber.trim();
    if (cleanName.length < 2) {
      setError('Informe o nome completo do colega.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await onUpdate(editingId, { name: cleanName, oabNumber: cleanOab });
      } else {
        const created = await onCreate({ name: cleanName, oabNumber: cleanOab });
        setLinkColleagueId(created.id);
      }
      resetForm();
    } catch {
      setError('Não foi possível salvar o colega. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  async function handleApplySplitSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!onApplySplit) return;
    setLinkError(null);
    setLinkFeedback(null);

    const colleague = colleagues.find((c) => c.id === activeColleagueId);
    if (!colleague) {
      setLinkError('Selecione um colega para o rateio.');
      return;
    }
    if (!selectedCase) {
      setLinkError('Busque e selecione o processo pelo nome do beneficiário.');
      return;
    }
    if (targetInstallments.length === 0) {
      setLinkError(
        scopeMode === 'abertas'
          ? 'Este processo não possui parcelas em aberto. Escolha "Todas as parcelas" ou cadastre honorários no processo.'
          : 'Este processo ainda não possui parcelas lançadas no Financeiro.',
      );
      return;
    }
    if (numericPct <= 0 || numericPct > 100) {
      setLinkError('Informe uma porcentagem entre 1% e 100%.');
      return;
    }

    setLinking(true);
    try {
      const result = await onApplySplit({
        colleague,
        targetInstallments,
        percentage: numericPct,
        clientName: selectedCase.clientName,
      });
      if (result.updatedCount === 0 && result.skippedOverLimitCount > 0) {
        setLinkError('A soma do rateio ultrapassaria 100% nas parcelas selecionadas.');
      } else {
        const skippedMsg =
          result.skippedOverLimitCount > 0
            ? ` (${result.skippedOverLimitCount} ignorada(s) por exceder 100%)`
            : '';
        setLinkFeedback(
          `Rateio de ${numericPct}% vinculado para ${colleague.name} em ${selectedCase.clientName} (${result.updatedCount} ${result.updatedCount === 1 ? 'parcela' : 'parcelas'})${skippedMsg}. Os valores já estão salvos no Financeiro.`,
        );
      }
    } catch {
      setLinkError('Não foi possível salvar o rateio neste processo.');
    } finally {
      setLinking(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. Vincular rateio diretamente por processo / nome do beneficiário */}
      {onApplySplit && (
        <section className="bg-blue-50/40 border border-blue-200 rounded-xl p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Vincular rateio a um processo
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Busque pelo nome do beneficiário (cliente), defina a porcentagem e o valor fica salvo no Financeiro.
            </p>
          </div>

          {!canLinkSplit ? (
            <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2.5">
              {colleagues.length === 0
                ? 'Cadastre pelo menos um colega logo abaixo para vincular o rateio.'
                : 'Cadastre um processo com honorários primeiro para vincular o rateio.'}
            </p>
          ) : (
            <form onSubmit={(e) => void handleApplySplitSubmit(e)} className="space-y-3">
              {linkError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {linkError}
                </p>
              )}
              {linkFeedback && (
                <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
                  <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{linkFeedback}</span>
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Colega que vai receber
                  </label>
                  <select
                    value={activeColleagueId}
                    onChange={(e) => setLinkColleagueId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {colleagues.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.name}
                        {col.oabNumber ? ` · OAB ${col.oabNumber}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Porcentagem (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    step="0.5"
                    inputMode="decimal"
                    value={splitPct}
                    onChange={(e) => setSplitPct(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  Buscar processo pelo nome do beneficiário (cliente)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={beneficiarySearch}
                    onChange={(e) => setBeneficiarySearch(e.target.value)}
                    placeholder="Digite o nome do cliente..."
                    className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {matchingCases.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">
                      Nenhum beneficiário encontrado com esse nome.
                    </p>
                  ) : (
                    matchingCases.map((c) => {
                      const active = selectedCaseId === c.id;
                      const caseInsts = installments.filter((i) => i.caseId === c.id);
                      const caseOpen = caseInsts.filter((i) => !i.paid).length;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCaseId(c.id);
                            setLinkError(null);
                            setLinkFeedback(null);
                          }}
                          className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            active ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{c.clientName}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {c.causeType}
                              {c.processNumber ? ` · ${c.processNumber}` : ''}
                              {' · '}
                              {caseOpen} em aberto / {caseInsts.length} parc.
                            </p>
                          </div>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                            {formatCurrency(c.feeTotal)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {selectedCase && (
                <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      Processo selecionado: {selectedCase.clientName}
                    </span>
                    <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setScopeMode('abertas')}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                          scopeMode === 'abertas'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Só em aberto
                      </button>
                      <button
                        type="button"
                        onClick={() => setScopeMode('todas')}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                          scopeMode === 'todas'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Todas parcelas
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-xs tabular-nums">
                    <div>
                      <p className="text-slate-500">Base ({targetInstallments.length} parc.)</p>
                      <p className="font-mono font-semibold text-slate-900">
                        {formatCurrency(targetTotalAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Colega ({numericPct}%)</p>
                      <p className="font-mono font-bold text-blue-700">
                        {formatCurrency(previewColleagueValue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Escritório</p>
                      <p className="font-mono font-semibold text-emerald-700">
                        {formatCurrency(previewOfficeValue)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={linking || !selectedCase}
                  className="btn-primary-3d min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  {linking ? 'Salvando rateio...' : 'Salvar rateio no Financeiro'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* 2. Cadastro de colegas (Nome + OAB) */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            {editingId ? 'Editar colega' : 'Cadastrar colega advogado'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancelar edição
            </button>
          )}
        </div>

        {error && (
          <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7">
            <label className="block text-xs font-medium text-slate-700 mb-1">Nome do colega *</label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.MAX_CLIENT_NAME}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Dr. Carlos Henrique Lima"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1">OAB</label>
            <input
              type="text"
              maxLength={SCHEMA_LIMITS.MAX_OAB}
              value={oabNumber}
              onChange={(e) => setOabNumber(e.target.value)}
              placeholder="Ex.: OAB/PE 45.678"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-soft-3d min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Salvando...' : editingId ? 'Salvar alteração' : 'Adicionar colega'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Colegas cadastrados ({colleagues.length})
          </span>
        </div>

        {colleagues.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <Users className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800">Nenhum colega cadastrado</p>
            <p className="text-xs text-slate-500">
              Cadastre nome e OAB acima para vinculá-los aos processos e ver os valores no Financeiro.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {colleagues.map((col) => (
              <div
                key={col.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{col.name}</p>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    {col.oabNumber || 'OAB não informada'}
                  </p>
                </div>

                {confirmDeleteId === col.id ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="btn-soft-3d min-h-[34px] px-2.5 py-1 text-xs font-medium cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void onDelete(col.id).finally(() => setConfirmDeleteId(null));
                      }}
                      className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                    >
                      Confirmar
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setLinkColleagueId(col.id);
                        setLinkFeedback(null);
                      }}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                    >
                      Ratear
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(col)}
                      aria-label={`Editar ${col.name}`}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(col.id)}
                      aria-label={`Excluir ${col.name}`}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface ColleaguesModalProps extends ColleaguesManagerProps {
  onClose: () => void;
}

export function ColleaguesModal({ onClose, ...props }: ColleaguesModalProps) {
  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Colegas e rateio"
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Colegas e rateio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cadastre o advogado (OAB) e vincule o rateio direto ao processo pelo nome do cliente
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de colegas"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <ColleaguesManager {...props} />
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-soft-3d min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
