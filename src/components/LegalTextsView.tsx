import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CloudUpload,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  auth,
  authorizeGoogleDrive,
  formatAuthErrorMessage,
  getAuthErrorCode,
  getDriveAccessToken,
} from '../lib/firebase';
import { ACERVO_ACCEPT_ATTR, getFileFormatLabel } from '../lib/fileFormats';
import { collectDuplicateKeys, getItemDuplicateReason } from '../lib/fileHash';
import { formatDateBr, safeExternalUrl } from '../lib/legalUtils';
import { formatBytes } from '../services/driveService';
import type { LegalTextInput } from '../services/legalStore';
import {
  CAUSE_TYPES,
  LEGAL_TEXT_CATEGORIES,
  SCHEMA_LIMITS,
  type CaseDocument,
  type CauseType,
  type LegalText,
  type LegalTextCategory,
} from '../types/legal';
import { DocumentPreviewModal } from './DocumentPreviewModal';

const AUTO_DRIVE_KEY = 'juriscontrole_acervo_auto_drive';

type AreaFilter = 'todas' | 'favoritos' | CauseType;

interface LegalTextsViewProps {
  texts: LegalText[];
  analyzingIds: string[];
  uploadingDriveIds: string[];
  onImportPdfs: (files: File[], autoUploadToDrive: boolean) => Promise<void>;
  onReanalyze: (item: LegalText) => Promise<void>;
  onUploadToDrive: (item: LegalText) => Promise<void>;
  onCreate: (input: LegalTextInput) => Promise<LegalText>;
  onUpdate: (textId: string, input: LegalTextInput) => Promise<void>;
  onToggleFavorite: (textId: string, nextFavorite: boolean) => Promise<void>;
  onDelete: (textId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface TextFormState {
  title: string;
  area: CauseType;
  category: LegalTextCategory;
  reference: string;
  tagsInput: string;
  summary: string;
  externalUrl: string;
  content: string;
  favorite: boolean;
}

function readAutoDrivePref(): boolean {
  try {
    return window.localStorage.getItem(AUTO_DRIVE_KEY) === '1';
  } catch {
    return false;
  }
}

function makeEmptyForm(defaultArea: CauseType): TextFormState {
  return {
    title: '',
    area: defaultArea,
    category: 'Tese / Fundamentação',
    reference: '',
    tagsInput: '',
    summary: '',
    externalUrl: '',
    content: '',
    favorite: false,
  };
}

function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAG_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAGS) break;
  }
  return out;
}

function buildCopyPayload(item: LegalText, includeReference: boolean): string {
  if (!includeReference) return item.content;
  const headerParts = [item.title];
  if (item.reference.trim()) headerParts.push(`Referência: ${item.reference.trim()}`);
  return `${headerParts.join('\n')}\n\n${item.content}`;
}

function toPreviewDoc(item: LegalText): CaseDocument {
  return {
    id: item.id,
    ownerId: item.ownerId,
    caseId: '',
    clientName: item.area,
    fileName: item.fileName || `${item.title}.pdf`,
    mimeType: item.mimeType || 'application/pdf',
    sizeBytes: item.sizeBytes ?? 0,
    documentType: item.category,
    detectedName: item.title,
    detectedCpf: '',
    summary: item.summary || '',
    confidence: 'alta',
    matchStatus: 'arquivado',
    matchMethod: 'manual',
    driveFileId: item.driveFileId || '',
    driveWebViewLink: item.driveWebViewLink || '',
    addedDate: item.addedDate,
  };
}

