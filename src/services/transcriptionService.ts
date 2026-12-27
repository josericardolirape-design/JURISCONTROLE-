import { auth } from '../lib/firebase';
import { formatDuration } from '../lib/legalUtils';
import { SCHEMA_LIMITS } from '../types/legal';

const AUTO_TRANSCRIBE_KEY = 'juriscontrole_auto_transcribe';
const MAX_CLIENT_AUDIO_BYTES = 18 * 1024 * 1024; // 18 MB

export function getAutoTranscribePref(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTO_TRANSCRIBE_KEY);
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function setAutoTranscribePref(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_TRANSCRIBE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignora falha de armazenamento local
  }
}

export function formatWhatsAppDateTime(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
}

export function buildDateFromIsoAndTitle(recordedDate: string, title: string): Date {
  const fallback = new Date();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(recordedDate)) return fallback;
  const [y, m, d] = recordedDate.split('-').map(Number);
  const timeMatch = title.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\b/);
  const hh = timeMatch ? Number(timeMatch[1]) : fallback.getHours();
  const mm = timeMatch ? Number(timeMatch[2]) : fallback.getMinutes();
  const ss = timeMatch && timeMatch[3] ? Number(timeMatch[3]) : fallback.getSeconds();
  return new Date(y, m - 1, d, hh, mm, ss);
}

/**
 * Formata a transcrição no padrão exportado do WhatsApp:
 * [DD/MM/AAAA HH:mm:ss] Áudio (Título, MM:SS) — Transcrição:
 * <texto>
 * Divide automaticamente se o texto exceder o limite de caracteres do bloco de notas.
 */
export function formatWhatsAppAudioNotes(params: {
  date: Date;
  title: string;
  durationSec: number;
  transcript: string;
  maxLength?: number;
}): string[] {
  const maxLen = params.maxLength ?? SCHEMA_LIMITS.MAX_NOTES;
  const timestamp = formatWhatsAppDateTime(params.date);
  const safeTitle = params.title.trim() || 'Gravação';
  const durationLabel = params.durationSec > 0 ? `, ${formatDuration(params.durationSec)}` : '';
  const body = params.transcript.trim();

  const singleHeader = `[${timestamp}] Áudio (${safeTitle}${durationLabel}) — Transcrição:\n`;
  if (singleHeader.length + body.length <= maxLen) {
    return [`${singleHeader}${body}`];
  }

  // Reserva espaço para sufixo "(Parte XX/YY)"
  const chunkBudget = Math.max(400, maxLen - singleHeader.length - 20);
  const chunks: string[] = [];
  let remaining = body;
  while (remaining.length > 0) {
    if (remaining.length <= chunkBudget) {
      chunks.push(remaining);
      break;
    }
    let splitIdx = remaining.lastIndexOf('\n', chunkBudget);
    if (splitIdx < chunkBudget * 0.5) {
      splitIdx = remaining.lastIndexOf(' ', chunkBudget);
    }
    if (splitIdx < chunkBudget * 0.4) {
      splitIdx = chunkBudget;
    }
    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }

  return chunks.map((part, idx) => {
    const header = `[${timestamp}] Áudio (${safeTitle}${durationLabel}) — Transcrição (Parte ${idx + 1}/${chunks.length}):\n`;
    return `${header}${part}`.slice(0, maxLen);
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de áudio.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioBlob(blob: Blob, mimeType?: string): Promise<string> {
  if (!blob || blob.size === 0) {
    throw new Error('Áudio vazio ou indisponível.');
  }
  if (blob.size > MAX_CLIENT_AUDIO_BYTES) {
    throw new Error('Arquivo muito grande para transcrição automática (limite de 18 MB).');
  }

  const audioBase64 = await blobToBase64(blob);
  const resolvedMime = (mimeType || blob.type || 'audio/webm').split(';')[0].trim().toLowerCase();

  const sendRequest = async (forceRefresh: boolean): Promise<Response> => {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken(forceRefresh) : '';
    if (!idToken) {
      throw new Error('Faça login novamente para transcrever o áudio.');
    }
    try {
      return await fetch('/api/transcribe-audio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          audioBase64,
          mimeType: resolvedMime,
        }),
      });
    } catch {
      throw new Error('Sem conexão com o servidor de transcrição. O áudio foi salvo neste aparelho.');
    }
  };

  let response = await sendRequest(false);
  if (response.status === 401 && auth.currentUser) {
    response = await sendRequest(true);
  }

  if (response.status === 413) {
    throw new Error('Áudio muito grande para transcrição online. Grave trechos mais curtos (até ~3 minutos).');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (response.status === 404) {
      throw new Error('Serviço de transcrição ainda não foi publicado neste endereço (HTTP 404). O áudio continua salvo.');
    }
    throw new Error(`Servidor de transcrição indisponível neste endereço (HTTP ${response.status}). O áudio continua salvo.`);
  }

  const data = (await response.json()) as { transcript?: unknown; error?: unknown };
  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : 'Não foi possível transcrever o áudio agora.';
    throw new Error(message);
  }

  const transcript = typeof data.transcript === 'string' ? data.transcript.trim() : '';
  if (!transcript) {
    throw new Error('Não foi possível identificar fala clara neste áudio.');
  }
  return transcript;
}
