import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Mic,
  Paperclip,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import { authorizeGoogleDrive, getDriveAccessToken } from '../lib/firebase';
import { formatDateBr, formatDuration, getTodayIso, safeExternalUrl } from '../lib/legalUtils';
import {
  deleteAudioBlob,
  getAudioBlob,
  getExistingAudioIds,
  saveAudioBlob,
} from '../services/audioStore';
import { downloadDriveFileBlob, formatBytes, uploadFileToDrive } from '../services/driveService';
import {
  buildDateFromIsoAndTitle,
  formatWhatsAppAudioNotes,
  getAutoTranscribePref,
  setAutoTranscribePref,
  transcribeAudioBlob,
} from '../services/transcriptionService';
import type { CaseAudio } from '../types/legal';

const AUTO_DRIVE_AUDIO_KEY = 'juriscontrole_auto_drive_audio';

function getAutoDriveAudioPref(): boolean {
  try {
    return window.localStorage.getItem(AUTO_DRIVE_AUDIO_KEY) === '1';
  } catch {
    return false;
  }
}

function setAutoDriveAudioPref(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_DRIVE_AUDIO_KEY, enabled ? '1' : '0');
  } catch {
    // Ignora falha de armazenamento local
  }
}

export interface CaseAudioPanelHandle {
  startRecording: () => void;
  stopRecording: (discard?: boolean) => void;
}

export interface AudioRecordingState {
  recording: boolean;
  elapsedSec: number;
  saving: boolean;
  autoTranscribe: boolean;
}

interface CaseAudioPanelProps {
  caseId: string;
  clientName: string;
  clientCpf?: string;
  audios: CaseAudio[];
  isLocked: boolean;
  hideTopRecordButton?: boolean;
  onCreateAudio: (meta: {
    id: string;
    title: string;
    recordedDate: string;
    durationSec: number;
    mimeType: string;
    sizeBytes: number;
  }) => Promise<CaseAudio>;
  onUpdateAudioTitle: (audioId: string, title: string) => Promise<void>;
  onUpdateAudioDrive: (
    audioId: string,
    driveFileId: string,
    driveWebViewLink: string,
  ) => Promise<void>;
  onDeleteAudio: (audioId: string) => Promise<void>;
  onAddNote: (data: { entryDate: string; text: string }) => Promise<void>;
  onAudioActiveChange?: (active: boolean) => void;
  onRecordingStateChange?: (state: AudioRecordingState) => void;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function extensionFromMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  return 'webm';
}

function makeAudioId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `aud_${Date.now()}_${rand}`.slice(0, 128);
}

