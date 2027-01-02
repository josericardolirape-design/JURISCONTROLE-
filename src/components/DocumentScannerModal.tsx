import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  ImagePlus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AUTHORIZED_EMAIL,
  authorizeGoogleDrive,
  getDriveAccessToken,
  getDriveAccountEmail,
} from '../lib/firebase';
import { getTodayIso, safeExternalUrl } from '../lib/legalUtils';
import {
  buildPdfFromJpegPages,
  readFileAsDataUrl,
  renderProcessedScan,
  triggerBlobDownload,
  type ScanFilterMode,
  type ScannedPage,
} from '../lib/pdfScannerUtils';
import {
  DEFAULT_DRIVE_FOLDER_NAME,
  deleteDriveFile,
  extractDriveFolderId,
  formatBytes,
  listDriveScans,
  uploadFileToDrive,
  type DriveFileItem,
} from '../services/driveService';
import type { LegalCase } from '../types/legal';

const FOLDER_PREF_KEY = 'juriscontrole_drive_folder_id';

interface DocumentScannerModalProps {
  cases: LegalCase[];
  initialCaseId?: string | null;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function DocumentScannerModal({
  cases,
  initialCaseId,
  onClose,
  onNotify,
}: DocumentScannerModalProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedCaseId, setSelectedCaseId] = useState(initialCaseId ?? '');
  const [docTitle, setDocTitle] = useState('Documento');
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [attachedPdf, setAttachedPdf] = useState<{ blob: Blob; name: string } | null>(null);
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadedLink, setUploadedLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [driveConnected, setDriveConnected] = useState(Boolean(getDriveAccessToken()));
  const [driveEmail, setDriveEmail] = useState<string | null>(getDriveAccountEmail());
  const [connectingDrive, setConnectingDrive] = useState(false);

  const [showFolderConfig, setShowFolderConfig] = useState(false);
  const [customFolderId, setCustomFolderId] = useState(() => {
    try {
      return localStorage.getItem(FOLDER_PREF_KEY) || '';
    } catch {
      return '';
    }
  });

