import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  addMonthsIso,
  buildInstallmentSchedule,
  generateProcessUrl,
  getTodayIso,
} from '../lib/legalUtils';
import {
  SCHEMA_LIMITS,
  type CaseFormDraft,
  type Installment,
  type LegalCase,
  type UserPreference,
} from '../types/legal';

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`.slice(0, 128);
}

function sanitizeString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function clampMoney(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(SCHEMA_LIMITS.MAX_MONEY, Number(value.toFixed(2)));
}

function sanitizeUrl(url: string): string {
  const trimmed = url.trim().slice(0, SCHEMA_LIMITS.MAX_PROCESS_URL);
  return SCHEMA_LIMITS.URL_PATTERN.test(trimmed) ? trimmed : '';
}

export async function fetchAllLegalData(uid: string): Promise<{
  cases: LegalCase[];
  installments: Installment[];
  preferences: UserPreference | null;
}> {
  const casesPath = 'cases';
  const instPath = 'installments';
  const userPath = `users/${uid}`;

  let cases: LegalCase[] = [];
  let installments: Installment[] = [];
  let preferences: UserPreference | null = null;

  try {
    const casesQ = query(collection(db, casesPath), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(casesQ);
    cases = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LegalCase, 'id'>) }))
      .sort((a, b) => a.clientName.localeCompare(b.clientName, 'pt-BR'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, casesPath);
  }

  try {
    const instQ = query(collection(db, instPath), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(instQ);
    installments = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Installment, 'id'>) }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number - b.number);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, instPath);
  }

  try {
    const prefSnap = await getDoc(doc(db, 'users', uid));
    if (prefSnap.exists()) {
      preferences = prefSnap.data() as UserPreference;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  return { cases, installments, preferences };
}

export async function createCaseWithInstallments(uid: string, draft: CaseFormDraft): Promise<string> {
  const caseId = makeSafeId('case');
  const schedule = buildInstallmentSchedule({
    feeTotal: draft.feeTotal,
    downPayment: draft.downPayment,
    downPaymentDate: draft.downPaymentDate,
    downPaymentPaid: draft.downPaymentPaid,
    installmentCount: draft.installmentCount,
    firstInstallmentDate: draft.firstInstallmentDate,
  });

  const cleanName = sanitizeString(draft.clientName, SCHEMA_LIMITS.MAX_CLIENT_NAME);
  const cleanProcessNumber = sanitizeString(draft.processNumber, SCHEMA_LIMITS.MAX_PROCESS_NUMBER);
  const cleanCourt = sanitizeString(draft.courtCode || 'TJSP', SCHEMA_LIMITS.MAX_COURT_CODE);
  const computedUrl = draft.processUrl.trim()
    ? sanitizeUrl(draft.processUrl)
    : sanitizeUrl(generateProcessUrl(cleanCourt, cleanProcessNumber));

  const batch = writeBatch(db);
  const caseRef = doc(db, 'cases', caseId);

  batch.set(caseRef, {
    ownerId: uid,
    clientName: cleanName,
    clientCpf: sanitizeString(draft.clientCpf, 14),
    clientAddress: sanitizeString(draft.clientAddress, SCHEMA_LIMITS.MAX_ADDRESS),
    clientPhone: sanitizeString(draft.clientPhone, SCHEMA_LIMITS.MAX_PHONE),
    causeType: draft.causeType,
    processNumber: cleanProcessNumber,
    courtCode: cleanCourt,
    processUrl: computedUrl,
    caseValue: clampMoney(draft.caseValue),
    feeTotal: clampMoney(draft.feeTotal),
    downPayment: clampMoney(draft.downPayment),
    downPaymentDate:
      draft.downPayment > 0 && SCHEMA_LIMITS.DATE_PATTERN.test(draft.downPaymentDate)
        ? draft.downPaymentDate
        : '',
    downPaymentPaid: Boolean(draft.downPayment > 0 && draft.downPaymentPaid),
    installmentCount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_INSTALLMENTS, Math.round(draft.installmentCount))),
    status: draft.status,
    notes: sanitizeString(draft.notes, SCHEMA_LIMITS.MAX_NOTES),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const item of schedule) {
    const instId = makeSafeId(item.kind === 'sinal' ? 'sinal' : `parc${item.number}`);
    const instRef = doc(db, 'installments', instId);
    batch.set(instRef, {
      ownerId: uid,
      caseId,
      clientName: cleanName,
      processNumber: cleanProcessNumber,
      label: sanitizeString(item.label, SCHEMA_LIMITS.MAX_LABEL),
      kind: item.kind,
      number: item.number,
      amount: clampMoney(item.amount),
      dueDate: item.dueDate,
      paid: Boolean(item.paid),
      paidAt: item.paid ? item.dueDate : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return caseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `cases/${caseId}`);
  }
}

export async function updateCaseDetails(
  uid: string,
  caseId: string,
  draft: CaseFormDraft,
  existingInstallments: Installment[],
  regenerateSchedule: boolean,
): Promise<void> {
  const cleanName = sanitizeString(draft.clientName, SCHEMA_LIMITS.MAX_CLIENT_NAME);
  const cleanProcessNumber = sanitizeString(draft.processNumber, SCHEMA_LIMITS.MAX_PROCESS_NUMBER);
  const cleanCourt = sanitizeString(draft.courtCode || 'TJSP', SCHEMA_LIMITS.MAX_COURT_CODE);
  const computedUrl = draft.processUrl.trim()
    ? sanitizeUrl(draft.processUrl)
    : sanitizeUrl(generateProcessUrl(cleanCourt, cleanProcessNumber));

  const batch = writeBatch(db);
  const caseRef = doc(db, 'cases', caseId);

  batch.update(caseRef, {
    clientName: cleanName,
    clientCpf: sanitizeString(draft.clientCpf, 14),
    clientAddress: sanitizeString(draft.clientAddress, SCHEMA_LIMITS.MAX_ADDRESS),
    clientPhone: sanitizeString(draft.clientPhone, SCHEMA_LIMITS.MAX_PHONE),
    causeType: draft.causeType,
    processNumber: cleanProcessNumber,
    courtCode: cleanCourt,
    processUrl: computedUrl,
    caseValue: clampMoney(draft.caseValue),
    feeTotal: clampMoney(draft.feeTotal),
    downPayment: clampMoney(draft.downPayment),
    downPaymentDate:
      draft.downPayment > 0 && SCHEMA_LIMITS.DATE_PATTERN.test(draft.downPaymentDate)
        ? draft.downPaymentDate
        : '',
    downPaymentPaid: Boolean(draft.downPayment > 0 && draft.downPaymentPaid),
    installmentCount: Math.max(0, Math.min(SCHEMA_LIMITS.MAX_INSTALLMENTS, Math.round(draft.installmentCount))),
    status: draft.status,
    notes: sanitizeString(draft.notes, SCHEMA_LIMITS.MAX_NOTES),
    updatedAt: serverTimestamp(),
  });

  if (regenerateSchedule) {
    for (const old of existingInstallments) {
      batch.delete(doc(db, 'installments', old.id));
    }
    const schedule = buildInstallmentSchedule({
      feeTotal: draft.feeTotal,
      downPayment: draft.downPayment,
      downPaymentDate: draft.downPaymentDate,
      downPaymentPaid: draft.downPaymentPaid,
      installmentCount: draft.installmentCount,
      firstInstallmentDate: draft.firstInstallmentDate,
    });
    for (const item of schedule) {
      const instId = makeSafeId(item.kind === 'sinal' ? 'sinal' : `parc${item.number}`);
      batch.set(doc(db, 'installments', instId), {
        ownerId: uid,
        caseId,
        clientName: cleanName,
        processNumber: cleanProcessNumber,
        label: sanitizeString(item.label, SCHEMA_LIMITS.MAX_LABEL),
        kind: item.kind,
        number: item.number,
        amount: clampMoney(item.amount),
        dueDate: item.dueDate,
        paid: Boolean(item.paid),
        paidAt: item.paid ? item.dueDate : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } else {
    for (const inst of existingInstallments) {
      if (inst.clientName !== cleanName || inst.processNumber !== cleanProcessNumber) {
        batch.update(doc(db, 'installments', inst.id), {
          clientName: cleanName,
          processNumber: cleanProcessNumber,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cases/${caseId}`);
  }
}

