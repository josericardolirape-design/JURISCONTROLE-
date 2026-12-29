import { auth } from '../lib/firebase';
import { getCanonicalMimeType, getFileFormatLabel } from '../lib/fileFormats';
import {
  CAUSE_TYPES,
  LEGAL_TEXT_CATEGORIES,
  SCHEMA_LIMITS,
  type CauseType,
  type LegalTextCategory,
} from '../types/legal';

export interface LegalTextAnalysisResult {
  title: string;
  area: CauseType;
  category: LegalTextCategory;
  reference: string;
  tags: string[];
  summary: string;
  content: string;
}

const MAX_PDF_BYTES = 15 * 1024 * 1024;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo PDF.'));
    reader.readAsDataURL(blob);
  });
}

export async function analyzeLegalTextPdf(
  blob: Blob,
  fileName: string,
  mimeType?: string,
): Promise<LegalTextAnalysisResult> {
  if (!blob || blob.size === 0) {
    throw new Error('Arquivo vazio ou inválido.');
  }
  if (blob.size > MAX_PDF_BYTES) {
    throw new Error(
      'Arquivo muito grande para leitura automática (limite de 15 MB). O arquivo foi salvo — você pode nomeá-lo manualmente.',
    );
  }

  const resolvedMime = getCanonicalMimeType(fileName, mimeType || blob.type);
  const formatLabel = getFileFormatLabel(fileName, resolvedMime);
  const fileBase64 = await blobToBase64(blob);

  const sendRequest = async (forceRefresh: boolean): Promise<Response> => {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken(forceRefresh) : '';
    if (!idToken) {
      throw new Error('Faça login novamente para analisar o arquivo automaticamente.');
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 60000);
    try {
      return await fetch('/api/analyze-legal-text', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileBase64,
          mimeType: resolvedMime,
          fileName: fileName.slice(0, 120),
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error(`A leitura automática do ${formatLabel} demorou demais. Clique em "Identificar" para tentar novamente.`);
      }
      throw new Error('Sem conexão com o leitor automático. O arquivo continua salvo no acervo.');
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  let response = await sendRequest(false);
  if (response.status === 401 && auth.currentUser) {
    response = await sendRequest(true);
  }

  if (response.status === 413) {
    throw new Error('PDF acima do limite de leitura online. Você pode nomeá-lo e catalogá-lo manualmente.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (response.status === 404) {
      throw new Error('Leitor automático de acervo ainda não foi publicado neste endereço (HTTP 404).');
    }
    throw new Error(`Leitor automático indisponível neste endereço (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as Partial<LegalTextAnalysisResult> & { error?: unknown };
  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'Não foi possível identificar o conteúdo deste PDF automaticamente.',
    );
  }

  const area: CauseType =
    typeof data.area === 'string' && (CAUSE_TYPES as readonly string[]).includes(data.area)
      ? (data.area as CauseType)
      : 'Outro';

  const category: LegalTextCategory =
    typeof data.category === 'string' && (LEGAL_TEXT_CATEGORIES as readonly string[]).includes(data.category)
      ? (data.category as LegalTextCategory)
      : 'Outro';

  const seen = new Set<string>();
  const tags: string[] = [];
  if (Array.isArray(data.tags)) {
    for (const t of data.tags) {
      if (typeof t !== 'string') continue;
      const clean = t.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAG_LENGTH);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push(clean);
      if (tags.length >= SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAGS) break;
    }
  }

  const fallbackTitle = fileName.replace(/\.pdf$/i, '').trim() || 'Texto jurídico em PDF';
  const title =
    typeof data.title === 'string' && data.title.trim().length >= 2
      ? data.title.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE)
      : fallbackTitle.slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE);
  const summary = typeof data.summary === 'string'
    ? data.summary.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_SUMMARY)
    : '';
  const content = typeof data.content === 'string' && data.content.trim()
    ? data.content.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT)
    : summary || `Arquivo PDF: ${fallbackTitle}`;

  return {
    title,
    area,
    category,
    reference: typeof data.reference === 'string'
      ? data.reference.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_REFERENCE)
      : '',
    tags,
    summary,
    content,
  };
}
