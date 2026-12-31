import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  Mic,
  Paperclip,
  Printer,
  Receipt,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  getChecklistProgress,
  isLegacyGenericChecklist,
  mergeActionChecklistPreservingReceived,
} from '../lib/docChecklist';
import { getActionsForCause, getDefaultActionForCause } from '../lib/tjpeActions';
import {
  buildWhatsAppUrl,
  classifyAlert,
  formatCurrency,
  formatDateBr,
  formatDuration,
  generateProcessUrl,
  getAlertMeta,
  getCaseMissingFields,
  getCasePhones,
  getSplitBreakdown,
  getWhatsappPhone,
  parseCurrencyInput,
  safeExternalUrl,
} from '../lib/legalUtils';
import { formatReceiptNumber } from '../lib/receiptGenerator';
import {
  SCHEMA_LIMITS,
  type CaseAudio,
  type CaseDetailMode,
  type CaseDocument,
  type CaseNote,
  type ClientDocChecklistItem,
  type Colleague,
  type Installment,
  type InstallmentSplit,
  type LegalCase,
  type LegalText,
  type UserPreference,
} from '../types/legal';
import {
  CaseAudioPanel,
  type AudioRecordingState,
  type CaseAudioPanelHandle,
} from './CaseAudioPanel';
import { CaseDocumentsPanel } from './CaseDocumentsPanel';
import { CaseNotesPanel } from './CaseNotesPanel';
import { ClientDocChecklistPanel } from './ClientDocChecklistPanel';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { SplitEditor } from './SplitEditor';
import { WhatsAppIcon } from './WhatsAppIcon';

interface CaseDetailModalProps {
  mode: CaseDetailMode;
  legalCase: LegalCase;
  preferences: UserPreference | null;
  installments: Installment[];
  colleagues: Colleague[];
  caseNotes: CaseNote[];
  caseAudios: CaseAudio[];
  caseDocuments: CaseDocument[];
  legalTexts?: LegalText[];
  uploadingDriveDocIds: string[];
  alertDaysAhead: number;
  onClose: () => void;
  onSwitchMode: (mode: CaseDetailMode) => void;
  onEdit: (legalCase: LegalCase) => void;
  onDelete: (
    legalCase: LegalCase,
    installments: Installment[],
    notes: CaseNote[],
    audios: CaseAudio[],
    documents: CaseDocument[],
  ) => Promise<void>;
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
  onSaveGeneralNotes: (caseId: string, notes: string) => Promise<void>;
  onAddNote: (caseId: string, data: { entryDate: string; text: string }) => Promise<void>;
  onUpdateNote: (noteId: string, data: { entryDate: string; text: string }) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onCreateAudio: (
    caseId: string,
    meta: {
      id: string;
      title: string;
      recordedDate: string;
      durationSec: number;
      mimeType: string;
      sizeBytes: number;
    },
  ) => Promise<CaseAudio>;
  onUpdateAudioTitle: (audioId: string, title: string) => Promise<void>;
  onUpdateAudioDrive: (
    audioId: string,
    driveFileId: string,
    driveWebViewLink: string,
  ) => Promise<void>;
  onDeleteAudio: (audioId: string) => Promise<void>;
  onAudioActiveChange?: (active: boolean) => void;
  autoFocusSection?: 'audios' | 'docs' | null;
  onScanDocument: (caseId: string) => void;
  onUploadDocToDrive: (doc: CaseDocument) => Promise<void>;
  onUnassignDocument: (doc: CaseDocument) => Promise<void>;
  onDeleteDocument: (doc: CaseDocument) => Promise<void>;
  onSaveDocChecklist: (caseId: string, next: ClientDocChecklistItem[]) => Promise<void>;
  onApplyActionType?: (
    caseId: string,
    actionType: string,
    nextChecklist: ClientDocChecklistItem[],
  ) => Promise<void>;
  onSaveLinkedTemplates?: (caseId: string, templateIds: string[]) => Promise<void>;
  onOpenLibrary: () => void;
  onOpenAcervo?: () => void;
  onNotify?: (msg: string) => void;
  onOpenColleaguesModal: () => void;
  onOpenReceipt?: (inst: Installment) => void;
}

