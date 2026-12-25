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
  'Em andamento',
  'Aguardando audiência',
  'Sentença',
  'Recurso',
  'Encerrado',
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export type InstallmentKind = 'sinal' | 'parcela';

// Validation constants synced verbatim with firebase-blueprint.json
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  CPF_PATTERN: /^[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}$/,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  OPTIONAL_DATE_PATTERN: /^$|^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  URL_PATTERN: /^$|^https?:\/\/.+$/,
  MAX_CLIENT_NAME: 120,
  MIN_CLIENT_NAME: 2,
  MAX_ADDRESS: 260,
  MIN_ADDRESS: 5,
  MAX_PHONE: 30,
  MAX_PROCESS_NUMBER: 30,
  MAX_COURT_CODE: 20,
  MAX_PROCESS_URL: 500,
  MAX_NOTES: 1000,
  MAX_LABEL: 40,
  MAX_OFFICE_NAME: 120,
  MAX_OAB: 40,
  MAX_MONEY: 1000000000,
  MAX_INSTALLMENTS: 60,
  MIN_ALERT_DAYS: 1,
  MAX_ALERT_DAYS: 60,
} as const;

export interface LegalCase {
  id: string;
  ownerId: string;
  clientName: string;
  clientCpf: string;
  clientAddress: string;
  clientPhone: string;
  causeType: CauseType;
  processNumber: string;
  courtCode: string;
  processUrl: string;
  caseValue: number;
  feeTotal: number;
  downPayment: number;
  downPaymentDate: string;
  downPaymentPaid: boolean;
  installmentCount: number;
  status: CaseStatus;
  notes: string;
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPreference {
  ownerId: string;
  officeName: string;
  oabNumber: string;
  alertDaysAhead: number;
  defaultCourt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AlertLevel = 'vencida' | 'hoje' | 'proxima' | 'a_vencer' | 'paga';

export type AppView = 'processos' | 'atencao' | 'financeiro' | 'novo' | 'codigo' | 'config';

export interface CaseFormDraft {
  clientName: string;
  clientCpf: string;
  clientAddress: string;
  clientPhone: string;
  causeType: CauseType;
  processNumber: string;
  courtCode: string;
  processUrl: string;
  customUrlLocked: boolean;
  caseValue: number;
  feeTotal: number;
  downPayment: number;
  downPaymentDate: string;
  downPaymentPaid: boolean;
  installmentCount: number;
  firstInstallmentDate: string;
  status: CaseStatus;
  notes: string;
}
