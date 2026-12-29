import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  TextRun,
} from 'docx';
import { formatCurrency, formatDateBr, getWhatsappPhone } from './legalUtils';
import {
  dataUrlToUint8Array,
  getEffectivePrintSettings,
  getLogoImageType,
  resolvePrintPath,
} from './printLayout';
import type { WordTemplateId } from './tjpeActions';
import type { Installment, LegalCase, UserPreference } from '../types/legal';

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

function formatDateLongPtBr(date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = LONG_MONTHS[date.getMonth()] ?? '';
  return `${day} de ${month} de ${date.getFullYear()}`;
}

function safeSlug(raw: string): string {
  return (raw || 'cliente')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'cliente';
}

function blankOr(val: string | undefined, fallback: string): string {
  const clean = (val || '').trim();
  return clean ? clean : fallback;
}

function makeBodyParagraph(
  children: TextRun[] | string,
  opts?: { alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; before?: number; line?: number; firstLine?: number },
): Paragraph {
  return new Paragraph({
    alignment: opts?.alignment ?? AlignmentType.JUSTIFIED,
    spacing: {
      before: opts?.before ?? 0,
      after: opts?.after ?? 160,
      line: opts?.line ?? 300,
    },
    indent: opts?.firstLine ? { firstLine: opts.firstLine } : undefined,
    children:
      typeof children === 'string'
        ? [new TextRun({ text: children, font: 'Calibri', size: 22 })]
        : children,
  });
}

function buildTitle(text: string, subtitle?: string): Paragraph[] {
  const out: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 200, after: subtitle ? 80 : 280 },
      children: [
        new TextRun({
          text: text.toUpperCase(),
          bold: true,
          font: 'Calibri',
          size: 28,
          color: '0F172A',
        }),
      ],
    }),
  ];
  if (subtitle) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 280 },
        children: [
          new TextRun({
            text: subtitle,
            italics: true,
            font: 'Calibri',
            size: 20,
            color: '475569',
          }),
        ],
      }),
    );
  }
  return out;
}

function buildSignatureBlock(lines: string[], dateLine: string): Paragraph[] {
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 420, after: 480 },
      children: [new TextRun({ text: dateLine, font: 'Calibri', size: 22 })],
    }),
    ...lines.flatMap((line) => [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 240, after: 40 },
        children: [
          new TextRun({
            text: '____________________________________________________',
            font: 'Calibri',
            size: 20,
            color: '334155',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: line,
            bold: true,
            font: 'Calibri',
            size: 21,
          }),
        ],
      }),
    ]),
  ];
}

function buildHeader(preferences: UserPreference | null): Header {
  const settings = getEffectivePrintSettings(preferences?.printSettings);
  const officeName = blankOr(preferences?.officeName, 'Escritório de Advocacia');
  const oab = preferences?.oabNumber ? `OAB ${preferences.oabNumber}` : '';
  const logoBytes =
    settings.showLogo && settings.logoDataUrl
      ? dataUrlToUint8Array(settings.logoDataUrl)
      : null;

  const children: Paragraph[] = [];
  if (logoBytes) {
    children.push(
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

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: officeName,
          bold: true,
          font: 'Calibri',
          size: 22,
          color: '0F172A',
        }),
        ...(oab
          ? [
              new TextRun({
                text: `  ·  ${oab}`,
                font: 'Calibri',
                size: 18,
                color: '475569',
              }),
            ]
          : []),
      ],
    }),
  );

  if (settings.printHeaderText) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: settings.printHeaderText,
            font: 'Calibri',
            size: 16,
            color: '64748B',
          }),
        ],
      }),
    );
  }

  if (settings.watermarkEnabled && settings.watermarkMode === 'texto') {
    const wm = settings.watermarkText || officeName;
    if (wm) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 20 },
          children: [
            new TextRun({
              text: wm.toUpperCase(),
              font: 'Calibri',
              size: 14,
              color: 'CBD5E1',
            }),
          ],
        }),
      );
    }
  }

  children.push(
    new Paragraph({
      spacing: { after: 120 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 4 },
      },
      children: [],
    }),
  );

  return new Header({ children });
}

