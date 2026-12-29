import { useState } from 'react';
import {
  BookOpen,
  Check,
  ExternalLink,
  FileCheck2,
  FileDown,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  findMatchingLibraryDoc,
  getChecklistProgress,
  getEffectiveChecklist,
  makeChecklistItemId,
} from '../lib/docChecklist';
import { safeExternalUrl } from '../lib/legalUtils';
import {
  buildChecklistForAction,
  findActionDef,
  findWordTemplateForChecklistItem,
  isBasicEverydayDoc,
  WORD_TEMPLATES,
  type WordTemplateId,
} from '../lib/tjpeActions';
import { generateAndDownloadWordDoc } from '../lib/wordDocGenerator';
import {
  SCHEMA_LIMITS,
  type CaseDocument,
  type CauseType,
  type ClientDocChecklistItem,
  type Installment,
  type LegalCase,
  type LegalText,
  type UserPreference,
} from '../types/legal';

interface ClientDocChecklistPanelProps {
  legalCase?: LegalCase;
  causeType: CauseType;
  actionType?: string;
  installments?: Installment[];
  preferences?: UserPreference | null;
  legalTexts?: LegalText[];
  savedChecklist?: ClientDocChecklistItem[];
  linkedDocuments: CaseDocument[];
  isLocked: boolean;
  onSaveChecklist: (next: ClientDocChecklistItem[]) => Promise<void>;
  onSaveLinkedTemplates?: (templateIds: string[]) => Promise<void>;
  onPreviewDocument?: (doc: CaseDocument) => void;
  onOpenAcervo?: () => void;
  onNotify?: (msg: string) => void;
}

