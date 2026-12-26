import { useEffect, useState } from 'react';
import { Check, Copy, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { formatDateBr, getTodayIso } from '../lib/legalUtils';
import { SCHEMA_LIMITS, type CaseNote } from '../types/legal';

interface CaseNotesPanelProps {
  generalNotes: string;
  notesList: CaseNote[];
  isLocked: boolean;
  onSaveGeneralNotes: (notes: string) => Promise<void>;
  onAddNote: (data: { entryDate: string; text: string }) => Promise<void>;
  onUpdateNote: (noteId: string, data: { entryDate: string; text: string }) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

export function CaseNotesPanel({
  generalNotes,
  notesList,
  isLocked,
  onSaveGeneralNotes,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
}: CaseNotesPanelProps) {
  const [notesDraft, setNotesDraft] = useState(generalNotes);
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [generalSavedMsg, setGeneralSavedMsg] = useState(false);

  const [newDate, setNewDate] = useState(getTodayIso());
  const [newText, setNewText] = useState('');
  const [addingNote, setAddingNote] = useState(false);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedHistory, setCopiedHistory] = useState(false);

  useEffect(() => {
    setNotesDraft(generalNotes);
  }, [generalNotes]);

  const sortedNotes = [...notesList].sort((a, b) => {
    const byDate = b.entryDate.localeCompare(a.entryDate);
    if (byDate !== 0) return byDate;
    const extractTime = (txt: string) => {
      const m = txt.match(/^\[\d{2}\/\d{2}\/\d{4}\s+(\d{2}:\d{2}(?::\d{2})?)\]/);
      return m ? m[1] : '';
    };
    const ta = extractTime(a.text);
    const tb = extractTime(b.text);
    if (ta !== tb) return tb.localeCompare(ta);
    return b.id.localeCompare(a.id);
  });
  const generalDirty = notesDraft !== generalNotes;

  async function handleCopyExport() {
    const lines: string[] = [];
    if (generalNotes.trim()) {
      lines.push(`Resumo geral:\n${generalNotes.trim()}`);
    }
    const chronological = [...sortedNotes].reverse();
    for (const note of chronological) {
      if (/^\[\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/.test(note.text.trim())) {
        lines.push(note.text.trim());
      } else {
        lines.push(`[${formatDateBr(note.entryDate)}] ${note.text.trim()}`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n\n'));
      setCopiedHistory(true);
      window.setTimeout(() => setCopiedHistory(false), 2000);
    } catch {
      // ignora restrição de clipboard
    }
  }

  async function handleSaveGeneral() {
    setSavingGeneral(true);
    setGeneralSavedMsg(false);
    try {
      await onSaveGeneralNotes(notesDraft);
      setGeneralSavedMsg(true);
      window.setTimeout(() => setGeneralSavedMsg(false), 2000);
    } finally {
      setSavingGeneral(false);
    }
  }

  async function handleCreateEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!newText.trim()) return;
    setAddingNote(true);
    try {
      await onAddNote({ entryDate: newDate || getTodayIso(), text: newText.trim() });
      setNewText('');
      setNewDate(getTodayIso());
    } finally {
      setAddingNote(false);
    }
  }

  async function handleSaveEdit(noteId: string) {
    if (!editText.trim()) return;
    setSavingEdit(true);
    try {
      await onUpdateNote(noteId, { entryDate: editDate || getTodayIso(), text: editText.trim() });
      setEditingNoteId(null);
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-slate-500">
          Bloco de notas e acompanhamento do processo
        </h3>
        {(sortedNotes.length > 0 || generalNotes.trim()) && (
          <button
            type="button"
            onClick={() => void handleCopyExport()}
            className="no-print inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {copiedHistory ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                <span className="text-emerald-700">Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copiar histórico
              </>
            )}
          </button>
        )}
      </div>

      {/* Observações gerais editáveis */}
      <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5 bg-white">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-medium text-slate-700">
            Resumo / anotações gerais
          </label>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums no-print">
            {notesDraft.length}/{SCHEMA_LIMITS.MAX_NOTES}
          </span>
        </div>
        <textarea
          rows={3}
          maxLength={SCHEMA_LIMITS.MAX_NOTES}
          disabled={isLocked}
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          placeholder="Vara, juiz, estratégia, pendências do cliente ou observações importantes..."
          className="w-full px-3 py-2 text-sm bg-slate-50/60 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600 disabled:opacity-70"
        />
        {!isLocked && (
          <div className="flex items-center justify-between gap-2 no-print">
            <span className="text-[11px] text-emerald-700">
              {generalSavedMsg ? 'Anotações salvas.' : ''}
            </span>
            <button
              type="button"
              disabled={!generalDirty || savingGeneral}
              onClick={() => void handleSaveGeneral()}
              className="btn-soft-3d min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingGeneral ? 'Salvando...' : 'Salvar notas'}
            </button>
          </div>
        )}
      </div>

      {/* Novo andamento datado */}
      {!isLocked && (
        <form
          onSubmit={(e) => void handleCreateEntry(e)}
          className="no-print border border-slate-200 rounded-xl p-3.5 space-y-2.5 bg-slate-50/50"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Registrar novo andamento
            </span>
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              aria-label="Data do andamento"
              className="min-h-[34px] px-2.5 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <textarea
            rows={2}
            maxLength={SCHEMA_LIMITS.MAX_NOTES}
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Ex.: Protocolada petição inicial, aguardando citação ou audiência marcada..."
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!newText.trim() || addingNote}
              className="btn-primary-3d min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingNote ? 'Registrando...' : 'Adicionar andamento'}
            </button>
          </div>
        </form>
      )}

      {/* Histórico cronológico de andamentos */}
      {sortedNotes.length === 0 ? (
        <p className="text-xs text-slate-500 border border-slate-200 rounded-xl p-3.5">
          Nenhum andamento registrado ainda. Use o campo acima para acompanhar o processo passo a passo.
        </p>
      ) : (
        <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
          {sortedNotes.map((note) => {
            const isEditing = editingNoteId === note.id;
            return (
              <div key={note.id} className="p-3.5 space-y-2">
                {isEditing ? (
                  <div className="space-y-2 no-print">
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                    <textarea
                      rows={3}
                      maxLength={SCHEMA_LIMITS.MAX_NOTES}
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingNoteId(null)}
                        className="min-h-[32px] px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={!editText.trim() || savingEdit}
                        onClick={() => void handleSaveEdit(note.id)}
                        className="btn-primary-3d min-h-[32px] px-3 py-1 text-xs font-semibold cursor-pointer"
                      >
                        {savingEdit ? 'Salvando...' : 'Salvar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                        {formatDateBr(note.entryDate)}
                      </span>
                      {!isLocked && (
                        <div className="flex items-center gap-1 no-print">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(note.id);
                              setEditDate(note.entryDate);
                              setEditText(note.text);
                            }}
                            aria-label="Editar andamento"
                            className="p-1 text-slate-400 hover:text-slate-900 rounded cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId(confirmDeleteId === note.id ? null : note.id)
                            }
                            aria-label="Apagar andamento"
                            className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {note.text}
                    </p>
                    {confirmDeleteId === note.id && (
                      <div className="no-print flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                        <span className="text-red-700 font-medium">Apagar este andamento?</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-slate-600 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteNote(note.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                          >
                            Apagar
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