function buildFooter(
  preferences: UserPreference | null,
  templateLabel: string,
  clientName: string,
): Footer {
  const settings = getEffectivePrintSettings(preferences?.printSettings);
  const pathText = settings.showPrintPath
    ? resolvePrintPath(settings.printPathTemplate, {
        moduleLabel: templateLabel,
        reference: clientName,
      })
    : '';

  const runs: TextRun[] = [];
  if (pathText) {
    // Discreto e com nitidez visual reduzida a ~50% (cinza claro #94A3B8)
    runs.push(
      new TextRun({
        text: pathText,
        font: 'Calibri',
        size: 14,
        color: '94A3B8',
      }),
    );
  }

  if (settings.showPageNumbers) {
    if (runs.length > 0) {
      runs.push(new TextRun({ text: '   ·   ', font: 'Calibri', size: 14, color: '94A3B8' }));
    }
    runs.push(
      new TextRun({ text: 'Página ', font: 'Calibri', size: 15, color: '64748B' }),
      new TextRun({ children: [PageNumber.CURRENT], font: 'Calibri', size: 15, color: '64748B' }),
      new TextRun({ text: ' de ', font: 'Calibri', size: 15, color: '64748B' }),
      new TextRun({ children: [PageNumber.TOTAL_PAGES], font: 'Calibri', size: 15, color: '64748B' }),
    );
  }

  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: {
          top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0', space: 4 },
        },
        children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
      }),
    ],
  });
}