export const CaseAudioPanel = forwardRef<CaseAudioPanelHandle, CaseAudioPanelProps>(
  function CaseAudioPanel(
    {
      clientName,
      clientCpf,
      audios,
      isLocked,
      hideTopRecordButton = false,
      onCreateAudio,
      onUpdateAudioTitle,
      onUpdateAudioDrive,
      onDeleteAudio,
      onAddNote,
      onAudioActiveChange,
      onRecordingStateChange,
    },
    ref,
  ) {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const playingUrlRef = useRef<string | null>(null);

  useEffect(() => {
    playingUrlRef.current = playingUrl;
  }, [playingUrl]);

  useEffect(() => {
    return () => {
      if (playingUrlRef.current) {
        URL.revokeObjectURL(playingUrlRef.current);
        playingUrlRef.current = null;
      }
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch { /* ignore */ }
      }
      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getTracks()) {
          try { track.stop(); } catch { /* ignore */ }
        }
        mediaStreamRef.current = null;
      }
    };
  }, []);
  const [missingLocalId, setMissingLocalId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [autoTranscribe, setAutoTranscribe] = useState<boolean>(() => getAutoTranscribePref());
  const [autoUploadDrive, setAutoUploadDrive] = useState<boolean>(() => getAutoDriveAudioPref());
  const [localAudioIds, setLocalAudioIds] = useState<Set<string>>(() => new Set());
  const [localCheckReady, setLocalCheckReady] = useState(false);
  const [loadingDriveId, setLoadingDriveId] = useState<string | null>(null);
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const [transcribeStatus, setTranscribeStatus] = useState<
    Record<string, { kind: 'ok' | 'error'; message: string }>
  >({});

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const discardRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAudioBusy = recording || Boolean(playingId);
  useEffect(() => {
    onAudioActiveChange?.(isAudioBusy);
    return () => {
      onAudioActiveChange?.(false);
    };
  }, [isAudioBusy, onAudioActiveChange]);

  useEffect(() => {
    onRecordingStateChange?.({ recording, elapsedSec, saving, autoTranscribe });
  }, [recording, elapsedSec, saving, autoTranscribe, onRecordingStateChange]);

  useImperativeHandle(ref, () => ({
    startRecording: () => {
      if (!isLocked && !recording && !saving) {
        void startRecording();
      }
    },
    stopRecording: (discard = false) => {
      stopRecording(discard);
    },
  }));

  useEffect(() => {
    let active = true;
    const ids = audios.map((a) => a.id);
    if (ids.length === 0) {
      setLocalAudioIds(new Set());
      setLocalCheckReady(true);
      return;
    }
    void getExistingAudioIds(ids).then((found) => {
      if (!active) return;
      setLocalAudioIds(found);
      setLocalCheckReady(true);
    });
    return () => {
      active = false;
    };
  }, [audios]);

  // Limpa gravação e URLs de áudio ao fechar o modal
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        discardRef.current = true;
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (playingUrl) URL.revokeObjectURL(playingUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopTracksAndTimer() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }

  async function startRecording() {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador não permite gravar áudio diretamente. Use "Anexar áudio".');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      streamRef.current = stream;
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalDuration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const shouldDiscard = discardRef.current;
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        stopTracksAndTimer();
        setRecording(false);
        setElapsedSec(0);

        if (shouldDiscard || blob.size === 0) return;
        const recordedAt = new Date();
        void persistAudioBlob(
          blob,
          `Áudio ${recordedAt.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}`,
          finalDuration,
          finalMime,
          recordedAt,
          autoTranscribe,
        );
      };

      recorder.start(500);
      timerRef.current = window.setInterval(() => {
        setElapsedSec(Math.round((Date.now() - startedAtRef.current) / 1000));
      }, 500);
    } catch {
      stopTracksAndTimer();
      setRecording(false);
      setError(
        'Permissão de microfone negada ou indisponível. Libere o microfone no navegador ou use "Anexar áudio".',
      );
    }
  }

  function stopRecording(discard = false) {
    discardRef.current = discard;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopTracksAndTimer();
      setRecording(false);
      setElapsedSec(0);
    }
  }

  async function transcribeAndSaveNote(audio: CaseAudio, blob: Blob, recordedAt: Date) {
    setTranscribingId(audio.id);
    setTranscribeStatus((prev) => {
      const next = { ...prev };
      delete next[audio.id];
      return next;
    });
    try {
      const transcript = await transcribeAudioBlob(blob, audio.mimeType);
      const formattedParts = formatWhatsAppAudioNotes({
        date: recordedAt,
        title: audio.title,
        durationSec: audio.durationSec,
        transcript,
      });
      const entryDate =
        /^\d{4}-\d{2}-\d{2}$/.test(audio.recordedDate) ? audio.recordedDate : getTodayIso();
      for (const text of formattedParts) {
        await onAddNote({ entryDate, text });
      }
      setTranscribeStatus((prev) => ({
        ...prev,
        [audio.id]: {
          kind: 'ok',
          message:
            formattedParts.length > 1
              ? `Transcrito em ${formattedParts.length} partes no bloco de notas.`
              : 'Transcrito para o bloco de notas com data e hora.',
        },
      }));
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Não foi possível transcrever o áudio agora.';
      setTranscribeStatus((prev) => ({
        ...prev,
        [audio.id]: { kind: 'error', message },
      }));
    } finally {
      setTranscribingId((current) => (current === audio.id ? null : current));
    }
  }

  async function resolveAudioBlob(audio: CaseAudio, allowDrivePrompt: boolean): Promise<Blob | null> {
    const local = await getAudioBlob(audio.id);
    if (local) return local;
    if (!audio.driveFileId) return null;

    if (!getDriveAccessToken()) {
      if (!allowDrivePrompt) return null;
      await authorizeGoogleDrive();
    }

    setLoadingDriveId(audio.id);
    try {
      const downloaded = await downloadDriveFileBlob(audio.driveFileId);
      const typed =
        downloaded.type || !audio.mimeType
          ? downloaded
          : new Blob([downloaded], { type: audio.mimeType });
      await saveAudioBlob(audio.id, typed);
      setLocalAudioIds((prev) => {
        const next = new Set(prev);
        next.add(audio.id);
        return next;
      });
      return typed;
    } finally {
      setLoadingDriveId((current) => (current === audio.id ? null : current));
    }
  }

  async function handleManualTranscribe(audio: CaseAudio) {
    if (isLocked || transcribingId) return;
    setError(null);
    setMissingLocalId(null);
    let blob: Blob | null = null;
    try {
      blob = await resolveAudioBlob(audio, true);
    } catch {
      setError('Não foi possível baixar o áudio do Google Drive para transcrever.');
      return;
    }
    if (!blob) {
      setMissingLocalId(audio.id);
      return;
    }
    const recordedAt = buildDateFromIsoAndTitle(audio.recordedDate, audio.title);
    await transcribeAndSaveNote(audio, blob, recordedAt);
  }

  function handleToggleAutoTranscribe(next: boolean) {
    setAutoTranscribe(next);
    setAutoTranscribePref(next);
  }

  function handleToggleAutoUploadDrive(next: boolean) {
    setAutoUploadDrive(next);
    setAutoDriveAudioPref(next);
    if (next && !getDriveAccessToken()) {
      void authorizeGoogleDrive().catch(() => {
        setError('Autorize o Google Drive para enviar novas gravações automaticamente.');
      });
    }
  }

  async function uploadBlobToDriveForAudio(audio: CaseAudio, blob: Blob, allowPrompt: boolean) {
    setUploadingId(audio.id);
    try {
      if (!getDriveAccessToken()) {
        if (!allowPrompt) return;
        await authorizeGoogleDrive();
      }
      const ext = extensionFromMime(audio.mimeType);
      const safeClient = clientName.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 40) || 'cliente';
      const safeTitle = audio.title.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, 40) || 'audio';
      const uploaded = await uploadFileToDrive({
        blob,
        filename: `${safeClient} - ${safeTitle} (${audio.recordedDate}).${ext}`,
        mimeType: audio.mimeType || 'audio/webm',
        clientFolder: {
          name: clientName,
          cpf: clientCpf || '',
        },
      });
      await onUpdateAudioDrive(audio.id, uploaded.id, uploaded.webViewLink || '');
    } catch {
      if (allowPrompt) {
        setError('Não foi possível enviar o áudio ao Google Drive. Autorize o acesso e tente novamente.');
      }
    } finally {
      setUploadingId((current) => (current === audio.id ? null : current));
    }
  }

  async function persistAudioBlob(
    blob: Blob,
    title: string,
    durationSec: number,
    mimeType: string,
    recordedAt: Date = new Date(),
    shouldAutoTranscribe = false,
  ) {
    setSaving(true);
    setError(null);
    const id = makeAudioId();
    let savedAudio: CaseAudio | null = null;
    try {
      await saveAudioBlob(id, blob);
      savedAudio = await onCreateAudio({
        id,
        title,
        recordedDate: `${recordedAt.getFullYear()}-${String(recordedAt.getMonth() + 1).padStart(2, '0')}-${String(recordedAt.getDate()).padStart(2, '0')}`,
        durationSec,
        mimeType,
        sizeBytes: blob.size,
      });
      setLocalAudioIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    } catch {
      await deleteAudioBlob(id);
      setError('Não foi possível salvar a gravação neste processo.');
    } finally {
      setSaving(false);
    }

    if (savedAudio) {
      if (shouldAutoTranscribe) {
        void transcribeAndSaveNote(savedAudio, blob, recordedAt);
      }
      if (autoUploadDrive || Boolean(getDriveAccessToken())) {
        void uploadBlobToDriveForAudio(savedAudio, blob, autoUploadDrive);
      }
    }
  }

  async function handleAttachFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      setError('Arquivo de áudio muito grande (limite de 50 MB).');
      return;
    }
    const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 120) || 'Áudio anexado';
    const recordedAt = file.lastModified ? new Date(file.lastModified) : new Date();
    await persistAudioBlob(
      file,
      cleanName,
      0,
      file.type || 'audio/webm',
      recordedAt,
      autoTranscribe && file.size <= 18 * 1024 * 1024,
    );
  }

  async function handlePlay(audio: CaseAudio) {
    setError(null);
    setMissingLocalId(null);
    if (playingId === audio.id) {
      if (playingUrl) URL.revokeObjectURL(playingUrl);
      setPlayingId(null);
      setPlayingUrl(null);
      return;
    }
    let blob: Blob | null = null;
    try {
      blob = await resolveAudioBlob(audio, true);
    } catch {
      setError('Não foi possível carregar o áudio do Google Drive. Autorize o acesso e tente novamente.');
      return;
    }
    if (!blob) {
      setMissingLocalId(audio.id);
      return;
    }
    if (playingUrl) URL.revokeObjectURL(playingUrl);
    const nextUrl = URL.createObjectURL(blob);
    setPlayingUrl(nextUrl);
    setPlayingId(audio.id);
  }

  async function handleDownload(audio: CaseAudio) {
    setError(null);
    setMissingLocalId(null);
    let blob: Blob | null = null;
    try {
      blob = await resolveAudioBlob(audio, true);
    } catch {
      setError('Não foi possível baixar o áudio do Google Drive.');
      return;
    }
    if (!blob) {
      setMissingLocalId(audio.id);
      return;
    }
    const ext = extensionFromMime(audio.mimeType);
    const safeTitle = (audio.title || 'audio').replace(/[^a-zA-Z0-9_\- ]/g, '').trim() || 'audio';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}-${audio.recordedDate}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleUploadToDrive(audio: CaseAudio) {
    setError(null);
    setMissingLocalId(null);
    const blob = await getAudioBlob(audio.id);
    if (!blob) {
      setMissingLocalId(audio.id);
      return;
    }
    await uploadBlobToDriveForAudio(audio, blob, true);
  }

  async function handleSaveTitle(audioId: string) {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setEditingTitleId(null);
      return;
    }
    await onUpdateAudioTitle(audioId, trimmed);
    setEditingTitleId(null);
  }

  async function handleDelete(audio: CaseAudio) {
    if (playingId === audio.id) {
      if (playingUrl) URL.revokeObjectURL(playingUrl);
      setPlayingId(null);
      setPlayingUrl(null);
    }
    await onDeleteAudio(audio.id);
    await deleteAudioBlob(audio.id);
    setConfirmDeleteId(null);
  }

  return (
    <section className="space-y-3 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-500">
          Áudios rápidos ({audios.length})
        </h3>
        {!isLocked && !recording && (
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => void handleAttachFile(e)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving}
              className="btn-soft-3d min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5" />
              Anexar
            </button>
            {!hideTopRecordButton && (
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={saving}
                className="btn-soft-3d min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-slate-700" />
                Gravar áudio
              </button>
            )}
          </div>
        )}
      </div>

      {/* Preferências discretas de transcrição e envio automático ao Drive */}
      {!isLocked && (
        <div className="flex flex-col gap-1.5">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={autoTranscribe}
              onChange={(e) => handleToggleAutoTranscribe(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
            />
            Transcrever automaticamente para o bloco de notas (dia e hora)
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={autoUploadDrive}
              onChange={(e) => handleToggleAutoUploadDrive(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
            />
            Enviar automaticamente ao Google Drive (ouvir em qualquer aparelho)
          </label>
        </div>
      )}

      {/* Barra discreta de gravação */}
      {recording && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300">
          <div className="flex items-center gap-2 text-xs text-slate-800">
            <Mic className="w-3.5 h-3.5 text-red-700 shrink-0" />
            <span className="font-medium">Gravando</span>
            <span className="font-mono font-semibold tabular-nums">
              {formatDuration(elapsedSec)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              className="min-h-[32px] px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              className="btn-primary-3d min-h-[32px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              {autoTranscribe ? 'Parar e transcrever' : 'Parar e salvar'}
            </button>
          </div>
        </div>
      )}

      {saving && (
        <p className="text-xs text-slate-500">Salvando gravação...</p>
      )}

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {audios.length === 0 && !recording ? (
        <p className="text-xs text-slate-500 border border-slate-200 rounded-xl p-3.5 leading-relaxed">
          Grave notas de voz rápidas no computador ou celular. Cada gravação pode ser transcrita automaticamente para o bloco de notas com dia, hora e duração.
        </p>
      ) : (
        <div className="space-y-2">
          {audios.map((audio) => {
            const isPlaying = playingId === audio.id && Boolean(playingUrl);
            const driveLink = safeExternalUrl(audio.driveWebViewLink);
            return (
              <div
                key={audio.id}
                className="border border-slate-200 rounded-xl px-3.5 py-3 space-y-2 bg-white"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {editingTitleId === audio.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={titleDraft}
                          maxLength={120}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveTitle(audio.id);
                          }}
                          className="min-h-[32px] flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveTitle(audio.id)}
                          className="text-xs font-semibold text-blue-700 px-2 py-1 cursor-pointer"
                        >
                          Salvar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (isLocked) return;
                          setEditingTitleId(audio.id);
                          setTitleDraft(audio.title);
                        }}
                        className="text-left text-sm font-medium text-slate-900 hover:text-blue-700 break-words max-w-full cursor-pointer"
                        title="Clique para renomear"
                      >
                        {audio.title}
                      </button>
                    )}
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {formatDateBr(audio.recordedDate)}
                      {audio.durationSec > 0 ? ` · ${formatDuration(audio.durationSec)}` : ''}
                      {audio.sizeBytes > 0 ? ` · ${formatBytes(String(audio.sizeBytes))}` : ''}
                      {driveLink
                        ? ' · No Google Drive'
                        : localCheckReady
                          ? localAudioIds.has(audio.id)
                            ? ' · Neste aparelho'
                            : ' · Em outro aparelho'
                          : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={loadingDriveId === audio.id}
                      onClick={() => void handlePlay(audio)}
                      title={isPlaying ? 'Fechar player' : 'Ouvir áudio'}
                      aria-label={isPlaying ? 'Fechar player' : 'Ouvir áudio'}
                      className="min-h-[32px] px-2.5 py-1 inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      {loadingDriveId === audio.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      {loadingDriveId === audio.id ? 'Abrindo' : isPlaying ? 'Fechar' : 'Ouvir'}
                    </button>
                    {!isLocked && (
                      <button
                        type="button"
                        disabled={Boolean(transcribingId)}
                        onClick={() => void handleManualTranscribe(audio)}
                        title="Transcrever áudio para o bloco de notas"
                        aria-label="Transcrever áudio para o bloco de notas"
                        className="min-h-[32px] w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-700 cursor-pointer disabled:opacity-50"
                      >
                        {transcribingId === audio.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                        ) : (
                          <FileText className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDownload(audio)}
                      title="Baixar áudio"
                      aria-label="Baixar áudio"
                      className="min-h-[32px] w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {driveLink ? (
                      <a
                        href={driveLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir no Google Drive"
                        aria-label="Abrir no Google Drive"
                        className="min-h-[32px] w-8 flex items-center justify-center rounded-lg text-blue-700 hover:bg-blue-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={uploadingId === audio.id}
                        onClick={() => void handleUploadToDrive(audio)}
                        title="Enviar cópia ao Google Drive"
                        aria-label="Enviar cópia ao Google Drive"
                        className="min-h-[32px] w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-700 cursor-pointer disabled:opacity-50"
                      >
                        <CloudUpload className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId(confirmDeleteId === audio.id ? null : audio.id)
                        }
                        title="Excluir áudio"
                        aria-label="Excluir áudio"
                        className="min-h-[32px] w-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {confirmDeleteId === audio.id && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <span className="text-red-700 font-medium">Apagar este áudio?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(audio)}
                        className="px-2.5 py-1 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                      >
                        Excluir
                      </button>
                    </div>
                  </div>
                )}

                {transcribingId === audio.id && (
                  <p className="inline-flex items-center gap-1.5 text-[11px] text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 w-full">
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    Transcrevendo áudio para o bloco de notas...
                  </p>
                )}

                {transcribeStatus[audio.id]?.kind === 'ok' && transcribingId !== audio.id && (
                  <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    {transcribeStatus[audio.id].message}
                  </p>
                )}

                {transcribeStatus[audio.id]?.kind === 'error' && transcribingId !== audio.id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                    <span>{transcribeStatus[audio.id].message}</span>
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={() => void handleManualTranscribe(audio)}
                        className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Tentar novamente
                      </button>
                    )}
                  </div>
                )}

                {missingLocalId === audio.id && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                    {driveLink
                      ? 'Não foi possível reproduzir aqui automaticamente. Abra pelo ícone do Google Drive ao lado.'
                      : 'Este áudio ficou salvo apenas no navegador/aparelho onde foi gravado. Abra lá e clique no ícone da nuvem para enviar ao Google Drive — ou ative "Enviar automaticamente ao Google Drive" acima nas próximas gravações.'}
                  </p>
                )}

                {isPlaying && playingUrl && (
                  <audio
                    controls
                    autoPlay
                    src={playingUrl}
                    className="w-full h-9 mt-1"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
});
