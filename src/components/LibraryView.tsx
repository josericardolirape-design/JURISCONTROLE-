import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  FolderCheck,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  checkDocumentTargetConflict,
  matchDocumentToCases,
} from '../lib/documentMatcher';
import { collectDuplicateKeys, getItemDuplicateReason } from '../lib/fileHash';
import { formatDateBr, safeExternalUrl } from '../lib/legalUtils';
import { formatBytes } from '../services/driveService';
import type {
  CaseDocument,
  DocumentMatchMethod,
  LegalCase,
} from '../types/legal';
import { DocumentPreviewModal } from './DocumentPreviewModal';

const AUTO_ARCHIVE_KEY = 'juriscontrole_library_auto_archive_cpf';

type LibraryTab = 'pendente' | 'arquivado' | 'todos';

interface LibraryViewProps {
  cases: LegalCase[];
  documents: CaseDocument[];
  analyzingDocIds: string[];
  uploadingDriveDocIds: string[];
  onImportFiles: (files: File[], autoArchiveExactCpf: boolean) => Promise<void>;
  onReanalyzeDocument: (doc: CaseDocument) => Promise<void>;
  onAssignDocument: (
    doc: CaseDocument,
    targetCase: LegalCase,
    method: DocumentMatchMethod,
  ) => Promise<void>;
  onUnassignDocument: (doc: CaseDocument) => Promise<void>;
  onUploadToDrive: (doc: CaseDocument) => Promise<void>;
  onDeleteDocument: (doc: CaseDocument) => Promise<void>;
  onOpenCase: (legalCase: LegalCase) => void;
}

function readAutoArchivePref(): boolean {
  try {
    return window.localStorage.getItem(AUTO_ARCHIVE_KEY) === '1';
  } catch {
    return false;
  }
}