function buildTemplateContent(
  templateId: WordTemplateId,
  legalCase: LegalCase,
  installments: Installment[],
  preferences: UserPreference | null,
): { titleLabel: string; paragraphs: Paragraph[] } {
  const clientName = blankOr(legalCase.clientName, '[NOME COMPLETO DO CLIENTE]');
  const cpf = blankOr(legalCase.clientCpf, '[000.000.000-00]');
  const address = blankOr(legalCase.clientAddress, '[ENDEREÇO COMPLETO COM CEP]');
  const phone = blankOr(getWhatsappPhone(legalCase), '[TELEFONE / WHATSAPP]');
  const officeName = blankOr(preferences?.officeName, '[NOME DO(A) ADVOGADO(A) / ESCRITÓRIO]');
  const oab = blankOr(preferences?.oabNumber, '[OAB/PE Nº ____]');
  const actionLabel = blankOr(legalCase.actionType, legalCase.causeType);
  const processRef = legalCase.processNumber
    ? `processo nº ${legalCase.processNumber}`
    : 'ação em fase inicial (a distribuir)';
  const court = blankOr(legalCase.courtCode, 'TJPE');
  const todayLong = `Recife/PE, ${formatDateLongPtBr()}.`;

  const feeTotalStr = formatCurrency(legalCase.feeTotal || 0);
  const downPaymentStr = formatCurrency(legalCase.downPayment || 0);
  const parcItems = installments
    .filter((i) => i.kind === 'parcela')
    .sort((a, b) => a.number - b.number);
  const parcSummary =
    parcItems.length > 0
      ? `${parcItems.length} parcela(s) de ${formatCurrency(parcItems[0].amount)}, com primeiro vencimento em ${formatDateBr(parcItems[0].dueDate)}`
      : legalCase.installmentCount > 0
        ? `${legalCase.installmentCount} parcela(s) mensais consecutivas`
        : 'pagamento conforme ajustado entre as partes';

  switch (templateId) {
    case 'procuracao':
      return {
        titleLabel: 'Procuração',
        paragraphs: [
          ...buildTitle('Procuração Ad Judicia et Extra'),
          makeBodyParagraph([
            new TextRun({ text: 'OUTORGANTE: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `${clientName}, brasileiro(a), inscrito(a) no CPF sob o nº ${cpf}, RG nº [RG / ÓRGÃO EXPEDIDOR], estado civil [ESTADO CIVIL], profissão [PROFISSÃO], residente e domiciliado(a) em ${address}, telefone/WhatsApp ${phone}, e-mail [E-MAIL].`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'OUTORGADO(A): ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `${officeName}, inscrito(a) na ${oab}, com escritório profissional no endereço [ENDEREÇO DO ESCRITÓRIO], e-mail [E-MAIL DO ESCRITÓRIO], onde recebe intimações e notificações.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'PODERES: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `Pelo presente instrumento particular de mandato, o(a) OUTORGANTE confere ao(à) OUTORGADO(A) amplos e gerais poderes para o foro em geral, com a cláusula ad judicia et extra, em qualquer Juízo, Instância ou Tribunal — especialmente perante o ${court} — podendo propor ações, apresentar defesas, recursos, requerer tutelas de urgência, produzir provas, bem como poderes especiais para confessar, reconhecer a procedência do pedido, transigir, desistir, renunciar ao direito sobre o qual se funda a ação, receber, dar quitação, firmar compromisso, assinar declaração de hipossuficiência econômica, levantar alvarás judiciais/RPVs e substabelecer, com ou sem reserva de iguais poderes.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'FINALIDADE ESPECÍFICA: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `Atuação na área ${legalCase.causeType} — ${actionLabel} (${processRef}).`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          ...buildSignatureBlock([`${clientName}`, `CPF: ${cpf}`], todayLong),
        ],
      };

    case 'contrato':
      return {
        titleLabel: 'Contrato de Honorários',
        paragraphs: [
          ...buildTitle('Contrato de Prestação de Serviços Advocatícios e Honorários'),
          makeBodyParagraph([
            new TextRun({ text: 'CONTRATANTE: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `${clientName}, CPF nº ${cpf}, RG nº [RG / ÓRGÃO], residente e domiciliado(a) em ${address}, telefone/WhatsApp ${phone}.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'CONTRATADO(A): ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `${officeName}, registrado(a) na ${oab}.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'CLÁUSULA 1ª — DO OBJETO: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `O(A) CONTRATADO(A) prestará serviços advocatícios para propositura/acompanhamento de demanda na área ${legalCase.causeType}, ação específica "${actionLabel}", perante o ${court} (${processRef}).`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'CLÁUSULA 2ª — DOS HONORÁRIOS E FORMA DE PAGAMENTO: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `Pelos serviços contratados, o(a) CONTRATANTE pagará ao(à) CONTRATADO(A) honorários contratuais no valor total de ${feeTotalStr}, sendo sinal/entrada de ${downPaymentStr}${legalCase.downPaymentDate ? ` (data base: ${formatDateBr(legalCase.downPaymentDate)})` : ''} e o saldo dividido em ${parcSummary}.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'CLÁUSULA 3ª — DAS CUSTAS E DESPESAS PROCESSUAIS: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: 'Todas as custas judiciais, taxas, emolumentos, perícias, autenticações, cópias e despesas de deslocamento fora da comarca correrão por conta exclusiva do(a) CONTRATANTE, salvo deferimento de Justiça Gratuita.',
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'CLÁUSULA 4ª — DOS HONORÁRIOS DE SUCUMBÊNCIA: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: 'Os honorários sucumbenciais eventualmente fixados pelo Juízo pertencem exclusivamente ao(à) CONTRATADO(A), nos termos do art. 23 da Lei nº 8.906/94 (Estatuto da OAB), sem compensação com os honorários contratuais.',
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph([
            new TextRun({ text: 'CLÁUSULA 5ª — DO FORO: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: 'Fica eleito o foro da Comarca de [COMARCA / UF] para dirimir eventuais dúvidas oriundas deste contrato, com renúncia expressa a qualquer outro.',
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          ...buildSignatureBlock(
            [`CONTRATANTE: ${clientName} — CPF ${cpf}`, `CONTRATADO(A): ${officeName} — ${oab}`],
            todayLong,
          ),
        ],
      };

    case 'hipossuficiencia':
      return {
        titleLabel: 'Declaração de Hipossuficiência',
        paragraphs: [
          ...buildTitle(
            'Declaração de Hipossuficiência Econômica',
            'Pedido de Gratuidade da Justiça — Art. 5º, LXXIV, CF/88 e Art. 98 e seguintes do CPC',
          ),
          makeBodyParagraph([
            new TextRun({
              text: `Eu, `,
              font: 'Calibri',
              size: 22,
            }),
            new TextRun({ text: clientName, bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `, inscrito(a) no CPF sob o nº ${cpf}, RG nº [RG / ÓRGÃO], residente e domiciliado(a) em ${address}, telefone ${phone}, `,
              font: 'Calibri',
              size: 22,
            }),
            new TextRun({ text: 'DECLARO', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `, sob as penas da lei e para os fins do disposto no art. 98 e seguintes do Código de Processo Civil (Lei nº 13.105/2015) e art. 1º da Lei nº 7.115/83, que não possuo condições financeiras de arcar com as custas processuais, taxas judiciárias e honorários advocatícios sem prejuízo do meu próprio sustento e do de minha família.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph(
            `Por ser expressão da verdade, firmo a presente declaração para instruir a ${actionLabel} (${legalCase.causeType}) perante o ${court}.`,
            { firstLine: 560 },
          ),
          ...buildSignatureBlock([`${clientName}`, `CPF: ${cpf}`], todayLong),
        ],
      };

    case 'declaracao_residencia':
      return {
        titleLabel: 'Declaração de Residência',
        paragraphs: [
          ...buildTitle('Declaração de Residência', 'Nos termos da Lei nº 7.115/1983'),
          makeBodyParagraph([
            new TextRun({ text: `Eu, ${clientName}`, bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `, CPF nº ${cpf}, RG nº [RG / ÓRGÃO], telefone ${phone}, `,
              font: 'Calibri',
              size: 22,
            }),
            new TextRun({ text: 'DECLARO', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: ` para os devidos fins, sob as penas da lei (art. 299 do Código Penal), que resido atualmente no seguinte endereço: ${address}.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          makeBodyParagraph(
            'Caso o comprovante anexo esteja em nome de terceiro, informo que o titular reside no mesmo imóvel / autoriza sua apresentação para fins processuais.',
            { firstLine: 560 },
          ),
          ...buildSignatureBlock([`${clientName}`, `CPF: ${cpf}`], todayLong),
        ],
      };

    case 'notificacao':
      return {
        titleLabel: 'Notificação Extrajudicial',
        paragraphs: [
          ...buildTitle('Notificação Extrajudicial'),
          makeBodyParagraph([
            new TextRun({ text: 'NOTIFICANTE: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({ text: `${clientName}, CPF ${cpf}, residente em ${address}.`, font: 'Calibri', size: 22 }),
          ]),
          makeBodyParagraph([
            new TextRun({ text: 'NOTIFICADO(A): ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({ text: '[NOME / RAZÃO SOCIAL], CPF/CNPJ [DOCUMENTO], endereço [ENDEREÇO COMPLETO].', font: 'Calibri', size: 22 }),
          ]),
          makeBodyParagraph([
            new TextRun({ text: 'ASSUNTO: ', bold: true, font: 'Calibri', size: 22 }),
            new TextRun({ text: `${legalCase.causeType} — ${actionLabel}.`, font: 'Calibri', size: 22 }),
          ]),
          makeBodyParagraph(
            'Por intermédio de seu(sua) advogado(a) infra-assinado(a), o(a) NOTIFICANTE vem formalmente notificá-lo(a) para que, no prazo improrrogável de [05 / 10 / 15] dias úteis contados do recebimento desta, proceda à regularização / cumprimento / pagamento referente a: [DESCREVER FATOS, CONTRATO, VALOR E DOCUMENTOS].',
            { firstLine: 560 },
          ),
          makeBodyParagraph(
            `O não atendimento no prazo acima ensejará a adoção imediata das medidas judiciais cabíveis perante o ${court}, com incidência de juros, correção monetária, custas e honorários advocatícios.`,
            { firstLine: 560 },
          ),
          ...buildSignatureBlock([`${officeName} — ${oab}`, `p/ ${clientName}`], todayLong),
        ],
      };

    case 'substabelecimento':
      return {
        titleLabel: 'Substabelecimento',
        paragraphs: [
          ...buildTitle('Substabelecimento', 'Com reserva de iguais poderes'),
          makeBodyParagraph([
            new TextRun({ text: `${officeName}`, bold: true, font: 'Calibri', size: 22 }),
            new TextRun({
              text: `, inscrito(a) na ${oab}, substabelece, COM RESERVA DE IGUAIS PODERES, ao(à) colega advogado(a) [NOME DO COLEGA], inscrito(a) na [OAB/UF Nº], os poderes que lhe foram outorgados por ${clientName} (CPF ${cpf}) nos autos do ${processRef} (${legalCase.causeType} — ${actionLabel}), em trâmite perante o ${court}.`,
              font: 'Calibri',
              size: 22,
            }),
          ], { firstLine: 560 }),
          ...buildSignatureBlock([`${officeName}`, `${oab}`], todayLong),
        ],
      };
  }
}

export async function generateAndDownloadWordDoc(
  templateId: WordTemplateId,
  legalCase: LegalCase,
  installments: Installment[],
  preferences: UserPreference | null,
): Promise<string> {
  const { titleLabel, paragraphs } = buildTemplateContent(
    templateId,
    legalCase,
    installments,
    preferences,
  );

  const doc = new Document({
    creator: preferences?.officeName || 'JurisControle',
    title: `${titleLabel} — ${legalCase.clientName}`,
    description: `${legalCase.causeType} · ${legalCase.actionType || ''}`.trim(),
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1440, right: 1134, bottom: 1134, left: 1134 },
          },
        },
        headers: { default: buildHeader(preferences) },
        footers: { default: buildFooter(preferences, titleLabel, legalCase.clientName) },
        children: paragraphs,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = `${safeSlug(titleLabel)}_${safeSlug(legalCase.clientName)}.docx`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return fileName;
}