export function CaseDetailModal({
  mode,
  legalCase,
  preferences,
  installments,
  colleagues,
  caseNotes,
  caseAudios,
  caseDocuments,
  legalTexts = [],
  uploadingDriveDocIds,
  alertDaysAhead,
  onClose,
  onSwitchMode,
  onEdit,
  onDelete,
  onTogglePaid,
  onUpdateInstallment,
  onSaveGeneralNotes,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onCreateAudio,
  onUpdateAudioTitle,
  onUpdateAudioDrive,
  onDeleteAudio,
  onAudioActiveChange,
  autoFocusSection = null,
  onScanDocument,
  onUploadDocToDrive,
  onUnassignDocument,
  onDeleteDocument,
  onSaveDocChecklist,
  onApplyActionType,
  onSaveLinkedTemplates,
  onOpenLibrary,
  onOpenAcervo,
  onNotify,
  onOpenColleaguesModal,
  onOpenReceipt,
}: CaseDetailModalProps) {
  const audiosSectionRef = useRef<HTMLDivElement | null>(null);
  const docsSectionRef = useRef<HTMLDivElement | null>(null);
  const audioPanelRef = useRef<CaseAudioPanelHandle | null>(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const [quickPreviewDoc, setQuickPreviewDoc] = useState<CaseDocument | null>(null);
  const [quickAction, setQuickAction] = useState<string>(
    () => legalCase.actionType?.trim() || getDefaultActionForCause(legalCase.causeType),
  );
  const [quickActionCustom, setQuickActionCustom] = useState('');
  const [applyingAction, setApplyingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recState, setRecState] = useState<AudioRecordingState>({
    recording: false,
    elapsedSec: 0,
    saving: false,
    autoTranscribe: true,
  });

  useEffect(() => {
    setQuickAction(legalCase.actionType?.trim() || getDefaultActionForCause(legalCase.causeType));
    setQuickActionCustom('');
    setActionError(null);
  }, [legalCase.id, legalCase.actionType, legalCase.causeType]);

  useEffect(() => {
    if (autoFocusSection && mode === 'processo') {
      const id = window.setTimeout(() => {
        if (autoFocusSection === 'audios') {
          audiosSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (autoFocusSection === 'docs') {
          docsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 120);
      return () => window.clearTimeout(id);
    }
  }, [autoFocusSection, mode]);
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
  const sortedNotes = [...caseNotes].sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  const sortedAudios = [...caseAudios].sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
  const received = sorted.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
  const pending = sorted.filter((i) => !i.paid).reduce((s, i) => s + i.amount, 0);
  const missingFields = getCaseMissingFields(legalCase);
  const checklistProgress = getChecklistProgress(
    legalCase.docChecklist,
    legalCase.causeType,
    legalCase.actionType,
  );
  const phones = getCasePhones(legalCase);
  const whatsappPhone = getWhatsappPhone(legalCase);
  const whatsappUrl = buildWhatsAppUrl(
    whatsappPhone,
    `Olá ${legalCase.clientName}, aqui é do escritório jurídico referente ao seu processo${legalCase.processNumber ? ` ${legalCase.processNumber}` : ''}.`,
  );
  const processLink = safeExternalUrl(legalCase.processUrl);
  const originCourt = (legalCase.originCourtCode || '').trim();
  const originLink = originCourt
    ? safeExternalUrl(
        legalCase.originProcessUrl ||
          generateProcessUrl(originCourt, legalCase.originProcessNumber || ''),
      )
    : null;
  const courtRouteLabel = originCourt ? `${originCourt} → ${legalCase.courtCode}` : legalCase.courtCode;
  const isLocked = legalCase.status === 'Encerrado';
  const causeActions = getActionsForCause(legalCase.causeType);
  const hasLegacyChecklist = isLegacyGenericChecklist(legalCase.docChecklist);
  const needsActionUpgrade =
    !isLocked &&
    Boolean(onApplyActionType) &&
    (!legalCase.actionType?.trim() || hasLegacyChecklist);

  async function handleQuickApplyAction() {
    if (!onApplyActionType) return;
    const chosen = (quickAction === '__custom__' ? quickActionCustom : quickAction)
      .trim()
      .slice(0, SCHEMA_LIMITS.MAX_ACTION_TYPE);
    if (!chosen) return;
    setApplyingAction(true);
    setActionError(null);
    try {
      const merged = mergeActionChecklistPreservingReceived(
        legalCase.docChecklist,
        legalCase.causeType,
        chosen,
      );
      await onApplyActionType(legalCase.id, chosen, merged);
      setShowChecklist(true);
    } catch {
      setActionError('Não foi possível salvar a ação específica neste processo. Tente novamente.');
    } finally {
      setApplyingAction(false);
    }
  }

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
      await onDelete(legalCase, sorted, sortedNotes, sortedAudios, caseDocuments);
      onClose();
    } finally {
      setDeleting(false);
    }
  }

  function handlePrintFullPdf() {
    document.body.classList.add('printing-dossier');
    const cleanup = () => {
      document.body.classList.remove('printing-dossier');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  }

  const officeSubtitle = [
    preferences?.officeName,
    preferences?.oabNumber ? `OAB ${preferences.oabNumber}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className="dossier-modal-overlay fixed inset-0 z-50 flex justify-end lg:items-center lg:justify-center lg:p-5 bg-slate-900/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${mode === 'financeiro' ? 'Financeiro' : 'Processo'} de ${legalCase.clientName}`}
    >
      <div
        className="dossier-modal-panel w-full max-w-2xl lg:max-w-6xl xl:max-w-[92vw] 2xl:max-w-7xl bg-white h-full lg:h-[94vh] overflow-y-auto flex flex-col border-l border-slate-200 lg:border lg:rounded-2xl lg:shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header fixo */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="print-only text-[11px] font-semibold text-slate-500 mb-1">
                {officeSubtitle ? `${officeSubtitle} · ` : ''}
                Dossiê Completo do Processo — {new Date().toLocaleDateString('pt-BR')}
              </p>
              <h2 className="font-display text-lg font-bold text-slate-900 truncate">
                {legalCase.clientName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {mode === 'financeiro' ? 'Departamento Financeiro' : 'Departamento de Processos'}
                {' · '}
                {legalCase.causeType}
                {legalCase.actionType ? ` (${legalCase.actionType})` : ''}
                {' · '}
                {courtRouteLabel} · {legalCase.status}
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

          {/* Seletor rápido de departamento (opcional, discreto) */}
          <div className="no-print flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
              <button
                type="button"
                onClick={() => onSwitchMode('processo')}
                className={`min-h-[32px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'processo'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Processo
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode('financeiro')}
                className={`min-h-[32px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'financeiro'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Financeiro
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrintFullPdf}
              className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              PDF completo
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-6 flex-1">
          {/* Alerta em vermelho para cadastro incompleto */}
          {missingFields.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Cadastro incompleto.</strong> Falta preencher:{' '}
                  {missingFields.join(', ')}.
                </p>
              </div>
              {!isLocked && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(legalCase);
                  }}
                  className="no-print font-semibold text-red-800 underline hover:text-red-950 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Completar agora
                </button>
              )}
            </div>
          )}

          {/* ===================== DEPARTAMENTO: PROCESSO ===================== */}
          <div className={mode === 'processo' ? 'space-y-6 lg:grid lg:grid-cols-12 lg:gap-7 lg:items-start lg:space-y-0 print:block print:space-y-6' : 'hidden print:block print:space-y-6'}>
            <div className="lg:col-span-5 space-y-4">
            {/* Ações rápidas compactas (2x2 no PC e no celular, 1 linha por botão) */}
            <div className="grid grid-cols-2 gap-2 no-print">
              {processLink && (
                <a
                  href={processLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Acessar processo no tribunal (${legalCase.courtCode})`}
                  className={`btn-primary-3d min-h-[40px] lg:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    isLocked || recState.recording ? 'col-span-2' : ''
                  }`}
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Tribunal ({legalCase.courtCode})</span>
                </a>
              )}

              {!isLocked && (
                recState.recording ? (
                  <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-50 border border-red-200">
                    <div className="flex items-center gap-1.5 text-xs text-red-900">
                      <Mic className="w-3.5 h-3.5 text-red-700 shrink-0" />
                      <span className="font-semibold">Gravando</span>
                      <span className="font-mono font-bold tabular-nums">
                        {formatDuration(recState.elapsedSec)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => audioPanelRef.current?.stopRecording(true)}
                        className="min-h-[32px] px-2 py-1 text-xs font-medium text-slate-700 hover:text-slate-900 rounded-lg cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          audioPanelRef.current?.stopRecording(false);
                          audiosSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }}
                        className="btn-primary-3d min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        {recState.autoTranscribe ? 'Parar e transcrever' : 'Parar e salvar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={recState.saving}
                    onClick={() => audioPanelRef.current?.startRecording()}
                    title="Gravar nota de voz"
                    className={`btn-soft-3d min-h-[40px] lg:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-900 whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                      processLink ? '' : 'col-span-2'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5 text-red-700 shrink-0" />
                    <span className="truncate">
                      {recState.saving ? 'Salvando...' : 'Gravar áudio'}
                    </span>
                  </button>
                )
              )}

              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Abrir WhatsApp (${whatsappPhone})`}
                  aria-label={`Abrir WhatsApp (${whatsappPhone})`}
                  className="btn-emerald-3d min-h-[40px] lg:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">WhatsApp</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => onScanDocument(legalCase.id)}
                title="Digitalizar documento (Google Drive)"
                aria-label="Digitalizar documento (Google Drive)"
                className={`btn-soft-3d min-h-[40px] lg:min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer ${
                  whatsappUrl ? '' : 'col-span-2'
                }`}
              >
                <Camera className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span className="truncate">Digitalizar</span>
              </button>
            </div>

            {/* Dados do cliente e do processo */}
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-500">
                Dados do cliente e processo
              </h3>
              <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-sm">
                <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3">
                  <dt className="text-slate-500">CPF</dt>
                  <dd className="flex items-center gap-2 font-mono text-slate-900 tabular-nums">
                    {legalCase.clientCpf || (
                      <span className="text-xs font-sans text-red-700">Não informado</span>
                    )}
                    {legalCase.clientCpf && (
                      <button
                        type="button"
                        onClick={() => void copyText('cpf', legalCase.clientCpf)}
                        aria-label="Copiar CPF"
                        className="no-print text-slate-400 hover:text-slate-800 cursor-pointer"
                      >
                        {copiedField === 'cpf' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </dd>
                </div>
                <div className="px-4 py-3 space-y-1.5">
                  <dt className="text-slate-500">Telefones / WhatsApp</dt>
                  <dd className="space-y-1.5">
                    {phones.length === 0 ? (
                      <span className="text-xs text-red-700">Não informado</span>
                    ) : (
                      phones.map((p, idx) => {
                        const directUrl = buildWhatsAppUrl(
                          p.number,
                          `Olá ${legalCase.clientName}, aqui é do escritório jurídico referente ao seu processo${legalCase.processNumber ? ` ${legalCase.processNumber}` : ''}.`,
                        );
                        return (
                          <div key={`${p.number}-${idx}`} className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-sm text-slate-900 tabular-nums">
                              {p.number}
                              {p.label && (
                                <span className="font-sans text-xs text-slate-500 ml-1.5">
                                  · {p.label}
                                </span>
                              )}
                              {p.isWhatsapp && (
                                <span className="font-sans text-xs font-semibold text-emerald-700 ml-1.5">
                                  · WhatsApp
                                </span>
                              )}
                            </span>
                            {directUrl && (
                              <a
                                href={directUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="no-print inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
                                Chamar
                              </a>
                            )}
                          </div>
                        );
                      })
                    )}
                  </dd>
                </div>
                <div className="px-4 py-3 space-y-1">
                  <dt className="text-slate-500">Endereço</dt>
                  <dd className="text-slate-900 leading-relaxed">
                    {legalCase.clientAddress || (
                      <span className="text-xs text-red-700">Não informado</span>
                    )}
                  </dd>
                </div>
                <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3">
                  <dt className="text-slate-500">Processo (CNJ)</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs text-slate-900 tabular-nums break-all">
                    {legalCase.processNumber ||
                      (legalCase.status === 'Inicial' ? (
                        <span className="text-xs font-sans text-slate-600">
                          Fase inicial (aguardando número)
                        </span>
                      ) : (
                        <span className="text-xs font-sans text-red-700">Não informado</span>
                      ))}
                    {legalCase.processNumber && (
                      <button
                        type="button"
                        onClick={() => void copyText('cnj', legalCase.processNumber)}
                        aria-label="Copiar número do processo"
                        className="no-print text-slate-400 hover:text-slate-800 shrink-0 cursor-pointer"
                      >
                        {copiedField === 'cnj' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </dd>
                </div>
                {originCourt && (
                  <div className="px-4 py-3 space-y-1.5 bg-blue-50/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <dt className="text-xs font-medium text-blue-900">
                        Tribunal de origem ({originCourt})
                      </dt>
                      {originLink && (
                        <a
                          href={originLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          Abrir no {originCourt}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>
                    <dd className="space-y-1">
                      <div className="flex items-center gap-2 font-mono text-xs text-slate-900 tabular-nums break-all">
                        {legalCase.originProcessNumber || (
                          <span className="font-sans text-slate-600">
                            Sem nº CNJ de origem informado
                          </span>
                        )}
                        {legalCase.originProcessNumber && (
                          <button
                            type="button"
                            onClick={() => void copyText('origin_cnj', legalCase.originProcessNumber || '')}
                            aria-label={`Copiar número do processo de origem (${originCourt})`}
                            className="no-print text-slate-400 hover:text-slate-800 shrink-0 cursor-pointer"
                          >
                            {copiedField === 'origin_cnj' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                      {legalCase.transferReason && (
                        <p className="text-[11px] text-slate-600">{legalCase.transferReason}</p>
                      )}
                    </dd>
                  </div>
                )}
                <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3">
                  <dt className="text-slate-500">Causa / Ação / Tribunal</dt>
                  <dd className="text-xs text-slate-900 sm:text-right">
                    {legalCase.causeType}
                    {legalCase.actionType ? ` — ${legalCase.actionType}` : ''}
                    {' · '}
                    {courtRouteLabel} · {legalCase.status}
                  </dd>
                </div>

                {/* Resumo imediato de quantos arquivos já existem e quais são */}
                <div className="px-4 py-3 space-y-2 bg-slate-50/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5 text-slate-700 font-medium text-xs">
                      <Paperclip className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      Arquivos deste cliente ({caseDocuments.length})
                    </dt>
                    <button
                      type="button"
                      onClick={() => setShowChecklist((v) => !v)}
                      className={`no-print inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                        checklistProgress.missingRequiredCount > 0
                          ? 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100'
                      }`}
                    >
                      <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="tabular-nums">
                        Checklist ({checklistProgress.receivedCount}/{checklistProgress.totalCount})
                      </span>
                    </button>
                  </div>
                  <dd className="space-y-1.5">
                    {caseDocuments.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Nenhum arquivo vinculado ainda.{' '}
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenLibrary();
                          }}
                          className="no-print font-semibold text-blue-700 underline cursor-pointer"
                        >
                          Enviar na Biblioteca Dados Clientes
                        </button>
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {caseDocuments.map((d) => (
                          <li
                            key={d.id}
                            className="flex items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
                          >
                            <span className="min-w-0 truncate text-slate-800">
                              <strong className="font-medium">{d.fileName}</strong>
                              {d.documentType && (
                                <span className="text-slate-500"> · {d.documentType}</span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() => setQuickPreviewDoc(d)}
                              className="no-print inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              Abrir
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
              </dl>

              {needsActionUpgrade && (
                <div className="no-print rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2.5">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-amber-950">
                      {!legalCase.actionType?.trim()
                        ? 'Processo antigo sem ação específica (TJPE / PJe)'
                        : 'Checklist antigo detectado neste processo'}
                    </p>
                    <p className="text-[11px] text-amber-900 leading-relaxed">
                      Escolha a ação específica abaixo para atualizar o cadastro e substituir o checklist antigo (itens já marcados como recebidos serão mantidos).
                    </p>
                  </div>
                  <div className="space-y-2">
                    <select
                      value={
                        quickAction === '__custom__' || causeActions.some((a) => a.label === quickAction)
                          ? quickAction
                          : '__custom__'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setQuickAction(val);
                        if (val !== '__custom__') setQuickActionCustom('');
                      }}
                      aria-label="Selecionar ação específica TJPE / PJe"
                      className="w-full min-h-[38px] px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-blue-600"
                    >
                      {causeActions.map((act) => (
                        <option key={act.id} value={act.label}>
                          {act.label}
                        </option>
                      ))}
                      <option value="__custom__">Outra ação (digitar livremente)</option>
                    </select>
                    {(quickAction === '__custom__' || !causeActions.some((a) => a.label === quickAction)) && (
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.MAX_ACTION_TYPE}
                        value={quickAction === '__custom__' ? quickActionCustom : quickAction}
                        onChange={(e) => {
                          setQuickAction('__custom__');
                          setQuickActionCustom(e.target.value);
                        }}
                        placeholder="Digite o nome específico da ação..."
                        className="w-full min-h-[36px] px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    )}
                    {actionError && (
                      <p className="text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                        {actionError}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={
                        applyingAction ||
                        (quickAction === '__custom__' ? !quickActionCustom.trim() : !quickAction.trim())
                      }
                      onClick={() => void handleQuickApplyAction()}
                      className="btn-primary-3d w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      {applyingAction ? 'Atualizando...' : 'Aplicar ação e atualizar checklist'}
                    </button>
                  </div>
                </div>
              )}

              {showChecklist && (
                <div className="no-print">
                  <ClientDocChecklistPanel
                    legalCase={legalCase}
                    causeType={legalCase.causeType}
                    actionType={legalCase.actionType}
                    installments={sorted}
                    preferences={preferences}
                    legalTexts={legalTexts}
                    savedChecklist={legalCase.docChecklist}
                    linkedDocuments={caseDocuments}
                    isLocked={isLocked}
                    onSaveChecklist={(next) => onSaveDocChecklist(legalCase.id, next)}
                    onSaveLinkedTemplates={
                      onSaveLinkedTemplates
                        ? (ids) => onSaveLinkedTemplates(legalCase.id, ids)
                        : undefined
                    }
                    onPreviewDocument={setQuickPreviewDoc}
                    onOpenAcervo={
                      onOpenAcervo
                        ? () => {
                            onClose();
                            onOpenAcervo();
                          }
                        : undefined
                    }
                    onNotify={onNotify}
                  />
                </div>
              )}
            </section>
            </div>

            <div className="lg:col-span-7 space-y-6">
            {/* Bloco de notas e acompanhamento datado */}
            <CaseNotesPanel
              generalNotes={legalCase.notes}
              notesList={sortedNotes}
              isLocked={isLocked}
              onSaveGeneralNotes={(notes) => onSaveGeneralNotes(legalCase.id, notes)}
              onAddNote={(data) => onAddNote(legalCase.id, data)}
              onUpdateNote={onUpdateNote}
              onDeleteNote={onDeleteNote}
            />

            {/* Gravações de áudio rápidas e discretas */}
            <div ref={audiosSectionRef}>
              <CaseAudioPanel
                ref={audioPanelRef}
                caseId={legalCase.id}
                clientName={legalCase.clientName}
                clientCpf={legalCase.clientCpf}
                audios={sortedAudios}
                isLocked={isLocked}
                hideTopRecordButton
                onCreateAudio={(meta) => onCreateAudio(legalCase.id, meta)}
                onUpdateAudioTitle={onUpdateAudioTitle}
                onUpdateAudioDrive={onUpdateAudioDrive}
                onDeleteAudio={onDeleteAudio}
                onAddNote={(data) => onAddNote(legalCase.id, data)}
                onAudioActiveChange={onAudioActiveChange}
                onRecordingStateChange={setRecState}
              />
            </div>

            {/* Documentos triados da Biblioteca vinculados ao processo */}
            <div ref={docsSectionRef}>
              <CaseDocumentsPanel
                documents={caseDocuments}
                uploadingDriveDocIds={uploadingDriveDocIds}
                onUploadToDrive={onUploadDocToDrive}
                onUnassignDocument={onUnassignDocument}
                onDeleteDocument={onDeleteDocument}
                onOpenLibrary={() => {
                  onClose();
                  onOpenLibrary();
                }}
              />
            </div>
            </div>

            {/* Resumo de documentos e áudios apenas no PDF final */}
            {caseDocuments.length > 0 && (
              <section className="print-only space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">
                  Documentos anexados ({caseDocuments.length})
                </h3>
                <ul className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                  {caseDocuments.map((d) => (
                    <li key={d.id} className="px-4 py-2 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {d.fileName}
                        {d.documentType ? ` (${d.documentType})` : ''}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {formatDateBr(d.addedDate)}
                        {d.driveWebViewLink ? ' · Google Drive' : ' · Biblioteca Dados Clientes'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {sortedAudios.length > 0 && (
              <section className="print-only space-y-2">
                <h3 className="text-xs font-semibold text-slate-500">
                  Gravações de áudio anexadas ({sortedAudios.length})
                </h3>
                <ul className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                  {sortedAudios.map((a) => (
                    <li key={a.id} className="px-4 py-2 flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">{a.title}</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {formatDateBr(a.recordedDate)}
                        {a.durationSec > 0 ? ` · ${formatDuration(a.durationSec)}` : ''}
                        {a.driveWebViewLink ? ' · Google Drive' : ' · Local'}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* ===================== DEPARTAMENTO: FINANCEIRO ===================== */}
          <div className={mode === 'financeiro' ? 'space-y-6' : 'hidden print:block print:space-y-6'}>
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-500">Resumo financeiro</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <div className="space-y-2.5">
                  {sorted.map((inst) => {
                    const level = classifyAlert(inst, alertDaysAhead);
                    const meta = getAlertMeta(level, inst.dueDate);
                    const hasSplit = Boolean(inst.isSplit && inst.splits && inst.splits.length > 0);
                    const breakdown = getSplitBreakdown(inst.amount, hasSplit ? inst.splits : []);
                    const isEditingThis = editingInstId === inst.id;

                    return (
                      <div
                        key={inst.id}
                        className="border border-slate-200 rounded-xl px-4 py-3.5 space-y-2.5 bg-white"
                      >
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
                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-900">{inst.label}</p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  <span className="font-mono tabular-nums">{formatDateBr(inst.dueDate)}</span>
                                  <span className="mx-1.5">·</span>
                                  <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
                                </p>
                              </div>
                              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                                  {formatCurrency(inst.amount)}
                                </span>
                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {inst.paid && onOpenReceipt && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenReceipt(inst)}
                                      title={
                                        inst.receiptNumber
                                          ? `Abrir recibo nº ${formatReceiptNumber(inst.receiptNumber, inst.receiptIssuedAt || inst.paidAt)}`
                                          : 'Emitir recibo de pagamento'
                                      }
                                      className="no-print min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      <Receipt className="w-3.5 h-3.5 shrink-0" />
                                      {inst.receiptNumber
                                        ? `Recibo #${String(inst.receiptNumber).padStart(4, '0')}`
                                        : 'Recibo'}
                                    </button>
                                  )}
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
                                        `${s.name}${s.oabNumber ? ` (OAB ${s.oabNumber})` : ''}: ${s.percentage}% (${formatCurrency(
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
          </div>
        </div>

        {/* Rodapé de ações */}
        <div className="no-print sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex flex-wrap items-center justify-between gap-3 safe-bottom">
          {confirmDelete ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-red-700">
                Excluir processo, {sorted.length} parcelas, notas, áudios e {caseDocuments.length} docs?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer disabled:opacity-60"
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
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Excluir
              </button>

              <button
                type="button"
                disabled={isLocked}
                onClick={() => {
                  onClose();
                  onEdit(legalCase);
                }}
                className="btn-primary-3d min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                {isLocked ? 'Processo encerrado' : 'Editar cadastro'}
              </button>
            </>
          )}
        </div>
      </div>

      {quickPreviewDoc && (
        <DocumentPreviewModal
          doc={quickPreviewDoc}
          onClose={() => setQuickPreviewDoc(null)}
        />
      )}
    </div>
  );
}
