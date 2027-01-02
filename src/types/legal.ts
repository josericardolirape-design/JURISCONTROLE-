export const CAUSE_TYPES = [
  'Cível',
  'Trabalhista',
  'Família',
  'Previdenciário',
  'Tributário',
  'Criminal',
  'Consumidor',
  'Imobiliário',
  'Empresarial',
  'Outro',
] as const;

export type CauseType = (typeof CAUSE_TYPES)[number];

export const CASE_STATUSES = [
  'Inicial',
  'Em andamento',
  'Aguardando audiência',
  'Sentença',
  'Recurso',
  'Encerrado',
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export const TRANSFER_REASONS = [
  'Remessa / Declínio de competência',
  'Carta precatória',
  'Desmembramento',
  'Redistribuição',
  'Recurso / Instância superior',
  'Outro',
] as const;

export type InstallmentKind = 'sinal' | 'parcela';

export const PAYMENT_METHODS = [
  'Pix',
  'Transferência / TED',
  'Dinheiro',
  'Cartão de crédito',
  'Cartão de débito',
  'Boleto',
  'Cheque',
  'Outro',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type ScheduleInterval = 'mensal' | 'quinzenal' | 'semanal' | 'bimestral' | 'trimestral';

export const SCHEDULE_INTERVALS: Array<{ id: ScheduleInterval; label: string }> = [
  { id: 'mensal', label: 'Mensal (a cada 30 dias)' },
  { id: 'quinzenal', label: 'Quinzenal (15 dias)' },
  { id: 'semanal', label: 'Semanal (7 dias)' },
  { id: 'bimestral', label: 'Bimestral (2 meses)' },
  { id: 'trimestral', label: 'Trimestral (3 meses)' },
];

// Validation constants synced verbatim with firebase-blueprint.json
export const MARITAL_STATUSES = [
  'Solteiro(a)',
  'Casado(a)',
  'Uni?o est?vel',
  'Divorciado(a)',
  'Separado(a)',
  'Vi?vo(a)',
] as const;

export type MaritalStatus = (typeof MARITAL_STATUSES)[number];

export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  CPF_PATTERN: /^[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}$/,
  OPTIONAL_CPF_PATTERN: /^$|^[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}$/,
  CEP_PATTERN: /^[0-9]{5}-?[0-9]{3}$/,
  OPTIONAL_CEP_PATTERN: /^$|^[0-9]{5}-?[0-9]{3}$/,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  OPTIONAL_DATE_PATTERN: /^$|^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  URL_PATTERN: /^$|^https?:\/\/.+$/,
  MAX_CLIENT_NAME: 120,
  MIN_CLIENT_NAME: 2,
  MAX_ADDRESS: 260,
  MIN_ADDRESS: 0,
  MAX_PHONE: 30,
  MAX_CEP: 9,
  MAX_PROCESS_NUMBER: 30,
  MAX_COURT_CODE: 20,
  MAX_PROCESS_URL: 500,
  MAX_TRANSFER_REASON: 120,
  MAX_NOTES: 4000,
  MAX_LABEL: 40,
  MAX_OFFICE_NAME: 120,
  MAX_OAB: 40,
  MAX_AUDIO_TITLE: 120,
  MAX_AUDIO_DURATION_SEC: 14400,
  MAX_DOC_FILENAME: 180,
  MAX_DOC_TYPE: 60,
  MAX_DOC_SUMMARY: 300,
  MAX_MONEY: 1000000000,
  MAX_INSTALLMENTS: 60,
  MAX_SPLITS: 10,
  MAX_PHONES: 8,
  MAX_CHECKLIST_ITEMS: 25,
  MAX_CHECKLIST_LABEL: 100,
  MIN_ALERT_DAYS: 1,
  MAX_ALERT_DAYS: 60,
  MIN_LEGAL_TEXT_TITLE: 2,
  MAX_LEGAL_TEXT_TITLE: 160,
  MAX_LEGAL_TEXT_CONTENT: 50000,
  MAX_LEGAL_TEXT_REFERENCE: 300,
  MAX_LEGAL_TEXT_SUMMARY: 400,
  MAX_LEGAL_TEXT_TAGS: 8,
  MAX_LEGAL_TEXT_TAG_LENGTH: 40,
  MAX_ACTION_TYPE: 120,
  MAX_LINKED_TEMPLATES: 15,
  MAX_PRINT_LOGO_DATA_URL: 120000,
  LOGO_DATA_URL_PATTERN: /^$|^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/,
  MAX_WATERMARK_TEXT: 80,
  MIN_WATERMARK_OPACITY: 5,
  MAX_WATERMARK_OPACITY: 40,
  MAX_PRINT_PATH_TEMPLATE: 160,
  MAX_PRINT_HEADER_TEXT: 180,
  MAX_PAYER_DOCUMENT: 20,
  PAYER_DOCUMENT_PATTERN: /^$|^[0-9.\-/ ]+$/,
  MAX_RECEIPT_NOTES: 500,
  MAX_RECEIPT_NUMBER: 999999999,
} as const;

export interface Colleague {
  id: string;
  ownerId: string;
  name: string;
  oabNumber: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InstallmentSplit {
  colleagueId: string;
  name: string;
  oabNumber: string;
  percentage: number;
}

export interface ClientPhone {
  label: string;
  number: string;
  isWhatsapp: boolean;
}

export interface ClientDocChecklistItem {
  id: string;
  label: string;
  required: boolean;
  received: boolean;
}

export interface ClientRecord {
  id: string;
  ownerId: string;
  name: string;
  cpf: string;
  maritalStatus: MaritalStatus | '';
  cep: string;
  address: string;
  phone: string;
  phones?: ClientPhone[];
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LegalCase {
  id: string;
  ownerId: string;
  clientId?: string;
  clientName: string;
  clientCpf: string;
  clientMaritalStatus?: MaritalStatus | '';
  clientCep?: string;
  clientAddress: string;
  clientPhone: string;
  clientPhones?: ClientPhone[];
  causeType: CauseType;
  actionType?: string;
  processNumber: string;
  courtCode: string;
  processUrl: string;
  originCourtCode?: string;
  originProcessNumber?: string;
  originProcessUrl?: string;
  transferReason?: string;
  caseValue: number;
  feeTotal: number;
  downPayment: number;
  downPaymentDate: string;
  downPaymentPaid: boolean;
  installmentCount: number;
  status: CaseStatus;
  notes: string;
  docChecklist?: ClientDocChecklistItem[];
  linkedTemplateIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Installment {
  id: string;
  ownerId: string;
  caseId: string;
  clientName: string;
  processNumber: string;
  label: string;
  kind: InstallmentKind;
  number: number;
  amount: number;
  dueDate: string;
  paid: boolean;
  paidAt: string;
  isSplit?: boolean;
  splits?: InstallmentSplit[];
  receiptNumber?: number;
  paymentMethod?: PaymentMethod | '';
  payerName?: string;
  payerDocument?: string;
  payerAddress?: string;
  receiptNotes?: string;
  receiptIssuedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrintSettings {
  logoDataUrl: string;
  showLogo: boolean;
  watermarkEnabled: boolean;
  watermarkMode: 'texto' | 'logo';
  watermarkText: string;
  watermarkOpacity: number;
  showPageNumbers: boolean;
  showPrintPath: boolean;
  printPathTemplate: string;
  printHeaderText: string;
}

export interface UserPreference {
  ownerId: string;
  officeName: string;
  oabNumber: string;
  alertDaysAhead: number;
  defaultCourt: string;
  printSettings?: PrintSettings;
  lastReceiptNumber?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CaseNote {
  id: string;
  ownerId: string;
  caseId: string;
  entryDate: string;
  text: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CaseAudio {
  id: string;
  ownerId: string;
  caseId: string;
  title: string;
  recordedDate: string;
  durationSec: number;
  mimeType: string;
  sizeBytes: number;
  driveFileId: string;
  driveWebViewLink: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DocumentConfidence = 'alta' | 'media' | 'baixa';
export type DocumentMatchStatus = 'pendente' | 'arquivado';
export type DocumentMatchMethod = 'nenhum' | 'cpf' | 'nome' | 'manual';

export interface CaseDocument {
  id: string;
  ownerId: string;
  caseId: string;
  clientName: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  documentType: string;
  detectedName: string;
  detectedCpf: string;
  summary: string;
  confidence: DocumentConfidence;
  matchStatus: DocumentMatchStatus;
  matchMethod: DocumentMatchMethod;
  driveFileId: string;
  driveWebViewLink: string;
  contentHash?: string;
  addedDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const LEGAL_TEXT_CATEGORIES = [
  'Peça / Modelo',
  'Tese / Fundamentação',
  'Cláusula',
  'Jurisprudência',
  'Legislação / Súmula',
  'Despacho / Ofício',
  'Outro',
] as const;

export type LegalTextCategory = (typeof LEGAL_TEXT_CATEGORIES)[number];

export interface LegalText {
  id: string;
  ownerId: string;
  title: string;
  area: CauseType;
  category: LegalTextCategory;
  content: string;
  reference: string;
  tags: string[];
  externalUrl: string;
  favorite: boolean;
  addedDate: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  summary?: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  contentHash?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AlertLevel = 'vencida' | 'hoje' | 'proxima' | 'a_vencer' | 'paga';

export type AppView =
  | 'processos'
  | 'clientes'
  | 'cadastrar_cliente'
  | 'biblioteca'
  | 'acervo'
  | 'financeiro'
  | 'novo'
  | 'config';

export type CaseDetailMode = 'processo' | 'financeiro';

export interface CustomInstallmentDraft {
  label: string;
  kind: InstallmentKind;
  number: number;
  amount: number;
  dueDate: string;
  paid: boolean;
  isSplit: boolean;
  splits: InstallmentSplit[];
}

export interface CaseFormDraft {
  clientId: string;
  clientName: string;
  clientCpf: string;
  clientMaritalStatus: MaritalStatus | '';
  clientCep: string;
  clientAddress: string;
  clientPhone: string;
  clientPhones: ClientPhone[];
  causeType: CauseType;
  actionType: string;
  processNumber: string;
  courtCode: string;
  processUrl: string;
  customUrlLocked: boolean;
  hasCourtTransfer: boolean;
  originCourtCode: string;
  originProcessNumber: string;
  originProcessUrl: string;
  originCustomUrlLocked: boolean;
  transferReason: string;
  caseValue: number;
  feeTotal: number;
  downPayment: number;
  downPaymentDate: string;
  downPaymentPaid: boolean;
  installmentCount: number;
  firstInstallmentDate: string;
  scheduleInterval: ScheduleInterval;
  status: CaseStatus;
  notes: string;
}
