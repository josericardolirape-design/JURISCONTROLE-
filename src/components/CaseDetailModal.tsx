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
  safeExternalUrl,
} from '../lib/legalUtils';
import type { Installment, LegalCase } from '../types/legal';

interface CaseDetailModalProps {
  legalCase: LegalCase;
  installments: Installment[];
  alertDaysAhead: number;
  onClose: () => void;
  onEdit: (legalCase: LegalCase) => void;
  onDelete: (legalCase: LegalCase, installments: Installment[]) => Promise<void>;
  onTogglePaid: (inst: Installment, nextPaid: boolean) => void;
  onScanDocument: (caseId: string) => void;
}

export function CaseDetailModal({
  legalCase,
  installments,
  alertDaysAhead,
  onClose,
  onEdit,
  onDelete,
  onTogglePaid,
  onScanDocument,
}: CaseDetailModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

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

          {/* Sinal e parcelas */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-500">
              Sinal e parcelas ({sorted.length})
            </h3>
            {sorted.length === 0 ? (
              <p className="text-sm text-slate-500 border border-slate-200 rounded-xl p-4">
                Nenhuma parcela cadastrada para este processo.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                {sorted.map((inst) => {
                  const level = classifyAlert(inst, alertDaysAhead);
                  const meta = getAlertMeta(level, inst.dueDate);
                  return (
                    <div
                      key={inst.id}
                      className="px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">{inst.label}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono tabular-nums">{formatDateBr(inst.dueDate)}</span>
                          <span className="mx-1.5">·</span>
                          <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(inst.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onTogglePaid(inst, !inst.paid)}
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            inst.paid
                              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              : 'bg-emerald-700 text-white hover:bg-emerald-800'
                          }`}
                        >
                          {inst.paid ? 'Reabrir' : 'Pagar'}
                        </button>
                      </div>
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
