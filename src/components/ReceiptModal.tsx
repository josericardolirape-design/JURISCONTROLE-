import { useState } from 'react';
import {
  CheckCircle2,
  FileDown,
  Loader2,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  formatCurrency,
  formatDateBr,
  getTodayIso,
  getWhatsappPhone,
} from '../lib/legalUtils';
import { getEffectivePrintSettings } from '../lib/printLayout';
import {
  amountToWordsPtBr,
  formatCpfOrCnpj,
  formatDateLongFromIso,
  formatReceiptNumber,
  generateAndDownloadReceiptWordDoc,
} from '../lib/receiptGenerator';
import {
  PAYMENT_METHODS,
  SCHEMA_LIMITS,
  type Installment,
  type LegalCase,
  type PaymentMethod,
  type UserPreference,
} from '../types/legal';
import { WhatsAppIcon } from './WhatsAppIcon';

interface ReceiptModalProps {
  installment: Installment;
  legalCase: LegalCase | null;
  preferences: UserPreference | null;
  onSaveReceipt: (
    installment: Installment,
    payload: {
      payerName: string;
      payerDocument: string;
      payerAddress: string;
      paymentMethod: PaymentMethod | '';
      paidAt: string;
      receiptIssuedAt: string;
      receiptNotes: string;
    },
  ) => Promise<Installment>;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export function ReceiptModal({
  installment,
  legalCase,
  preferences,
  onSaveReceipt,
  onClose,
  onNotify,
}: ReceiptModalProps) {
  const today = getTodayIso();
  const [currentInst, setCurrentInst] = useState<Installment>(installment);
  const [payerName, setPayerName] = useState<string>(
    () => installment.payerName?.trim() || legalCase?.clientName || installment.clientName,
  );
  const [payerDocument, setPayerDocument] = useState<string>(
    () => installment.payerDocument?.trim() || legalCase?.clientCpf || '',
  );
  const [payerAddress, setPayerAddress] = useState<string>(
    () => installment.payerAddress?.trim() || legalCase?.clientAddress || '',
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>(
    () => installment.paymentMethod || 'Pix',
  );
  const [paidAt, setPaidAt] = useState<string>(
    () => (installment.paidAt && /^\d{4}-\d{2}-\d{2}$/.test(installment.paidAt) ? installment.paidAt : today),
  );
  const [receiptIssuedAt, setReceiptIssuedAt] = useState<string>(
    () =>
      installment.receiptIssuedAt && /^\d{4}-\d{2}-\d{2}$/.test(installment.receiptIssuedAt)
        ? installment.receiptIssuedAt
        : today,
  );
  const [receiptNotes, setReceiptNotes] = useState<string>(() => installment.receiptNotes || '');
  const [saving, setSaving] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const printSettings = getEffectivePrintSettings(preferences?.printSettings);
  const officeName = preferences?.officeName?.trim() || 'Escritório de Advocacia';
  const officeOab = preferences?.oabNumber?.trim() || '';
  const hasOfficialNumber = Boolean(currentInst.receiptNumber && currentInst.receiptNumber > 0);
  const previewNumber = hasOfficialNumber
    ? formatReceiptNumber(currentInst.receiptNumber, receiptIssuedAt || paidAt)
    : `Próximo automático (#${String((preferences?.lastReceiptNumber || 0) + 1).padStart(4, '0')}/${(receiptIssuedAt || today).slice(0, 4)})`;

  const amountWords = amountToWordsPtBr(currentInst.amount);
  const processNumber = (legalCase?.processNumber || currentInst.processNumber || '').trim();
  const causeLabel = legalCase
    ? `${legalCase.causeType}${legalCase.actionType ? ` — ${legalCase.actionType}` : ''}`
    : '';
  const waPhone = legalCase ? getWhatsappPhone(legalCase) : '';
  const waMessage = `Olá ${payerName.trim() || currentInst.clientName}, confirmamos o recebimento de ${formatCurrency(currentInst.amount)} (${paymentMethod || 'pagamento'}) em ${formatDateBr(paidAt)}, referente a "${currentInst.label}"${processNumber ? ` (Processo ${processNumber})` : ''}. Recibo nº ${hasOfficialNumber ? formatReceiptNumber(currentInst.receiptNumber, receiptIssuedAt || paidAt) : 'em emissão'}. — ${officeName}`;
  const waUrl = buildWhatsAppUrl(waPhone, waMessage);

  const isDirty =
    !hasOfficialNumber ||
    payerName.trim() !== (currentInst.payerName || '').trim() ||
    payerDocument.trim() !== (currentInst.payerDocument || '').trim() ||
    payerAddress.trim() !== (currentInst.payerAddress || '').trim() ||
    paymentMethod !== (currentInst.paymentMethod || '') ||
    paidAt !== (currentInst.paidAt || '') ||
    receiptIssuedAt !== (currentInst.receiptIssuedAt || '') ||
    receiptNotes.trim() !== (currentInst.receiptNotes || '').trim();

  function handleResetToClient() {
    setPayerName(legalCase?.clientName || currentInst.clientName);
    setPayerDocument(legalCase?.clientCpf || '');
    setPayerAddress(legalCase?.clientAddress || '');
  }

  async function ensureSaved(): Promise<Installment | null> {
    setError(null);
    if (payerName.trim().length < 2) {
      setError('Informe o nome completo ou razão social do pagante.');
      return null;
    }
    const cleanDoc = payerDocument.trim();
    if (cleanDoc && !SCHEMA_LIMITS.PAYER_DOCUMENT_PATTERN.test(cleanDoc)) {
      setError('Informe um CPF ou CNPJ válido (apenas números, pontos, traço ou barra).');
      return null;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) {
      setError('Informe uma data de pagamento válida.');
      return null;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(receiptIssuedAt)) {
      setError('Informe uma data de emissão válida.');
      return null;
    }

    if (!isDirty && hasOfficialNumber) {
      return currentInst;
    }

    setSaving(true);
    try {
      const updated = await onSaveReceipt(currentInst, {
        payerName: payerName.trim(),
        payerDocument: cleanDoc,
        payerAddress: payerAddress.trim(),
        paymentMethod,
        paidAt,
        receiptIssuedAt,
        receiptNotes: receiptNotes.trim(),
      });
      setCurrentInst(updated);
      const code = formatReceiptNumber(updated.receiptNumber, updated.receiptIssuedAt || updated.paidAt);
      const msg = `Recibo nº ${code} salvo com os dados do pagante.`;
      setSavedFeedback(msg);
      onNotify?.(msg);
      return updated;
    } catch {
      setError('Não foi possível salvar o recibo agora. Verifique sua conexão e tente novamente.');
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveOnly() {
    await ensureSaved();
  }

  async function handlePrintPdf() {
    const saved = await ensureSaved();
    if (!saved) return;
    document.body.classList.add('printing-receipt');
    const cleanup = () => {
      document.body.classList.remove('printing-receipt');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 60);
  }

  async function handleDownloadWord() {
    const saved = await ensureSaved();
    if (!saved || !saved.receiptNumber) return;
    setExportingWord(true);
    try {
      const fileName = await generateAndDownloadReceiptWordDoc({
        receiptNumber: saved.receiptNumber,
        installment: saved,
        legalCase,
        preferences,
        payerName: saved.payerName || payerName.trim(),
        payerDocument: saved.payerDocument || payerDocument.trim(),
        payerAddress: saved.payerAddress || payerAddress.trim(),
        paymentMethod: saved.paymentMethod || paymentMethod,
        paidAt: saved.paidAt || paidAt,
        receiptIssuedAt: saved.receiptIssuedAt || receiptIssuedAt,
        receiptNotes: saved.receiptNotes || receiptNotes.trim(),
      });
      onNotify?.(`Recibo Word "${fileName}" baixado.`);
    } catch {
      setError('Não foi possível gerar o arquivo Word do recibo.');
    } finally {
      setExportingWord(false);
    }
  }

  const displayCode = hasOfficialNumber
    ? formatReceiptNumber(currentInst.receiptNumber, receiptIssuedAt || paidAt)
    : `Nº ${String((preferences?.lastReceiptNumber || 0) + 1).padStart(4, '0')}/${(receiptIssuedAt || today).slice(0, 4)} (automático)`;

  return (
    <div
      className="receipt-modal-overlay fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-5 bg-slate-900/50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Recibo de pagamento — ${currentInst.label}`}
    >
      <div
        className="receipt-modal-panel w-full max-w-5xl max-h-[95vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho da janela */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 truncate">
                Recibo de pagamento · {currentInst.label}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {previewNumber} · {formatCurrency(currentInst.amount)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar recibo"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo: formulário à esquerda + prévia imprimível à direita */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Dados editáveis do pagante */}
          <div className="no-print lg:col-span-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-700">Dados do pagante</h3>
              <button
                type="button"
                onClick={handleResetToClient}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Usar dados do cliente
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {error}
              </div>
            )}

            {savedFeedback && !error && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{savedFeedback}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome completo ou razão social do pagante *
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.MAX_CLIENT_NAME}
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Quem efetuou o pagamento"
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  CPF ou CNPJ do pagante
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={SCHEMA_LIMITS.MAX_PAYER_DOCUMENT}
                  value={payerDocument}
                  onChange={(e) => setPayerDocument(formatCpfOrCnpj(e.target.value))}
                  placeholder="000.000.000-00 ou 00.000.000/0001-00"
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Endereço do pagante
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.MAX_ADDRESS}
                  value={payerAddress}
                  onChange={(e) => setPayerAddress(e.target.value)}
                  placeholder="Rua, nº, bairro, cidade - UF"
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Forma de pagamento
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod | '')}
                  className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  <option value="">Não informar</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data do pagamento
                  </label>
                  <input
                    type="date"
                    value={paidAt}
                    onChange={(e) => setPaidAt(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data de emissão
                  </label>
                  <input
                    type="date"
                    value={receiptIssuedAt}
                    onChange={(e) => setReceiptIssuedAt(e.target.value)}
                    className="w-full min-h-[40px] px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observações (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={SCHEMA_LIMITS.MAX_RECEIPT_NOTES}
                  value={receiptNotes}
                  onChange={(e) => setReceiptNotes(e.target.value)}
                  placeholder="Ex.: pago por terceiro, chave Pix, comprovante anexado..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Folha de recibo (prévia na tela e conteúdo oficial na impressão) */}
          <div className="lg:col-span-7">
            <div className="receipt-paper bg-white border border-slate-300 rounded-xl p-6 sm:p-8 shadow-sm space-y-5 relative overflow-hidden">
              {/* Cabeçalho do escritório na prévia */}
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3 min-w-0">
                  {printSettings.showLogo && printSettings.logoDataUrl && (
                    <img
                      src={printSettings.logoDataUrl}
                      alt="Logo do escritório"
                      className="max-h-11 max-w-[140px] object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{officeName}</p>
                    {officeOab && (
                      <p className="text-xs text-slate-600">OAB {officeOab}</p>
                    )}
                    {printSettings.printHeaderText && (
                      <p className="text-[11px] text-slate-500 truncate">
                        {printSettings.printHeaderText}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    Recibo
                  </p>
                  <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {displayCode}
                  </p>
                  <p className="font-mono text-base font-extrabold text-emerald-700 tabular-nums mt-0.5">
                    {formatCurrency(currentInst.amount)}
                  </p>
                </div>
              </div>

              <div className="text-center">
                <h3 className="font-display text-base font-bold tracking-wide text-slate-900 uppercase">
                  Recibo de Pagamento de Honorários
                </h3>
              </div>

              <p className="text-sm text-slate-800 leading-relaxed text-justify">
                Recebi de <strong>{payerName.trim() || '________________________'}</strong>
                {payerDocument.trim() ? (
                  <>
                    , CPF/CNPJ nº <strong className="font-mono">{payerDocument.trim()}</strong>
                  </>
                ) : null}
                {payerAddress.trim() ? <>, endereço: {payerAddress.trim()}</> : null}, a importância
                de <strong className="font-mono">{formatCurrency(currentInst.amount)}</strong> (
                <strong>{amountWords}</strong>), paga via{' '}
                <strong>{paymentMethod || 'forma não informada'}</strong> em{' '}
                <strong className="font-mono">{formatDateBr(paidAt)}</strong>, referente a{' '}
                <strong>{currentInst.label}</strong>
                {payerName.trim() && payerName.trim() !== currentInst.clientName ? (
                  <> (em favor de {currentInst.clientName})</>
                ) : null}
                {processNumber ? (
                  <>
                    , nos autos do processo nº{' '}
                    <strong className="font-mono">{processNumber}</strong>
                  </>
                ) : null}
                , pelo que dou plena e geral quitação da parcela acima discriminada.
              </p>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div>
                  <dt className="text-slate-500">Cliente vinculado</dt>
                  <dd className="font-semibold text-slate-900">{currentInst.clientName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Forma de pagamento</dt>
                  <dd className="font-semibold text-slate-900">
                    {paymentMethod || 'Não informada'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Data do pagamento</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatDateBr(paidAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Referência</dt>
                  <dd className="font-semibold text-slate-900">
                    {currentInst.label}
                    {causeLabel ? ` · ${causeLabel}` : ''}
                  </dd>
                </div>
                {receiptNotes.trim() && (
                  <div className="sm:col-span-2 pt-1.5 border-t border-slate-200">
                    <dt className="text-slate-500">Observações</dt>
                    <dd className="text-slate-800">{receiptNotes.trim()}</dd>
                  </div>
                )}
              </dl>

              <div className="pt-4 text-center space-y-6">
                <p className="text-xs text-slate-700">
                  Emitido em {formatDateLongFromIso(receiptIssuedAt || paidAt)}.
                </p>
                <div className="space-y-1">
                  <div className="w-64 mx-auto border-b border-slate-500" />
                  <p className="text-xs font-bold text-slate-900">{officeName}</p>
                  {officeOab && <p className="text-[11px] text-slate-600">OAB {officeOab}</p>}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Rodapé de ações */}
        <div className="no-print px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveOnly()}
              className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-900 cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {hasOfficialNumber ? 'Salvar alterações' : 'Gerar nº e salvar'}
            </button>

            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold whitespace-nowrap"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
                WhatsApp
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || exportingWord}
              onClick={() => void handleDownloadWord()}
              className="btn-soft-3d min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-blue-700 cursor-pointer disabled:opacity-50"
            >
              {exportingWord ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              Baixar Word
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handlePrintPdf()}
              className="btn-primary-3d min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir / PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
