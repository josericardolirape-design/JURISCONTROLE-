import { useEffect, useState } from 'react';
import { BellRing, Check, ChevronLeft, ChevronRight, Phone, X } from 'lucide-react';
import {
  buildWhatsAppUrl,
  classifyAlert,
  formatCurrency,
  formatDateBr,
  getAlertMeta,
  getWhatsappPhone,
} from '../lib/legalUtils';
import type { Installment, LegalCase } from '../types/legal';
import { WhatsAppIcon } from './WhatsAppIcon';

interface DueDateAlertModalProps {
  installments: Installment[];
  cases: LegalCase[];
  alertDaysAhead: number;
  variant: 'auto' | 'manual';
  onClose: () => void;
  onGoToFinance: () => void;
  onMarkPaid: (inst: Installment) => void;
}

const AUTO_DISMISS_SECONDS = 15;

export function DueDateAlertModal({
  installments,
  cases,
  alertDaysAhead,
  variant,
  onClose,
  onGoToFinance,
  onMarkPaid,
}: DueDateAlertModalProps) {
  const [index, setIndex] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(AUTO_DISMISS_SECONDS);
  const [paused, setPaused] = useState(false);

  const safeIndex = Math.min(index, Math.max(0, installments.length - 1));
  const current = installments[safeIndex];
  const caseMap = new Map(cases.map((c) => [c.id, c]));

  useEffect(() => {
    if (variant !== 'auto' || paused) return;
    if (secondsLeft <= 0) {
      onClose();
      return;
    }
    const id = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [variant, paused, secondsLeft, onClose]);

  if (!current) return null;

  const totalAmount = installments.reduce((s, i) => s + i.amount, 0);

  // Modo automático: cartão discreto, fundo vermelho claro, não bloqueia cliques/áudio, fecha em 15s
  if (variant === 'auto') {
    const parent = caseMap.get(current.caseId);
    const phone = parent ? getWhatsappPhone(parent) : '';
    const waMsg = `Olá ${current.clientName}, tudo bem? Passando para lembrar do vencimento de "${current.label}" no valor de ${formatCurrency(current.amount)} (${formatDateBr(current.dueDate)}). Qualquer dúvida, estou à disposição.`;
    const waUrl = buildWhatsAppUrl(phone, waMsg);

    return (
      <div
        role="status"
        aria-live="polite"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className="no-print fixed bottom-[68px] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:w-[390px] z-40 bg-red-50 border border-red-200 rounded-2xl shadow-lg p-3.5 space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BellRing className="w-4 h-4 text-red-700 shrink-0" />
            <p className="text-xs font-bold text-red-900 truncate">
              {installments.length === 1
                ? 'Vencimento hoje'
                : `${installments.length} vencimentos hoje · Total ${formatCurrency(totalAmount)}`}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[11px] font-medium text-red-700 tabular-nums">
              {secondsLeft}s
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar aviso"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-red-700 hover:bg-red-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Item atual compacto (não empilha vários cards no celular!) */}
        <div className="bg-white/90 border border-red-100 rounded-xl px-3 py-2.5 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-slate-900 truncate">{current.clientName}</p>
            <p className="font-mono text-sm font-bold text-red-800 tabular-nums shrink-0">
              {formatCurrency(current.amount)}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-mono text-slate-700 tabular-nums">
              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
              {phone || 'Sem telefone'}
            </span>
            <span className="text-[11px] text-slate-500">{current.label}</span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                >
                  <WhatsAppIcon className="w-3 h-3" />
                  WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => onMarkPaid(current)}
                className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3 h-3 text-emerald-700" />
                Pago
              </button>
            </div>

            {installments.length > 1 && (
              <div className="inline-flex items-center gap-1 text-[11px] font-mono text-red-800 tabular-nums">
                <button
                  type="button"
                  onClick={() => {
                    setPaused(true);
                    setIndex((i) => (i - 1 + installments.length) % installments.length);
                  }}
                  aria-label="Anterior"
                  className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-red-100 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span>
                  {safeIndex + 1}/{installments.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPaused(true);
                    setIndex((i) => (i + 1) % installments.length);
                  }}
                  aria-label="Próximo"
                  className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-red-100 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-red-800/80">
            Reexibe em 4h · pendentes vão ao Financeiro amanhã
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToFinance();
            }}
            className="font-bold text-red-900 underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ver todos
          </button>
        </div>
      </div>
    );
  }

  // Modo manual (aberto pelo botão Alertas no Financeiro): lista completa com todos os vencimentos
  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Alerta de vencimentos"
    >
      <div
        className="w-full max-w-lg max-h-[86vh] bg-red-50 border border-red-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-red-200/80 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <BellRing className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-lg font-bold text-red-950">
                Alertas financeiros
              </h2>
              <p className="text-xs text-red-800 mt-0.5 tabular-nums">
                {installments.length}{' '}
                {installments.length === 1 ? 'pendência' : 'pendências'} · Total{' '}
                <strong className="font-mono">{formatCurrency(totalAmount)}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar alerta"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-red-800 hover:bg-red-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 bg-white divide-y divide-slate-100">
          {installments.map((inst) => {
            const parent = caseMap.get(inst.caseId);
            const phone = parent ? getWhatsappPhone(parent) : '';
            const level = classifyAlert(inst, alertDaysAhead);
            const meta = getAlertMeta(level, inst.dueDate);
            const waMsg = `Olá ${inst.clientName}, tudo bem? Passando para lembrar do vencimento de "${inst.label}" no valor de ${formatCurrency(inst.amount)} (${formatDateBr(inst.dueDate)}). Qualquer dúvida, estou à disposição.`;
            const waUrl = buildWhatsAppUrl(phone, waMsg);

            return (
              <div
                key={inst.id}
                className={`p-4 sm:px-5 space-y-2 ${
                  level === 'vencida' ? 'bg-red-50/45' : level === 'hoje' ? 'bg-red-50/25' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {inst.clientName}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {inst.label} · {formatDateBr(inst.dueDate)} ·{' '}
                      <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                    </p>
                  </div>
                  <p className="font-mono text-base font-bold text-slate-900 tabular-nums shrink-0">
                    {formatCurrency(inst.amount)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-700 tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {phone || 'Sem telefone'}
                  </span>

                  <div className="flex items-center gap-2 shrink-0">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onMarkPaid(inst)}
                      className="btn-soft-3d min-h-[34px] inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      Pago
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 border-t border-red-200/80 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="btn-soft-3d min-h-[38px] px-4 py-1.5 text-xs font-medium cursor-pointer"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToFinance();
            }}
            className="btn-primary-3d min-h-[38px] px-4 py-1.5 text-xs font-semibold cursor-pointer"
          >
            Ver no Financeiro
          </button>
        </div>
      </div>
    </div>
  );
}
