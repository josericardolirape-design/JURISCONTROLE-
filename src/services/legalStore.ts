import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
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
  CAUSE_TYPES,
  LEGAL_TEXT_CATEGORIES,
  PAYMENT_METHODS,
  SCHEMA_LIMITS,
  type CaseAudio,
  type CaseDocument,
  type CaseFormDraft,
  type CaseNote,
  type CauseType,
  type ClientDocChecklistItem,
  type ClientPhone,
  type ClientRecord,
  type Colleague,
  type CustomInstallmentDraft,
  type DocumentConfidence,
  type DocumentMatchMethod,
  type DocumentMatchStatus,
  type Installment,
  type InstallmentSplit,
  type LegalCase,
  type LegalText,
  type LegalTextCategory,
  type PaymentMethod,
  type PrintSettings,
  type MaritalStatus,
  type UserPreference,
} from '../types/legal';
import { deleteAudioBlobs } from './audioStore';
import { deleteDocumentBlob, deleteDocumentBlobs } from './docStore';
import { createDefaultChecklist, sanitizeChecklistItems } from '../lib/docChecklist';
import { sanitizePrintSettings } from '../lib/printLayout';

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

function sanitizeCep(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length !== 8) return value.trim().slice(0, SCHEMA_LIMITS.MAX_CEP);
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

function isValidCep(value: string): boolean {
  return SCHEMA_LIMITS.OPTIONAL_CEP_PATTERN.test(value.trim());
}

