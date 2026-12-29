import {
  SCHEMA_LIMITS,
  type CaseDocument,
  type CauseType,
  type ClientDocChecklistItem,
} from '../types/legal';
import {
  buildChecklistForAction,
  TJPE_ACTIONS_BY_CAUSE,
} from './tjpeActions';

export const DEFAULT_LEGAL_DOC_CHECKLIST: ReadonlyArray<{
  id: string;
  label: string;
  required: boolean;
}> = [
  { id: 'doc_rg_cpf_cnh', label: 'RG e CPF (ou CNH)', required: true },
  { id: 'doc_residencia', label: 'Comprovante de residência atualizado', required: true },
  { id: 'doc_estado_civil', label: 'Certidão de nascimento ou casamento', required: false },
  { id: 'doc_procuracao', label: 'Procuração ad judicia assinada', required: true },
  { id: 'doc_contrato', label: 'Contrato de honorários assinado', required: true },
  {
    id: 'doc_hipossuficiencia',
    label: 'Declaração de hipossuficiência (Justiça Gratuita)',
    required: false,
  },
  { id: 'doc_renda', label: 'Comprovante de renda / contracheques', required: false },
  {
    id: 'doc_provas',
    label: 'Provas e documentos do fato (prints, laudos, B.O.)',
    required: true,
  },
  {
    id: 'doc_processos_ant',
    label: 'Notificações ou cópias de processos anteriores',
    required: false,
  },
];

export const AREA_EXTRA_DOCS: Partial<
  Record<CauseType, ReadonlyArray<{ id: string; label: string; required: boolean }>>
> = Object.fromEntries(
  (Object.keys(TJPE_ACTIONS_BY_CAUSE) as CauseType[]).map((cause) => [
    cause,
    TJPE_ACTIONS_BY_CAUSE[cause][0]?.checklist ?? [],
  ]),
) as Partial<Record<CauseType, ReadonlyArray<{ id: string; label: string; required: boolean }>>>;

export function createDefaultChecklist(
  causeType: CauseType = 'Cível',
  actionType?: string,
): ClientDocChecklistItem[] {
  return buildChecklistForAction(causeType, actionType);
}

export function getEffectiveChecklist(
  saved?: ClientDocChecklistItem[],
  causeType: CauseType = 'Cível',
  actionType?: string,
): ClientDocChecklistItem[] {
  if (Array.isArray(saved) && saved.length > 0) {
    return saved;
  }
  return createDefaultChecklist(causeType, actionType);
}

export function sanitizeChecklistItems(
  items: ClientDocChecklistItem[],
): ClientDocChecklistItem[] {
  return items
    .slice(0, SCHEMA_LIMITS.MAX_CHECKLIST_ITEMS)
    .map((item) => {
      const cleanId = (item.id || '')
        .replace(/[^a-zA-Z0-9_\-]/g, '')
        .slice(0, 64);
      const cleanLabel = (item.label || '')
        .trim()
        .slice(0, SCHEMA_LIMITS.MAX_CHECKLIST_LABEL);
      return {
        id: cleanId || makeChecklistItemId(),
        label: cleanLabel,
        required: Boolean(item.required),
        received: Boolean(item.received),
      };
    })
    .filter((item) => item.label.length >= 1);
}

export function makeChecklistItemId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  return `chk_${Date.now()}_${rand}`.slice(0, 64);
}

export function getChecklistProgress(
  items?: ClientDocChecklistItem[],
  causeType: CauseType = 'Cível',
  actionType?: string,
): {
  receivedCount: number;
  totalCount: number;
  missingRequiredCount: number;
} {
  const effective = getEffectiveChecklist(items, causeType, actionType);
  const receivedCount = effective.filter((i) => i.received).length;
  const missingRequiredCount = effective.filter((i) => i.required && !i.received).length;
  return {
    receivedCount,
    totalCount: effective.length,
    missingRequiredCount,
  };
}

