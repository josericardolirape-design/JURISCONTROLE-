import type {
  AlertLevel,
  ClientPhone,
  Installment,
  InstallmentSplit,
  LegalCase,
  ScheduleInterval,
} from '../types/legal';

export interface CourtOption {
  code: string;
  name: string;
  system: string;
  buildUrl: (cleanCnj: string, formattedCnj: string) => string;
}

export const COURT_OPTIONS: CourtOption[] = [
  {
    code: 'TJSP',
    name: 'TJSP — Tribunal de Justiça de São Paulo',
    system: 'e-SAJ',
    buildUrl: (_clean, formatted) =>
      formatted
        ? `https://esaj.tjsp.jus.br/cpopg/search.do?conversationId=&cbPesquisa=NUMPROC&dadosConsulta.valorConsultaNuUnificado=${encodeURIComponent(formatted)}&dadosConsulta.tipoNuProcesso=UNIFICADO`
        : 'https://esaj.tjsp.jus.br/cpopg/open.do',
  },
  {
    code: 'TJRJ',
    name: 'TJRJ — Tribunal de Justiça do Rio de Janeiro',
    system: 'PJe / Portal TJRJ',
    buildUrl: (clean) =>
      clean
        ? `https://www3.tjrj.jus.br/consultaprocessual/#/consultapublica?numProcessoCNJ=${encodeURIComponent(clean)}`
        : 'https://www3.tjrj.jus.br/consultaprocessual/',
  },
  {
    code: 'TJPE',
    name: 'TJPE — Tribunal de Justiça de Pernambuco',
    system: 'PJe 1º Grau',
    buildUrl: (_clean, formatted) =>
      formatted
        ? `https://pje.tjpe.jus.br/1g/ConsultaPublica/listView.seam?numeroProcesso=${encodeURIComponent(formatted)}`
        : 'https://pje.tjpe.jus.br/1g/ConsultaPublica/listView.seam',
  },
  {
    code: 'TJMG',
    name: 'TJMG — Tribunal de Justiça de Minas Gerais',
    system: 'PJe / Portal TJMG',
    buildUrl: (clean) =>
      clean
        ? `https://www4.tjmg.jus.br/juridico/sf/proc_resultado2.jsp?listaProcessos=${encodeURIComponent(clean)}`
        : 'https://www.tjmg.jus.br/portal-tjmg/processos/',
  },
  {
    code: 'TJRS',
    name: 'TJRS — Tribunal de Justiça do Rio Grande do Sul',
    system: 'eproc',
    buildUrl: (clean) =>
      clean
        ? `https://www.tjrs.jus.br/novo/busca/?return=proc&client=wp_index&numero_processo=${encodeURIComponent(clean)}`
        : 'https://www.tjrs.jus.br/novo/processos-e-servicos/consultas-processuais/',
  },
  {
    code: 'TJBA',
    name: 'TJBA — Tribunal de Justiça da Bahia',
    system: 'PJe 1º Grau',
    buildUrl: (_clean, formatted) =>
      formatted
        ? `https://pje.tjba.jus.br/pje/ConsultaPublica/listView.seam?numeroProcesso=${encodeURIComponent(formatted)}`
        : 'https://pje.tjba.jus.br/pje/ConsultaPublica/listView.seam',
  },
  {
    code: 'TJPR',
    name: 'TJPR — Tribunal de Justiça do Paraná',
    system: 'Projudi',
    buildUrl: () => 'https://projudi.tjpr.jus.br/projudi/processo/buscaProcessosQualquerInstancia.do',
  },
  {
    code: 'TJDF',
    name: 'TJDFT — Tribunal de Justiça do Distrito Federal',
    system: 'PJe',
    buildUrl: (_clean, formatted) =>
      formatted
        ? `https://pje.tjdft.jus.br/consultapublica/ConsultaPublica/listView.seam?numeroProcesso=${encodeURIComponent(formatted)}`
        : 'https://pje.tjdft.jus.br/consultapublica/ConsultaPublica/listView.seam',
  },
  {
    code: 'TRT',
    name: 'TRT — Justiça do Trabalho (Consulta Unificada)',
    system: 'PJe-JT',
    buildUrl: (clean) =>
      clean
        ? `https://consultaprocessual.tst.jus.br/consultaProcessual/action/form.do?numProc=${encodeURIComponent(clean)}`
        : 'https://pje.csjt.jus.br/consultaprocessual/',
  },
  {
    code: 'TRF1',
    name: 'TRF1 — Justiça Federal da 1ª Região',
    system: 'PJe',
    buildUrl: (_clean, formatted) =>
      formatted
        ? `https://pje1g.trf1.jus.br/consultapublica/ConsultaPublica/listView.seam?numeroProcesso=${encodeURIComponent(formatted)}`
        : 'https://pje1g.trf1.jus.br/consultapublica/ConsultaPublica/listView.seam',
  },
  {
    code: 'TRF5',
    name: 'TRF5 — Justiça Federal da 5ª Região',
    system: 'PJe',
    buildUrl: (_clean, formatted) =>
      formatted
        ? `https://pje.trf5.jus.br/pjeconsulta/ConsultaPublica/listView.seam?numeroProcesso=${encodeURIComponent(formatted)}`
        : 'https://pje.trf5.jus.br/pjeconsulta/ConsultaPublica/listView.seam',
  },
  {
    code: 'STJ',
    name: 'STJ — Superior Tribunal de Justiça',
    system: 'Portal STJ',
    buildUrl: (clean) =>
      clean
        ? `https://processo.stj.jus.br/processo/pesquisa/?num_registro=&termo=${encodeURIComponent(clean)}`
        : 'https://processo.stj.jus.br/processo/pesquisa/',
  },
  {
    code: 'STF',
    name: 'STF — Supremo Tribunal Federal',
    system: 'Portal STF',
    buildUrl: (clean) =>
      clean
        ? `https://portal.stf.jus.br/processos/listarProcessos.asp?classe=&numeroProcesso=${encodeURIComponent(clean)}`
        : 'https://portal.stf.jus.br/processos/',
  },
  {
    code: 'JUSBRASIL',
    name: 'Busca Geral (Qualquer Tribunal / CNJ)',
    system: 'Consulta Pública',
    buildUrl: (_clean, formatted) =>
      formatted
        ? `https://www.jusbrasil.com.br/processos/nome/?q=${encodeURIComponent(formatted)}`
        : 'https://www.cnj.jus.br/programas-e-acoes/numeracao-unica/',
  },
];

