import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  FileCheck2,
  FolderOpen,
  MapPin,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { getChecklistProgress } from '../lib/docChecklist';
import {
  buildWhatsAppUrl,
  getCaseMissingFields,
  getCasePhones,
  getWhatsappPhone,
} from '../lib/legalUtils';
import type {
  CaseDocument,
  ClientDocChecklistItem,
  Installment,
  LegalCase,
  LegalText,
  UserPreference,
} from '../types/legal';
import { ClientDocChecklistPanel } from './ClientDocChecklistPanel';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { WhatsAppIcon } from './WhatsAppIcon';

interface ClientsViewProps {
  cases: LegalCase[];
  caseDocuments: CaseDocument[];
  installments?: Installment[];
  preferences?: UserPreference | null;
  legalTexts?: LegalText[];
  onEditCase: (legalCase: LegalCase) => void;
  onSelectCase: (legalCase: LegalCase) => void;
  onNewClient: () => void;
  onOpenScanner: (caseId: string | null) => void;
  onSaveDocChecklist: (caseId: string, next: ClientDocChecklistItem[]) => Promise<void>;
  onSaveLinkedTemplates?: (caseId: string, templateIds: string[]) => Promise<void>;
  onOpenAcervo?: () => void;
  onNotify?: (msg: string) => void;
}

