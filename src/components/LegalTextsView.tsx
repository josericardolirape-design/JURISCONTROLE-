import { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Eye,
  FileUp,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateBr, safeExternalUrl } from '../lib/legalUtils';
import type { LegalTextInput } from '../services/legalStore';
import {
  CAUSE_TYPES,
  LEGAL_TEXT_CATEGORIES,
  SCHEMA_LIMITS,
  type CauseType,
  type LegalText,
  type LegalTextCategory,
} from '../types/legal';

type AreaFilter = 'todas' | 'favoritos' | CauseType;

interface LegalTextsViewProps {
  texts: LegalText[];
  onCreate: (input: LegalTextInput) => Promise<LegalText>;
  onUpdate: (textId: string, input: LegalTextInput) => Promise<void>;
  onToggleFavorite: (textId: string, nextFavorite: boolean) => Promise<void>;
  onDelete: (textId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface TextFormState {
  title: string;
  area: CauseType;
  category: LegalTextCategory;
  reference: string;
  tagsInput: string;
  externalUrl: string;
  content: string;
  favorite: boolean;
}

function makeEmptyForm(defaultArea: CauseType): TextFormState {
  return {
    title: '',
    area: defaultArea,
    category: 'Tese / Fundamentação',
    reference: '',
    tagsInput: '',
    externalUrl: '',
    content: '',
    favorite: false,
  };
}

function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAG_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAGS) break;
  }
  return out;
}

function buildCopyPayload(item: LegalText, includeReference: boolean): string {
  if (!includeReference) return item.content;
  const headerParts = [item.title];
  if (item.reference.trim()) headerParts.push(`Referência: ${item.reference.trim()}`);
  return `${headerParts.join('\n')}\n\n${item.content}`;
}