export function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function isValidCpf(cpf: string): boolean {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let check = (sum * 10) % 11;
  if (check === 10) check = 0;
  if (check !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  check = (sum * 10) % 11;
  if (check === 10) check = 0;
  return check === Number(digits[10]);
}

export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

export function formatCnjNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 20);
  if (digits.length <= 7) return digits;
  if (digits.length <= 9) return `${digits.slice(0, 7)}-${digits.slice(7)}`;
  if (digits.length <= 13) return `${digits.slice(0, 7)}-${digits.slice(7, 9)}.${digits.slice(9)}`;
  if (digits.length <= 14) return `${digits.slice(0, 7)}-${digits.slice(7, 9)}.${digits.slice(9, 13)}.${digits.slice(13)}`;
  if (digits.length <= 16) {
    return `${digits.slice(0, 7)}-${digits.slice(7, 9)}.${digits.slice(9, 13)}.${digits.slice(13, 14)}.${digits.slice(14)}`;
  }
  return `${digits.slice(0, 7)}-${digits.slice(7, 9)}.${digits.slice(9, 13)}.${digits.slice(13, 14)}.${digits.slice(14, 16)}.${digits.slice(16, 20)}`;
}

export function inferCourtFromCnj(cnj: string): string | null {
  const digits = cnj.replace(/\D/g, '');
  if (digits.length < 16) return null;
  const ramo = digits.slice(13, 14);
  const trib = digits.slice(14, 16);

  if (ramo === '5') return 'TRT';
  if (ramo === '4') {
    if (trib === '01') return 'TRF1';
    if (trib === '05') return 'TRF5';
    return 'JUSBRASIL';
  }
  if (ramo === '8') {
    const map: Record<string, string> = {
      '26': 'TJSP',
      '19': 'TJRJ',
      '17': 'TJPE',
      '13': 'TJMG',
      '21': 'TJRS',
      '05': 'TJBA',
      '16': 'TJPR',
      '07': 'TJDF',
    };
    return map[trib] ?? 'JUSBRASIL';
  }
  return null;
}

