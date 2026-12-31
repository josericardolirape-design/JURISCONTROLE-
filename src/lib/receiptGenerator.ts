import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { formatCurrency, formatDateBr } from './legalUtils';
import {
  dataUrlToUint8Array,
  getEffectivePrintSettings,
  getLogoImageType,
  resolvePrintPath,
} from './printLayout';
import type { Installment, LegalCase, PaymentMethod, UserPreference } from '../types/legal';

const LONG_MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const UNITS = [
  '',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
];

const TEENS = [
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];

const TENS = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];

const HUNDREDS = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

function groupToWords(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'cem';

  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rem = n % 100;

  if (h > 0) parts.push(HUNDREDS[h]);

  if (rem >= 10 && rem <= 19) {
    parts.push(TEENS[rem - 10]);
  } else {
    const t = Math.floor(rem / 10);
    const u = rem % 10;
    if (t > 0) parts.push(TENS[t]);
    if (u > 0) parts.push(UNITS[u]);
  }

  return parts.join(' e ');
}

function integerToWordsPtBr(n: number): string {
  if (n === 0) return 'zero';

  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1_000);
  const ones = n % 1_000;

  const segments: Array<{ value: number; text: string }> = [];

  if (billions > 0) {
    segments.push({
      value: billions,
      text: `${groupToWords(billions)} ${billions === 1 ? 'bilhão' : 'bilhões'}`,
    });
  }
  if (millions > 0) {
    segments.push({
      value: millions,
      text: `${groupToWords(millions)} ${millions === 1 ? 'milhão' : 'milhões'}`,
    });
  }
  if (thousands > 0) {
    segments.push({
      value: thousands,
      text: thousands === 1 ? 'mil' : `${groupToWords(thousands)} mil`,
    });
  }
  if (ones > 0) {
    segments.push({
      value: ones,
      text: groupToWords(ones),
    });
  }

  let out = '';
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (i === 0) {
      out = seg.text;
    } else if (
      i === segments.length - 1 &&
      (seg.value < 100 || seg.value % 100 === 0)
    ) {
      out += ` e ${seg.text}`;
    } else {
      out += `, ${seg.text}`;
    }
  }
  return out;
}

export function amountToWordsPtBr(value: number): string {
  const safe = Number.isFinite(value) && value >= 0 ? value : 0;
  const totalCents = Math.round(safe * 100);
  const reais = Math.floor(totalCents / 100);
  const cents = totalCents % 100;

  if (reais === 0 && cents === 0) return 'zero reais';

  const parts: string[] = [];

  if (reais > 0) {
    const words = integerToWordsPtBr(reais);
    const isExactMillionOrMore = reais >= 1_000_000 && reais % 1_000_000 === 0;
    const unit = reais === 1 ? 'real' : isExactMillionOrMore ? 'de reais' : 'reais';
    parts.push(`${words} ${unit}`);
  }

  if (cents > 0) {
    const words = groupToWords(cents);
    parts.push(`${words} ${cents === 1 ? 'centavo' : 'centavos'}`);
  }

  return parts.join(' e ');
}

export function formatReceiptNumber(num?: number, dateIso?: string): string {
  const safeNum = typeof num === 'number' && num > 0 ? Math.round(num) : 0;
  const year =
    dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
      ? dateIso.slice(0, 4)
      : String(new Date().getFullYear());
  if (safeNum <= 0) return `PENDENTE/${year}`;
  return `${String(safeNum).padStart(4, '0')}/${year}`;
}

export function formatCpfOrCnpj(value: string): string {
  const digits = (value || '').replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
  }
  if (digits.length <= 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

export function formatDateLongFromIso(iso?: string): string {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    const monthName = LONG_MONTHS[(m || 1) - 1] ?? '';
    return `${String(d).padStart(2, '0')} de ${monthName} de ${y}`;
  }
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')} de ${LONG_MONTHS[now.getMonth()] ?? ''} de ${now.getFullYear()}`;
}

function safeSlug(raw: string): string {
  return (
    (raw || 'cliente')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'cliente'
  );
}