export function LegalTextsView({
  texts,
  onCreate,
  onUpdate,
  onToggleFavorite,
  onDelete,
  onNotify,
}: LegalTextsViewProps) {
  const [areaFilter, setAreaFilter] = useState<AreaFilter>('todas');
  const [categoryFilter, setCategoryFilter] = useState<'todas' | LegalTextCategory>('todas');
  const [search, setSearch] = useState('');

  const [readerItem, setReaderItem] = useState<LegalText | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LegalText | null>(null);
  const [formState, setFormState] = useState<TextFormState>(() => makeEmptyForm('Cível'));
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const importFileRef = useRef<HTMLInputElement | null>(null);

  const favoriteCount = useMemo(() => texts.filter((t) => t.favorite).length, [texts]);

  const countsByArea = useMemo(() => {
    const map = new Map<CauseType, number>();
    for (const area of CAUSE_TYPES) map.set(area, 0);
    for (const t of texts) {
      map.set(t.area, (map.get(t.area) ?? 0) + 1);
    }
    return map;
  }, [texts]);

  const areasWithCounts = useMemo(
    () =>
      CAUSE_TYPES.map((area) => ({ area, count: countsByArea.get(area) ?? 0 })).filter(
        (entry) => entry.count > 0 || entry.area === areaFilter,
      ),
    [countsByArea, areaFilter],
  );

  const filteredTexts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return texts
      .filter((t) => {
        if (areaFilter === 'favoritos') return t.favorite;
        if (areaFilter !== 'todas') return t.area === areaFilter;
        return true;
      })
      .filter((t) => (categoryFilter === 'todas' ? true : t.category === categoryFilter))
      .filter((t) => {
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.content.toLowerCase().includes(q) ||
          t.area.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.reference.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
      });
  }, [texts, areaFilter, categoryFilter, search]);

  const groupedByArea = useMemo(() => {
    if (areaFilter !== 'todas' || search.trim().length > 0 || categoryFilter !== 'todas') {
      return null;
    }
    const groups: Array<{ area: CauseType; items: LegalText[] }> = [];
    for (const area of CAUSE_TYPES) {
      const items = filteredTexts.filter((t) => t.area === area);
      if (items.length > 0) {
        groups.push({ area, items });
      }
    }
    return groups;
  }, [filteredTexts, areaFilter, search, categoryFilter]);

  function openCreateModal() {
    const preferredArea: CauseType =
      areaFilter !== 'todas' && areaFilter !== 'favoritos' ? areaFilter : 'Cível';
    setEditingItem(null);
    setFormState(makeEmptyForm(preferredArea));
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(item: LegalText) {
    setReaderItem(null);
    setEditingItem(item);
    setFormState({
      title: item.title,
      area: item.area,
      category: item.category,
      reference: item.reference,
      tagsInput: item.tags.join(', '),
      externalUrl: item.externalUrl,
      content: item.content,
      favorite: item.favorite,
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function handleCopy(item: LegalText, includeReference = false) {
    try {
      await navigator.clipboard.writeText(buildCopyPayload(item, includeReference));
      const key = includeReference ? `${item.id}_ref` : item.id;
      setCopiedId(key);
      onNotify(
        includeReference
          ? 'Texto e referência copiados.'
          : 'Texto copiado para a área de transferência.',
      );
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Abra o texto para selecionar.');
    }
  }

  async function handleToggleFav(item: LegalText) {
    setBusyId(item.id);
    try {
      await onToggleFavorite(item.id, !item.favorite);
      setReaderItem((curr) => (curr && curr.id === item.id ? { ...curr, favorite: !item.favorite } : curr));
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete(textId: string) {
    setBusyId(textId);
    try {
      await onDelete(textId);
      setConfirmDeleteId(null);
      setReaderItem((curr) => (curr && curr.id === textId ? null : curr));
    } finally {
      setBusyId(null);
    }
  }

  async function handleImportTextFile(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    if (importFileRef.current) {
      importFileRef.current.value = '';
    }
    try {
      const rawText = await file.text();
      if (!rawText.trim()) {
        setFormError('O arquivo selecionado está vazio.');
        return;
      }
      const baseTitle = file.name.replace(/\.(txt|md|rtf)$/i, '').replace(/[_-]+/g, ' ').trim();
      setFormState((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : baseTitle.slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE),
        content: rawText.slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT),
      }));
      setFormError(null);
      if (rawText.length > SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT) {
        onNotify(
          `Texto limitado aos primeiros ${SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT.toLocaleString('pt-BR')} caracteres.`,
        );
      }
    } catch {
      setFormError('Não foi possível ler o arquivo de texto.');
    }
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    const title = formState.title.trim();
    const content = formState.content.trim();
    const externalUrl = formState.externalUrl.trim();

    if (title.length < SCHEMA_LIMITS.MIN_LEGAL_TEXT_TITLE) {
      setFormError('Informe um título com pelo menos 2 caracteres.');
      return;
    }
    if (!content) {
      setFormError('Cole ou digite o conteúdo do texto jurídico.');
      return;
    }
    if (externalUrl && !SCHEMA_LIMITS.URL_PATTERN.test(externalUrl)) {
      setFormError('O link externo deve começar com http:// ou https://');
      return;
    }

    const payload: LegalTextInput = {
      title,
      area: formState.area,
      category: formState.category,
      content,
      reference: formState.reference.trim(),
      tags: parseTagsInput(formState.tagsInput),
      externalUrl,
      favorite: formState.favorite,
    };

    setSavingForm(true);
    setFormError(null);
    try {
      if (editingItem) {
        await onUpdate(editingItem.id, payload);
      } else {
        await onCreate(payload);
      }
      setFormOpen(false);
      setEditingItem(null);
    } catch {
      setFormError('Não foi possível salvar o texto agora. Tente novamente.');
    } finally {
      setSavingForm(false);
    }
  }

  function renderCard(item: LegalText) {
    const isDeleting = confirmDeleteId === item.id;
    const isCopied = copiedId === item.id;
    const preview = item.content.replace(/\s+/g, ' ').trim();
    const safeLink = safeExternalUrl(item.externalUrl);

    return (
      <article
        key={item.id}
        className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 transition-colors hover:border-slate-300"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-sm sm:text-[15px] font-semibold text-slate-900 leading-snug break-words">
              {item.title}
            </h3>
            <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="font-medium text-slate-700">{item.area}</span>
              <span aria-hidden="true">·</span>
              <span>{item.category}</span>
              {item.reference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[260px]">{item.reference}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatDateBr(item.addedDate)}</span>
            </p>
          </div>

          <button
            type="button"
            disabled={busyId === item.id}
            onClick={() => void handleToggleFav(item)}
            aria-label={item.favorite ? `Remover ${item.title} dos favoritos` : `Favoritar ${item.title}`}
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Star
              className={`w-4 h-4 ${
                item.favorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
              }`}
            />
          </button>
        </div>

        <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed line-clamp-3">
          {preview}
        </p>

        {item.tags.length > 0 && (
          <p className="text-[11px] text-slate-500">
            {item.tags.join(' · ')}
          </p>
        )}

        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReaderItem(item)}
            className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-slate-600" />
            Ler texto
          </button>

          <button
            type="button"
            onClick={() => void handleCopy(item, false)}
            className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Copiado
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-blue-700" />
                Copiar
              </>
            )}
          </button>

          {safeLink && (
            <a
              href={safeLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-soft-3d min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Fonte
            </a>
          )}

          <button
            type="button"
            onClick={() => openEditModal(item)}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Editar
          </button>

          {isDeleting ? (
            <div className="flex items-center gap-1.5 sm:ml-auto">
              <button
                type="button"
                disabled={busyId === item.id}
                onClick={() => void handleConfirmDelete(item.id)}
                className="min-h-[34px] px-3 py-1 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(item.id)}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-xl sm:ml-auto whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho contextual — deixa clara a diferença entre Acervo e Biblioteca de clientes */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Textos e modelos por área do Direito
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              Guarde teses, cláusulas, petições-modelo, súmulas e fundamentações catalogadas por área para consultar e copiar rapidamente — separado da <strong>Biblioteca</strong> de documentos dos clientes.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="btn-primary-3d w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo texto
          </button>
        </div>
      </section>

      {/* Busca e filtro por categoria */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar título, trecho do texto, súmula, artigo ou palavra-chave..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'todas' | LegalTextCategory)}
          aria-label="Filtrar por tipo de texto"
          className="min-h-[44px] px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600 sm:w-56 shrink-0"
        >
          <option value="todas">Todos os tipos</option>
          {LEGAL_TEXT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Catálogo interativo por área */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filtrar por área do Direito">
        <button
          type="button"
          role="tab"
          aria-selected={areaFilter === 'todas'}
          onClick={() => setAreaFilter('todas')}
          className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            areaFilter === 'todas'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          Todas as áreas{' '}
          <span className={`font-mono tabular-nums ml-0.5 ${areaFilter === 'todas' ? 'text-slate-200' : 'text-slate-400'}`}>
            {texts.length}
          </span>
        </button>

        {favoriteCount > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={areaFilter === 'favoritos'}
            onClick={() => setAreaFilter('favoritos')}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              areaFilter === 'favoritos'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${areaFilter === 'favoritos' ? 'fill-amber-300 text-amber-300' : 'text-amber-500'}`} />
            Favoritos{' '}
            <span className={`font-mono tabular-nums ${areaFilter === 'favoritos' ? 'text-slate-200' : 'text-slate-400'}`}>
              {favoriteCount}
            </span>
          </button>
        )}

        {areasWithCounts.map(({ area, count }) => {
          const active = areaFilter === area;
          return (
            <button
              key={area}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setAreaFilter(area)}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {area}{' '}
              <span className={`font-mono tabular-nums ml-0.5 ${active ? 'text-slate-200' : 'text-slate-400'}`}>
                {count}
              </span>
            </button>
          );
        })}

        {texts.length > 0 && (
          <select
            value={
              areaFilter !== 'todas' && areaFilter !== 'favoritos' ? areaFilter : ''
            }
            onChange={(e) => {
              const val = e.target.value as CauseType | '';
              setAreaFilter(val || 'todas');
            }}
            aria-label="Ir para outra área"
            className="min-h-[36px] px-2.5 py-1 text-xs bg-white text-slate-600 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            <option value="">Ir para área...</option>
            {CAUSE_TYPES.map((area) => (
              <option key={area} value={area}>
                {area} ({countsByArea.get(area) ?? 0})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Lista / agrupamento por área */}
      {filteredTexts.length === 0 ? (
        <div className="border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-3 bg-white">
          <BookOpen className="w-7 h-7 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-800">
              {texts.length === 0
                ? 'Seu acervo jurídico ainda está vazio'
                : 'Nenhum texto encontrado com esses filtros'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              {texts.length === 0
                ? 'Cadastre modelos de petições, teses, cláusulas ou jurisprudências e organize tudo por área do Direito para usar nos seus processos.'
                : 'Tente limpar a busca ou escolher outra área/tipo acima.'}
            </p>
          </div>
          {texts.length === 0 ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-primary-3d min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Cadastrar primeiro texto
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAreaFilter('todas');
                setCategoryFilter('todas');
                setSearch('');
              }}
              className="btn-soft-3d min-h-[38px] inline-flex items-center px-4 py-1.5 text-xs font-medium cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : groupedByArea ? (
        <div className="space-y-7">
          {groupedByArea.map(({ area, items }) => (
            <section key={area} className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  {area}{' '}
                  <span className="font-mono text-xs font-normal text-slate-500 tabular-nums ml-1">
                    {items.length} {items.length === 1 ? 'texto' : 'textos'}
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() => setAreaFilter(area)}
                  className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Filtrar área
                </button>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                {items.map(renderCard)}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {filteredTexts.map(renderCard)}
        </div>
      )}

      {/* Modal de leitura confortável */}
      {readerItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-6 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-text-reader-title"
          onClick={() => setReaderItem(null)}
        >
          <div
            className="bg-white w-full max-w-3xl max-h-[90vh] rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h2
                  id="legal-text-reader-title"
                  className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug break-words"
                >
                  {readerItem.title}
                </h2>
                <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="font-medium text-slate-700">{readerItem.area}</span>
                  <span aria-hidden="true">·</span>
                  <span>{readerItem.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatDateBr(readerItem.addedDate)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReaderItem(null)}
                aria-label="Fechar leitura"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
              {readerItem.reference && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Referência / fonte: </span>
                  {readerItem.reference}
                </div>
              )}

              <div className="text-[15px] text-slate-800 leading-7 whitespace-pre-wrap break-words font-sans max-w-[75ch]">
                {readerItem.content}
              </div>

              {readerItem.tags.length > 0 && (
                <p className="pt-3 border-t border-slate-100 text-xs text-slate-500">
                  Palavras-chave: {readerItem.tags.join(' · ')}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(readerItem, false)}
                className="btn-primary-3d min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedId === readerItem.id ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar texto
                  </>
                )}
              </button>

              {readerItem.reference && (
                <button
                  type="button"
                  onClick={() => void handleCopy(readerItem, true)}
                  className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-600" />
                  Copiar c/ referência
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleFav(readerItem)}
                className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    readerItem.favorite ? 'fill-amber-400 text-amber-500' : 'text-slate-500'
                  }`}
                />
                {readerItem.favorite ? 'Favorito' : 'Favoritar'}
              </button>

              {(() => {
                const safeLink = safeExternalUrl(readerItem.externalUrl);
                return safeLink ? (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir fonte
                  </a>
                ) : null;
              })()}

              <button
                type="button"
                onClick={() => openEditModal(readerItem)}
                className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 sm:ml-auto cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-slate-600" />
                Editar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de cadastro / edição */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-6 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-text-form-title"
          onClick={() => {
            if (!savingForm) setFormOpen(false);
          }}
        >
          <form
            onSubmit={(e) => void handleSubmitForm(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl max-h-[92vh] rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2
                id="legal-text-form-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900"
              >
                {editingItem ? 'Editar texto jurídico' : 'Novo texto no acervo'}
              </h2>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => setFormOpen(false)}
                aria-label="Fechar formulário"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-title">
                  Título *
                </label>
                <input
                  id="lt-title"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE}
                  value={formState.title}
                  onChange={(e) => setFormState((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Ex.: Tese de dano moral por negativação indevida"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-area">
                    Área do Direito *
                  </label>
                  <select
                    id="lt-area"
                    value={formState.area}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, area: e.target.value as CauseType }))
                    }
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  >
                    {CAUSE_TYPES.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-category">
                    Tipo de texto *
                  </label>
                  <select
                    id="lt-category"
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        category: e.target.value as LegalTextCategory,
                      }))
                    }
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  >
                    {LEGAL_TEXT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-ref">
                    Referência / fundamentação (opcional)
                  </label>
                  <input
                    id="lt-ref"
                    type="text"
                    maxLength={SCHEMA_LIMITS.MAX_LEGAL_TEXT_REFERENCE}
                    value={formState.reference}
                    onChange={(e) => setFormState((p) => ({ ...p, reference: e.target.value }))}
                    placeholder="Ex.: STJ, Súmula 385 · Art. 186 do CC"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-tags">
                    Palavras-chave (separadas por vírgula)
                  </label>
                  <input
                    id="lt-tags"
                    type="text"
                    value={formState.tagsInput}
                    onChange={(e) => setFormState((p) => ({ ...p, tagsInput: e.target.value }))}
                    placeholder="Ex.: dano moral, tutela, liminar"
                    className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5" htmlFor="lt-url">
                  Link externo da fonte ou legislação (opcional)
                </label>
                <input
                  id="lt-url"
                  type="url"
                  maxLength={SCHEMA_LIMITS.MAX_PROCESS_URL}
                  value={formState.externalUrl}
                  onChange={(e) => setFormState((p) => ({ ...p, externalUrl: e.target.value }))}
                  placeholder="https://www.planalto.gov.br/..."
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-700" htmlFor="lt-content">
                    Conteúdo do texto jurídico *
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      ref={importFileRef}
                      type="file"
                      accept=".txt,.md,text/plain"
                      className="hidden"
                      onChange={(e) => void handleImportTextFile(e.target.files)}
                    />
                    <button
                      type="button"
                      onClick={() => importFileRef.current?.click()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      Importar .txt
                    </button>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {formState.content.length.toLocaleString('pt-BR')} /{' '}
                      {SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT.toLocaleString('pt-BR')}
                    </span>
                  </div>
                </div>
                <textarea
                  id="lt-content"
                  required
                  rows={10}
                  maxLength={SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT}
                  value={formState.content}
                  onChange={(e) => setFormState((p) => ({ ...p, content: e.target.value }))}
                  placeholder="Cole ou escreva aqui a tese, cláusula, trecho de jurisprudência ou modelo de peça..."
                  className="w-full px-3.5 py-3 text-sm bg-white border border-slate-300 rounded-xl leading-relaxed focus:outline-none focus:border-blue-600 resize-y"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formState.favorite}
                  onChange={(e) => setFormState((p) => ({ ...p, favorite: e.target.checked }))}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>Destacar nos favoritos (aparece primeiro na lista)</span>
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={savingForm}
                onClick={() => setFormOpen(false)}
                className="btn-soft-3d min-h-[40px] px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="btn-primary-3d min-h-[40px] px-5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {savingForm
                  ? 'Salvando...'
                  : editingItem
                    ? 'Salvar alterações'
                    : 'Salvar no acervo'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