export function generateProcessUrl(courtCode: string, processNumber: string): string {
  const clean = processNumber.replace(/\D/g, '');
  const formatted = clean.length === 20 ? formatCnjNumber(clean) : processNumber.trim();
  const court = COURT_OPTIONS.find((c) => c.code === courtCode) ?? COURT_OPTIONS[0];
  return court.buildUrl(clean, formatted);
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function parseCurrencyInput(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  return Number(digits) / 100;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseIso: string, daysToAdd: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseIso)) return getTodayIso();
  const [y, m, d] = baseIso.split('-').map(Number);
  const target = new Date(y, m - 1, d + daysToAdd);
  const ty = target.getFullYear();
  const tm = String(target.getMonth() + 1).padStart(2, '0');
  const td = String(target.getDate()).padStart(2, '0');
  return `${ty}-${tm}-${td}`;
}

export function addMonthsIso(baseIso: string, monthsToAdd: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseIso)) return getTodayIso();
  const [y, m, d] = baseIso.split('-').map(Number);
  const target = new Date(y, m - 1 + monthsToAdd, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, maxDay));
  const ty = target.getFullYear();
  const tm = String(target.getMonth() + 1).padStart(2, '0');
  const td = String(target.getDate()).padStart(2, '0');
  return `${ty}-${tm}-${td}`;
}

export function addIntervalIso(baseIso: string, index: number, interval: ScheduleInterval): string {
  if (index <= 0) return baseIso;
  switch (interval) {
    case 'semanal':
      return addDaysIso(baseIso, 7 * index);
    case 'quinzenal':
      return addDaysIso(baseIso, 15 * index);
    case 'bimestral':
      return addMonthsIso(baseIso, 2 * index);
    case 'trimestral':
      return addMonthsIso(baseIso, 3 * index);
    default:
      return addMonthsIso(baseIso, index);
  }
}