function sanitizeMaritalStatus(value: string): MaritalStatus | '' {
  const allowed = ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Separado(a)', 'Viúvo(a)'];
  return allowed.includes(value) ? (value as MaritalStatus) : '';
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

function sanitizeClientPhones(
  rawPhones?: ClientPhone[],
  fallbackSinglePhone?: string,
): { clientPhones: ClientPhone[]; clientPhone: string } {
  const list = Array.isArray(rawPhones) ? rawPhones : [];
  let clean = list
    .slice(0, SCHEMA_LIMITS.MAX_PHONES)
    .map((p) => ({
      label: sanitizeString(p.label || '', SCHEMA_LIMITS.MAX_PHONE),
      number: sanitizeString(p.number || '', SCHEMA_LIMITS.MAX_PHONE),
      isWhatsapp: Boolean(p.isWhatsapp),
    }))
    .filter((p) => p.number.length > 0);

  if (clean.length === 0 && fallbackSinglePhone && fallbackSinglePhone.trim()) {
    clean = [
      {
        label: 'Principal',
        number: sanitizeString(fallbackSinglePhone, SCHEMA_LIMITS.MAX_PHONE),
        isWhatsapp: true,
      },
    ];
  }

  if (clean.length > 0 && !clean.some((p) => p.isWhatsapp)) {
    clean[0] = { ...clean[0], isWhatsapp: true };
  } else if (clean.filter((p) => p.isWhatsapp).length > 1) {
    let foundFirst = false;
    clean = clean.map((p) => {
      if (p.isWhatsapp && !foundFirst) {
        foundFirst = true;
        return p;
      }
      return { ...p, isWhatsapp: false };
    });
  }

  const primary = clean.find((p) => p.isWhatsapp)?.number || clean[0]?.number || '';
  return {
    clientPhones: clean,
    clientPhone: sanitizeString(primary, SCHEMA_LIMITS.MAX_PHONE),
  };
}

export async function fetchAllLegalData(uid: string): Promise<{
  cases: LegalCase[];
  installments: Installment[];
  colleagues: Colleague[];
  caseNotes: CaseNote[];
  caseAudios: CaseAudio[];
  caseDocuments: CaseDocument[];
  legalTexts: LegalText[];
  clients: ClientRecord[];
  preferences: UserPreference | null;
}> {
  const casesPath = 'cases';
  const instPath = 'installments';
  const colleaguesPath = 'colleagues';
  const notesPath = 'caseNotes';
  const audiosPath = 'caseAudios';
  const docsPath = 'caseDocuments';
  const textsPath = 'legalTexts';
  const clientsPath = 'clients';
  const userPath = `users/${uid}`;

  let cases: LegalCase[] = [];
  let installments: Installment[] = [];
  let colleagues: Colleague[] = [];
  let caseNotes: CaseNote[] = [];
  let caseAudios: CaseAudio[] = [];
  let caseDocuments: CaseDocument[] = [];
  let legalTexts: LegalText[] = [];
  let clients: ClientRecord[] = [];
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
    const notesQ = query(collection(db, notesPath), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(notesQ);
    caseNotes = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CaseNote, 'id'>) }))
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notesPath);
  }

  try {
    const audiosQ = query(collection(db, audiosPath), where('ownerId', '==', uid), limit(300));
    const snap = await getDocs(audiosQ);
    caseAudios = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CaseAudio, 'id'>) }))
      .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, audiosPath);
  }

  try {
    const docsQ = query(collection(db, docsPath), where('ownerId', '==', uid), limit(300));
    const snap = await getDocs(docsQ);
    caseDocuments = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CaseDocument, 'id'>) }))
      .sort((a, b) => b.addedDate.localeCompare(a.addedDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, docsPath);
  }

  try {
    const textsQ = query(collection(db, textsPath), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(textsQ);
    legalTexts = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LegalText, 'id'>) }))
      .sort((a, b) => {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
        return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, textsPath);
  }

  try {
    const clientsQ = query(collection(db, clientsPath), where('ownerId', '==', uid), limit(500));
    const snap = await getDocs(clientsQ);
    clients = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ClientRecord, 'id'>) }))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR'));
  } catch (error) {
    // Não derruba o carregamento do app se a coleção clients ainda não estiver disponível/publicada nas rules.
    console.warn('Clients load failed (fallback to empty list):', error);
    clients = [];
  }

  try {
    const prefSnap = await getDoc(doc(db, 'users', uid));
    if (prefSnap.exists()) {
      preferences = prefSnap.data() as UserPreference;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  return {
    cases,
    installments,
    colleagues,
    caseNotes,
    caseAudios,
    caseDocuments,
    legalTexts,
    clients,
    preferences,
  };
}

export interface ClientInput {
  name: string;
  cpf: string;
  maritalStatus: MaritalStatus | '';
  cep: string;
  address: string;
  phone: string;
  phones?: ClientPhone[];
  notes?: string;
}

function buildClientPayload(uid: string, input: ClientInput) {
  const name = sanitizeString(input.name, SCHEMA_LIMITS.MAX_CLIENT_NAME);
  const cpf = sanitizeString(input.cpf, 14);
  if (name.length < SCHEMA_LIMITS.MIN_CLIENT_NAME) throw new Error('Nome do cliente é obrigatório.');
  if (cpf && !SCHEMA_LIMITS.OPTIONAL_CPF_PATTERN.test(cpf)) throw new Error('CPF inválido.');
  const cep = sanitizeCep(input.cep || '');
  if (cep && !isValidCep(cep)) throw new Error('CEP inválido. Use 00000-000.');
  const maritalStatus = sanitizeMaritalStatus(input.maritalStatus || '');
  const address = sanitizeString(input.address || '', SCHEMA_LIMITS.MAX_ADDRESS);
  const { clientPhones, clientPhone } = sanitizeClientPhones(input.phones, input.phone || '');
  const notes = sanitizeString(input.notes || '', SCHEMA_LIMITS.MAX_NOTES);
  return {
    ownerId: uid,
    name,
    cpf,
    maritalStatus,
    cep,
    address,
    phone: clientPhone,
    phones: clientPhones,
    notes,
  };
}

export async function createClient(uid: string, input: ClientInput): Promise<ClientRecord> {
  const id = makeSafeId('cli');
  const payload = buildClientPayload(uid, input);
  try {
    await setDoc(doc(db, 'clients', id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...payload } as ClientRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clients/${id}`);
  }
}

export async function updateClient(clientId: string, uid: string, input: ClientInput): Promise<void> {
  const payload = buildClientPayload(uid, input);
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clients/${clientId}`);
  }
}

export async function deleteClient(clientId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clients', clientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clients/${clientId}`);
  }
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

  const hasTransfer = Boolean(draft.hasCourtTransfer && draft.originCourtCode.trim());
  const cleanOriginCourt = hasTransfer
    ? sanitizeString(draft.originCourtCode, SCHEMA_LIMITS.MAX_COURT_CODE)
    : '';
  const cleanOriginProcessNumber = hasTransfer
    ? sanitizeString(draft.originProcessNumber, SCHEMA_LIMITS.MAX_PROCESS_NUMBER)
    : '';
  const computedOriginUrl = hasTransfer
    ? draft.originProcessUrl.trim()
      ? sanitizeUrl(draft.originProcessUrl)
      : sanitizeUrl(generateProcessUrl(cleanOriginCourt, cleanOriginProcessNumber))
    : '';
  const cleanTransferReason = hasTransfer
    ? sanitizeString(draft.transferReason, SCHEMA_LIMITS.MAX_TRANSFER_REASON)
    : '';

  const batch = writeBatch(db);
  const caseRef = doc(db, 'cases', caseId);

  const phonePayload = sanitizeClientPhones(draft.clientPhones, draft.clientPhone);
  const cleanClientId = sanitizeString(draft.clientId || '', 128);
  const cleanClientCep = sanitizeCep(draft.clientCep || '');
  const cleanMaritalStatus = sanitizeMaritalStatus(draft.clientMaritalStatus || '');
  if (cleanClientCep && !isValidCep(cleanClientCep)) throw new Error('CEP inv?lido. Use 00000-000.');

  batch.set(caseRef, {
    ownerId: uid,
    ...(cleanClientId ? { clientId: cleanClientId } : {}),
    clientName: cleanName,
    clientCpf: sanitizeString(draft.clientCpf, 14),
    ...(cleanMaritalStatus ? { clientMaritalStatus: cleanMaritalStatus } : {}),
    ...(cleanClientCep ? { clientCep: cleanClientCep } : {}),
    clientAddress: sanitizeString(draft.clientAddress, SCHEMA_LIMITS.MAX_ADDRESS),
    clientPhone: phonePayload.clientPhone,
    clientPhones: phonePayload.clientPhones,
    causeType: draft.causeType,
    actionType: sanitizeString(draft.actionType || '', SCHEMA_LIMITS.MAX_ACTION_TYPE),
    processNumber: cleanProcessNumber,
    courtCode: cleanCourt,
    processUrl: computedUrl,
    originCourtCode: cleanOriginCourt,
    originProcessNumber: cleanOriginProcessNumber,
    originProcessUrl: computedOriginUrl,
    transferReason: cleanTransferReason,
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
    docChecklist: createDefaultChecklist(draft.causeType, draft.actionType),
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
  nextChecklist?: ClientDocChecklistItem[],
): Promise<void> {
  const cleanName = sanitizeString(draft.clientName, SCHEMA_LIMITS.MAX_CLIENT_NAME);
  const cleanProcessNumber = sanitizeString(draft.processNumber, SCHEMA_LIMITS.MAX_PROCESS_NUMBER);
  const cleanCourt = sanitizeString(draft.courtCode || 'TJSP', SCHEMA_LIMITS.MAX_COURT_CODE);
  const computedUrl = draft.processUrl.trim()
    ? sanitizeUrl(draft.processUrl)
    : sanitizeUrl(generateProcessUrl(cleanCourt, cleanProcessNumber));

  const hasTransfer = Boolean(draft.hasCourtTransfer && draft.originCourtCode.trim());
  const cleanOriginCourt = hasTransfer
    ? sanitizeString(draft.originCourtCode, SCHEMA_LIMITS.MAX_COURT_CODE)
    : '';
  const cleanOriginProcessNumber = hasTransfer
    ? sanitizeString(draft.originProcessNumber, SCHEMA_LIMITS.MAX_PROCESS_NUMBER)
    : '';
  const computedOriginUrl = hasTransfer
    ? draft.originProcessUrl.trim()
      ? sanitizeUrl(draft.originProcessUrl)
      : sanitizeUrl(generateProcessUrl(cleanOriginCourt, cleanOriginProcessNumber))
    : '';
  const cleanTransferReason = hasTransfer
    ? sanitizeString(draft.transferReason, SCHEMA_LIMITS.MAX_TRANSFER_REASON)
    : '';

  const batch = writeBatch(db);
  const caseRef = doc(db, 'cases', caseId);

  const phonePayload = sanitizeClientPhones(draft.clientPhones, draft.clientPhone);
  const cleanClientId = sanitizeString(draft.clientId || '', 128);
  const cleanClientCep = sanitizeCep(draft.clientCep || '');
  const cleanMaritalStatus = sanitizeMaritalStatus(draft.clientMaritalStatus || '');
  if (cleanClientCep && !isValidCep(cleanClientCep)) throw new Error('CEP inv?lido. Use 00000-000.');

  batch.update(caseRef, {
    ...(cleanClientId ? { clientId: cleanClientId } : {}),
    clientName: cleanName,
    clientCpf: sanitizeString(draft.clientCpf, 14),
    ...(cleanMaritalStatus ? { clientMaritalStatus: cleanMaritalStatus } : {}),
    ...(cleanClientCep ? { clientCep: cleanClientCep } : {}),
    clientAddress: sanitizeString(draft.clientAddress, SCHEMA_LIMITS.MAX_ADDRESS),
    clientPhone: phonePayload.clientPhone,
    clientPhones: phonePayload.clientPhones,
    causeType: draft.causeType,
    actionType: sanitizeString(draft.actionType || '', SCHEMA_LIMITS.MAX_ACTION_TYPE),
    processNumber: cleanProcessNumber,
    courtCode: cleanCourt,
    processUrl: computedUrl,
    originCourtCode: cleanOriginCourt,
    originProcessNumber: cleanOriginProcessNumber,
    originProcessUrl: computedOriginUrl,
    transferReason: cleanTransferReason,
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
    ...(nextChecklist ? { docChecklist: sanitizeChecklistItems(nextChecklist) } : {}),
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

export interface SaveReceiptPayload {
  payerName: string;
  payerDocument: string;
  payerAddress: string;
  paymentMethod: PaymentMethod | '';
  paidAt: string;
  receiptIssuedAt: string;
  receiptNotes: string;
}

export async function saveInstallmentReceipt(
  uid: string,
  installment: Installment,
  payload: SaveReceiptPayload,
): Promise<{
  receiptNumber: number;
  lastReceiptNumber: number;
  payerName: string;
  payerDocument: string;
  payerAddress: string;
  paymentMethod: PaymentMethod | '';
  paidAt: string;
  receiptIssuedAt: string;
  receiptNotes: string;
}> {
  const path = `installments/${installment.id}`;
  const cleanPayerName = sanitizeString(payload.payerName, SCHEMA_LIMITS.MAX_CLIENT_NAME);
  const rawDoc = (payload.payerDocument || '').trim().slice(0, SCHEMA_LIMITS.MAX_PAYER_DOCUMENT);
  const cleanPayerDocument = SCHEMA_LIMITS.PAYER_DOCUMENT_PATTERN.test(rawDoc) ? rawDoc : '';
  const cleanPayerAddress = sanitizeString(payload.payerAddress, SCHEMA_LIMITS.MAX_ADDRESS);
  const cleanPaymentMethod: PaymentMethod | '' = (PAYMENT_METHODS as readonly string[]).includes(
    payload.paymentMethod,
  )
    ? (payload.paymentMethod as PaymentMethod)
    : '';
  const today = getTodayIso();
  const cleanPaidAt = SCHEMA_LIMITS.DATE_PATTERN.test(payload.paidAt)
    ? payload.paidAt
    : SCHEMA_LIMITS.DATE_PATTERN.test(installment.paidAt)
      ? installment.paidAt
      : today;
  const cleanIssuedAt = SCHEMA_LIMITS.DATE_PATTERN.test(payload.receiptIssuedAt)
    ? payload.receiptIssuedAt
    : today;
  const cleanNotes = sanitizeString(payload.receiptNotes, SCHEMA_LIMITS.MAX_RECEIPT_NOTES);

  try {
    return await runTransaction(db, async (tx) => {
      const instRef = doc(db, 'installments', installment.id);
      const userRef = doc(db, 'users', uid);

      const instSnap = await tx.get(instRef);
      if (!instSnap.exists()) {
        throw new Error('Parcela não encontrada.');
      }
      const currentData = instSnap.data() as Omit<Installment, 'id'>;
      const existingNum =
        typeof currentData.receiptNumber === 'number' && currentData.receiptNumber > 0
          ? currentData.receiptNumber
          : 0;

      const userSnap = await tx.get(userRef);
      const currentCounter = userSnap.exists()
        ? Math.max(0, Math.round(Number(userSnap.data().lastReceiptNumber || 0)))
        : 0;

      let receiptNumber = existingNum;
      let nextCounter = currentCounter;

      if (receiptNumber <= 0) {
        receiptNumber = Math.min(SCHEMA_LIMITS.MAX_RECEIPT_NUMBER, currentCounter + 1);
        nextCounter = receiptNumber;

        if (userSnap.exists()) {
          tx.update(userRef, {
            lastReceiptNumber: nextCounter,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(userRef, {
            ownerId: uid,
            officeName: '',
            oabNumber: '',
            alertDaysAhead: 7,
            defaultCourt: 'TJSP',
            lastReceiptNumber: nextCounter,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(instRef, {
        paid: true,
        paidAt: cleanPaidAt,
        receiptNumber,
        paymentMethod: cleanPaymentMethod,
        payerName: cleanPayerName,
        payerDocument: cleanPayerDocument,
        payerAddress: cleanPayerAddress,
        receiptNotes: cleanNotes,
        receiptIssuedAt: cleanIssuedAt,
        updatedAt: serverTimestamp(),
      });

      return {
        receiptNumber,
        lastReceiptNumber: nextCounter,
        payerName: cleanPayerName,
        payerDocument: cleanPayerDocument,
        payerAddress: cleanPayerAddress,
        paymentMethod: cleanPaymentMethod,
        paidAt: cleanPaidAt,
        receiptIssuedAt: cleanIssuedAt,
        receiptNotes: cleanNotes,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function applyColleagueSplitToInstallments(
  targetInstallments: Installment[],
  colleague: Colleague,
  percentage: number,
): Promise<{ updatedCount: number; skippedOverLimitCount: number }> {
  const cleanPct = Math.max(0, Math.min(100, Number((Number(percentage) || 0).toFixed(2))));
  const batch = writeBatch(db);
  let updatedCount = 0;
  let skippedOverLimitCount = 0;

  for (const inst of targetInstallments) {
    const existingSplits = Array.isArray(inst.splits) ? inst.splits : [];
    const others = existingSplits.filter((s) => s.colleagueId !== colleague.id);
    const othersPct = others.reduce((sum, s) => sum + (s.percentage || 0), 0);

    if (cleanPct > 0 && othersPct + cleanPct > 100.001) {
      skippedOverLimitCount += 1;
      continue;
    }

    const nextSplitsRaw: InstallmentSplit[] =
      cleanPct > 0
        ? [
            ...others,
            {
              colleagueId: colleague.id,
              name: colleague.name,
              oabNumber: colleague.oabNumber || '',
              percentage: cleanPct,
            },
          ]
        : others;

    const splitPayload = sanitizeSplits(nextSplitsRaw.length > 0, nextSplitsRaw);
    batch.update(doc(db, 'installments', inst.id), {
      isSplit: splitPayload.isSplit,
      splits: splitPayload.splits,
      updatedAt: serverTimestamp(),
    });
    updatedCount += 1;
  }

  if (updatedCount > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'installments');
    }
  }
  return { updatedCount, skippedOverLimitCount };
}

export async function updateCaseNotesText(caseId: string, notes: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'cases', caseId), {
      notes: sanitizeString(notes, SCHEMA_LIMITS.MAX_NOTES),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cases/${caseId}`);
  }
}

export async function updateCaseDocChecklist(
  caseId: string,
  checklist: ClientDocChecklistItem[],
): Promise<ClientDocChecklistItem[]> {
  const clean = sanitizeChecklistItems(checklist);
  try {
    await updateDoc(doc(db, 'cases', caseId), {
      docChecklist: clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cases/${caseId}`);
  }
}

export async function updateCaseActionTypeAndChecklist(
  caseId: string,
  actionType: string,
  checklist: ClientDocChecklistItem[],
): Promise<{ actionType: string; docChecklist: ClientDocChecklistItem[] }> {
  const cleanAction = sanitizeString(actionType || '', SCHEMA_LIMITS.MAX_ACTION_TYPE);
  const cleanChecklist = sanitizeChecklistItems(checklist);
  try {
    await updateDoc(doc(db, 'cases', caseId), {
      actionType: cleanAction,
      docChecklist: cleanChecklist,
      updatedAt: serverTimestamp(),
    });
    return { actionType: cleanAction, docChecklist: cleanChecklist };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cases/${caseId}`);
  }
}

export async function updateCaseLinkedTemplates(
  caseId: string,
  templateIds: string[],
): Promise<string[]> {
  const clean = Array.from(
    new Set(
      templateIds
        .map((id) => (id || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 128))
        .filter((id) => id.length >= 1),
    ),
  ).slice(0, SCHEMA_LIMITS.MAX_LINKED_TEMPLATES);
  try {
    await updateDoc(doc(db, 'cases', caseId), {
      linkedTemplateIds: clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `cases/${caseId}`);
  }
}

export async function createCaseNote(
  uid: string,
  caseId: string,
  data: { entryDate: string; text: string },
): Promise<CaseNote> {
  const id = makeSafeId('note');
  const cleanDate = SCHEMA_LIMITS.DATE_PATTERN.test(data.entryDate) ? data.entryDate : getTodayIso();
  const cleanText = sanitizeString(data.text, SCHEMA_LIMITS.MAX_NOTES);
  try {
    await setDoc(doc(db, 'caseNotes', id), {
      ownerId: uid,
      caseId,
      entryDate: cleanDate,
      text: cleanText,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId: uid, caseId, entryDate: cleanDate, text: cleanText };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `caseNotes/${id}`);
  }
}

export async function updateCaseNote(
  noteId: string,
  data: { entryDate: string; text: string },
): Promise<void> {
  const cleanDate = SCHEMA_LIMITS.DATE_PATTERN.test(data.entryDate) ? data.entryDate : getTodayIso();
  try {
    await updateDoc(doc(db, 'caseNotes', noteId), {
      entryDate: cleanDate,
      text: sanitizeString(data.text, SCHEMA_LIMITS.MAX_NOTES),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `caseNotes/${noteId}`);
  }
}

export async function deleteCaseNote(noteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'caseNotes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `caseNotes/${noteId}`);
  }
}

export async function createCaseAudioMeta(
  uid: string,
  caseId: string,
  meta: {
    id?: string;
    title: string;
    recordedDate: string;
    durationSec: number;
    mimeType: string;
    sizeBytes: number;
    driveFileId?: string;
    driveWebViewLink?: string;
  },
): Promise<CaseAudio> {
  const id = meta.id && SCHEMA_LIMITS.ID_PATTERN.test(meta.id) ? meta.id : makeSafeId('aud');
  const cleanTitle = sanitizeString(meta.title || 'Gravação de áudio', SCHEMA_LIMITS.MAX_AUDIO_TITLE);
  const cleanDate = SCHEMA_LIMITS.DATE_PATTERN.test(meta.recordedDate)
    ? meta.recordedDate
    : getTodayIso();
  const durationSec = Math.max(0, Math.min(SCHEMA_LIMITS.MAX_AUDIO_DURATION_SEC, Math.round(meta.durationSec)));
  const mimeType = sanitizeString(meta.mimeType || 'audio/webm', 80);
  const sizeBytes = Math.max(0, Math.min(200000000, Math.round(meta.sizeBytes)));
  const driveFileId = sanitizeString(meta.driveFileId || '', 128);
  const driveWebViewLink = sanitizeUrl(meta.driveWebViewLink || '');

  try {
    await setDoc(doc(db, 'caseAudios', id), {
      ownerId: uid,
      caseId,
      title: cleanTitle,
      recordedDate: cleanDate,
      durationSec,
      mimeType,
      sizeBytes,
      driveFileId,
      driveWebViewLink,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      caseId,
      title: cleanTitle,
      recordedDate: cleanDate,
      durationSec,
      mimeType,
      sizeBytes,
      driveFileId,
      driveWebViewLink,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `caseAudios/${id}`);
  }
}

export async function updateCaseAudioTitle(audioId: string, title: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'caseAudios', audioId), {
      title: sanitizeString(title, SCHEMA_LIMITS.MAX_AUDIO_TITLE),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `caseAudios/${audioId}`);
  }
}

export async function updateCaseAudioDriveLink(
  audioId: string,
  driveFileId: string,
  driveWebViewLink: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'caseAudios', audioId), {
      driveFileId: sanitizeString(driveFileId, 128),
      driveWebViewLink: sanitizeUrl(driveWebViewLink),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `caseAudios/${audioId}`);
  }
}

export async function deleteCaseAudioMeta(audioId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'caseAudios', audioId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `caseAudios/${audioId}`);
  }
}

function sanitizeOptionalCpf(value: string): string {
  const trimmed = (value || '').trim().slice(0, 14);
  return SCHEMA_LIMITS.OPTIONAL_CPF_PATTERN.test(trimmed) ? trimmed : '';
}

export async function createCaseDocumentMeta(
  uid: string,
  meta: {
    id?: string;
    caseId?: string;
    clientName?: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    documentType?: string;
    detectedName?: string;
    detectedCpf?: string;
    summary?: string;
    confidence?: DocumentConfidence;
    matchStatus?: DocumentMatchStatus;
    matchMethod?: DocumentMatchMethod;
    driveFileId?: string;
    driveWebViewLink?: string;
    contentHash?: string;
    addedDate?: string;
  },
): Promise<CaseDocument> {
  const id = meta.id && SCHEMA_LIMITS.ID_PATTERN.test(meta.id) ? meta.id : makeSafeId('doc');
  const matchStatus: DocumentMatchStatus = meta.matchStatus === 'arquivado' && meta.caseId ? 'arquivado' : 'pendente';
  const caseId = matchStatus === 'arquivado' ? sanitizeString(meta.caseId || '', 128) : '';
  const clientName = matchStatus === 'arquivado' ? sanitizeString(meta.clientName || '', SCHEMA_LIMITS.MAX_CLIENT_NAME) : '';
  const fileName = sanitizeString(meta.fileName || 'Documento', SCHEMA_LIMITS.MAX_DOC_FILENAME) || 'Documento';
  const mimeType = sanitizeString(meta.mimeType || 'application/octet-stream', 80);
  const sizeBytes = Math.max(0, Math.min(200000000, Math.round(meta.sizeBytes || 0)));
  const documentType = sanitizeString(meta.documentType || 'Documento', SCHEMA_LIMITS.MAX_DOC_TYPE);
  const detectedName = sanitizeString(meta.detectedName || '', SCHEMA_LIMITS.MAX_CLIENT_NAME);
  const detectedCpf = sanitizeOptionalCpf(meta.detectedCpf || '');
  const summary = sanitizeString(meta.summary || '', SCHEMA_LIMITS.MAX_DOC_SUMMARY);
  const confidence: DocumentConfidence =
    meta.confidence === 'alta' || meta.confidence === 'media' || meta.confidence === 'baixa'
      ? meta.confidence
      : 'baixa';
  const matchMethod: DocumentMatchMethod =
    matchStatus === 'pendente'
      ? 'nenhum'
      : meta.matchMethod === 'cpf' || meta.matchMethod === 'nome' || meta.matchMethod === 'manual'
        ? meta.matchMethod
        : 'nenhum';
  const driveFileId = sanitizeString(meta.driveFileId || '', 128);
  const driveWebViewLink = sanitizeUrl(meta.driveWebViewLink || '');
  const contentHash =
    typeof meta.contentHash === 'string' && /^[a-f0-9]{64}$/i.test(meta.contentHash.trim())
      ? meta.contentHash.trim().toLowerCase()
      : '';
  const addedDate = meta.addedDate && SCHEMA_LIMITS.DATE_PATTERN.test(meta.addedDate)
    ? meta.addedDate
    : getTodayIso();

  try {
    const docPayload: Record<string, unknown> = {
      ownerId: uid,
      caseId,
      clientName,
      fileName,
      mimeType,
      sizeBytes,
      documentType,
      detectedName,
      detectedCpf,
      summary,
      confidence,
      matchStatus,
      matchMethod,
      driveFileId,
      driveWebViewLink,
      addedDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (contentHash) {
      docPayload.contentHash = contentHash;
    }
    await setDoc(doc(db, 'caseDocuments', id), docPayload);
    return {
      id,
      ownerId: uid,
      caseId,
      clientName,
      fileName,
      mimeType,
      sizeBytes,
      documentType,
      detectedName,
      detectedCpf,
      summary,
      confidence,
      matchStatus,
      matchMethod,
      ...(contentHash ? { contentHash } : {}),
      driveFileId,
      driveWebViewLink,
      addedDate,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `caseDocuments/${id}`);
  }
}

export async function updateCaseDocumentAnalysis(
  docId: string,
  analysis: {
    documentType: string;
    detectedName: string;
    detectedCpf: string;
    summary: string;
    confidence: DocumentConfidence;
  },
): Promise<{
  documentType: string;
  detectedName: string;
  detectedCpf: string;
  summary: string;
  confidence: DocumentConfidence;
}> {
  const payload = {
    documentType: sanitizeString(analysis.documentType || 'Documento', SCHEMA_LIMITS.MAX_DOC_TYPE),
    detectedName: sanitizeString(analysis.detectedName || '', SCHEMA_LIMITS.MAX_CLIENT_NAME),
    detectedCpf: sanitizeOptionalCpf(analysis.detectedCpf || ''),
    summary: sanitizeString(analysis.summary || '', SCHEMA_LIMITS.MAX_DOC_SUMMARY),
    confidence: (analysis.confidence === 'alta' || analysis.confidence === 'media' || analysis.confidence === 'baixa'
      ? analysis.confidence
      : 'baixa') as DocumentConfidence,
  };
  try {
    await updateDoc(doc(db, 'caseDocuments', docId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `caseDocuments/${docId}`);
  }
}

export async function assignCaseDocument(
  docId: string,
  payload: {
    caseId: string;
    clientName: string;
    matchStatus: DocumentMatchStatus;
    matchMethod: DocumentMatchMethod;
    driveFileId?: string;
    driveWebViewLink?: string;
  },
): Promise<void> {
  const matchStatus: DocumentMatchStatus = payload.matchStatus === 'arquivado' && payload.caseId ? 'arquivado' : 'pendente';
  const updateBody: Record<string, unknown> = {
    caseId: matchStatus === 'arquivado' ? sanitizeString(payload.caseId, 128) : '',
    clientName: matchStatus === 'arquivado' ? sanitizeString(payload.clientName, SCHEMA_LIMITS.MAX_CLIENT_NAME) : '',
    matchStatus,
    matchMethod: matchStatus === 'pendente' ? 'nenhum' : payload.matchMethod,
    updatedAt: serverTimestamp(),
  };
  if (typeof payload.driveFileId === 'string') {
    updateBody.driveFileId = sanitizeString(payload.driveFileId, 128);
  }
  if (typeof payload.driveWebViewLink === 'string') {
    updateBody.driveWebViewLink = sanitizeUrl(payload.driveWebViewLink);
  }
  try {
    await updateDoc(doc(db, 'caseDocuments', docId), updateBody);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `caseDocuments/${docId}`);
  }
}

export async function updateCaseDocumentDriveLink(
  docId: string,
  driveFileId: string,
  driveWebViewLink: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'caseDocuments', docId), {
      driveFileId: sanitizeString(driveFileId, 128),
      driveWebViewLink: sanitizeUrl(driveWebViewLink),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `caseDocuments/${docId}`);
  }
}

export async function updateCaseDocumentInfo(
  docId: string,
  data: { fileName: string; documentType: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'caseDocuments', docId), {
      fileName: sanitizeString(data.fileName || 'Documento', SCHEMA_LIMITS.MAX_DOC_FILENAME) || 'Documento',
      documentType: sanitizeString(data.documentType || 'Documento', SCHEMA_LIMITS.MAX_DOC_TYPE),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `caseDocuments/${docId}`);
  }
}

export async function deleteCaseDocumentMeta(docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'caseDocuments', docId));
    await deleteDocumentBlob(docId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `caseDocuments/${docId}`);
  }
}

export async function deleteCaseWithInstallments(
  caseId: string,
  installments: Installment[],
  notes: CaseNote[] = [],
  audios: CaseAudio[] = [],
  documents: CaseDocument[] = [],
): Promise<void> {
  const batch = writeBatch(db);
  for (const inst of installments) {
    batch.delete(doc(db, 'installments', inst.id));
  }
  for (const note of notes) {
    batch.delete(doc(db, 'caseNotes', note.id));
  }
  for (const audio of audios) {
    batch.delete(doc(db, 'caseAudios', audio.id));
  }
  for (const d of documents) {
    batch.delete(doc(db, 'caseDocuments', d.id));
  }
  batch.delete(doc(db, 'cases', caseId));
  try {
    await batch.commit();
    await Promise.all([
      deleteAudioBlobs(audios.map((a) => a.id)),
      deleteDocumentBlobs(documents.map((d) => d.id)),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `cases/${caseId}`);
  }
}

export async function saveUserPreferences(
  uid: string,
  prefs: {
    officeName: string;
    oabNumber: string;
    alertDaysAhead: number;
    defaultCourt: string;
    printSettings?: PrintSettings;
  },
  exists: boolean,
): Promise<void> {
  const ref = doc(db, 'users', uid);
  const clampedDays = Math.max(
    SCHEMA_LIMITS.MIN_ALERT_DAYS,
    Math.min(SCHEMA_LIMITS.MAX_ALERT_DAYS, Math.round(prefs.alertDaysAhead)),
  );
  const cleanPrintSettings = prefs.printSettings
    ? sanitizePrintSettings(prefs.printSettings)
    : undefined;
  try {
    if (exists) {
      await updateDoc(ref, {
        officeName: sanitizeString(prefs.officeName, SCHEMA_LIMITS.MAX_OFFICE_NAME),
        oabNumber: sanitizeString(prefs.oabNumber, SCHEMA_LIMITS.MAX_OAB),
        alertDaysAhead: clampedDays,
        defaultCourt: sanitizeString(prefs.defaultCourt, SCHEMA_LIMITS.MAX_COURT_CODE),
        ...(cleanPrintSettings ? { printSettings: cleanPrintSettings } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        officeName: sanitizeString(prefs.officeName, SCHEMA_LIMITS.MAX_OFFICE_NAME),
        oabNumber: sanitizeString(prefs.oabNumber, SCHEMA_LIMITS.MAX_OAB),
        alertDaysAhead: clampedDays,
        defaultCourt: sanitizeString(prefs.defaultCourt, SCHEMA_LIMITS.MAX_COURT_CODE),
        ...(cleanPrintSettings ? { printSettings: cleanPrintSettings } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}`);
  }
}

export async function deleteAllLegalData(
  cases: LegalCase[],
  installments: Installment[],
  notes: CaseNote[] = [],
  audios: CaseAudio[] = [],
  documents: CaseDocument[] = [],
): Promise<void> {
  const refs = [
    ...installments.map((inst) => doc(db, 'installments', inst.id)),
    ...notes.map((n) => doc(db, 'caseNotes', n.id)),
    ...audios.map((a) => doc(db, 'caseAudios', a.id)),
    ...documents.map((d) => doc(db, 'caseDocuments', d.id)),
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
    await Promise.all([
      deleteAudioBlobs(audios.map((a) => a.id)),
      deleteDocumentBlobs(documents.map((d) => d.id)),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'cases');
  }
}

export interface LegalTextInput {
  id?: string;
  title: string;
  area: CauseType;
  category: LegalTextCategory;
  content: string;
  reference: string;
  tags: string[];
  externalUrl: string;
  favorite: boolean;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  summary?: string;
  driveFileId?: string;
  driveWebViewLink?: string;
  contentHash?: string;
}

function sanitizeLegalTextTags(rawTags: string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const tag of rawTags) {
    const trimmed = tag.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAG_LENGTH);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(trimmed);
    if (clean.length >= SCHEMA_LIMITS.MAX_LEGAL_TEXT_TAGS) break;
  }
  return clean;
}

function sanitizeLegalTextInput(input: LegalTextInput) {
  const area: CauseType = (CAUSE_TYPES as readonly string[]).includes(input.area)
    ? input.area
    : 'Outro';
  const category: LegalTextCategory = (LEGAL_TEXT_CATEGORIES as readonly string[]).includes(
    input.category,
  )
    ? input.category
    : 'Outro';
  const rawTitle = sanitizeString(input.title, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE);
  const title = rawTitle.length >= SCHEMA_LIMITS.MIN_LEGAL_TEXT_TITLE ? rawTitle : 'Texto jurídico';
  const rawContent = input.content.trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT);
  const content = rawContent || title;
  const reference = sanitizeString(input.reference || '', SCHEMA_LIMITS.MAX_LEGAL_TEXT_REFERENCE);
  const tags = sanitizeLegalTextTags(Array.isArray(input.tags) ? input.tags : []);
  const externalUrl = sanitizeUrl(input.externalUrl || '');
  const favorite = Boolean(input.favorite);
  const summary = sanitizeString(input.summary || '', SCHEMA_LIMITS.MAX_LEGAL_TEXT_SUMMARY);
  return { title, area, category, content, reference, tags, summary, externalUrl, favorite };
}

export async function createLegalText(uid: string, input: LegalTextInput): Promise<LegalText> {
  const id = input.id && SCHEMA_LIMITS.ID_PATTERN.test(input.id) ? input.id : makeSafeId('txt');
  const clean = sanitizeLegalTextInput(input);
  const addedDate = getTodayIso();

  const payload: Record<string, unknown> = {
    ownerId: uid,
    ...clean,
    addedDate,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const result: LegalText = {
    id,
    ownerId: uid,
    ...clean,
    addedDate,
  };

  if (typeof input.fileName === 'string' && input.fileName.trim()) {
    const fileName = sanitizeString(input.fileName, SCHEMA_LIMITS.MAX_DOC_FILENAME);
    const mimeType = sanitizeString(input.mimeType || 'application/pdf', 80);
    const sizeBytes = Math.max(0, Math.min(200000000, Math.round(input.sizeBytes || 0)));
    const driveFileId = sanitizeString(input.driveFileId || '', 128);
    const driveWebViewLink = sanitizeUrl(input.driveWebViewLink || '');
    const contentHash =
      typeof input.contentHash === 'string' && /^[a-f0-9]{64}$/i.test(input.contentHash.trim())
        ? input.contentHash.trim().toLowerCase()
        : '';
    payload.fileName = fileName;
    payload.mimeType = mimeType;
    payload.sizeBytes = sizeBytes;
    payload.driveFileId = driveFileId;
    payload.driveWebViewLink = driveWebViewLink;
    if (contentHash) payload.contentHash = contentHash;
    result.fileName = fileName;
    result.mimeType = mimeType;
    result.sizeBytes = sizeBytes;
    result.driveFileId = driveFileId;
    result.driveWebViewLink = driveWebViewLink;
    if (contentHash) result.contentHash = contentHash;
  }

  try {
    await setDoc(doc(db, 'legalTexts', id), payload);
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `legalTexts/${id}`);
  }
}

export async function updateLegalText(
  textId: string,
  input: LegalTextInput,
): Promise<Omit<LegalText, 'id' | 'ownerId' | 'addedDate'>> {
  const clean = sanitizeLegalTextInput(input);
  try {
    await updateDoc(doc(db, 'legalTexts', textId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `legalTexts/${textId}`);
  }
}

export async function updateLegalTextAnalysis(
  textId: string,
  analysis: {
    title: string;
    area: CauseType;
    category: LegalTextCategory;
    reference: string;
    tags: string[];
    summary: string;
    content: string;
  },
): Promise<{
  title: string;
  area: CauseType;
  category: LegalTextCategory;
  reference: string;
  tags: string[];
  summary: string;
  content: string;
}> {
  const area: CauseType = (CAUSE_TYPES as readonly string[]).includes(analysis.area)
    ? analysis.area
    : 'Outro';
  const category: LegalTextCategory = (LEGAL_TEXT_CATEGORIES as readonly string[]).includes(
    analysis.category,
  )
    ? analysis.category
    : 'Outro';
  const rawTitle = sanitizeString(analysis.title, SCHEMA_LIMITS.MAX_LEGAL_TEXT_TITLE);
  const title = rawTitle.length >= SCHEMA_LIMITS.MIN_LEGAL_TEXT_TITLE ? rawTitle : 'Texto jurídico em PDF';
  const summary = sanitizeString(analysis.summary || '', SCHEMA_LIMITS.MAX_LEGAL_TEXT_SUMMARY);
  const rawContent = (analysis.content || '').trim().slice(0, SCHEMA_LIMITS.MAX_LEGAL_TEXT_CONTENT);
  const content = rawContent || summary || title;
  const payload = {
    title,
    area,
    category,
    reference: sanitizeString(analysis.reference || '', SCHEMA_LIMITS.MAX_LEGAL_TEXT_REFERENCE),
    tags: sanitizeLegalTextTags(Array.isArray(analysis.tags) ? analysis.tags : []),
    summary,
    content,
  };
  try {
    await updateDoc(doc(db, 'legalTexts', textId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `legalTexts/${textId}`);
  }
}

export async function updateLegalTextDriveLink(
  textId: string,
  driveFileId: string,
  driveWebViewLink: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'legalTexts', textId), {
      driveFileId: sanitizeString(driveFileId, 128),
      driveWebViewLink: sanitizeUrl(driveWebViewLink),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `legalTexts/${textId}`);
  }
}

export async function toggleLegalTextFavorite(textId: string, favorite: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'legalTexts', textId), {
      favorite: Boolean(favorite),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `legalTexts/${textId}`);
  }
}

export async function deleteLegalText(textId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'legalTexts', textId));
    await deleteDocumentBlob(textId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `legalTexts/${textId}`);
  }
}

