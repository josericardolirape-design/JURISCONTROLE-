import { useState } from 'react';
import {
  CloudUpload,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  Library,
  Loader2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { formatDateBr, safeExternalUrl } from '../lib/legalUtils';
import { formatBytes } from '../services/driveService';
import type { CaseDocument } from '../types/legal';
import { DocumentPreviewModal } from './DocumentPreviewModal';

interface CaseDocumentsPanelProps {
  documents: CaseDocument[];
  uploadingDriveDocIds: string[];
  onUploadToDrive: (doc: CaseDocument) => Promise<void>;
  onUnassignDocument: (doc: CaseDocument) => Promise<void>;
  onDeleteDocument: (doc: CaseDocument) => Promise<void>;
  onOpenLibrary: () => void;
}

export function CaseDocumentsPanel({
  documents,
  uploadingDriveDocIds,
  onUploadToDrive,
  onUnassignDocument,
  onDeleteDocument,
  onOpenLibrary,
}: CaseDocumentsPanelProps) {
  const [previewDoc, setPreviewDoc] = useState<CaseDocument | null>(null);

  return (
    <section className="space-y-3 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-500">
          Documentos do processo ({documents.length})
        </h3>
        <button
          type="button"
          onClick={onOpenLibrary}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
        >
          <Library className="w-3.5 h-3.5" />
          Adicionar na Biblioteca Dados Clientes
        </button>
      </div>

      {documents.length === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-xl p-4 text-xs text-slate-500 leading-relaxed">
          Nenhum documento vinculado a este processo. Envie arquivos pela{' '}
          <button
            type="button"
            onClick={onOpenLibrary}
            className="font-semibold text-blue-700 underline cursor-pointer"
          >
            Biblioteca Dados Clientes
          </button>{' '}
          para conferir o CPF automaticamente e evitar erro de pasta.
        </div>
      ) : (
        <div className="space-y-2">
          {documents.map((doc) => {
            const isImage = (doc.mimeType || '').toLowerCase().startsWith('image/');
            const isUploading = uploadingDriveDocIds.includes(doc.id);
            const safeDriveLink = safeExternalUrl(doc.driveWebViewLink);
            return (
              <div
                key={doc.id}
                className="border border-slate-200 rounded-xl p-3 bg-white space-y-2"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {isImage ? (
                    <FileImage className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  ) : (
                    <FileText className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 break-words">
                      {doc.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {doc.documentType || 'Documento'}
                      {doc.sizeBytes > 0 ? ` · ${formatBytes(String(doc.sizeBytes))}` : ''}
                      {' · '}
                      <span className="font-mono tabular-nums">{formatDateBr(doc.addedDate)}</span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="btn-soft-3d min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-600" />
                    Abrir
                  </button>

                  {safeDriveLink ? (
                    <a
                      href={safeDriveLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-soft-3d min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Drive
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => void onUploadToDrive(doc)}
                      className="btn-soft-3d min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      {isUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                      ) : (
                        <CloudUpload className="w-3.5 h-3.5 text-blue-700" />
                      )}
                      {isUploading ? 'Enviando' : 'Drive'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void onUnassignDocument(doc)}
                    className="btn-soft-3d min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                    Triagem
                  </button>

                  <button
                    type="button"
                    onClick={() => void onDeleteDocument(doc)}
                    className="min-h-[34px] inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg sm:ml-auto cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {previewDoc && (
        <DocumentPreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />
      )}
    </section>
  );
}