export interface ReceiptDocumentData {
  receiptNumber: number;
  installment: Installment;
  legalCase: LegalCase | null;
  preferences: UserPreference | null;
  payerName: string;
  payerDocument: string;
  payerAddress: string;
  paymentMethod: PaymentMethod | '';
  paidAt: string;
  receiptIssuedAt: string;
  receiptNotes: string;
}

export async function generateAndDownloadReceiptWordDoc(
  data: ReceiptDocumentData,
): Promise<string> {
  const settings = getEffectivePrintSettings(data.preferences?.printSettings);
  const officeName = data.preferences?.officeName?.trim() || 'Escritório de Advocacia';
  const oab = data.preferences?.oabNumber?.trim() || '';
  const logoBytes =
    settings.showLogo && settings.logoDataUrl
      ? dataUrlToUint8Array(settings.logoDataUrl)
      : null;

  const receiptCode = formatReceiptNumber(data.receiptNumber, data.receiptIssuedAt || data.paidAt);
  const formattedAmount = formatCurrency(data.installment.amount);
  const amountWords = amountToWordsPtBr(data.installment.amount);
  const payerName = (data.payerName || data.installment.clientName || 'Pagante').trim();
  const payerDoc = (data.payerDocument || '').trim();
  const payerAddress = (data.payerAddress || '').trim();
  const paymentMethod = (data.paymentMethod || '').trim() || 'Não informado';
  const processNumber = (
    data.legalCase?.processNumber ||
    data.installment.processNumber ||
    ''
  ).trim();
  const causeLabel = data.legalCase
    ? `${data.legalCase.causeType}${data.legalCase.actionType ? ` — ${data.legalCase.actionType}` : ''}`
    : '';
  const paidDateBr = formatDateBr(data.paidAt || data.receiptIssuedAt);
  const issuedLong = formatDateLongFromIso(data.receiptIssuedAt || data.paidAt);

  const printPath = settings.showPrintPath
    ? resolvePrintPath(settings.printPathTemplate, {
        moduleLabel: 'Recibo de Pagamento',
        reference: `${receiptCode} — ${payerName}`,
      })
    : '';

  const headerChildren: Paragraph[] = [];
  if (logoBytes) {
    headerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new ImageRun({
            data: logoBytes,
            type: getLogoImageType(settings.logoDataUrl),
            transformation: { width: 150, height: 52 },
          }),
        ],
      }),
    );
  }
  headerChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' } },
      children: [
        new TextRun({
          text: officeName,
          bold: true,
          font: 'Calibri',
          size: 20,
          color: '0F172A',
        }),
        ...(oab
          ? [new TextRun({ text: `  ·  OAB ${oab}`, font: 'Calibri', size: 18, color: '475569' })]
          : []),
        ...(settings.printHeaderText
          ? [
              new TextRun({
                text: `  ·  ${settings.printHeaderText}`,
                font: 'Calibri',
                size: 16,
                color: '64748B',
              }),
            ]
          : []),
      ],
    }),
  );

  const footerChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' } },
      spacing: { before: 80 },
      children: [
        ...(printPath
          ? [
              new TextRun({
                text: `${printPath}   `,
                font: 'Calibri',
                size: 15,
                color: '94A3B8',
              }),
            ]
          : []),
        ...(settings.showPageNumbers
          ? [
              new TextRun({ text: 'Página ', font: 'Calibri', size: 16, color: '64748B' }),
              new TextRun({ children: [PageNumber.CURRENT], font: 'Calibri', size: 16, color: '64748B' }),
              new TextRun({ text: ' de ', font: 'Calibri', size: 16, color: '64748B' }),
              new TextRun({ children: [PageNumber.TOTAL_PAGES], font: 'Calibri', size: 16, color: '64748B' }),
            ]
          : []),
      ],
    }),
  ];

  const infoRow = (label: string, value: string): TableRow =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 32, type: WidthType.PERCENTAGE },
          shading: { fill: 'F8FAFC' },
          margins: { top: 80, bottom: 80, left: 140, right: 140 },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          },
          children: [
            new Paragraph({
              children: [new TextRun({ text: label, bold: true, font: 'Calibri', size: 20, color: '334155' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 68, type: WidthType.PERCENTAGE },
          margins: { top: 80, bottom: 80, left: 140, right: 140 },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          },
          children: [
            new Paragraph({
              children: [new TextRun({ text: value, font: 'Calibri', size: 20, color: '0F172A' })],
            }),
          ],
        }),
      ],
    });

  const rows: TableRow[] = [
    infoRow('Pagante', payerName),
    infoRow('CPF / CNPJ do pagante', payerDoc || 'Não informado'),
    ...(payerAddress ? [infoRow('Endereço do pagante', payerAddress)] : []),
    infoRow('Cliente vinculado', data.installment.clientName),
    infoRow(
      'Referente a',
      `${data.installment.label}${processNumber ? ` · Processo nº ${processNumber}` : ''}${causeLabel ? ` (${causeLabel})` : ''}`,
    ),
    infoRow('Forma de pagamento', paymentMethod),
    infoRow('Data do pagamento', paidDateBr),
    ...(data.receiptNotes.trim() ? [infoRow('Observações', data.receiptNotes.trim())] : []),
  ];

  const doc = new Document({
    sections: [
      {
        headers: { default: new Header({ children: headerChildren }) },
        footers: { default: new Footer({ children: footerChildren }) },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 260, after: 60 },
            children: [
              new TextRun({
                text: 'RECIBO DE PAGAMENTO DE HONORÁRIOS',
                bold: true,
                font: 'Calibri',
                size: 30,
                color: '0F172A',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 280 },
            children: [
              new TextRun({
                text: `Nº ${receiptCode}   |   Valor: ${formattedAmount}`,
                bold: true,
                font: 'Calibri',
                size: 24,
                color: '047857',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { after: 240, line: 340 },
            children: [
              new TextRun({ text: 'Recebi de ', font: 'Calibri', size: 22 }),
              new TextRun({ text: payerName, bold: true, font: 'Calibri', size: 22 }),
              ...(payerDoc
                ? [
                    new TextRun({ text: ', inscrito(a) no CPF/CNPJ sob o nº ', font: 'Calibri', size: 22 }),
                    new TextRun({ text: payerDoc, bold: true, font: 'Calibri', size: 22 }),
                  ]
                : []),
              ...(payerAddress
                ? [new TextRun({ text: `, residente/estabelecido(a) em ${payerAddress}`, font: 'Calibri', size: 22 })]
                : []),
              new TextRun({ text: ', a importância de ', font: 'Calibri', size: 22 }),
              new TextRun({ text: `${formattedAmount} (${amountWords})`, bold: true, font: 'Calibri', size: 22 }),
              new TextRun({ text: `, paga mediante `, font: 'Calibri', size: 22 }),
              new TextRun({ text: paymentMethod, bold: true, font: 'Calibri', size: 22 }),
              new TextRun({ text: ` em ${paidDateBr}, referente a `, font: 'Calibri', size: 22 }),
              new TextRun({ text: data.installment.label, bold: true, font: 'Calibri', size: 22 }),
              ...(data.installment.clientName !== payerName
                ? [
                    new TextRun({
                      text: ` (em favor de ${data.installment.clientName})`,
                      font: 'Calibri',
                      size: 22,
                    }),
                  ]
                : []),
              ...(processNumber
                ? [new TextRun({ text: `, nos autos do processo nº ${processNumber}`, font: 'Calibri', size: 22 })]
                : []),
              new TextRun({
                text: ', pelo que dou plena, geral e irrevogável quitação da parcela acima discriminada.',
                font: 'Calibri',
                size: 22,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 460, after: 480 },
            children: [
              new TextRun({
                text: `Emitido em ${issuedLong}.`,
                font: 'Calibri',
                size: 22,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [
              new TextRun({
                text: '____________________________________________________',
                font: 'Calibri',
                size: 22,
                color: '334155',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 20 },
            children: [
              new TextRun({ text: officeName, bold: true, font: 'Calibri', size: 22 }),
            ],
          }),
          ...(oab
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({ text: `OAB ${oab}`, font: 'Calibri', size: 20, color: '475569' }),
                  ],
                }),
              ]
            : []),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = `Recibo_${receiptCode.replace('/', '-')}_${safeSlug(payerName)}.docx`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