export async function toggleInstallmentPaid(
  installment: Installment,
  nextPaid: boolean,
  parentCase?: LegalCase,
): Promise<void> {
  const paidAt = nextPaid ? getTodayIso() : '';
  const path = `installments/${installment.id}`;

  try {
    if (installment.kind === 'sinal' && parentCase && parentCase.status !== 'Encerrado') {
      const batch = writeBatch(db);
      batch.update(doc(db, 'installments', installment.id), {
        paid: nextPaid,
        paidAt,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'cases', parentCase.id), {
        downPaymentPaid: nextPaid,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, 'installments', installment.id), {
        paid: nextPaid,
        paidAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateInstallmentFields(
  installmentId: string,
  updates: { dueDate: string; amount: number; label: string },
): Promise<void> {
  const path = `installments/${installmentId}`;
  try {
    await updateDoc(doc(db, 'installments', installmentId), {
      dueDate: updates.dueDate,
      amount: clampMoney(updates.amount),
      label: sanitizeString(updates.label, SCHEMA_LIMITS.MAX_LABEL),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCaseWithInstallments(
  caseId: string,
  installments: Installment[],
): Promise<void> {
  const batch = writeBatch(db);
  for (const inst of installments) {
    batch.delete(doc(db, 'installments', inst.id));
  }
  batch.delete(doc(db, 'cases', caseId));
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `cases/${caseId}`);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: { officeName: string; oabNumber: string; alertDaysAhead: number; defaultCourt: string },
  exists: boolean,
): Promise<void> {
  const ref = doc(db, 'users', uid);
  const clampedDays = Math.max(
    SCHEMA_LIMITS.MIN_ALERT_DAYS,
    Math.min(SCHEMA_LIMITS.MAX_ALERT_DAYS, Math.round(prefs.alertDaysAhead)),
  );
  try {
    if (exists) {
      await updateDoc(ref, {
        officeName: sanitizeString(prefs.officeName, SCHEMA_LIMITS.MAX_OFFICE_NAME),
        oabNumber: sanitizeString(prefs.oabNumber, SCHEMA_LIMITS.MAX_OAB),
        alertDaysAhead: clampedDays,
        defaultCourt: sanitizeString(prefs.defaultCourt, SCHEMA_LIMITS.MAX_COURT_CODE),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        officeName: sanitizeString(prefs.officeName, SCHEMA_LIMITS.MAX_OFFICE_NAME),
        oabNumber: sanitizeString(prefs.oabNumber, SCHEMA_LIMITS.MAX_OAB),
        alertDaysAhead: clampedDays,
        defaultCourt: sanitizeString(prefs.defaultCourt, SCHEMA_LIMITS.MAX_COURT_CODE),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}`);
  }
}

// Explicit user-triggered sample seeding (<= 3 cases) for immediate testing
export async function seedExampleCases(uid: string): Promise<void> {
  const today = getTodayIso();
  const examples: Array<CaseFormDraft & { overdueOffset?: number }> = [
    {
      clientName: 'Mariana Alencar Costa',
      clientCpf: '390.533.447-05',
      clientAddress: 'Av. Paulista, 1578, Conj. 42, Bela Vista, São Paulo - SP, 01310-200',
      clientPhone: '(11) 98742-1109',
      causeType: 'Trabalhista',
      processNumber: '1004821-45.2026.5.02.0014',
      courtCode: 'TRT',
      processUrl: generateProcessUrl('TRT', '1004821-45.2026.5.02.0014'),
      customUrlLocked: false,
      caseValue: 68500,
      feeTotal: 9000,
      downPayment: 3000,
      downPaymentDate: addMonthsIso(today, -2),
      downPaymentPaid: true,
      installmentCount: 4,
      firstInstallmentDate: addMonthsIso(today, -1),
      status: 'Aguardando audiência',
      notes: 'Audiência una agendada. Reclamação por horas extras e verbas rescisórias.',
    },
    {
      clientName: 'Roberto Henrique Ferreira',
      clientCpf: '529.982.247-25',
      clientAddress: 'Rua Visconde de Pirajá, 414, Ipanema, Rio de Janeiro - RJ, 22410-002',
      clientPhone: '(21) 99610-3348',
      causeType: 'Cível',
      processNumber: '0812490-18.2026.8.19.0001',
      courtCode: 'TJRJ',
      processUrl: generateProcessUrl('TJRJ', '0812490-18.2026.8.19.0001'),
      customUrlLocked: false,
      caseValue: 145000,
      feeTotal: 15000,
      downPayment: 3000,
      downPaymentDate: today,
      downPaymentPaid: false,
      installmentCount: 6,
      firstInstallmentDate: addMonthsIso(today, 1),
      status: 'Em andamento',
      notes: 'Ação de indenização contratual com pedido de tutela de urgência.',
    },
    {
      clientName: 'Cláudia Mendonça Ribeiro',
      clientCpf: '111.444.777-35',
      clientAddress: 'Av. Boa Viagem, 3210, Apto 901, Recife - PE, 51020-000',
      clientPhone: '(81) 98233-7741',
      causeType: 'Previdenciário',
      processNumber: '0029812-77.2026.8.17.2001',
      courtCode: 'TJPE',
      processUrl: generateProcessUrl('TJPE', '0029812-77.2026.8.17.2001'),
      customUrlLocked: false,
      caseValue: 92000,
      feeTotal: 7500,
      downPayment: 1500,
      downPaymentDate: addMonthsIso(today, -1),
      downPaymentPaid: true,
      installmentCount: 5,
      firstInstallmentDate: (() => {
        const d = new Date(`${today}T00:00:00`);
        d.setDate(d.getDate() + 3);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      })(),
      status: 'Em andamento',
      notes: 'Revisão de benefício com cálculo atualizado anexado aos autos.',
    },
  ];

  for (const item of examples) {
    await createCaseWithInstallments(uid, item);
  }
}
