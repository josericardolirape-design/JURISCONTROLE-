import type { CaseDocument, DocumentMatchMethod, LegalCase } from '../types/legal';

function onlyDigits(val: string): string {
  return (val || '').replace(/\D/g, '');
}

function normalizeName(val: string): string {
  return (val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOPWORDS = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'sr', 'sra', 'dr', 'dra']);

function nameTokens(val: string): string[] {
  return normalizeName(val)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export interface DocumentMatchCandidate {
  legalCase: LegalCase;
  method: DocumentMatchMethod;
  score: number; // 100 = CPF exato, 70..95 = nome forte, 45..69 = nome parcial
  reason: string;
}

export function matchDocumentToCases(
  docInfo: Pick<CaseDocument, 'detectedCpf' | 'detectedName' | 'fileName'>,
  cases: LegalCase[],
): DocumentMatchCandidate[] {
  const docCpf = onlyDigits(docInfo.detectedCpf);
  const docNameNorm = normalizeName(docInfo.detectedName);
  const docTokens = nameTokens(docInfo.detectedName);
  const fileNorm = normalizeName(docInfo.fileName);

  const candidates: DocumentMatchCandidate[] = [];

  for (const c of cases) {
    const caseCpf = onlyDigits(c.clientCpf);
    if (docCpf.length === 11 && caseCpf.length === 11 && docCpf === caseCpf) {
      candidates.push({
        legalCase: c,
        method: 'cpf',
        score: 100,
        reason: `CPF exato conferido (${c.clientCpf})`,
      });
      continue;
    }

    const caseNameNorm = normalizeName(c.clientName);
    const caseTokens = nameTokens(c.clientName);
    if (caseTokens.length === 0) continue;

    // Correspondência exata ou contenção de nome completo identificado no documento
    if (docNameNorm.length >= 4 && (docNameNorm === caseNameNorm || docNameNorm.includes(caseNameNorm) || caseNameNorm.includes(docNameNorm))) {
      candidates.push({
        legalCase: c,
        method: 'nome',
        score: docNameNorm === caseNameNorm ? 95 : 88,
        reason: `Nome identificado no documento (${docInfo.detectedName})`,
      });
      continue;
    }

    // Correspondência por tokens (ex.: "Maria Eduarda" vs "Maria Eduarda Silva")
    if (docTokens.length >= 2) {
      const shared = caseTokens.filter((t) => docTokens.includes(t));
      const ratio = shared.length / Math.min(caseTokens.length, docTokens.length);
      if (shared.length >= 2 && ratio >= 0.66) {
        candidates.push({
          legalCase: c,
          method: 'nome',
          score: Math.round(65 + ratio * 20),
          reason: `Nome semelhante (${shared.join(' ')})`,
        });
        continue;
      }
    }

    // Fallback leve: nome completo do cliente presente no nome do arquivo recebido
    if (caseNameNorm.length >= 6 && fileNorm.includes(caseNameNorm)) {
      candidates.push({
        legalCase: c,
        method: 'nome',
        score: 62,
        reason: `Nome encontrado no nome do arquivo`,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score || a.legalCase.clientName.localeCompare(b.legalCase.clientName, 'pt-BR'));
}

/**
 * Verifica se há risco de arquivar o documento na pasta do cliente errado!
 * Retorna mensagem de alerta caso o documento traga CPF ou nome forte de outro cliente.
 */
export function checkDocumentTargetConflict(
  docInfo: Pick<CaseDocument, 'detectedCpf' | 'detectedName' | 'fileName'>,
  targetCase: LegalCase,
  allCases: LegalCase[],
): { hasConflict: boolean; message: string; suggestedCase?: LegalCase } {
  const docCpf = onlyDigits(docInfo.detectedCpf);
  const targetCpf = onlyDigits(targetCase.clientCpf);

  // Conflito máximo: CPF do documento é diferente do CPF do cliente escolhido
  if (docCpf.length === 11 && targetCpf.length === 11 && docCpf !== targetCpf) {
    const owner = allCases.find((c) => onlyDigits(c.clientCpf) === docCpf);
    return {
      hasConflict: true,
      suggestedCase: owner,
      message: owner
        ? `Atenção: o CPF deste documento (${docInfo.detectedCpf}) pertence a ${owner.clientName}, não a ${targetCase.clientName}!`
        : `Atenção: o CPF deste documento (${docInfo.detectedCpf}) é diferente do CPF cadastrado para ${targetCase.clientName} (${targetCase.clientCpf}).`,
    };
  }

  // Conflito por nome: o nome lido no documento bate fortemente com OUTRO cliente
  const candidates = matchDocumentToCases(docInfo, allCases);
  const best = candidates[0];
  if (best && best.legalCase.id !== targetCase.id && best.score >= 80) {
    return {
      hasConflict: true,
      suggestedCase: best.legalCase,
      message: `Atenção: este documento parece ser de ${best.legalCase.clientName} (${best.reason}), não de ${targetCase.clientName}!`,
    };
  }

  return { hasConflict: false, message: '' };
}