  const [recentFiles, setRecentFiles] = useState<DriveFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<DriveFileItem | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);

  const buildFilename = useCallback(() => {
    if (attachedPdf) return attachedPdf.name;
    const legalCase = cases.find((c) => c.id === selectedCaseId);
    const slug = (text: string) =>
      text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
    const clientPart = legalCase ? `${slug(legalCase.clientName)}_` : '';
    const titlePart = slug(docTitle || 'Documento') || 'Documento';
    return `${clientPart}${titlePart}_${getTodayIso()}.pdf`;
  }, [attachedPdf, cases, selectedCaseId, docTitle]);

  const loadRecentFiles = useCallback(
    async (folderIdOverride?: string) => {
      if (!getDriveAccessToken()) return;
      setLoadingFiles(true);
      try {
        const files = await listDriveScans(folderIdOverride ?? customFolderId);
        setRecentFiles(files);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_REQUIRED') {
          setDriveConnected(false);
          setDriveEmail(null);
        }
      } finally {
        setLoadingFiles(false);
      }
    },
    [customFolderId],
  );

  useEffect(() => {
    if (driveConnected) {
      void loadRecentFiles();
    }
  }, [driveConnected, loadRecentFiles]);

  async function handleConnectDrive() {
    setConnectingDrive(true);
    setError(null);
    try {
      const res = await authorizeGoogleDrive(AUTHORIZED_EMAIL);
      setDriveConnected(true);
      setDriveEmail(res.email);
      onNotify(`Google Drive conectado${res.email ? `: ${res.email}` : ''}.`);
      await loadRecentFiles();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setError('Não foi possível conectar ao Google Drive. Permita pop-ups e tente novamente.');
      }
    } finally {
      setConnectingDrive(false);
    }
  }

  function handleSaveFolderId(val: string) {
    const extracted = extractDriveFolderId(val);
    setCustomFolderId(extracted);
    try {
      if (extracted) localStorage.setItem(FOLDER_PREF_KEY, extracted);
      else localStorage.removeItem(FOLDER_PREF_KEY);
    } catch {
      // ignore storage quota errors
    }
  }

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setUploadedLink(null);
    setProcessing(true);

    try {
      const MAX_SCAN_PDF_BYTES = 25 * 1024 * 1024;
      const MAX_SCAN_IMAGE_BYTES = 20 * 1024 * 1024;
      const files = Array.from(fileList);
      const pdfFile = files.find((f) => f.type === 'application/pdf');
      if (pdfFile) {
        if (pdfFile.size > MAX_SCAN_PDF_BYTES) {
          setError('O PDF excede o limite de 25 MB. Comprima o arquivo antes de anexar.');
          return;
        }
        setPages([]);
        setAttachedPdf({ blob: pdfFile, name: pdfFile.name });
        return;
      }

      setAttachedPdf(null);
      const added: ScannedPage[] = [];
      let skippedLarge = 0;
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue;
        if (file.size > MAX_SCAN_IMAGE_BYTES) {
          skippedLarge += 1;
          continue;
        }
        const rawDataUrl = await readFileAsDataUrl(file);
        const processed = await renderProcessedScan(rawDataUrl, 0, 'documento');
        added.push({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          rawDataUrl,
          rotation: 0,
          filter: 'documento',
          processedDataUrl: processed.dataUrl,
          width: processed.width,
          height: processed.height,
        });
      }
      if (added.length === 0) {
        setError(
          skippedLarge > 0
            ? 'A(s) imagem(ns) selecionada(s) excede(m) o limite de 20 MB cada.'
            : 'Selecione uma foto da câmera, imagem ou arquivo PDF.',
        );
      } else {
        setPages((prev) => [...prev, ...added]);
        if (skippedLarge > 0) {
          setError(`${skippedLarge} imagem(ns) ignorada(s) por exceder 20 MB.`);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar documento.');
    } finally {
      setProcessing(false);
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function updatePage(pageId: string, nextRotation: number, nextFilter: ScanFilterMode) {
    const target = pages.find((p) => p.id === pageId);
    if (!target) return;
    setProcessing(true);
    try {
      const processed = await renderProcessedScan(target.rawDataUrl, nextRotation, nextFilter);
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId
            ? {
                ...p,
                rotation: nextRotation,
                filter: nextFilter,
                processedDataUrl: processed.dataUrl,
                width: processed.width,
                height: processed.height,
              }
            : p,
        ),
      );
    } finally {
      setProcessing(false);
    }
  }

  function removePage(pageId: string) {
    setPages((prev) => prev.filter((p) => p.id !== pageId));
  }

  function buildFinalBlob(): { blob: Blob; filename: string } {
    const filename = buildFilename();
    if (attachedPdf) {
      return { blob: attachedPdf.blob, filename };
    }
    const blob = buildPdfFromJpegPages(
      pages.map((p) => ({ dataUrl: p.processedDataUrl, width: p.width, height: p.height })),
    );
    return { blob, filename };
  }

  function handleDownloadPdf() {
    if (pages.length === 0 && !attachedPdf) return;
    const { blob, filename } = buildFinalBlob();
    triggerBlobDownload(blob, filename);
    onNotify('PDF gerado e baixado.');
  }

  async function handleUploadToDrive() {
    if (pages.length === 0 && !attachedPdf) return;
    setError(null);
    setUploadedLink(null);

    if (!getDriveAccessToken()) {
      await handleConnectDrive();
      if (!getDriveAccessToken()) return;
    }

    setUploading(true);
    try {
      const { blob, filename } = buildFinalBlob();
      const uploaded = await uploadFileToDrive({
        blob,
        filename,
        mimeType: 'application/pdf',
        customFolderId,
      });
      setUploadedLink(uploaded.webViewLink || null);
      setPages([]);
      setAttachedPdf(null);
      onNotify(`Salvo no Google Drive: ${uploaded.name}`);
      await loadRecentFiles();
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_AUTH_REQUIRED') {
        setDriveConnected(false);
        setDriveEmail(null);
        setError('A conexão com o Google Drive expirou. Clique em conectar novamente.');
      } else {
        setError(
          err instanceof Error
            ? `Não foi possível enviar ao Drive: ${err.message}`
            : 'Erro ao enviar arquivo para o Google Drive.',
        );
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirmDeleteDriveFile() {
    if (!confirmDeleteFile) return;
    setDeletingFileId(confirmDeleteFile.id);
    setError(null);
    try {
      await deleteDriveFile(confirmDeleteFile.id);
      setConfirmDeleteFile(null);
      onNotify('Arquivo removido do Google Drive.');
      await loadRecentFiles();
    } catch (err) {
      if (err instanceof Error && err.message === 'DRIVE_AUTH_REQUIRED') {
        setDriveConnected(false);
        setDriveEmail(null);
      }
      setError('Não foi possível excluir o arquivo do Drive.');
    } finally {
      setDeletingFileId(null);
    }
  }

  const hasContent = pages.length > 0 || Boolean(attachedPdf);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/35 sm:p-4 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Digitalizar documento"
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header limpo */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              Digitalizar documento
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Converte fotos em PDF e envia para o Google Drive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar digitalizador"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Conteúdo rolável */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Status discreto do Google Drive */}
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">
                  Destino: Google Drive
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {driveConnected
                    ? `Conectado como ${driveEmail || AUTHORIZED_EMAIL}`
                    : `Conta exclusiva: ${AUTHORIZED_EMAIL}`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowFolderConfig((v) => !v)}
                  className="text-[11px] font-medium text-slate-600 hover:text-slate-900 underline whitespace-nowrap cursor-pointer"
                >
                  Pasta
                </button>
                <button
                  type="button"
                  onClick={() => void handleConnectDrive()}
                  disabled={connectingDrive}
                  className="btn-soft-3d min-h-[34px] px-3 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  {connectingDrive
                    ? 'Conectando...'
                    : driveConnected
                      ? 'Trocar conta'
                      : 'Conectar Drive'}
                </button>
              </div>
            </div>

            {showFolderConfig && (
              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-600">
                  Link ou ID de pasta de {AUTHORIZED_EMAIL} (opcional)
                </label>
                <input
                  type="text"
                  value={customFolderId}
                  onChange={(e) => handleSaveFolderId(e.target.value)}
                  placeholder={`Deixe vazio para usar "${DEFAULT_DRIVE_FOLDER_NAME}"`}
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Todos os arquivos enviados são salvos exclusivamente no Google Drive de {AUTHORIZED_EMAIL}.
                </p>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {safeExternalUrl(uploadedLink || '') && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                Documento salvo com sucesso no Google Drive.
              </span>
              <a
                href={safeExternalUrl(uploadedLink || '')!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline whitespace-nowrap"
              >
                Abrir no Drive
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          {/* Inputs ocultos para câmera e galeria */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />

          {/* Botões principais de captura */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={processing || uploading}
              className="btn-primary-3d min-h-[52px] px-4 py-3 flex items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Câmera</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processing || uploading}
              className="btn-soft-3d min-h-[52px] px-4 py-3 flex items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span>Galeria / PDF</span>
            </button>
          </div>

          {/* Vinculação ao processo e nome */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vincular ao cliente (opcional)
              </label>
              <select
                value={selectedCaseId}
                onChange={(e) => setSelectedCaseId(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
              >
                <option value="">Sem vínculo específico</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.clientName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipo do documento
              </label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Ex.: Procuração, RG, Comprovante"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Prévia de PDF anexado ou páginas escaneadas */}
          {attachedPdf && (
            <div className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="w-6 h-6 text-blue-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{attachedPdf.name}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    PDF pronto · {formatBytes(String(attachedPdf.blob.size))}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedPdf(null)}
                aria-label="Remover PDF"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}

          {pages.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700">
                  Páginas digitalizadas ({pages.length})
                </p>
                <p className="text-[11px] text-slate-500 font-mono truncate max-w-[220px]">
                  {buildFilename()}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {pages.map((page, idx) => (
                  <div
                    key={page.id}
                    className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-white"
                  >
                    <div className="aspect-[3/4] bg-slate-50 rounded-lg overflow-hidden border border-slate-100 flex items-center justify-center">
                      <img
                        src={page.processedDataUrl}
                        alt={`Página ${idx + 1} digitalizada`}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                        {(
                          [
                            ['original', 'Cor'],
                            ['documento', 'Doc'],
                            ['pb', 'P&B'],
                          ] as const
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => void updatePage(page.id, page.rotation, mode)}
                            className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                              page.filter === mode
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-500 hover:text-slate-900'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            void updatePage(page.id, (page.rotation + 90) % 360, page.filter)
                          }
                          aria-label="Girar página"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePage(page.id)}
                          aria-label="Remover página"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Lista recente no Google Drive */}
          {driveConnected && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5" />
                  Digitalizações recentes no Drive
                </h3>
                {loadingFiles && <span className="text-[11px] text-slate-400">Atualizando...</span>}
              </div>

              {recentFiles.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  Nenhum arquivo enviado por este aplicativo ainda.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {recentFiles.slice(0, 6).map((file) => (
                    <div
                      key={file.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 truncate">{file.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {formatBytes(file.size)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {safeExternalUrl(file.webViewLink || '') && (
                          <a
                            href={safeExternalUrl(file.webViewLink || '')!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 text-blue-700 font-medium hover:underline whitespace-nowrap"
                          >
                            Abrir
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFile(file)}
                          aria-label={`Excluir ${file.name} do Drive`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Confirmação explícita para excluir do Drive */}
          {confirmDeleteFile && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-red-900 font-medium">
                Excluir &ldquo;{confirmDeleteFile.name}&rdquo; do Google Drive? Esta ação não pode ser desfeita.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFile(null)}
                  className="btn-soft-3d px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingFileId)}
                  onClick={() => void handleConfirmDeleteDriveFile()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {deletingFileId ? 'Excluindo...' : 'Confirmar exclusão'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé de ações */}
        <div className="px-5 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-end gap-2.5 safe-bottom">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!hasContent || processing}
            className="btn-soft-3d min-h-[44px] px-4 py-2 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Baixar PDF
          </button>

          <button
            type="button"
            onClick={() => void handleUploadToDrive()}
            disabled={!hasContent || processing || uploading}
            className="btn-emerald-3d min-h-[44px] px-5 py-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <CloudUpload className="w-4 h-4" />
            {uploading ? 'Enviando...' : 'Salvar no Drive'}
          </button>
        </div>
      </div>
    </div>
  );
}