export function formatDateBr(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function getDaysFromToday(iso: string): number {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 9999;
  const today = new Date(`${getTodayIso()}T00:00:00`);
  const target = new Date(`${iso}T00:00:00`);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function classifyAlert(inst: Pick<Installment, 'dueDate' | 'paid'>, alertDaysAhead = 7): AlertLevel {
  if (inst.paid) return 'paga';
  const diff = getDaysFromToday(inst.dueDate);
  if (diff < 0) return 'vencida';
  if (diff === 0) return 'hoje';
  if (diff <= alertDaysAhead) return 'proxima';
  return 'a_vencer';
}

export function getAlertMeta(level: AlertLevel, dueDate: string): {
  label: string;
  detail: string;
  textClass: string;
  surfaceClass: string;
} {
  const diff = getDaysFromToday(dueDate);
  switch (level) {
    case 'paga':
      return {
        label: 'Pago',
        detail: 'Quitado',
        textClass: 'text-emerald-700',
        surfaceClass: 'bg-emerald-50/70',
      };
    case 'vencida': {
      const days = Math.abs(diff);
      return {
        label: 'Vencida',
        detail: days === 1 ? '1 dia em atraso' : `${days} dias em atraso`,
        textClass: 'text-red-700',
        surfaceClass: 'bg-red-50/70',
      };
    }
    case 'hoje':
      return {
        label: 'Vence hoje',
        detail: 'Atenção imediata',
        textClass: 'text-amber-800',
        surfaceClass: 'bg-amber-50/80',
      };
    case 'proxima':
      return {
        label: 'Próximo vencimento',
        detail: diff === 1 ? 'Vence amanhã' : `Vence em ${diff} dias`,
        textClass: 'text-amber-700',
        surfaceClass: 'bg-amber-50/50',
      };
    default:
      return {
        label: 'A vencer',
        detail: `Em ${diff} dias`,
        textClass: 'text-slate-600',
        surfaceClass: 'bg-slate-50',
      };
  }
}

export interface GeneratedInstallmentPreview {
  label: string;
  kind: 'sinal' | 'parcela';
  number: number;
  amount: number;
  dueDate: string;
  paid: boolean;
}

export function buildInstallmentSchedule(params: {
  feeTotal: number;
  downPayment: number;
  downPaymentDate: string;
  downPaymentPaid: boolean;
  installmentCount: number;
  firstInstallmentDate: string;
  scheduleInterval?: ScheduleInterval;
}): GeneratedInstallmentPreview[] {
  const list: GeneratedInstallmentPreview[] = [];
  const down = Math.max(0, Number(params.downPayment.toFixed(2)));
  const total = Math.max(0, Number(params.feeTotal.toFixed(2)));
  const count = Math.max(0, Math.min(60, Math.round(params.installmentCount)));
  const interval = params.scheduleInterval ?? 'mensal';

  if (down > 0) {
    list.push({
      label: 'Sinal / Entrada',
      kind: 'sinal',
      number: 0,
      amount: down,
      dueDate: params.downPaymentDate || getTodayIso(),
      paid: params.downPaymentPaid,
    });
  }

  const remaining = Math.max(0, Number((total - down).toFixed(2)));
  if (count > 0 && remaining > 0) {
    const baseCents = Math.floor((remaining * 100) / count);
    const leftoverCents = Math.round(remaining * 100) - baseCents * count;
    const startIso = params.firstInstallmentDate || addIntervalIso(params.downPaymentDate || getTodayIso(), 1, interval);

    for (let i = 0; i < count; i++) {
      const cents = baseCents + (i === count - 1 ? leftoverCents : 0);
      list.push({
        label: `Parcela ${i + 1}/${count}`,
        kind: 'parcela',
        number: i + 1,
        amount: cents / 100,
        dueDate: addIntervalIso(startIso, i, interval),
        paid: false,
      });
    }
  }

  return list;
}

export function getSplitBreakdown(amount: number, splits?: InstallmentSplit[]): {
  colleaguesPct: number;
  colleaguesAmount: number;
  lawyerPct: number;
  lawyerAmount: number;
} {
  const list = splits ?? [];
  const colleaguesPct = Math.min(
    100,
    Math.max(0, list.reduce((sum, s) => sum + (Number.isFinite(s.percentage) ? s.percentage : 0), 0)),
  );
  const colleaguesAmount = Number(((amount * colleaguesPct) / 100).toFixed(2));
  const lawyerPct = Number(Math.max(0, 100 - colleaguesPct).toFixed(2));
  const lawyerAmount = Number(Math.max(0, amount - colleaguesAmount).toFixed(2));
  return { colleaguesPct, colleaguesAmount, lawyerPct, lawyerAmount };
}

export function safeExternalUrl(url: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^https?:\/\/.+/i.test(trimmed)) return trimmed;
  return null;
}

export function exportCasesToCsv(cases: LegalCase[], installments: Installment[]): void {
  const header = [
    'Cliente',
    'CPF',
    'Telefone',
    'Endereço',
    'Tipo da Causa',
    'Tribunal',
    'Processo (CNJ)',
    'Status',
    'Honorários (BRL)',
    'Sinal (BRL)',
    'Sinal Pago',
    'Parcelas',
    'Recebido (BRL)',
    'Em Aberto (BRL)',
    'Sua Parte (BRL)',
    'Repasse Colegas (BRL)',
    'Link do Processo',
    'Tribunal Origem',
    'Processo Origem (CNJ)',
    'Motivo Remessa',
    'Link Origem',
  ];

  const escapeCsv = (val: string | number | boolean) => {
    const raw = String(val ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const rows = cases.map((c) => {
    const related = installments.filter((i) => i.caseId === c.id);
    const received = related.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
    const pending = related.filter((i) => !i.paid).reduce((s, i) => s + i.amount, 0);
    const lawyerTotal = related.reduce(
      (s, i) => s + getSplitBreakdown(i.amount, i.isSplit ? i.splits : []).lawyerAmount,
      0,
    );
    const colleaguesTotal = related.reduce(
      (s, i) => s + getSplitBreakdown(i.amount, i.isSplit ? i.splits : []).colleaguesAmount,
      0,
    );
    return [
      c.clientName,
      c.clientCpf,
      c.clientPhone,
      c.clientAddress,
      c.causeType,
      c.courtCode,
      c.processNumber,
      c.status,
      c.feeTotal.toFixed(2).replace('.', ','),
      c.downPayment.toFixed(2).replace('.', ','),
      c.downPaymentPaid ? 'Sim' : 'Não',
      c.installmentCount,
      received.toFixed(2).replace('.', ','),
      pending.toFixed(2).replace('.', ','),
      lawyerTotal.toFixed(2).replace('.', ','),
      colleaguesTotal.toFixed(2).replace('.', ','),
      safeExternalUrl(c.processUrl) || '',
      c.originCourtCode || '',
      c.originProcessNumber || '',
      c.transferReason || '',
      safeExternalUrl(c.originProcessUrl || '') || '',
    ]
      .map(escapeCsv)
      .join(';');
  });

  const csvContent = '\uFEFF' + [header.map(escapeCsv).join(';'), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `juriscontrole-processos-${getTodayIso()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function getCasePhones(
  legalCase: Pick<LegalCase, 'clientPhone' | 'clientPhones'>,
): ClientPhone[] {
  if (Array.isArray(legalCase.clientPhones) && legalCase.clientPhones.length > 0) {
    const cleaned = legalCase.clientPhones
      .filter((p) => p && typeof p.number === 'string' && p.number.trim().length > 0)
      .map((p) => ({
        label: (p.label || '').trim().slice(0, 30),
        number: p.number.trim().slice(0, 30),
        isWhatsapp: Boolean(p.isWhatsapp),
      }));
    if (cleaned.length > 0) return cleaned;
  }
  const single = (legalCase.clientPhone || '').trim();
  if (!single) return [];
  return [{ label: 'Principal', number: single, isWhatsapp: true }];
}

export function getWhatsappPhone(
  legalCase: Pick<LegalCase, 'clientPhone' | 'clientPhones'>,
): string {
  const phones = getCasePhones(legalCase);
  if (phones.length === 0) return '';
  const chosen = phones.find((p) => p.isWhatsapp && p.number.replace(/\D/g, '').length >= 8);
  if (chosen) return chosen.number;
  const firstValid = phones.find((p) => p.number.replace(/\D/g, '').length >= 8);
  return firstValid ? firstValid.number : phones[0].number;
}

export function getPrimaryPhone(
  legalCase: Pick<LegalCase, 'clientPhone' | 'clientPhones'>,
): string {
  return getWhatsappPhone(legalCase) || (legalCase.clientPhone || '').trim();
}

export function buildWhatsAppUrl(phone: string, message?: string): string | null {
  let digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }
  const base = `https://wa.me/${digits}`;
  if (message && message.trim()) {
    return `${base}?text=${encodeURIComponent(message.trim())}`;
  }
  return base;
}

export function getCaseMissingFields(
  legalCase: Pick<
    LegalCase,
    'clientCpf' | 'clientPhone' | 'clientPhones' | 'clientAddress' | 'processNumber' | 'feeTotal'
  > & { status?: LegalCase['status'] },
): string[] {
  const missing: string[] = [];
  const cpf = (legalCase.clientCpf || '').trim();
  if (!cpf || !isValidCpf(cpf)) {
    missing.push('CPF');
  }
  if (getCasePhones(legalCase).length === 0) {
    missing.push('Telefone');
  }
  if ((legalCase.clientAddress || '').trim().length < 5) {
    missing.push('Endereço');
  }
  if (legalCase.status !== 'Inicial' && !(legalCase.processNumber || '').trim()) {
    missing.push('Nº CNJ');
  }
  if (!Number.isFinite(legalCase.feeTotal) || legalCase.feeTotal <= 0) {
    missing.push('Honorários');
  }
  return missing;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

