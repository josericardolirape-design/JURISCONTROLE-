import {
  SCHEMA_LIMITS,
  type CaseDocument,
  type CauseType,
  type ClientDocChecklistItem,
} from '../types/legal';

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
> = {
  Criminal: [
    { id: 'ext_crim_bo', label: 'Boletim de Ocorrência (B.O.) / Inquérito', required: true },
    { id: 'ext_crim_intimacao', label: 'Intimação, denúncia ou mandado recebido', required: true },
    { id: 'ext_crim_testemunhas', label: 'Dados de testemunhas (nome, telefone e endereço)', required: false },
  ],
  Trabalhista: [
    { id: 'ext_trab_ctps', label: 'CTPS (digital ou física)', required: true },
    { id: 'ext_trab_trct', label: 'TRCT e aviso prévio', required: false },
    { id: 'ext_trab_fgts', label: 'Extrato do FGTS e holerites', required: true },
  ],
  Família: [
    { id: 'ext_fam_filhos', label: 'Certidão de nascimento dos filhos', required: true },
    { id: 'ext_fam_bens', label: 'Relação de bens / escrituras e veículos', required: false },
    { id: 'ext_fam_despesas', label: 'Comprovantes de despesas dos filhos / família', required: false },
  ],
  Previdenciário: [
    { id: 'ext_prev_cnis', label: 'Extrato CNIS atualizado (Meu INSS)', required: true },
    { id: 'ext_prev_carta', label: 'Carta de indeferimento ou concessão do INSS', required: false },
    { id: 'ext_prev_laudos', label: 'Laudos, atestados e exames médicos', required: true },
  ],
  Cível: [
    { id: 'ext_civ_contrato', label: 'Contrato ou termo objeto da ação', required: true },
    { id: 'ext_civ_comprov', label: 'Comprovantes de pagamento / notas fiscais', required: false },
  ],
  Consumidor: [
    { id: 'ext_cons_nf', label: 'Nota fiscal, fatura ou comprovante da compra', required: true },
    { id: 'ext_cons_proto', label: 'Protocolos de reclamação / Procon / Consumidor.gov', required: false },
  ],
  Imobiliário: [
    { id: 'ext_imob_matricula', label: 'Matrícula atualizada do imóvel', required: true },
    { id: 'ext_imob_contrato', label: 'Contrato de compra e venda ou locação', required: true },
  ],
  Tributário: [
    { id: 'ext_trib_cda', label: 'Auto de infração, CDA ou notificação fiscal', required: true },
    { id: 'ext_trib_guias', label: 'Guias pagas / DARFs / certidões negativas', required: false },
  ],
};

export function createDefaultChecklist(): ClientDocChecklistItem[] {
  return DEFAULT_LEGAL_DOC_CHECKLIST.map((item) => ({
    id: item.id,
    label: item.label,
    required: item.required,
    received: false,
  }));
}

export function getEffectiveChecklist(
  saved?: ClientDocChecklistItem[],
): ClientDocChecklistItem[] {
  if (Array.isArray(saved) && saved.length > 0) {
    return saved;
  }
  return createDefaultChecklist();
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

export function getChecklistProgress(items?: ClientDocChecklistItem[]): {
  receivedCount: number;
  totalCount: number;
  missingRequiredCount: number;
} {
  const effective = getEffectiveChecklist(items);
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
