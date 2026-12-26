import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, X } from 'lucide-react';
import { safeExternalUrl } from '../lib/legalUtils';
import { getDocumentBlob } from '../services/docStore';
import { formatBytes } from '../services/driveService';
import type { CaseDocument } from '../types/legal';

interface DocumentPreviewModalProps {
  doc: CaseDocument;
  onClose: () => void;
}

export function DocumentPreviewModal({ doc, onClose }: DocumentPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const isImage = (doc.mimeType || '').toLowerCase().startsWith('image/');
  const isPdf =
    (doc.mimeType || '').toLowerCase() === 'application/pdf' ||
    doc.fileName.toLowerCase().endsWith('.pdf');
  const safeDriveLink = safeExternalUrl(doc.driveWebViewLink);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setLoading(true);

    void getDocumentBlob(doc.id).then((blob) => {
      if (!active) return;
      if (blob) {
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      } else {
        setBlobUrl(null);
      }
      setLoading(false);
    });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [doc.id]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Visualizar ${doc.fileName}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 truncate">{doc.fileName}</h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {doc.documentType || 'Documento'}
              {doc.sizeBytes > 0 ? ` · ${formatBytes(String(doc.sizeBytes))}` : ''}
              {doc.clientName ? ` · Pasta: ${doc.clientName}` : ' · Na triagem'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {blobUrl && (
              <a
                href={blobUrl}
                download={doc.fileName}
                className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-slate-600" />
                <span className="hidden sm:inline">Baixar</span>
              </a>
            )}
            {safeDriveLink && (
              <a
                href={safeDriveLink}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Drive</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualização"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-50 flex items-center justify-center p-4 min-h-[280px]">
          {loading ? (
            <p className="text-sm text-slate-500">Carregando arquivo...</p>
          ) : !blobUrl ? (
            <div className="max-w-sm text-center space-y-3 bg-white border border-slate-200 rounded-xl p-6">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">
                Cópia local não encontrada neste aparelho
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                O arquivo original fica salvo no navegador onde foi enviado. Envie ao Google Drive para abrir em qualquer celular ou computador.
              </p>
              {safeDriveLink && (
                <a
                  href={safeDriveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary-3d inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold"
                >
                  Abrir no Google Drive
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          ) : isImage ? (
            <img
              src={blobUrl}
              alt={doc.fileName}
              className="max-w-full max-h-[74vh] object-contain rounded-lg border border-slate-200 bg-white"
            />
          ) : isPdf ? (
            <div className="w-full flex flex-col items-center gap-3">
              <iframe
                src={blobUrl}
                title={doc.fileName}
                className="w-full h-[68vh] rounded-lg border border-slate-200 bg-white"
              />
              <p className="text-[11px] text-slate-500 text-center">
                No celular, se o PDF não aparecer acima, toque em <strong>Baixar</strong> para abrir no leitor do aparelho.
              </p>
            </div>
          ) : (
            <div className="max-w-sm text-center space-y-3 bg-white border border-slate-200 rounded-xl p-6">
              <FileText className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">Prévia não suportada para este formato</p>
              <a
                href={blobUrl}
                download={doc.fileName}
                className="btn-primary-3d inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar arquivo
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
