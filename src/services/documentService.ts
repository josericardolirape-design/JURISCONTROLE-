import { auth } from '../lib/firebase';
import type { DocumentConfidence } from '../types/legal';

export interface DocumentIdentificationResult {
  detectedName: string;
  detectedCpf: string;
  documentType: string;
  summary: string;
  confidence: DocumentConfidence;
}

const MAX_IDENTIFY_BYTES = 15 * 1024 * 1024;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Reduz imagens muito grandes (ex.: fotos de celular) antes do envio para leitura automática,
 * garantindo rapidez e compatibilidade com limites de hospedagem sem alterar o arquivo original salvo.
 */
async function prepareBlobForIdentification(blob: Blob, mimeType: string): Promise<{ blob: Blob; mimeType: string }> {
  const lower = (mimeType || blob.type || '').toLowerCase();
  if (!lower.startsWith('image/') || blob.size <= 1.5 * 1024 * 1024) {
    return { blob, mimeType: lower || 'application/pdf' };
  }
  try {
    const bitmap = await createImageBitmap(blob);
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return { blob, mimeType: lower };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const resized = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85),
    );
    if (resized && resized.size > 0 && resized.size < blob.size) {
      return { blob: resized, mimeType: 'image/jpeg' };
    }
  } catch {
    // Usa o arquivo original caso o navegador não consiga redimensionar
  }
  return { blob, mimeType: lower };
}

export async function identifyDocumentBlob(
  blob: Blob,
  fileName: string,
  mimeType?: string,
): Promise<DocumentIdentificationResult> {
  if (!blob || blob.size === 0) {
    throw new Error('Arquivo vazio ou inválido.');
  }

  const resolvedMime = (mimeType || blob.type || (fileName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'))
    .split(';')[0]
    .trim()
    .toLowerCase();

  const isSupported =
    resolvedMime === 'application/pdf' ||
    fileName.toLowerCase().endsWith('.pdf') ||
    ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(resolvedMime);

  if (!isSupported) {
    return {
      detectedName: '',
      detectedCpf: '',
      documentType: 'Documento',
      summary: 'Formato sem leitura automática — confira e selecione o cliente manualmente.',
      confidence: 'baixa',
    };
  }

  const prepared = await prepareBlobForIdentification(blob, resolvedMime);
  if (prepared.blob.size > MAX_IDENTIFY_BYTES) {
    throw new Error('Arquivo muito grande para leitura automática. Selecione o cliente manualmente.');
  }

  const fileBase64 = await blobToBase64(prepared.blob);

  const sendRequest = async (forceRefresh: boolean): Promise<Response> => {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken(forceRefresh) : '';
    if (!idToken) {
      throw new Error('Faça login novamente para ler o documento automaticamente.');
    }
    try {
      return await fetch('/api/identify-document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileBase64,
          mimeType: prepared.mimeType,
          fileName: fileName.slice(0, 120),
        }),
      });
    } catch {
      throw new Error('Sem conexão com o leitor automático. O documento ficou salvo na triagem.');
    }
  };

  let response = await sendRequest(false);
  if (response.status === 401 && auth.currentUser) {
    response = await sendRequest(true);
  }

  if (response.status === 413) {
    throw new Error('PDF/imagem acima do limite de leitura online. Confira e vincule manualmente.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (response.status === 404) {
      throw new Error('Leitor automático ainda não foi publicado neste endereço (HTTP 404). O arquivo ficou salvo na triagem.');
    }
    throw new Error(`Leitor automático indisponível neste endereço (HTTP ${response.status}). O arquivo ficou salvo na triagem.`);
  }

  const data = (await response.json()) as Partial<DocumentIdentificationResult> & { error?: unknown };
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'Não foi possível ler o documento automaticamente.',
    );
  }

  const confidence: DocumentConfidence =
    data.confidence === 'alta' || data.confidence === 'media' || data.confidence === 'baixa'
      ? data.confidence
      : 'baixa';

  return {
    detectedName: typeof data.detectedName === 'string' ? data.detectedName.trim().slice(0, 120) : '',
    detectedCpf: typeof data.detectedCpf === 'string' ? data.detectedCpf.trim().slice(0, 14) : '',
    documentType: typeof data.documentType === 'string' && data.documentType.trim()
      ? data.documentType.trim().slice(0, 60)
      : 'Documento',
    summary: typeof data.summary === 'string' ? data.summary.trim().slice(0, 300) : '',
    confidence,
  };
}