export function LegalTextsView({
  texts,
  analyzingIds,
  uploadingDriveIds,
  onImportPdfs,
  onReanalyze,
  onUploadToDrive,
  onCreate,
  onUpdate,
  onToggleFavorite,
  onDelete,
  onNotify,
}: LegalTextsViewProps) {
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const [areaFilter, setAreaFilter] = useState<AreaFilter>('todas');
  const [categoryFilter, setCategoryFilter] = useState<'todas' | LegalTextCategory>('todas');
  const [search, setSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [autoUploadDrive, setAutoUploadDrive] = useState<boolean>(readAutoDrivePref);
  const [driveConnected, setDriveConnected] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const [connectingDrive, setConnectingDrive] = useState(false);

  const [previewItem, setPreviewItem] = useState<LegalText | null>(null);
  const [readerItemId, setReaderItemId] = useState<string | null>(null);
  const readerItem = useMemo(
    () => (readerItemId ? texts.find((t) => t.id === readerItemId) ?? null : null),
    [readerItemId, texts],
  );
  const setReaderItem = (item: LegalText | null) => setReaderItemId(item ? item.id : null);

  useEffect(() => {
    if (!readerItemId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReaderItemId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readerItemId]);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LegalText | null>(null);
  const [formState, setFormState] = useState<TextFormState>(() => makeEmptyForm('Cível'));
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleConnectDrive() {
    setConnectingDrive(true);
    try {
      await authorizeGoogleDrive(auth.currentUser?.email ?? undefined);
      setDriveConnected(Boolean(getDriveAccessToken()));
      onNotify('Google Drive conectado para salvar os PDFs do acervo.');
    } catch (err) {
      const code = getAuthErrorCode(err);
      if (code === 'auth/popup-closed-by-user') {
        onNotify('Autorização do Google Drive cancelada.');
      } else {
        onNotify(formatAuthErrorMessage(err));
      }
    } finally {
      setConnectingDrive(false);
    }
  }

  function toggleAutoDrive(next: boolean) {
    setAutoUploadDrive(next);
    try {
      window.localStorage.setItem(AUTO_DRIVE_KEY, next ? '1' : '0');
    } catch {
      // Ignora bloqueio de localStorage
    }
    if (next && !getDriveAccessToken()) {
      void handleConnectDrive();
    } else {
      setDriveConnected(Boolean(getDriveAccessToken()));
    }
  }

  async function handlePdfFilesChosen(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (pdfInputRef.current) {
      pdfInputRef.current.value = '';
    }
    setImporting(true);
    try {
      await onImportPdfs(files, autoUploadDrive);
    } finally {
      setDriveConnected(Boolean(getDriveAccessToken()));
      setImporting(false);
    }
  }

  const favoriteCount = useMemo(() => texts.filter((t) => t.favorite).length, [texts]);

  const duplicateKeys = useMemo(() => collectDuplicateKeys(texts), [texts]);
  const duplicateCount = useMemo(
    () => texts.filter((t) => getItemDuplicateReason(t, duplicateKeys) !== null).length,
    [texts, duplicateKeys],
  );

  const countsByArea = useMemo(() => {
    const map = new Map<CauseType, number>();
    for (const area of CAUSE_TYPES) map.set(area, 0);
    for (const t of texts) {
      map.set(t.area, (map.get(t.area) ?? 0) + 1);
    }
    return map;
  }, [texts]);

  const areasWithCounts = useMemo(
    () =>
      CAUSE_TYPES.map((area) => ({ area, count: countsByArea.get(area) ?? 0 })).filter(
        (entry) => entry.count > 0 || entry.area === areaFilter,
      ),
    [countsByArea, areaFilter],
  );

  const filteredTexts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return texts
      .filter((t) => {
        if (areaFilter === 'favoritos') return t.favorite;
        if (areaFilter !== 'todas') return t.area === areaFilter;
        return true;
      })
      .filter((t) => (categoryFilter === 'todas' ? true : t.category === categoryFilter))
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.content.toLowerCase().includes(q) ||
          (t.summary || '').toLowerCase().includes(q) ||
          (t.fileName || '').toLowerCase().includes(q) ||
          t.area.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.reference.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
      });
  }, [texts, areaFilter, categoryFilter, search]);

  const groupedByArea = useMemo(() => {
    if (areaFilter !== 'todas' || search.trim().length > 0 || categoryFilter !== 'todas') {
      return null;
    }
    const groups: Array<{ area: CauseType; items: LegalText[] }> = [];
    for (const area of CAUSE_TYPES) {
      const items = filteredTexts.filter((t) => t.area === area);
      if (items.length > 0) {
        groups.push({ area, items });
      }
    }
    return groups;
  }, [filteredTexts, areaFilter, search, categoryFilter]);

  function openCreateModal() {
    const preferredArea: CauseType =
      areaFilter !== 'todas' && areaFilter !== 'favoritos' ? areaFilter : 'Cível';
    setEditingItem(null);
    setFormState(makeEmptyForm(preferredArea));
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(item: LegalText) {
    setReaderItem(null);
    setEditingItem(item);
    setFormState({
      title: item.title,
      area: item.area,
      category: item.category,
      reference: item.reference,
      tagsInput: item.tags.join(', '),
      summary: item.summary || '',
      externalUrl: item.externalUrl,
      content: item.content,
      favorite: item.favorite,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function handleCopy(item: LegalText, includeReference = false) {
    try {
      await navigator.clipboard.writeText(buildCopyPayload(item, includeReference));
      const key = includeReference ? `${item.id}_ref` : item.id;
      setCopiedId(key);
      onNotify(
        includeReference
          ? 'Texto e referência copiados.'
          : 'Texto copiado para a área de transferência.',
      );
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Abra o texto para selecionar.');
    }
  }

  async function handleToggleFav(item: LegalText) {
    setBusyId(item.id);
    try {
      await onToggleFavorite(item.id, !item.favorite);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete(textId: string) {
    setBusyId(textId);
    try {
      await onDelete(textId);
      setConfirmDeleteId(null);
      setReaderItemId((curr) => (curr === textId ? null : curr));
      setPreviewItem((curr) => (curr && curr.id === textId ? null : curr));
    } finally {
      setBusyId(null);
    }
  }

  async function handleImportTextFile(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    if (importFileRef.current) {
      importFileRef.current.value = '';
    }
    try {
      const rawText = await file.text();
      if (!rawText.trim()) {
        setFormError('O arquivo selecionado está vazio.');
        return;
      }
      const baseTitle = file.name.replace(/\.(txt|md|rtf)$/i, '').replace(/[_-]+/g, ' ').trim();
      setFormState((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : baseTitle.slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE),
        content: rawText.slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT),
      }));
      setFormError(null);
    } catch {
      setFormError('Não foi possível ler o arquivo de texto.');
    }
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    const title = formState.title.trim();
    const content = formState.content.trim();
    const externalUrl = formState.externalUrl.trim();

    if (title.length < SCHEMA_LIMITS.MIN_LEGAL_TEXT_TITLE) {
      setFormError('Informe um título com pelo menos 2 caracteres.');
      return;
    }
    if (!content) {
      setFormError('Cole ou digite o conteúdo ou resumo do texto jurídico.');
      return;
    }
    if (externalUrl && !SCHEMA_LIMITS.URL_PATTERN.test(externalUrl)) {
      setFormError('O link externo deve começar com http:// ou https://');
      return;
    }

    const payload: LegalTextInput = {
      title,
      area: formState.area,
      category: formState.category,
      content,
      reference: formState.reference.trim(),
      tags: parseTagsInput(formState.tagsInput),
      summary: formState.summary.trim(),
      externalUrl,
      favorite: formState.favorite,
    };

    setSavingForm(true);
    setFormError(null);
    try {
      if (editingItem) {
        await onUpdate(editingItem.id, payload);
      } else {
        await onCreate(payload);
      }
      setFormOpen(false);
      setEditingItem(null);
    } catch {
      setFormError('Não foi possível salvar o texto agora. Tente novamente.');
    } finally {
      setSavingForm(false);
    }
  }

  function renderCard(item: LegalText) {
    const isDeleting = confirmDeleteId === item.id;
    const isCopied = copiedId === item.id;
    const isAnalyzing = analyzingIds.includes(item.id);
    const isUploadingDrive = uploadingDriveIds.includes(item.id);
    const hasPdf = Boolean(item.fileName);
    const preview = (item.summary || item.content).replace(/\s+/g, ' ').trim();
    const safeLink = safeExternalUrl(item.externalUrl);
    const safeDriveLink = safeExternalUrl(item.driveWebViewLink || '');
    const dupReason = getItemDuplicateReason(item, duplicateKeys);

    return (
      <article
        key={item.id}
        className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 transition-colors hover:border-slate-300"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {hasPdf && (
              <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-4 h-4 text-blue-700" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="text-sm sm:text-[15px] font-semibold text-slate-900 leading-snug break-words">
                {item.title}
              </h3>
              <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span className="font-medium text-slate-700">{item.area}</span>
                <span aria-hidden="true">·</span>
                <span>{item.category}</span>
                {hasPdf && item.sizeBytes ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {getFileFormatLabel(item.fileName, item.mimeType)} {formatBytes(String(item.sizeBytes))}
                    </span>
                  </>
                ) : null}
                {item.reference && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[240px]">{item.reference}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatDateBr(item.addedDate)}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busyId === item.id}
            onClick={() => void handleToggleFav(item)}
            aria-label={item.favorite ? `Remover ${item.title} dos favoritos` : `Favoritar ${item.title}`}
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Star
              className={`w-4 h-4 ${
                item.favorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
              }`}
            />
          </button>
        </div>

        {dupReason && (
          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
            <span>
              {dupReason === 'hash' ? (
                <>
                  <strong>Duplicado confirmado (SHA-256):</strong> existe outro arquivo com conteúdo exatamente idêntico neste acervo.
                </>
              ) : (
                <>
                  <strong>Possível duplicado (mesmo nome e tamanho):</strong> revise se é cópia repetida de um registro anterior à impressão digital SHA-256.
                </>
              )}
            </span>
          </p>
        )}

        {isAnalyzing ? (
          <div className="flex items-center gap-2 text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2.5">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              Lendo {getFileFormatLabel(item.fileName, item.mimeType)} para identificar assunto, área do Direito e nomear automaticamente...
            </span>
          </div>
        ) : (
          <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed line-clamp-3">
            {preview}
          </p>
        )}

        {hasPdf && item.fileName && (
          <p className="text-[11px] text-slate-400 truncate">
            Arquivo original: {item.fileName}
          </p>
        )}

        {item.tags.length > 0 && (
          <p className="text-[11px] text-slate-500">
            {item.tags.join(' · ')}
          </p>
        )}

        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
          {hasPdf && (
            <button
              type="button"
              onClick={() => setPreviewItem(item)}
              className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-blue-700" />
              {`Ver ${getFileFormatLabel(item.fileName, item.mimeType)}`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setReaderItem(item)}
            className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-slate-600" />
            {hasPdf ? 'Resumo / texto' : 'Ler texto'}
          </button>

          <button
            type="button"
            onClick={() => void handleCopy(item, false)}
            className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-blue-700" />
                Copiar
              </>
            )}
          </button>

          {hasPdf && (
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => void onReanalyze(item)}
              className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${isAnalyzing ? 'animate-spin' : ''}`} />
              Identificar
            </button>
          )}

          {hasPdf && safeDriveLink ? (
            <a
              href={safeDriveLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Drive
            </a>
          ) : hasPdf ? (
            <button
              type="button"
              disabled={isUploadingDrive}
              onClick={() => {
                void onUploadToDrive(item).finally(() => {
                  setDriveConnected(Boolean(getDriveAccessToken()));
                });
              }}
              className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {isUploadingDrive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5 text-blue-700" />
              )}
              {isUploadingDrive ? 'Enviando...' : 'Salvar no Drive'}
            </button>
          ) : null}

          {safeLink && (
            <a
              href={safeLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Fonte
            </a>
          )}

          <button
            type="button"
            onClick={() => openEditModal(item)}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Editar
          </button>

          {isDeleting ? (
            <div className="flex items-center gap-1.5 sm:ml-auto">
              <button
                type="button"
                disabled={busyId === item.id}
                onClick={() => void handleConfirmDelete(item.id)}
                className="min-h-[34px] px-3 py-1 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(item.id)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-xl sm:ml-auto whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="space-y-5">
      {/* Zona de upload de PDFs com identificação e nomeação automática */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handlePdfFilesChosen(e.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-5 transition-colors ${
          isDragging ? 'border-blue-600 bg-blue-50/70' : 'border-slate-200 bg-slate-50/50'
        }`}
      >
        <input
          ref={pdfInputRef}
          type="file"
          multiple
          accept={ACERVO_ACCEPT_ATTR}
          className="hidden"
          onChange={(e) => void handlePdfFilesChosen(e.target.files)}
        />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Enviar arquivos para o Acervo Jurídico
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              Envie ou arraste arquivos em <strong>PDF, Word (.doc/.docx) ou Excel (.xls/.xlsx)</strong>. O sistema{' '}
              <strong>detecta o formato, lê o conteúdo, nomeia automaticamente</strong>, classifica pela{' '}
              <strong>área do Direito</strong> e <strong>bloqueia envios duplicados</strong> por impressão digital (SHA-256) — separado da <strong>Biblioteca Dados Clientes</strong>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={importing}
              onClick={() => pdfInputRef.current?.click()}
              className="btn-primary-3d min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {importing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Enviar arquivos
                </>
              )}
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="btn-soft-3d min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-slate-600" />
              Texto manual
            </button>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none min-w-0">
            <input
              type="checkbox"
              checked={autoUploadDrive}
              onChange={(e) => toggleAutoDrive(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 shrink-0"
            />
            <span className="leading-relaxed">
              <strong>Salvar cópia automaticamente no Google Drive</strong> (pasta Acervo Jurídico por área) para abrir os PDFs em qualquer celular ou computador.
            </span>
          </label>

          {driveConnected ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap shrink-0">
              <Check className="w-3.5 h-3.5" />
              Drive conectado
            </span>
          ) : (
            <button
              type="button"
              disabled={connectingDrive}
              onClick={() => void handleConnectDrive()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {connectingDrive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              Conectar Google Drive
            </button>
          )}
        </div>
      </section>

      {/* Busca e filtro por categoria */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar título, resumo, súmula, nome do PDF ou palavra-chave..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'todas' | LegalTextCategory)}
          aria-label="Filtrar por tipo de texto"
          className="min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600 sm:w-56 shrink-0"
        >
          <option value="todas">Todos os tipos</option>
          {LEGAL_TEXT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Catálogo interativo por área */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filtrar por área do Direito">
        <button
          type="button"
          role="tab"
          aria-selected={areaFilter === 'todas'}
          onClick={() => setAreaFilter('todas')}
          className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            areaFilter === 'todas'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          Todas as áreas{' '}
          <span className={`font-mono tabular-nums ml-0.5 ${areaFilter === 'todas' ? 'text-slate-200' : 'text-slate-400'}`}>
            {texts.length}
          </span>
        </button>

        {favoriteCount > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={areaFilter === 'favoritos'}
            onClick={() => setAreaFilter('favoritos')}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              areaFilter === 'favoritos'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${areaFilter === 'favoritos' ? 'fill-amber-300 text-amber-300' : 'text-amber-500'}`} />
            Favoritos{' '}
            <span className={`font-mono tabular-nums ${areaFilter === 'favoritos' ? 'text-slate-200' : 'text-slate-400'}`}>
              {favoriteCount}
            </span>
          </button>
        )}

        {areasWithCounts.map(({ area, count }) => {
          const active = areaFilter === area;
          return (
            <button
              key={area}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setAreaFilter(area)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {area}{' '}
              <span className={`font-mono tabular-nums ml-0.5 ${active ? 'text-slate-200' : 'text-slate-400'}`}>
                {count}
              </span>
            </button>
          );
        })}

        {texts.length > 0 && (
          <select
            value={
              areaFilter !== 'todas' && areaFilter !== 'favoritos' ? areaFilter : ''
            }
            onChange={(e) => {
              const val = e.target.value as CauseType | '';
              setAreaFilter(val || 'todas');
            }}
            aria-label="Ir para outra área"
            className="min-h-[36px] px-2.5 py-1 text-xs bg-white text-slate-600 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            <option value="">Ir para área...</option>
            {CAUSE_TYPES.map((area) => (
              <option key={area} value={area}>
                {area} ({countsByArea.get(area) ?? 0})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Auditoria de duplicatas já existentes */}
      {duplicateCount > 0 && (
        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Auditoria de duplicatas:</strong>{' '}
            {duplicateCount}{' '}
            {duplicateCount === 1 ? 'arquivo sinalizado' : 'arquivos sinalizados'} com cópia repetida já salva no acervo. Novos envios duplicados são bloqueados automaticamente — revise e exclua as cópias extras se desejar.
          </p>
        </div>
      )}

      {/* Lista / agrupamento por área */}
      {filteredTexts.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-3 bg-white">
          <BookOpen className="w-7 h-7 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-800">
              {texts.length === 0
                ? 'Seu acervo jurídico ainda está vazio'
                : 'Nenhum texto encontrado com esses filtros'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              {texts.length === 0
                ? 'Envie seus PDFs jurídicos acima para o sistema identificar do que se tratam, nomear e organizar tudo automaticamente por área.'
                : 'Tente limpar a busca ou escolher outra área/tipo acima.'}
            </p>
          </div>
          {texts.length === 0 ? (
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="btn-primary-3d min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Enviar primeiro PDF
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAreaFilter('todas');
                setCategoryFilter('todas');
                setSearch('');
              }}
              className="btn-soft-3d min-h-[38px] inline-flex items-center px-4 py-1.5 text-xs font-medium cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : groupedByArea ? (
        <div className="space-y-7">
          {groupedByArea.map(({ area, items }) => (
            <section key={area} className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  {area}{' '}
                  <span className="font-mono text-xs font-normal text-slate-500 tabular-nums ml-1">
                    {items.length} {items.length === 1 ? 'texto' : 'textos'}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => setAreaFilter(area)}
                  className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Filtrar área
                </button>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                {items.map(renderCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {filteredTexts.map(renderCard)}
        </div>
      )}

      {/* Visualizador de PDF */}
      {previewItem && (
        <DocumentPreviewModal
          doc={toPreviewDoc(previewItem)}
          onClose={() => setPreviewItem(null)}
        />
      )}

      {/* Modal de leitura confortável (resumo e texto extraído) */}
      {readerItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-6 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-text-reader-title"
          onClick={() => setReaderItem(null)}
        >
          <div
            className="bg-white w-full max-w-3xl max-h-[90vh] rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h2
                  id="legal-text-reader-title"
                  className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug break-words"
                >
                  {readerItem.title}
                </h2>
                <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-medium text-slate-700">{readerItem.area}</span>
                  <span aria-hidden="true">·</span>
                  <span>{readerItem.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatDateBr(readerItem.addedDate)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReaderItem(null)}
                aria-label="Fechar leitura"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
              {readerItem.summary && (
                <div className="rounded-xl bg-blue-50/70 border border-blue-200 px-4 py-3 text-xs text-blue-950 leading-relaxed">
                  <span className="font-semibold">Resumo: </span>
                  {readerItem.summary}
                </div>
              )}

              {readerItem.reference && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Referência / fonte: </span>
                  {readerItem.reference}
                </div>
              )}

              {analyzingIds.includes(readerItem.id) ? (
                <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 text-xs text-blue-900 flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                  <span>
                    Lendo e identificando o {getFileFormatLabel(readerItem.fileName, readerItem.mimeType)} automaticamente... Assim que terminar, o título, a área e o resumo aparecem aqui.
                  </span>
                </div>
              ) : readerItem.fileName &&
                (readerItem.content.trim() === 'Aguardando leitura automática do PDF...' ||
                  readerItem.content.trim() === 'Aguardando leitura automática do arquivo...') ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3.5 text-xs text-amber-950 space-y-2.5">
                  <p className="leading-relaxed">
                    A leitura automática deste arquivo ({getFileFormatLabel(readerItem.fileName, readerItem.mimeType)}) ainda não foi concluída. Você pode tentar identificar novamente agora ou abrir o arquivo original.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onReanalyze(readerItem)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Identificar agora
                  </button>
                </div>
              ) : (
                <div className="text-[15px] text-slate-800 leading-7 whitespace-pre-wrap break-words font-sans max-w-[75ch]">
                  {readerItem.content}
                </div>
              )}

              {readerItem.tags.length > 0 && (
                <p className="pt-3 border-t border-slate-100 text-xs text-slate-500">
                  Palavras-chave: {readerItem.tags.join(' · ')}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(readerItem, false)}
                className="btn-primary-3d min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === readerItem.id ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar texto
                  </>
                )}
              </button>

              {readerItem.fileName && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = readerItem;
                      setReaderItem(null);
                      setPreviewItem(target);
                    }}
                    className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-blue-700" />
                    Abrir PDF
                  </button>

                  <button
                    type="button"
                    disabled={analyzingIds.includes(readerItem.id)}
                    onClick={() => void onReanalyze(readerItem)}
                    className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {analyzingIds.includes(readerItem.id) ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                    )}
                    {analyzingIds.includes(readerItem.id) ? 'Identificando...' : 'Identificar'}
                  </button>
                </>
              )}

              {readerItem.reference && (
                <button
                  type="button"
                  onClick={() => void handleCopy(readerItem, true)}
                  className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-600" />
                  Copiar c/ referência
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleFav(readerItem)}
                className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    readerItem.favorite ? 'fill-amber-400 text-amber-500' : 'text-slate-500'
                  }`}
                />
                {readerItem.favorite ? 'Favorito' : 'Favoritar'}
              </button>

              <button
                type="button"
                onClick={() => openEditModal(readerItem)}
                className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 sm:ml-auto cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-slate-600" />
                Editar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de cadastro / edição */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-6 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-text-form-title"
          onClick={() => {
            if (!savingForm) setFormOpen(false);
          }}
        >
          <form
            onSubmit={(e) => void handleSubmitForm(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl max-h-[92vh] rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2
                id="legal-text-form-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900"
              >
                {editingItem ? 'Editar item do acervo' : 'Novo texto no acervo'}
              </h2>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => setFormOpen(false)}
                aria-label="Fechar formulário"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-title">
                  Título / Nome no acervo *
                </label>
                <input
                  id="lt-title"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE}
                  value={formState.title}
                  onChange={(e) => setFormState((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex.: Tese de dano moral por negativação indevida"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-area">
                    Área do Direito *
                  </label>
                  <select
                    id="lt-area"
                    value={formState.area}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, area: e.target.value as CauseType }))
                    }
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  >
                    {CAUSE_TYPES.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-category">
                    Tipo de texto *
                  </label>
                  <select
                    id="lt-category"
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        category: e.target.value as LegalTextCategory,
                      }))
                    }
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  >
                    {LEGAL_TEXT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-summary">
                  Resumo curto (opcional)
                </label>
                <input
                  id="lt-summary"
                  type="text"
                  maxLength={SCHEMA_LIMITS.MAX_LEGAL_TEXT_SUMMARY}
                  value={formState.summary}
                  onChange={(e) => setFormState((p) => ({ ...p, summary: e.target.value }))}
                  placeholder="Do que trata este arquivo e quando utilizá-lo..."
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-ref">
                    Referência / fundamentação (opcional)
                  </label>
                  <input
                    id="lt-ref"
                    type="text"
                    maxLength={SCHEMA_LIMITS.MAX_LEGAL_TEXT_REFERENCE}
                    value={formState.reference}
                    onChange={(e) => setFormState((p) => ({ ...p, reference: e.target.value }))}
                    placeholder="Ex.: STJ, Súmula 385 · Art. 186 do CC"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-tags">
                    Palavras-chave (separadas por vírgula)
                  </label>
                  <input
                    id="lt-tags"
                    type="text"
                    value={formState.tagsInput}
                    onChange={(e) => setFormState((p) => ({ ...p, tagsInput: e.target.value }))}
                    placeholder="Ex.: dano moral, tutela, liminar"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-url">
                  Link externo da fonte ou legislação (opcional)
                </label>
                <input
                  id="lt-url"
                  type="url"
                  maxLength={SCHEMA_LIMITS.MAX_PROCESS_URL}
                  value={formState.externalUrl}
                  onChange={(e) => setFormState((p) => ({ ...p, externalUrl: e.target.value }))}
                  placeholder="https://www.planalto.gov.br/..."
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-700" htmlFor="lt-content">
                    Conteúdo / trechos principais *
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      ref={importFileRef}
                      type="file"
                      accept=".txt,.md,text/plain"
                      className="hidden"
                      onChange={(e) => void handleImportTextFile(e.target.files)}
                    />
                    <button
                      type="button"
                      onClick={() => importFileRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      Importar .txt
                    </button>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formState.content.length.toLocaleString('pt-BR')} /{' '}
                      {SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT.toLocaleString('pt-BR')}
                    </span>
                  </div>
                </div>
                <textarea
                  id="lt-content"
                  required
                  rows={8}
                  maxLength={SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT}
                  value={formState.content}
                  onChange={(e) => setFormState((p) => ({ ...p, content: e.target.value }))}
                  placeholder="Cole ou escreva aqui a tese, cláusula, trecho de jurisprudência ou modelo de peça..."
                  className="w-full px-3.5 py-3 text-sm bg-white border border-slate-300 rounded-xl leading-relaxed focus:outline-none focus:border-blue-600 resize-y"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formState.favorite}
                  onChange={(e) => setFormState((p) => ({ ...p, favorite: e.target.checked }))}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>Destacar nos favoritos (aparece primeiro na lista)</span>
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={savingForm}
                onClick={() => setFormOpen(false)}
                className="btn-soft-3d min-h-[40px] px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="btn-primary-3d min-h-[40px] px-5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {savingForm
                  ? 'Salvando...'
                  : editingItem
                    ? 'Salvar alterações'
                    : 'Salvar no acervo'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
