import { useState } from 'react';
import { Edit3, Plus, Trash2, Users, X } from 'lucide-react';
import { SCHEMA_LIMITS, type Colleague } from '../types/legal';

interface ColleaguesManagerProps {
  colleagues: Colleague[];
  onCreate: (data: { name: string; oabNumber: string }) => Promise<Colleague>;
  onUpdate: (id: string, data: { name: string; oabNumber: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function ColleaguesManager({
  colleagues,
  onCreate,
  onUpdate,
  onDelete,
}: ColleaguesManagerProps) {
  const [name, setName] = useState('');
  const [oabNumber, setOabNumber] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setName('');
    setOabNumber('');
    setEditingId(null);
    setError(null);
  }

  function startEdit(col: Colleague) {
    setEditingId(col.id);
    setName(col.name);
    setOabNumber(col.oabNumber);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanName = name.trim();
    const cleanOab = oabNumber.trim();
    if (cleanName.length < 2) {
      setError('Informe o nome completo do colega.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await onUpdate(editingId, { name: cleanName, oabNumber: cleanOab });
      } else {
        await onCreate({ name: cleanName, oabNumber: cleanOab });
      }
      resetForm();
    } catch {
      setError('Não foi possível salvar o colega. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            {editingId ? 'Editar colega' : 'Cadastrar colega advogado'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancelar edição
            </button>
          )}
        </div>

        {error && (
          <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7">
            <label className="block text-xs font-medium text-slate-700 mb-1">Nome do colega *</label>
            <input
              type="text"
              required
              maxLength={SCHEMA_LIMITS.MAX_CLIENT_NAME}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Dr. Carlos Henrique Lima"
              className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="sm:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1">OAB</label>
            <input
              type="text"
              maxLength={SCHEMA_LIMITS.MAX_OAB}
              value={oabNumber}
              onChange={(e) => setOabNumber(e.target.value)}
              placeholder="Ex.: OAB/PE 45.678"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-primary-3d min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Salvando...' : editingId ? 'Salvar alteração' : 'Adicionar colega'}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Colegas cadastrados ({colleagues.length})
          </span>
        </div>

        {colleagues.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <Users className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800">Nenhum colega cadastrado</p>
            <p className="text-xs text-slate-500">
              Cadastre nome e OAB acima para selecioná-los rapidamente no rateio das parcelas.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {colleagues.map((col) => (
              <div
                key={col.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{col.name}</p>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    {col.oabNumber || 'OAB não informada'}
                  </p>
                </div>

                {confirmDeleteId === col.id ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="btn-soft-3d min-h-[34px] px-2.5 py-1 text-xs font-medium cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void onDelete(col.id).finally(() => setConfirmDeleteId(null));
                      }}
                      className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                    >
                      Confirmar
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(col)}
                      aria-label={`Editar ${col.name}`}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(col.id)}
                      aria-label={`Excluir ${col.name}`}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface ColleaguesModalProps extends ColleaguesManagerProps {
  onClose: () => void;
}

export function ColleaguesModal({ onClose, ...props }: ColleaguesModalProps) {
  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cadastro de colegas para rateio"
    >
      <div
        className="w-full max-w-xl max-h-[90vh] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Colegas para rateio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Adicione o nome e a OAB dos colegas parceiros
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de colegas"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <ColleaguesManager {...props} />
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-soft-3d min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );
}