type ClientFilter = 'todos' | 'incompletos' | 'doc_pendentes';

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function ClientsView({
  cases,
  caseDocuments,
  installments = [],
  preferences = null,
  legalTexts = [],
  onEditCase,
  onSelectCase,
  onNewClient,
  onOpenScanner,
  onSaveDocChecklist,
  onSaveLinkedTemplates,
  onOpenAcervo,
  onNotify,
}: ClientsViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ClientFilter>('todos');
  const [expandedChecklistId, setExpandedChecklistId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<CaseDocument | null>(null);

  const docsByCase = useMemo(() => {
    const map = new Map<string, CaseDocument[]>();
    for (const d of caseDocuments) {
      if (!d.caseId) continue;
      const list = map.get(d.caseId) ?? [];
      list.push(d);
      map.set(d.caseId, list);
    }
    return map;
  }, [caseDocuments]);

  const clientRows = useMemo(() => {
    return cases
      .map((c) => {
        const phones = getCasePhones(c);
        const waPhone = getWhatsappPhone(c);
        const missing = getCaseMissingFields(c).filter(
          (f) => f === 'CPF' || f === 'Telefone' || f === 'Endereço',
        );
        const linkedDocs = docsByCase.get(c.id) ?? [];
        const checklistProgress = getChecklistProgress(
          c.docChecklist,
          c.causeType,
          c.actionType,
        );
        return { legalCase: c, phones, waPhone, missing, linkedDocs, checklistProgress };
      })
      .sort((a, b) => a.legalCase.clientName.localeCompare(b.legalCase.clientName, 'pt-BR'));
  }, [cases, docsByCase]);

  const incompleteCount = useMemo(
    () => clientRows.filter((r) => r.missing.length > 0).length,
    [clientRows],
  );

  const pendingDocsClientsCount = useMemo(
    () => clientRows.filter((r) => r.checklistProgress.missingRequiredCount > 0).length,
    [clientRows],
  );

  const filtered = useMemo(() => {
    const rawTerm = search.trim().toLowerCase();
    const digitTerm = onlyDigits(rawTerm);
    return clientRows.filter(({ legalCase, phones, missing, checklistProgress }) => {
      if (filter === 'incompletos' && missing.length === 0) return false;
      if (filter === 'doc_pendentes' && checklistProgress.missingRequiredCount === 0) return false;
      if (!rawTerm) return true;
      const textHit =
        legalCase.clientName.toLowerCase().includes(rawTerm) ||
        legalCase.clientCpf.toLowerCase().includes(rawTerm) ||
        legalCase.clientAddress.toLowerCase().includes(rawTerm) ||
        phones.some((p) => p.number.toLowerCase().includes(rawTerm));
      if (textHit) return true;
      if (digitTerm.length >= 3) {
        return (
          onlyDigits(legalCase.clientCpf).includes(digitTerm) ||
          phones.some((p) => onlyDigits(p.number).includes(digitTerm))
        );
      }
      return false;
    });
  }, [clientRows, search, filter]);

  if (cases.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center max-w-xl mx-auto mt-6">
        <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600">
          <UserCheck className="w-6 h-6" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
          Nenhum cliente cadastrado
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Cadastre clientes com CPF, endereço e vários telefones, escolhendo qual número é o WhatsApp para contato direto.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={onNewClient}
            className="btn-primary-3d w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Cadastrar cliente
          </button>
          <button
            type="button"
            onClick={() => onOpenScanner(null)}
            className="btn-soft-3d w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4 text-blue-700" />
            Digitalizar docs
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Barra de busca e ações do departamento Cadastro de Clientes */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 no-print">
        <div className="relative flex-1">
          <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome, CPF, telefone ou endereço"
            aria-label="Buscar clientes"
            className="w-full min-h-[46px] pl-11 pr-10 py-2 text-sm sm:text-base bg-white border border-slate-300 rounded-xl shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Limpar busca"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenScanner(null)}
            className="btn-soft-3d min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
          >
            <Camera className="w-4 h-4 text-blue-700 shrink-0" />
            Digitalizar docs
          </button>
          <button
            type="button"
            onClick={onNewClient}
            className="btn-primary-3d min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Novo cliente
          </button>
        </div>
      </div>

      {/* Filtro rápido */}
      <div className="flex flex-wrap items-center justify-between gap-2 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl">
          <button
            type="button"
            onClick={() => setFilter('todos')}
            className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === 'todos'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Todos <span className="font-mono ml-1 opacity-70 tabular-nums">{clientRows.length}</span>
          </button>
          {incompleteCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter('incompletos')}
              className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'incompletos'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dados pendentes{' '}
              <span className="font-mono ml-1 text-red-700 tabular-nums">{incompleteCount}</span>
            </button>
          )}
          {pendingDocsClientsCount > 0 && (
            <button
              type="button"
              onClick={() => setFilter('doc_pendentes')}
              className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === 'doc_pendentes'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Doc. pendentes{' '}
              <span className="font-mono ml-1 text-amber-700 tabular-nums">
                {pendingDocsClientsCount}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Lista de clientes */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">
              Nenhum cliente encontrado.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilter('todos');
              }}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Limpar filtro
            </button>
          </div>
        ) : (
          filtered.map(({ legalCase, phones, waPhone, missing, linkedDocs, checklistProgress }) => {
            const waUrl = buildWhatsAppUrl(
              waPhone,
              `Olá ${legalCase.clientName}, aqui é do escritório jurídico.`,
            );
            const isChecklistOpen = expandedChecklistId === legalCase.id;
            const isLocked = legalCase.status === 'Encerrado';
            return (
              <div
                key={legalCase.id}
                className="p-4 sm:px-6 sm:py-4 space-y-3 hover:bg-slate-50/40 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <h3 className="text-base font-semibold text-slate-900">
                        {legalCase.clientName}
                      </h3>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {legalCase.clientCpf || 'CPF pendente'}
                      </span>
                      <span className="text-xs text-slate-400">
                        · {legalCase.causeType}
                      </span>
                    </div>

                    {/* Lista de telefones com indicação clara do WhatsApp */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
                      {phones.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <Phone className="w-3.5 h-3.5" />
                          Sem telefone cadastrado
                        </span>
                      ) : (
                        phones.map((p, idx) => (
                          <span
                            key={`${p.number}-${idx}`}
                            className="inline-flex items-center gap-1 font-mono tabular-nums"
                          >
                            {p.isWhatsapp ? (
                              <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span>{p.number}</span>
                            {p.label && (
                              <span className="font-sans text-slate-500">({p.label})</span>
                            )}
                          </span>
                        ))
                      )}
                    </div>

                    <p className="text-xs text-slate-500 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">
                        {legalCase.clientAddress || 'Endereço não informado'}
                      </span>
                    </p>

                    {missing.length > 0 && (
                      <div className="flex items-center gap-1.5 text-xs font-medium text-red-700">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>Cadastro incompleto: falta {missing.join(', ')}</span>
                      </div>
                    )}

                    {/* Resumo de arquivos da Biblioteca e status do checklist */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                          linkedDocs.length > 0 ? 'text-blue-800' : 'text-slate-500'
                        }`}
                      >
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        Arquivos ({linkedDocs.length})
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedChecklistId((curr) =>
                            curr === legalCase.id ? null : legalCase.id,
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium transition-colors cursor-pointer ${
                          checklistProgress.missingRequiredCount > 0
                            ? 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100'
                        }`}
                      >
                        <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="tabular-nums">
                          Checklist ({checklistProgress.receivedCount}/{checklistProgress.totalCount})
                        </span>
                        {isChecklistOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        )}
                      </button>
                    </div>

                    {linkedDocs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {linkedDocs.slice(0, 6).map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setPreviewDoc(d)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-[11px] text-slate-700 hover:text-blue-800 border border-slate-200 max-w-full cursor-pointer"
                            title={`Abrir ${d.fileName}`}
                          >
                            <Eye className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[180px]">{d.fileName}</span>
                          </button>
                        ))}
                        {linkedDocs.length > 6 && (
                          <span className="text-[11px] text-slate-500">
                            +{linkedDocs.length - 6} mais
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 no-print">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-emerald-3d min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                      >
                        <WhatsAppIcon className="w-4 h-4 shrink-0" />
                        WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenScanner(legalCase.id)}
                      title="Digitalizar documentos deste cliente"
                      className="btn-soft-3d min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      Docs
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectCase(legalCase)}
                      className="btn-soft-3d min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      Processo
                    </button>
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={() => onEditCase(legalCase)}
                        className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer border ${
                          missing.length > 0
                            ? 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        {missing.length > 0 ? 'Completar' : 'Editar'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Painel expansível de checklist de documentos necessários */}
                {isChecklistOpen && (
                  <div className="pt-1 no-print">
                    <ClientDocChecklistPanel
                      legalCase={legalCase}
                      causeType={legalCase.causeType}
                      actionType={legalCase.actionType}
                      installments={installments.filter((i) => i.caseId === legalCase.id)}
                      preferences={preferences}
                      legalTexts={legalTexts}
                      savedChecklist={legalCase.docChecklist}
                      linkedDocuments={linkedDocs}
                      isLocked={isLocked}
                      onSaveChecklist={(next) => onSaveDocChecklist(legalCase.id, next)}
                      onSaveLinkedTemplates={
                        onSaveLinkedTemplates
                          ? (ids) => onSaveLinkedTemplates(legalCase.id, ids)
                          : undefined
                      }
                      onPreviewDocument={setPreviewDoc}
                      onOpenAcervo={onOpenAcervo}
                      onNotify={onNotify}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {previewDoc && (
        <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
      )}
    </div>
  );
}
