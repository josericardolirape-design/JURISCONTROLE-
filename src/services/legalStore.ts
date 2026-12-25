import {
  collection,
  deleteDoc,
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
  buildInstallmentSchedule,
  generateProcessUrl,
  getTodayIso,
} from '../lib/legalUtils';
import {
  SCHEMA_LIMITS,
  type CaseFormDraft,
  type Colleague,
  type CustomInstallmentDraft,
  type Installment,
  type InstallmentSplit,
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

function sanitizeSplits(isSplit: boolean, splits?: InstallmentSplit[]): {
  isSplit: boolean;
  splits: InstallmentSplit[];
} {
  if (!isSplit || !Array.isArray(splits)) {
    return { isSplit: false, splits: [] };
  }
  const clean = splits
    .slice(0, SCHEMA_LIMITS.MAX_SPLITS)
    .map((s) => ({
      colleagueId: sanitizeString(s.colleagueId, 128).replace(/[^a-zA-Z0-9_\-]/g, ''),
      name: sanitizeString(s.name, SCHEMA_LIMITS.MAX_CLIENT_NAME),
      oabNumber: sanitizeString(s.oabNumber || '', SCHEMA_LIMITS.MAX_OAB),
      percentage: Math.max(0, Math.min(100, Number((Number(s.percentage) || 0).toFixed(2)))),
    }))
    .filter((s) => s.colleagueId.length >= 1 && s.name.length >= 1 && s.percentage > 0);

  return {
    isSplit: clean.length > 0,
    splits: clean,
  };
}

export async function fetchAllLegalData(uid: string): Promise<{
  cases: LegalCase[];
  installments: Installment[];
  colleagues: Colleague[];
  preferences: UserPreference | null;
}> {
  const casesPath = 'cases';
  const instPath = 'installments';
  const colleaguesPath = 'colleagues';
  const userPath = `users/${uid}`;

  let cases: LegalCase[] = [];
  let installments: Installment[] = [];
  let colleagues: Colleague[] = [];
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
    const colQ = query(collection(db, colleaguesPath), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(colQ);
    colleagues = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Colleague, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colleaguesPath);
  }

  try {
    const prefSnap = await getDoc(doc(db, 'users', uid));
    if (prefSnap.exists()) {
      preferences = prefSnap.data() as UserPreference;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  return { cases, installments, colleagues, preferences };
}

export async function createColleague(
  uid: string,
  data: { name: string; oabNumber: string },
): Promise<Colleague> {
  const id = makeSafeId('col');
  const cleanName = sanitizeString(data.name, SCHEMA_LIMITS.MAX_CLIENT_NAME);
  const cleanOab = sanitizeString(data.oabNumber, SCHEMA_LIMITS.MAX_OAB);
  try {
    await setDoc(doc(db, 'colleagues', id), {
      ownerId: uid,
      name: cleanName,
      oabNumber: cleanOab,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, name: cleanName, oabNumber: cleanOab };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `colleagues/${id}`);
  }
}

export async function updateColleague(
  colleagueId: string,
  data: { name: string; oabNumber: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'colleagues', colleagueId), {
      name: sanitizeString(data.name, SCHEMA_LIMITS.MAX_CLIENT_NAME),
      oabNumber: sanitizeString(data.oabNumber, SCHEMA_LIMITS.MAX_OAB),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `colleagues/${colleagueId}`);
  }
}

export async function deleteColleague(colleagueId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'colleagues', colleagueId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `colleagues/${colleagueId}`);
  }
}

export async function createCaseWithInstallments(
  uid: string,
  draft: CaseFormDraft,
  customSchedule?: CustomInstallmentDraft[],
): Promise<string> {
  const caseId = makeSafeId('case');
  const schedule =
    customSchedule ??
    buildInstallmentSchedule({
      feeTotal: draft.feeTotal,
      downPayment: draft.downPayment,
      downPaymentDate: draft.downPaymentDate,
      downPaymentPaid: draft.downPaymentPaid,
      installmentCount: draft.installmentCount,
      firstInstallmentDate: draft.firstInstallmentDate,
      scheduleInterval: draft.scheduleInterval,
    }).map((item) => ({ ...item, isSplit: false, splits: [] }));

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
    const splitPayload = sanitizeSplits(item.isSplit, item.splits);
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
      isSplit: splitPayload.isSplit,
      splits: splitPayload.splits,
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
  customSchedule?: CustomInstallmentDraft[],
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
    const schedule =
      customSchedule ??
      buildInstallmentSchedule({
        feeTotal: draft.feeTotal,
        downPayment: draft.downPayment,
        downPaymentDate: draft.downPaymentDate,
        downPaymentPaid: draft.downPaymentPaid,
        installmentCount: draft.installmentCount,
        firstInstallmentDate: draft.firstInstallmentDate,
        scheduleInterval: draft.scheduleInterval,
      }).map((item) => ({ ...item, isSplit: false, splits: [] }));

    for (const item of schedule) {
      const instId = makeSafeId(item.kind === 'sinal' ? 'sinal' : `parc${item.number}`);
      const splitPayload = sanitizeSplits(item.isSplit, item.splits);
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
        isSplit: splitPayload.isSplit,
        splits: splitPayload.splits,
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
  updates: {
    dueDate: string;
    amount: number;
    label: string;
    isSplit?: boolean;
    splits?: InstallmentSplit[];
  },
): Promise<void> {
  const path = `installments/${installmentId}`;
  const splitPayload = sanitizeSplits(Boolean(updates.isSplit), updates.splits);
  try {
    await updateDoc(doc(db, 'installments', installmentId), {
      dueDate: updates.dueDate,
      amount: clampMoney(updates.amount),
      label: sanitizeString(updates.label, SCHEMA_LIMITS.MAX_LABEL),
      isSplit: splitPayload.isSplit,
      splits: splitPayload.splits,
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

// Deletes all cases and installments belonging to the currently signed-in user in safe batched chunks
export async function deleteAllLegalData(
  cases: LegalCase[],
  installments: Installment[],
): Promise<void> {
  const refs = [
    ...installments.map((inst) => doc(db, 'installments', inst.id)),
    ...cases.map((legalCase) => doc(db, 'cases', legalCase.id)),
  ];

  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'cases');
  }
}
