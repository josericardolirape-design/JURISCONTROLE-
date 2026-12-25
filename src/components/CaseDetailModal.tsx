import { useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import {
  classifyAlert,
  formatCurrency,
  formatDateBr,
  getAlertMeta,
  getSplitBreakdown,
  parseCurrencyInput,
  safeExternalUrl,
} from '../lib/legalUtils';
import type { Colleague, Installment, InstallmentSplit, LegalCase } from '../types/legal';
import { SplitEditor } from './SplitEditor';

interface CaseDetailModalProps {
  legalCase: LegalCase;
  installments: Installment[];
  colleagues: Colleague[];
  alertDaysAhead: number;
  onClose: () => void;
  onEdit: (legalCase: LegalCase) => void;
  onDelete: (legalCase: LegalCase, installments: Installment[]) => Promise<void>;
  onTogglePaid: (inst: Installment, nextPaid: boolean) => void;
  onUpdateInstallment: (
    installmentId: string,
    updates: {
      dueDate: string;
      amount: number;
      label: string;
      isSplit: boolean;
      splits: InstallmentSplit[];
    },
  ) => Promise<void>;
  onScanDocument: (caseId: string) => void;
  onOpenColleaguesModal: () => void;
}

export function CaseDetailModal({
  legalCase,
  installments,
  colleagues,
  alertDaysAhead,
  onClose,
  onEdit,
  onDelete,
  onTogglePaid,
  onUpdateInstallment,
  onScanDocument,
  onOpenColleaguesModal,
}: CaseDetailModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Estado para edição rápida de data, valor e rateio de uma parcela específica
  const [editingInstId, setEditingInstId] = useState<string | null>(null);
  const [editDueDate, setEditDueDate] = useState('');
  const [editAmount, setEditAmount] = useState(0);
  const [editLabel, setEditLabel] = useState('');
  const [editIsSplit, setEditIsSplit] = useState(false);
  const [editSplits, setEditSplits] = useState<InstallmentSplit[]>([]);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingInst, setSavingInst] = useState(false);

  const sorted = [...installments].sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number,
  );
  const received = sorted.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
  const pending = sorted.filter((i) => !i.paid).reduce((s, i) => s + i.amount, 0);
  const processLink = safeExternalUrl(legalCase.processUrl);
  const isLocked = legalCase.status === 'Encerrado';

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // ignore clipboard errors inside restricted contexts
    }
  }

  function startEditInstallment(inst: Installment) {
    setEditingInstId(inst.id);
    setEditDueDate(inst.dueDate);
    setEditAmount(inst.amount);
    setEditLabel(inst.label);
    setEditIsSplit(Boolean(inst.isSplit && inst.splits && inst.splits.length > 0));
    setEditSplits(inst.splits ? inst.splits.map((s) => ({ ...s })) : []);
    setEditError(null);
  }

  async function handleSaveInstallment(instId: string) {
    setEditError(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDueDate)) {
      setEditError('Informe uma data de vencimento válida.');
      return;
    }
    if (editIsSplit) {
      const pctSum = editSplits.reduce((s, r) => s + (r.percentage || 0), 0);
      if (pctSum > 100) {
        setEditError(`A soma do rateio ultrapassa 100% (${pctSum}%).`);
        return;
      }
    }
    setSavingInst(true);
    try {
      await onUpdateInstallment(instId, {
        dueDate: editDueDate,
        amount: editAmount,
        label: editLabel,
        isSplit: editIsSplit,
        splits: editIsSplit ? editSplits : [],
      });
      setEditingInstId(null);
    } catch {
      setEditError('Não foi possível salvar as alterações da parcela.');
    } finally {
      setSavingInst(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      await onDelete(legalCase, sorted);
      onClose();
    } finally {
      setDeleting(false);
    }
  }

  function handlePrintDossier() {
    document.body.classList.add('printing-dossier');
    const cleanup = () => {
      document.body.classList.remove('printing-dossier');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  }

  return (
    <div
      className="dossier-modal-overlay fixed inset-0 z-50 flex justify-end bg-slate-900/35"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes de ${legalCase.clientName}`}
    >
      <div
        className="dossier-modal-panel w-full max-w-xl bg-white h-full overflow-y-auto flex flex-col border-l border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header fixo */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="print-only text-[11px] font-semibold text-slate-500 mb-1">
              JurisControle — Ficha do Processo ({new Date().toLocaleDateString('pt-BR')})
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 truncate">
              {legalCase.clientName}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {legalCase.causeType} · {legalCase.courtCode} · {legalCase.status}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="no-print w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-6 flex-1">
          {/* Ação principal + ações rápidas discretas */}
          <div className="space-y-2.5 no-print">
            {processLink && (
              <a
                href={processLink}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary-3d w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold"
              >
                Acessar processo automaticamente ({legalCase.courtCode})
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onScanDocument(legalCase.id)}
                className="btn-soft-3d min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium cursor-pointer"
              >
                <Camera className="w-4 h-4 text-blue-700" />
                Digitalizar doc
              </button>
              <button
                type="button"
                onClick={handlePrintDossier}
                className="btn-soft-3d min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium cursor-pointer"
              >
                <Printer className="w-4 h-4 text-slate-600" />
                Imprimir PDF
              </button>
            </div>
          </div>

          {/* Dados cadastrais */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-500">Dados do cliente</h3>
            <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-sm">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <dt className="text-slate-500">CPF</dt>
                <dd className="flex items-center gap-2 font-mono text-slate-900 tabular-nums">
                  {legalCase.clientCpf}
                  <button
                    type="button"
                    onClick={() => void copyText('cpf', legalCase.clientCpf)}
                    aria-label="Copiar CPF"
                    className="text-slate-400 hover:text-slate-800 cursor-pointer"
                  >
                    {copiedField === 'cpf' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </dd>
              </div>
              {legalCase.clientPhone && (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Telefone</dt>
                  <dd className="font-mono text-slate-900 tabular-nums">{legalCase.clientPhone}</dd>
                </div>
              )}
              <div className="px-4 py-3 space-y-1">
                <dt className="text-slate-500">Endereço</dt>
                <dd className="text-slate-900 leading-relaxed">{legalCase.clientAddress}</dd>
              </div>
              {legalCase.processNumber && (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Processo (CNJ)</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs text-slate-900 tabular-nums">
                    {legalCase.processNumber}
                    <button
                      type="button"
                      onClick={() => void copyText('cnj', legalCase.processNumber)}
                      aria-label="Copiar número do processo"
                      className="text-slate-400 hover:text-slate-800 cursor-pointer"
                    >
                      {copiedField === 'cnj' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Resumo financeiro */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-500">Resumo financeiro</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Valor da causa</p>
                <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(legalCase.caseValue)}
                </p>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Honorários</p>
                <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(legalCase.feeTotal)}
                </p>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Recebido</p>
                <p className="mt-1 font-mono text-base font-semibold text-emerald-700 tabular-nums">
                  {formatCurrency(received)}
                </p>
              </div>
              <div className="border border-slate-200 rounded-xl p-3.5">
                <p className="text-xs text-slate-500">Em aberto</p>
                <p className="mt-1 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatCurrency(pending)}
                </p>
              </div>
            </div>
          </section>

          {/* Sinal e parcelas com edição individual de data e rateio */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-500">
                Sinal e parcelas ({sorted.length})
              </h3>
              <button
                type="button"
                onClick={onOpenColleaguesModal}
                className="no-print text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Colegas (rateio)
              </button>
            </div>
            {sorted.length === 0 ? (
              <p className="text-sm text-slate-500 border border-slate-200 rounded-xl p-4">
                Nenhuma parcela cadastrada para este processo.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {sorted.map((inst) => {
                  const level = classifyAlert(inst, alertDaysAhead);
                  const meta = getAlertMeta(level, inst.dueDate);
                  const hasSplit = Boolean(inst.isSplit && inst.splits && inst.splits.length > 0);
                  const breakdown = getSplitBreakdown(inst.amount, hasSplit ? inst.splits : []);
                  const isEditingThis = editingInstId === inst.id;

                  return (
                    <div key={inst.id} className="px-4 py-3.5 space-y-2.5">
                      {isEditingThis ? (
                        <div className="space-y-3 bg-slate-50/70 border border-slate-200 rounded-xl p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-900">
                              Editar {editLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingInstId(null)}
                              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>

                          {editError && (
                            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                              {editError}
                            </p>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Nova data de vencimento
                              </label>
                              <input
                                type="date"
                                value={editDueDate}
                                onChange={(e) => setEditDueDate(e.target.value)}
                                className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Valor (R$)
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={formatCurrency(editAmount)}
                                onChange={(e) => setEditAmount(parseCurrencyInput(e.target.value))}
                                className="w-full min-h-[38px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                              />
                            </div>
                          </div>

                          <SplitEditor
                            amount={editAmount}
                            isSplit={editIsSplit}
                            splits={editSplits}
                            colleagues={colleagues}
                            onChange={(nextSplit, nextList) => {
                              setEditIsSplit(nextSplit);
                              setEditSplits(nextList);
                            }}
                            onOpenColleaguesModal={onOpenColleaguesModal}
                            checkboxLabel="Ratear esta parcela entre colegas"
                          />

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingInstId(null)}
                              className="btn-soft-3d min-h-[36px] px-3 py-1.5 text-xs font-medium cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={savingInst}
                              onClick={() => void handleSaveInstallment(inst.id)}
                              className="btn-primary-3d min-h-[36px] px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                            >
                              {savingInst ? 'Salvando...' : 'Salvar parcela'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900">{inst.label}</p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                <span className="font-mono tabular-nums">{formatDateBr(inst.dueDate)}</span>
                                <span className="mx-1.5">·</span>
                                <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                                {formatCurrency(inst.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => startEditInstallment(inst)}
                                aria-label={`Editar data ou rateio de ${inst.label}`}
                                className="no-print min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => onTogglePaid(inst, !inst.paid)}
                                className={`no-print min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                  inst.paid
                                    ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                                }`}
                              >
                                {inst.paid ? 'Reabrir' : 'Pagar'}
                              </button>
                            </div>
                          </div>

                          {hasSplit && (
                            <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2 space-y-0.5">
                              <p className="font-medium text-slate-800">
                                Rateio · Sua parte: {breakdown.lawyerPct}% ({formatCurrency(breakdown.lawyerAmount)})
                              </p>
                              <p className="font-mono tabular-nums">
                                {(inst.splits ?? [])
                                  .map(
                                    (s) =>
                                      `${s.name}${s.oabNumber ? ` (${s.oabNumber})` : ''}: ${s.percentage}% (${formatCurrency(
                                        (inst.amount * s.percentage) / 100,
                                      )})`,
                                  )
                                  .join(' · ')}
                              </p>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {legalCase.notes && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500">Observações</h3>
              <p className="text-sm text-slate-700 leading-relaxed border border-slate-200 rounded-xl p-4 whitespace-pre-wrap">
                {legalCase.notes}
              </p>
            </section>
          )}
        </div>

        {/* Rodapé de ações */}
        <div className="no-print sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3 safe-bottom">
          {confirmDelete ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-red-700">
                Excluir processo e {sorted.length} parcelas?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {deleting ? 'Excluindo...' : 'Confirmar exclusão'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Excluir
              </button>

              {isLocked ? (
                <span className="text-xs text-slate-500">
                  Processo encerrado (edição bloqueada)
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onEdit(legalCase)}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  Editar dados
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
