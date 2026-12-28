import { useState } from 'react';
import {
  Check,
  FileCheck2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AREA_EXTRA_DOCS,
  createDefaultChecklist,
  findMatchingLibraryDoc,
  getChecklistProgress,
  getEffectiveChecklist,
  makeChecklistItemId,
} from '../lib/docChecklist';
import {
  SCHEMA_LIMITS,
  type CaseDocument,
  type CauseType,
  type ClientDocChecklistItem,
} from '../types/legal';

interface ClientDocChecklistPanelProps {
  causeType: CauseType;
  savedChecklist?: ClientDocChecklistItem[];
  linkedDocuments: CaseDocument[];
  isLocked: boolean;
  onSaveChecklist: (next: ClientDocChecklistItem[]) => Promise<void>;
  onPreviewDocument?: (doc: CaseDocument) => void;
}

export function ClientDocChecklistPanel({
  causeType,
  savedChecklist,
  linkedDocuments,
  isLocked,
  onSaveChecklist,
  onPreviewDocument,
}: ClientDocChecklistPanelProps) {
  const items = getEffectiveChecklist(savedChecklist);
  const progress = getChecklistProgress(savedChecklist);
  const areaExtras = AREA_EXTRA_DOCS[causeType] ?? [];
  const availableExtras = areaExtras.filter(
    (extra) => !items.some((existing) => existing.id === extra.id),
  );

  const [newLabel, setNewLabel] = useState('');
  const [newRequired, setNewRequired] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [editingRequired, setEditingRequired] = useState(true);
  const [saving, setSaving] = useState(false);

  async function commit(next: ClientDocChecklistItem[]) {
    if (isLocked) return;
    setSaving(true);
    try {
      await onSaveChecklist(next);
    } finally {
      setSaving(false);
    }
  }

  function handleToggle(id: string) {
    const next = items.map((item) =>
      item.id === id ? { ...item, received: !item.received } : item,
    );
    void commit(next);
  }

  function handleStartEdit(item: ClientDocChecklistItem) {
    setEditingId(item.id);
    setEditingLabel(item.label);
    setEditingRequired(item.required);
  }

  async function handleSaveEdit() {
    const trimmed = editingLabel.trim().slice(0, SCHEMA_LIMITS.MAX_CHECKLIST_LABEL);
    if (!editingId || !trimmed) {
      setEditingId(null);
      return;
    }
    const next = items.map((item) =>
      item.id === editingId ? { ...item, label: trimmed, required: editingRequired } : item,
    );
    setEditingId(null);
    await commit(next);
  }

  async function handleDelete(id: string) {
    const next = items.filter((item) => item.id !== id);
    await commit(next);
  }

  async function handleAdd() {
    const trimmed = newLabel.trim().slice(0, SCHEMA_LIMITS.MAX_CHECKLIST_LABEL);
    if (!trimmed || items.length >= SCHEMA_LIMITS.MAX_CHECKLIST_ITEMS) return;
    const next: ClientDocChecklistItem[] = [
      ...items,
      {
        id: makeChecklistItemId(),
        label: trimmed,
        required: newRequired,
        received: false,
      },
    ];
    setNewLabel('');
    await commit(next);
  }

  async function handleAddAreaExtras() {
    if (availableExtras.length === 0) return;
    const room = Math.max(0, SCHEMA_LIMITS.MAX_CHECKLIST_ITEMS - items.length);
    if (room === 0) return;
    const toAdd = availableExtras.slice(0, room).map((e) => ({
      id: e.id,
      label: e.label,
      required: e.required,
      received: false,
    }));
    await commit([...items, ...toAdd]);
  }

  async function handleResetDefault() {
    await commit(createDefaultChecklist());
  }

  const pct =
    progress.totalCount > 0
      ? Math.round((progress.receivedCount / progress.totalCount) * 100)
      : 0;

  return (
    <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 space-y-3">
      {/* Cabeçalho e barra de progresso */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0" />
            <span>Checklist de documentos</span>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-700">
            {progress.receivedCount}/{progress.totalCount} recebidos
            {progress.missingRequiredCount > 0 && (
              <span className="text-red-700 ml-1.5">
                ({progress.missingRequiredCount} obrigat. pend.)
              </span>
            )}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              progress.missingRequiredCount === 0 && progress.totalCount > 0
                ? 'bg-emerald-600'
                : 'bg-blue-700'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Itens do checklist */}
      <ul className="divide-y divide-slate-200/80 bg-white border border-slate-200 rounded-xl overflow-hidden">
        {items.length === 0 ? (
          <li className="p-3 text-xs text-slate-500 text-center">
            Nenhum item no checklist. Adicione um documento abaixo ou restaure a lista padrão.
          </li>
        ) : (
          items.map((item) => {
            const matchedDoc = !item.received
              ? findMatchingLibraryDoc(item.label, linkedDocuments)
              : null;
            const isEditing = editingId === item.id;

            return (
              <li key={item.id} className="px-3 py-2.5 space-y-1.5">
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={editingLabel}
                      maxLength={SCHEMA_LIMITS.MAX_CHECKLIST_LABEL}
                      onChange={(e) => setEditingLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSaveEdit();
                      }}
                      className="w-full min-h-[36px] px-2.5 py-1 text-xs bg-white border border-blue-500 rounded-lg focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingRequired}
                          onChange={(e) => setEditingRequired(e.target.checked)}
                          className="rounded border-slate-300 text-blue-700"
                        />
                        Documento obrigatório
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[30px] px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit()}
                          className="min-h-[30px] px-2.5 py-1 text-xs font-semibold bg-blue-700 text-white rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Salvar
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <label
                      className={`flex items-start gap-2.5 min-w-0 flex-1 ${
                        isLocked ? 'cursor-default' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.received}
                        disabled={isLocked || saving}
                        onChange={() => handleToggle(item.id)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 shrink-0"
                      />
                      <span className="min-w-0 text-xs leading-snug">
                        <span
                          className={
                            item.received
                              ? 'line-through text-slate-400'
                              : 'text-slate-800 font-medium'
                          }
                        >
                          {item.label}
                        </span>
                        {item.required && !item.received && (
                          <span className="ml-1.5 text-[11px] font-medium text-red-700">
                            · Obrigatório
                          </span>
                        )}
                      </span>
                    </label>

                    {!isLocked && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          title="Editar item"
                          aria-label={`Editar ${item.label}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          title="Remover item"
                          aria-label={`Remover ${item.label}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {!isEditing && matchedDoc && (
                  <p className="pl-6 text-[11px] text-blue-700 flex flex-wrap items-center gap-x-1.5">
                    <span>Encontrado na Biblioteca Dados Clientes:</span>
                    {onPreviewDocument ? (
                      <button
                        type="button"
                        onClick={() => onPreviewDocument(matchedDoc)}
                        className="font-semibold underline hover:text-blue-900 cursor-pointer"
                      >
                        {matchedDoc.fileName}
                      </button>
                    ) : (
                      <strong className="font-semibold">{matchedDoc.fileName}</strong>
                    )}
                  </p>
                )}
              </li>
            );
          })
        )}
      </ul>

      {/* Controles de edição posterior: adicionar item / extras da área / restaurar padrão */}
      {!isLocked && (
        <div className="space-y-2.5">
          {items.length < SCHEMA_LIMITS.MAX_CHECKLIST_ITEMS && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={newLabel}
                maxLength={SCHEMA_LIMITS.MAX_CHECKLIST_LABEL}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAdd();
                  }
                }}
                placeholder="Adicionar outro documento necessário..."
                className="flex-1 min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
              />
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 whitespace-nowrap cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newRequired}
                    onChange={(e) => setNewRequired(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700"
                  />
                  Obrigatório
                </label>
                <button
                  type="button"
                  disabled={!newLabel.trim() || saving}
                  onClick={() => void handleAdd()}
                  className="btn-primary-3d min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Incluir
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {availableExtras.length > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddAreaExtras()}
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Incluir sugeridos de {causeType} ({availableExtras.length})
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleResetDefault()}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 ml-auto cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              Restaurar lista padrão
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