function normalizeForMatch(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const HINT_RULES: ReadonlyArray<{ itemTokens: string[]; docTokens: string[] }> = [
  { itemTokens: ['rg', 'cpf', 'cnh', 'identidade'], docTokens: ['rg', 'cpf', 'cnh', 'identidade'] },
  { itemTokens: ['residencia', 'endereco'], docTokens: ['residencia', 'endereco', 'luz', 'agua', 'energia', 'conta'] },
  { itemTokens: ['procuracao'], docTokens: ['procuracao'] },
  { itemTokens: ['contrato', 'honorarios'], docTokens: ['contrato', 'honorario'] },
  { itemTokens: ['hipossuficiencia', 'justica gratuita'], docTokens: ['hipossuficiencia', 'gratuita', 'pobreza'] },
  { itemTokens: ['renda', 'contracheque', 'holerite'], docTokens: ['renda', 'contracheque', 'holerite', 'salario'] },
  { itemTokens: ['nascimento', 'casamento'], docTokens: ['nascimento', 'casamento', 'certidao'] },
  { itemTokens: ['boletim', 'b.o.', 'inquerito'], docTokens: ['boletim', 'inquerito', 'ocorrencia', 'bo'] },
  { itemTokens: ['ctps', 'carteira de trabalho'], docTokens: ['ctps', 'carteira'] },
  { itemTokens: ['cnis'], docTokens: ['cnis', 'inss'] },
  { itemTokens: ['laudo', 'atestado', 'exame'], docTokens: ['laudo', 'atestado', 'exame', 'medico'] },
];

export function findMatchingLibraryDoc(
  itemLabel: string,
  docs: CaseDocument[],
): CaseDocument | null {
  if (docs.length === 0) return null;
  const labelNorm = normalizeForMatch(itemLabel);

  for (const rule of HINT_RULES) {
    if (!rule.itemTokens.some((tok) => labelNorm.includes(tok))) continue;
    const hit = docs.find((d) => {
      const text = normalizeForMatch(`${d.fileName} ${d.documentType} ${d.summary}`);
      return rule.docTokens.some((dt) => text.includes(dt));
    });
    if (hit) return hit;
  }
  return null;
}

const LEGACY_CHECKLIST_IDS = new Set([
  'doc_rg_cpf_cnh',
  'doc_residencia',
  'doc_estado_civil',
  'doc_procuracao',
  'doc_contrato',
  'doc_hipossuficiencia',
  'doc_renda',
  'doc_provas',
  'doc_processos_ant',
  'chk_procuracao',
  'chk_contrato',
  'chk_rg_cpf',
  'chk_residencia',
  'chk_hipossuf',
  'chk_renda',
]);

export function isLegacyGenericChecklist(items?: ClientDocChecklistItem[]): boolean {
  if (!Array.isArray(items) || items.length === 0) return false;
  const legacyCount = items.filter((item) => LEGACY_CHECKLIST_IDS.has(item.id)).length;
  return legacyCount >= 3;
}

function labelsReferToSameDoc(existingLabel: string, targetLabel: string): boolean {
  const a = normalizeForMatch(existingLabel);
  const b = normalizeForMatch(targetLabel);
  if (!a || !b) return false;
  if (a === b) return true;
  for (const rule of HINT_RULES) {
    const aMatches = rule.itemTokens.some((tok) => a.includes(tok));
    const bMatches = rule.itemTokens.some((tok) => b.includes(tok));
    if (aMatches && bMatches) return true;
  }
  return false;
}

export function mergeActionChecklistPreservingReceived(
  existing: ClientDocChecklistItem[] | undefined,
  causeType: CauseType,
  actionType?: string,
): ClientDocChecklistItem[] {
  const next = buildChecklistForAction(causeType, actionType);
  if (!Array.isArray(existing) || existing.length === 0) {
    return next;
  }

  const receivedOld = existing.filter((item) => item.received);
  const matchedOldIds = new Set<string>();

  const merged = next.map((target) => {
    const match = receivedOld.find(
      (old) =>
        !matchedOldIds.has(old.id) &&
        (old.id === target.id || labelsReferToSameDoc(old.label, target.label)),
    );
    if (match) {
      matchedOldIds.add(match.id);
      return { ...target, received: true };
    }
    return target;
  });

  // Preserva documentos já marcados como recebidos que não existem no novo checklist padrão
  for (const old of receivedOld) {
    if (matchedOldIds.has(old.id)) continue;
    if (merged.length >= SCHEMA_LIMITS.MAX_CHECKLIST_ITEMS) break;
    merged.push({ ...old, received: true });
  }

  return sanitizeChecklistItems(merged);
}