export function LibraryView({
  cases,
  documents,
  analyzingDocIds,
  uploadingDriveDocIds,
  onImportFiles,
  onReanalyzeDocument,
  onAssignDocument,
  onUnassignDocument,
  onUploadToDrive,
  onDeleteDocument,
  onOpenCase,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<LibraryTab>('pendente');
  const [search, setSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [autoArchiveExactCpf, setAutoArchiveExactCpf] = useState<boolean>(readAutoArchivePref);
  const [previewDoc, setPreviewDoc] = useState<CaseDocument | null>(null);
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [conflictConfirmed, setConflictConfirmed] = useState<Record<string, boolean>>({});
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  function toggleAutoArchive(next: boolean) {
    setAutoArchiveExactCpf(next);
    try {
      window.localStorage.setItem(AUTO_ARCHIVE_KEY, next ? '1' : '0');
    } catch {
      // Ignora bloqueio de localStorage
    }
  }

  async function handleFilesChosen(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setImporting(true);
    try {
      await onImportFiles(files, autoArchiveExactCpf);
      setTab('pendente');
    } finally {
      setImporting(false);
    }
  }

  const pendingCount = useMemo(
    () => documents.filter((d) => d.matchStatus === 'pendente').length,
    [documents],
  );
  const archivedCount = useMemo(
    () => documents.filter((d) => d.matchStatus === 'arquivado').length,
    [documents],
  );

  // Detecta duplicatas por impressão digital SHA-256 (prioridade) ou nome + tamanho (registros antigos)
  const duplicateKeys = useMemo(() => collectDuplicateKeys(documents), [documents]);
  const duplicateCount = useMemo(
    () => documents.filter((d) => getItemDuplicateReason(d, duplicateKeys) !== null).length,
    [documents, duplicateKeys],
  );

  const casesById = useMemo(() => {
    const map = new Map<string, LegalCase>();
    for (const c of cases) {
      map.set(c.id, c);
    }
    return map;
  }, [cases]);

  const sortedCases = useMemo(
    () => [...cases].sort((a, b) => a.clientName.localeCompare(b.clientName, 'pt-BR')),
    [cases],
  );

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents
      .filter((d) => (tab === 'todos' ? true : d.matchStatus === tab))
      .filter((d) => {
        if (!q) return true;
        return (
          d.fileName.toLowerCase().includes(q) ||
          d.documentType.toLowerCase().includes(q) ||
          d.detectedName.toLowerCase().includes(q) ||
          d.detectedCpf.toLowerCase().includes(q) ||
          d.clientName.toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.matchStatus !== b.matchStatus) {
          return a.matchStatus === 'pendente' ? -1 : 1;
        }
        return b.addedDate.localeCompare(a.addedDate);
      });
  }, [documents, tab, search]);

  async function handleAssign(doc: CaseDocument, targetCase: LegalCase, method: DocumentMatchMethod) {
    setBusyDocId(doc.id);
    try {
      await onAssignDocument(doc, targetCase, method);
      setConflictConfirmed((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
      setSelectedTargets((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
    } finally {
      setBusyDocId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Área de entrada de documentos (WhatsApp / PC / celular) */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFilesChosen(e.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-5 transition-colors ${
          isDragging ? 'border-blue-600 bg-blue-50/70' : 'border-slate-200 bg-slate-50/50'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => void handleFilesChosen(e.target.files)}
        />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Entrada rápida de documentos
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              Envie ou arraste os arquivos recebidos no WhatsApp (PDF, fotos, Word ou Excel). O sistema lê o{' '}
              <strong>Nome</strong> e o <strong>CPF</strong> automaticamente, avisa em vermelho se houver risco de arquivar no cliente errado e{' '}
              <strong>bloqueia envios duplicados</strong> por impressão digital (SHA-256).
            </p>
          </div>

          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="btn-primary-3d w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {importing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Enviando...
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                Adicionar arquivos
              </>
            )}
          </button>
        </div>

        <label className="mt-4 pt-3 border-t border-slate-200/80 flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoArchiveExactCpf}
            onChange={(e) => toggleAutoArchive(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
          />
          <span className="leading-relaxed">
            <strong>Arquivar automaticamente</strong> quando o CPF conferir 100% com apenas um processo cadastrado.
            <span className="text-slate-500"> (Se houver dúvida ou mais de um processo com o mesmo CPF, fica na triagem.)</span>
          </span>
        </label>
      </section>

      {/* Busca e filtros sem scrollbar feia */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar arquivo, nome, CPF ou cliente..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'pendente', label: 'Triagem pendente', count: pendingCount },
              { id: 'arquivado', label: 'Arquivados', count: archivedCount },
              { id: 'todos', label: 'Todos', count: documents.length },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {item.label}{' '}
                <span className={`font-mono tabular-nums ml-0.5 ${active ? 'text-slate-200' : 'text-slate-400'}`}>
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Auditoria de duplicatas já existentes */}
      {duplicateCount > 0 && (
        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Auditoria de duplicatas:</strong>{' '}
            {duplicateCount}{' '}
            {duplicateCount === 1 ? 'registro sinalizado' : 'registros sinalizados'} com arquivo repetido já existente na biblioteca. Novos envios duplicados são bloqueados automaticamente — revise e exclua as cópias extras se desejar.
          </p>
        </div>
      )}

      {/* Lista de documentos */}
      {filteredDocs.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-8 text-center space-y-2 bg-white">
          <FileText className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            {tab === 'pendente'
              ? 'Nenhum documento aguardando triagem'
              : tab === 'arquivado'
                ? 'Nenhum documento arquivado ainda'
                : 'Sua biblioteca ainda está vazia'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            {tab === 'pendente'
              ? 'Quando receber PDFs ou fotos pelo WhatsApp, adicione aqui para conferir o CPF e salvar na pasta certa.'
              : 'Use o botão "Adicionar arquivos" acima para começar a organizar os documentos dos clientes.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((doc) => {
            const isAnalyzing = analyzingDocIds.includes(doc.id);
            const isUploadingDrive = uploadingDriveDocIds.includes(doc.id);
            const dupReason = getItemDuplicateReason(doc, duplicateKeys);
            const isImage = (doc.mimeType || '').toLowerCase().startsWith('image/');
            const candidates = doc.matchStatus === 'pendente' ? matchDocumentToCases(doc, cases) : [];
            const topCandidate = candidates[0];
            const selectedCaseId = selectedTargets[doc.id] ?? topCandidate?.legalCase.id ?? '';
            const selectedCase = selectedCaseId ? casesById.get(selectedCaseId) ?? null : null;
            const conflict =
              doc.matchStatus === 'pendente' && selectedCase
                ? checkDocumentTargetConflict(doc, selectedCase, cases)
                : { hasConflict: false, message: '' };
            const isConfirmedOverride = Boolean(conflictConfirmed[doc.id]);
            const canArchive = Boolean(selectedCase && (!conflict.hasConflict || isConfirmedOverride));
            const linkedCase = doc.caseId ? casesById.get(doc.caseId) ?? null : null;

            return (
              <article
                key={doc.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                {/* Cabeçalho do documento */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                      {isImage ? (
                        <FileImage className="w-4 h-4 text-blue-700" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-700" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 break-words leading-snug">
                        {doc.fileName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {doc.documentType || 'Documento'}
                        {doc.sizeBytes > 0 ? ` · ${formatBytes(String(doc.sizeBytes))}` : ''}
                        {' · '}
                        <span className="font-mono tabular-nums">{formatDateBr(doc.addedDate)}</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Aviso de duplicata */}
                {dupReason && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                    <span>
                      {dupReason === 'hash' ? (
                        <>
                          <strong>Duplicado confirmado (SHA-256):</strong> existe outro arquivo com conteúdo exatamente idêntico nesta biblioteca.
                        </>
                      ) : (
                        <>
                          <strong>Possível duplicado (mesmo nome e tamanho):</strong> revise se é cópia repetida de um registro anterior à impressão digital SHA-256.
                        </>
                      )}
                    </span>
                  </p>
                )}

                {/* Leitura automática (Nome / CPF / Resumo) */}
                {isAnalyzing ? (
                  <div className="flex items-center gap-2 text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2.5">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Lendo documento para identificar nome e CPF...</span>
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="text-slate-600">
                        Nome identificado:{' '}
                        <strong className="text-slate-900">
                          {doc.detectedName || 'Não identificado'}
                        </strong>
                      </span>
                      <span className="text-slate-600">
                        CPF:{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {doc.detectedCpf || 'Não localizado'}
                        </strong>
                      </span>
                      <span className="text-slate-500">
                        Confiança:{' '}
                        <span className="font-medium text-slate-700 capitalize">
                          {doc.confidence}
                        </span>
                      </span>
                    </div>
                    {doc.summary && (
                      <p className="text-slate-600 leading-relaxed">{doc.summary}</p>
                    )}
                  </div>
                )}

                {/* Painel de triagem pendente */}
                {doc.matchStatus === 'pendente' && (
                  <div className="space-y-2.5 pt-1">
                    {topCandidate && !conflict.hasConflict && selectedCaseId === topCandidate.legalCase.id && (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                          topCandidate.method === 'cpf'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-blue-50 border-blue-200 text-blue-900'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              topCandidate.method === 'cpf' ? 'text-emerald-700' : 'text-blue-700'
                            }`}
                          />
                          <span>
                            {topCandidate.reason} → <strong>{topCandidate.legalCase.clientName}</strong>
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={busyDocId === doc.id}
                          onClick={() =>
                            void handleAssign(doc, topCandidate.legalCase, topCandidate.method)
                          }
                          className="btn-emerald-3d min-h-[34px] px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                        >
                          Arquivar nesta pasta
                        </button>
                      </div>
                    )}

                    {/* Seleção manual da pasta de destino */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <select
                        value={selectedCaseId}
                        onChange={(e) => {
                          setSelectedTargets((prev) => ({ ...prev, [doc.id]: e.target.value }));
                          setConflictConfirmed((prev) => ({ ...prev, [doc.id]: false }));
                        }}
                        aria-label={`Escolher cliente para ${doc.fileName}`}
                        className="flex-1 min-h-[40px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Selecionar pasta do cliente / processo...</option>
                        {sortedCases.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.clientName}
                            {c.clientCpf ? ` — ${c.clientCpf}` : ''}
                            {c.processNumber ? ` (${c.processNumber})` : ''}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={!canArchive || busyDocId === doc.id}
                        onClick={() => {
                          if (!selectedCase) return;
                          const method: DocumentMatchMethod =
                            topCandidate && topCandidate.legalCase.id === selectedCase.id
                              ? topCandidate.method
                              : 'manual';
                          void handleAssign(doc, selectedCase, method);
                        }}
                        className="btn-primary-3d min-h-[40px] px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {busyDocId === doc.id ? 'Salvando...' : 'Arquivar na pasta'}
                      </button>
                    </div>

                    {/* ALERTA VERMELHO ANTI-ERRO */}
                    {conflict.hasConflict && (
                      <div className="rounded-xl bg-red-50 border border-red-300 p-3 space-y-2 text-xs text-red-900">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                          <p className="leading-relaxed font-medium">{conflict.message}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <label className="flex items-center gap-2 text-red-900 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={isConfirmedOverride}
                              onChange={(e) =>
                                setConflictConfirmed((prev) => ({
                                  ...prev,
                                  [doc.id]: e.target.checked,
                                }))
                              }
                              className="rounded border-red-400 text-red-700 focus:ring-red-600"
                            />
                            <span>Confirmo que conferi e quero arquivar mesmo assim</span>
                          </label>
                          {conflict.suggestedCase && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTargets((prev) => ({
                                  ...prev,
                                  [doc.id]: conflict.suggestedCase!.id,
                                }));
                                setConflictConfirmed((prev) => ({ ...prev, [doc.id]: false }));
                              }}
                              className="font-semibold text-red-800 underline hover:text-red-950 whitespace-nowrap cursor-pointer"
                            >
                              Trocar para {conflict.suggestedCase.clientName}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Status quando já arquivado */}
                {doc.matchStatus === 'arquivado' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <FolderCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>
                        Arquivado em <strong>{doc.clientName || 'Processo'}</strong>
                        <span className="text-emerald-700/80 ml-1">
                          ·{' '}
                          {doc.matchMethod === 'cpf'
                            ? 'CPF conferido'
                            : doc.matchMethod === 'nome'
                              ? 'Por nome'
                              : 'Manual'}
                        </span>
                      </span>
                    </span>
                    {linkedCase && (
                      <button
                        type="button"
                        onClick={() => onOpenCase(linkedCase)}
                        className="font-semibold text-emerald-800 underline hover:text-emerald-950 whitespace-nowrap cursor-pointer"
                      >
                        Abrir processo
                      </button>
                    )}
                  </div>
                )}

                {/* Ações do card — grade responsiva sem corte no celular */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="btn-soft-3d min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-600" />
                    Ver / abrir
                  </button>

                  {doc.matchStatus === 'pendente' && (
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => void onReanalyzeDocument(doc)}
                      className="btn-soft-3d min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${isAnalyzing ? 'animate-spin' : ''}`} />
                      Ler novamente
                    </button>
                  )}

                  {(() => {
                    const safeDriveLink = safeExternalUrl(doc.driveWebViewLink);
                    return safeDriveLink ? (
                    <a
                      href={safeDriveLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-soft-3d min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Pasta no Drive
                    </a>
                    ) : null;
                  })()}
                  {!safeExternalUrl(doc.driveWebViewLink) && (
                    <button
                      type="button"
                      disabled={isUploadingDrive}
                      onClick={() => void onUploadToDrive(doc)}
                      className="btn-soft-3d min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingDrive ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5 text-blue-700" />
                      )}
                      {isUploadingDrive ? 'Enviando...' : 'Salvar no Drive'}
                    </button>
                  )}

                  {doc.matchStatus === 'arquivado' && (
                    <button
                      type="button"
                      onClick={() => void onUnassignDocument(doc)}
                      className="btn-soft-3d min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                      Voltar p/ triagem
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void onDeleteDocument(doc)}
                    className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-xl sm:ml-auto cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {previewDoc && (
        <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
      )}
    </div>
  );
}