export function ClientDocChecklistPanel({
  legalCase,
  causeType,
  actionType,
  installments = [],
  preferences = null,
  legalTexts = [],
  savedChecklist,
  linkedDocuments,
  isLocked,
  onSaveChecklist,
  onSaveLinkedTemplates,
  onPreviewDocument,
  onOpenAcervo,
  onNotify,
}: ClientDocChecklistPanelProps) {
  const effectiveActionLabel = actionType?.trim() || findActionDef(causeType)?.label || causeType;
  const activeActionDef = findActionDef(causeType, actionType);
  const items = getEffectiveChecklist(savedChecklist, causeType, actionType);
  const progress = getChecklistProgress(savedChecklist, causeType, actionType);

  const [newLabel, setNewLabel] = useState('');
  const [newRequired, setNewRequired] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [editingRequired, setEditingRequired] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingTpl, setGeneratingTpl] = useState<WordTemplateId | null>(null);
  const [templateToLink, setTemplateToLink] = useState('');
  const [docFeedback, setDocFeedback] = useState<string | null>(null);

  const linkedTemplateIds = legalCase?.linkedTemplateIds ?? [];
  const linkedTemplates = linkedTemplateIds
    .map((id) => legalTexts.find((t) => t.id === id))
    .filter((t): t is LegalText => Boolean(t));
  const availableAcervoModels = legalTexts.filter(
    (t) => !linkedTemplateIds.includes(t.id),
  );
  // Prioriza modelos da mesma área do Direito no topo do dropdown
  const sortedAcervoModels = [...availableAcervoModels].sort((a, b) => {
    const aMatch = a.area === causeType ? 0 : 1;
    const bMatch = b.area === causeType ? 0 : 1;
    if (aMatch !== bMatch) return aMatch - bMatch;
    return a.title.localeCompare(b.title, 'pt-BR');
  });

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

  async function handleApplyActionChecklist() {
    await commit(buildChecklistForAction(causeType, actionType));
  }

  async function handleGenerateWord(templateId: WordTemplateId) {
    if (!legalCase) return;
    setGeneratingTpl(templateId);
    setDocFeedback(null);
    try {
      const fileName = await generateAndDownloadWordDoc(
        templateId,
        legalCase,
        installments,
        preferences,
      );
      const msg = `Arquivo Word "${fileName}" gerado e baixado com os dados do cliente.`;
      setDocFeedback(msg);
      onNotify?.(msg);
      window.setTimeout(() => setDocFeedback((curr) => (curr === msg ? null : curr)), 4000);
    } catch (err) {
      console.error(err);
      const msg = 'Não foi possível gerar o documento Word agora.';
      setDocFeedback(msg);
      onNotify?.(msg);
    } finally {
      setGeneratingTpl(null);
    }
  }

  async function handleLinkTemplate() {
    if (!onSaveLinkedTemplates || !templateToLink) return;
    const next = [...new Set([...linkedTemplateIds, templateToLink])].slice(
      0,
      SCHEMA_LIMITS.MAX_LINKED_TEMPLATES,
    );
    await onSaveLinkedTemplates(next);
    setTemplateToLink('');
  }

  async function handleUnlinkTemplate(id: string) {
    if (!onSaveLinkedTemplates) return;
    const next = linkedTemplateIds.filter((curr) => curr !== id);
    await onSaveLinkedTemplates(next);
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
          <div className="min-w-0 flex items-start gap-1.5 text-xs font-semibold text-slate-900">
            <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <span className="leading-snug">
              Checklist da inicial — {effectiveActionLabel}
              {activeActionDef?.courtHint && (
                <span className="block font-normal text-[11px] text-slate-500">
                  {activeActionDef.courtHint}
                </span>
              )}
            </span>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 shrink-0">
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

      {/* Itens do checklist agrupados: obrigatórios da ação (A–Z) primeiro, depois básicos cotidianos */}
      {(() => {
        const sortAlpha = (a: ClientDocChecklistItem, b: ClientDocChecklistItem) =>
          a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' });
        const mandatorySpecific = items
          .filter((item) => item.required && !isBasicEverydayDoc(item))
          .sort(sortAlpha);
        const basicOrder = new Map([
          ['chk_procuracao', 0],
          ['chk_procuracao_especial', 0],
          ['chk_contrato', 1],
          ['chk_rg_cpf', 2],
          ['chk_residencia', 3],
          ['chk_hipossuf', 4],
          ['chk_renda', 5],
        ]);
        const basicEveryday = items
          .filter((item) => isBasicEverydayDoc(item))
          .sort((a, b) => (basicOrder.get(a.id) ?? 99) - (basicOrder.get(b.id) ?? 99));
        const optionalSpecific = items
          .filter((item) => !item.required && !isBasicEverydayDoc(item))
          .sort(sortAlpha);

        const sections = [
          {
            id: 'mandatory',
            title: 'Obrigatórios da ação (ordem alfabética)',
            list: mandatorySpecific,
          },
          {
            id: 'basics',
            title: 'Necessários no cotidiano (básicos)',
            list: basicEveryday,
          },
          {
            id: 'optional',
            title: 'Complementares da ação (quando aplicável)',
            list: optionalSpecific,
          },
        ].filter((s) => s.list.length > 0);

        const renderItemRow = (item: ClientDocChecklistItem) => {
          const matchedDoc = !item.received
            ? findMatchingLibraryDoc(item.label, linkedDocuments)
            : null;
          const tplId = legalCase ? findWordTemplateForChecklistItem(item.label) : null;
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

                    <div className="flex items-center gap-1 shrink-0">
                      {tplId && legalCase && (
                        <button
                          type="button"
                          disabled={generatingTpl === tplId}
                          onClick={() => void handleGenerateWord(tplId)}
                          title="Gerar documento Word (.docx) preenchido com os dados do cliente"
                          className="min-h-[28px] inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {generatingTpl === tplId ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <FileDown className="w-3 h-3" />
                          )}
                          Word
                        </button>
                      )}
                      {!isLocked && (
                        <>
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
                        </>
                      )}
                    </div>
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
        };

        if (items.length === 0) {
          return (
            <div className="bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-500 text-center">
              Nenhum item no checklist. Adicione um documento abaixo ou aplique o checklist de {effectiveActionLabel}.
            </div>
          );
        }

        return (
          <div className="space-y-2.5">
            {sections.map((section) => (
              <div
                key={section.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200/80 text-[11px] font-semibold text-slate-600">
                  {section.title} ({section.list.length})
                </div>
                <ul className="divide-y divide-slate-200/80">
                  {section.list.map(renderItemRow)}
                </ul>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Gerador rápido de documentos Word (.docx) + vínculo com modelos do Acervo */}
      {legalCase && (
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5">
              <FileDown className="w-3.5 h-3.5 text-blue-700" />
              Gerar em Word (.docx) com dados do cliente
            </p>
            {onOpenAcervo && (
              <button
                type="button"
                onClick={onOpenAcervo}
                className="text-[11px] font-medium text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <BookOpen className="w-3 h-3" />
                Abrir Acervo
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {WORD_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                disabled={generatingTpl !== null}
                onClick={() => void handleGenerateWord(tpl.id)}
                title={tpl.description}
                className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-[11px] font-medium text-slate-800 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {generatingTpl === tpl.id ? (
                  <Loader2 className="w-3 h-3 animate-spin text-blue-700" />
                ) : (
                  <FileDown className="w-3 h-3 text-blue-700" />
                )}
                {tpl.shortLabel}
              </button>
            ))}
          </div>

          {docFeedback && (
            <p className="text-[11px] text-emerald-700 font-medium">{docFeedback}</p>
          )}

          {/* Modelos vinculados do Acervo Jurídico */}
          {(linkedTemplates.length > 0 || (onSaveLinkedTemplates && !isLocked)) && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1">
                <Link2 className="w-3 h-3 text-slate-500" />
                Modelos do Acervo vinculados ({linkedTemplates.length})
              </p>

              {linkedTemplates.length > 0 && (
                <ul className="space-y-1">
                  {linkedTemplates.map((tpl) => {
                    const driveUrl = safeExternalUrl(tpl.driveWebViewLink || tpl.externalUrl || '');
                    return (
                      <li
                        key={tpl.id}
                        className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5"
                      >
                        <span className="min-w-0 truncate text-slate-800">
                          <strong className="font-medium">{tpl.title}</strong>
                          <span className="text-slate-500"> · {tpl.area}</span>
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {driveUrl && (
                            <a
                              href={driveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 hover:underline inline-flex items-center gap-0.5 font-semibold"
                            >
                              Abrir
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                          {!isLocked && onSaveLinkedTemplates && (
                            <button
                              type="button"
                              onClick={() => void handleUnlinkTemplate(tpl.id)}
                              title="Desvincular modelo"
                              className="text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {!isLocked && onSaveLinkedTemplates && sortedAcervoModels.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={templateToLink}
                    onChange={(e) => setTemplateToLink(e.target.value)}
                    aria-label="Vincular modelo do acervo"
                    className="flex-1 min-h-[34px] px-2.5 py-1 text-[11px] bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="">Vincular modelo do Acervo Jurídico...</option>
                    {sortedAcervoModels.map((t) => (
                      <option key={t.id} value={t.id}>
                        [{t.area}] {t.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!templateToLink}
                    onClick={() => void handleLinkTemplate()}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                  >
                    Vincular
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Controles de edição posterior: adicionar item / aplicar checklist da ação */}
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
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleApplyActionChecklist()}
              className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              Aplicar checklist da inicial de {effectiveActionLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
