import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
  FolderOpen,
  Library,
  LogOut,
  Scale,
  Settings,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { CaseDetailModal } from './components/CaseDetailModal';
import { CaseFormView } from './components/CaseFormView';
import { CasesView } from './components/CasesView';
import { ClientsView } from './components/ClientsView';
import { ClientRegisterView } from './components/ClientRegisterView';
import { ColleaguesModal } from './components/ColleaguesManager';
import { DocumentScannerModal } from './components/DocumentScannerModal';
import { DueDateAlertModal } from './components/DueDateAlertModal';
import { FinanceView } from './components/FinanceView';
import { LegalTextsView } from './components/LegalTextsView';
import { LibraryView } from './components/LibraryView';
import { LoginView } from './components/LoginView';
import { PrintChrome } from './components/PrintChrome';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptModal } from './components/ReceiptModal';
import { SettingsView } from './components/SettingsView';
import {
  auth,
  AUTHORIZED_EMAIL,
  authorizeGoogleDrive,
  clearDriveAccessToken,
  clearInitialAuthError,
  formatAuthErrorMessage,
  getAuthErrorCode,
  getDriveAccessToken,
  getInitialAuthError,
  isAuthorizedEmail,
  redirectAuthReadyPromise,
} from './lib/firebase';
import {
  getCanonicalMimeType,
  getFileFormatLabel,
  isAcervoSupportedFile,
} from './lib/fileFormats';
import { computeFileSha256, findDuplicateMatch } from './lib/fileHash';
import { matchDocumentToCases } from './lib/documentMatcher';
import { classifyAlert, getTodayIso } from './lib/legalUtils';
import { formatReceiptNumber } from './lib/receiptGenerator';
import { getDocumentBlob, saveDocumentBlob } from './services/docStore';
import { identifyDocumentBlob } from './services/documentService';
import { downloadDriveFileBlob, uploadFileToDrive } from './services/driveService';
import { analyzeLegalTextPdf } from './services/legalTextService';
import {
  applyColleagueSplitToInstallments,
  assignCaseDocument,
  createCaseAudioMeta,
  createCaseDocumentMeta,
  createCaseNote,
  createCaseWithInstallments,
  createColleague,
  createLegalText,
  deleteAllLegalData,
  deleteCaseAudioMeta,
  deleteCaseDocumentMeta,
  deleteCaseNote,
  deleteCaseWithInstallments,
  createClient,
  updateClient,
  deleteClient,
  deleteColleague,
  deleteLegalText,
  fetchAllLegalData,
  saveInstallmentReceipt,
  saveUserPreferences,
  toggleInstallmentPaid,
  toggleLegalTextFavorite,
  updateCaseActionTypeAndChecklist,
  updateCaseAudioDriveLink,
  updateCaseAudioTitle,
  updateCaseDetails,
  updateCaseDocChecklist,
  updateCaseLinkedTemplates,
  updateCaseDocumentAnalysis,
  updateCaseDocumentDriveLink,
  updateCaseNote,
  updateCaseNotesText,
  updateColleague,
  updateInstallmentFields,
  updateLegalText,
  updateLegalTextAnalysis,
  updateLegalTextDriveLink,
  type LegalTextInput,
} from './services/legalStore';
import type {
  AppView,
  CaseAudio,
  CaseDetailMode,
  CaseDocument,
  CaseFormDraft,
  CaseNote,
  ClientDocChecklistItem,
  ClientRecord,
  Colleague,
  CustomInstallmentDraft,
  DocumentMatchMethod,
  Installment,
  InstallmentSplit,
  LegalCase,
  LegalText,
  PaymentMethod,
  PrintSettings,
  UserPreference,
} from './types/legal';

const VIEW_TITLES: Record<AppView, string> = {
  processos: 'Processos',
  clientes: 'Clientes Cadastrados',
  cadastrar_cliente: 'Cadastrar Cliente',
  biblioteca: 'Biblioteca Dados Clientes',
  acervo: 'Acervo Jurídico',
  financeiro: 'Financeiro',
  novo: 'Cadastrar Processo',
  config: 'Configurações',
};

const ALERT_LAST_AUTO_KEY = 'juriscontrole_due_alert_last_shown_ms';
const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [initialAuthError, setInitialAuthError] = useState<string | null>(null);

  const [view, setView] = useState<AppView>('processos');
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [prefillClient, setPrefillClient] = useState<ClientRecord | null>(null);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [colleagues, setColleagues] = useState<Colleague[]>([]);
  const [caseNotes, setCaseNotes] = useState<CaseNote[]>([]);
  const [caseAudios, setCaseAudios] = useState<CaseAudio[]>([]);
  const [caseDocuments, setCaseDocuments] = useState<CaseDocument[]>([]);
  const [legalTexts, setLegalTexts] = useState<LegalText[]>([]);
  const [analyzingDocIds, setAnalyzingDocIds] = useState<string[]>([]);
  const [uploadingDriveDocIds, setUploadingDriveDocIds] = useState<string[]>([]);
  const [analyzingTextIds, setAnalyzingTextIds] = useState<string[]>([]);
  const [uploadingDriveTextIds, setUploadingDriveTextIds] = useState<string[]>([]);
  const [preferences, setPreferences] = useState<UserPreference | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastAction, setToastAction] = useState<{ label: string; onClick: () => void } | null>(null);
  const [receiptInstId, setReceiptInstId] = useState<string | null>(null);

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [selectedCaseMode, setSelectedCaseMode] = useState<CaseDetailMode>('processo');
  const [editingCase, setEditingCase] = useState<LegalCase | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerCaseId, setScannerCaseId] = useState<string | null>(null);
  const [colleaguesModalOpen, setColleaguesModalOpen] = useState(false);
  const [alertPopupMode, setAlertPopupMode] = useState<'closed' | 'auto' | 'manual'>('closed');
  const [dataLoadedOnce, setDataLoadedOnce] = useState(false);
  const [audioActive, setAudioActive] = useState(false);
  const [focusSectionOnOpen, setFocusSectionOnOpen] = useState<'audios' | 'docs' | null>(null);

  const alertDaysAhead = preferences?.alertDaysAhead ?? 7;
  const defaultCourt = preferences?.defaultCourt ?? 'TJSP';

  const showToast = useCallback(
    (msg: string, action?: { label: string; onClick: () => void }) => {
      setToast(msg);
      setToastAction(action ?? null);
      window.setTimeout(
        () => {
          setToast((curr) => {
            if (curr === msg) {
              setToastAction(null);
              return null;
            }
            return curr;
          });
        },
        action ? 6000 : 2800,
      );
    },
    [],
  );

  useEffect(() => {
    let active = true;
    let firstAuthEvent = false;
    let redirectDone = false;

    const markReadyIfDone = () => {
      if (!active || !firstAuthEvent || !redirectDone) return;
      const err = getInitialAuthError();
      if (err) {
        setInitialAuthError(err);
      }
      setAuthReady(true);
    };

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (!active) return;
      if (currentUser && !isAuthorizedEmail(currentUser.email)) {
        clearDriveAccessToken();
        setUser(null);
        setInitialAuthError(
          `Acesso restrito exclusivamente à conta ${AUTHORIZED_EMAIL}. A conta selecionada (${currentUser.email || 'desconhecida'}) não tem permissão.`,
        );
        void signOut(auth).catch(() => {});
        firstAuthEvent = true;
        markReadyIfDone();
        return;
      }
      setUser(currentUser);
      if (currentUser) {
        setInitialAuthError(null);
      }
      firstAuthEvent = true;
      markReadyIfDone();
    });

    const safetyTimer = window.setTimeout(() => {
      redirectDone = true;
      markReadyIfDone();
    }, 4500);

    void redirectAuthReadyPromise.finally(() => {
      window.clearTimeout(safetyTimer);
      redirectDone = true;
      markReadyIfDone();
    });

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  const loadData = useCallback(async (uid: string) => {
    setLoadingData(true);
    setDataError(null);
    try {
      const result = await fetchAllLegalData(uid);
      setCases(result.cases);
      setInstallments(result.installments);
      setColleagues(result.colleagues);
      setCaseNotes(result.caseNotes);
      setCaseAudios(result.caseAudios);
      setCaseDocuments(result.caseDocuments);
      setLegalTexts(result.legalTexts);
      setClients(result.clients || []);
      setPreferences(result.preferences);
      setDataLoadedOnce(true);
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível carregar os dados do escritório. Tente atualizar a página.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setCases([]);
      setClients([]);
      setPrefillClient(null);
      setInstallments([]);
      setColleagues([]);
      setCaseNotes([]);
      setCaseAudios([]);
      setCaseDocuments([]);
      setLegalTexts([]);
      setAnalyzingDocIds([]);
      setUploadingDriveDocIds([]);
      setAnalyzingTextIds([]);
      setUploadingDriveTextIds([]);
      setPreferences(null);
      setSelectedCaseId(null);
      setSelectedCaseMode('processo');
      setEditingCase(null);
      setAlertPopupMode('closed');
      setDataLoadedOnce(false);
      setAudioActive(false);
      setFocusSectionOnOpen(null);
      setReceiptInstId(null);
      setToastAction(null);
      return;
    }
    void loadData(user.uid);
  }, [authReady, user, loadData]);

  const urgentInstallments = useMemo(
    () =>
      installments
        .filter((i) => {
          const level = classifyAlert(i, alertDaysAhead);
          return level === 'vencida' || level === 'hoje' || level === 'proxima';
        })
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [installments, alertDaysAhead],
  );

  // Pop-up automático exibe APENAS vencimentos do próprio dia (atrasados vão ao Alerta Financeiro no dia seguinte)
  const todayDueInstallments = useMemo(() => {
    const todayIso = getTodayIso();
    return installments
      .filter((i) => !i.paid && i.dueDate === todayIso)
      .sort((a, b) => a.amount - b.amount);
  }, [installments]);

  const urgentCount = urgentInstallments.length;

  // Dispara aviso discreto a cada 4 horas (por 15s), somente se não estiver ouvindo/gravando áudio nem digitalizando
  useEffect(() => {
    if (!user || !dataLoadedOnce || todayDueInstallments.length === 0) return;
    if (audioActive || scannerOpen || view === 'novo') return;

    const storageKey = `${ALERT_LAST_AUTO_KEY}_${user.uid}`;

    const tryShowAutoBanner = () => {
      try {
        const last = Number(window.localStorage.getItem(storageKey) || '0');
        if (last > 0 && Date.now() - last < FOUR_HOURS_MS) return;
        window.localStorage.setItem(storageKey, String(Date.now()));
      } catch {
        // Sem localStorage: mostra apenas 1 vez neste ciclo
      }
      setAlertPopupMode((prev) => (prev === 'manual' ? prev : 'auto'));
    };

    tryShowAutoBanner();
    const intervalId = window.setInterval(tryShowAutoBanner, 15 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [user, dataLoadedOnce, todayDueInstallments.length, audioActive, scannerOpen, view]);

  const selectedCase = useMemo(
    () => (selectedCaseId ? cases.find((c) => c.id === selectedCaseId) ?? null : null),
    [cases, selectedCaseId],
  );

  const selectedInstallments = useMemo(
    () => (selectedCase ? installments.filter((i) => i.caseId === selectedCase.id) : []),
    [installments, selectedCase],
  );

  const receiptInstallment = useMemo(
    () => (receiptInstId ? installments.find((i) => i.id === receiptInstId) ?? null : null),
    [installments, receiptInstId],
  );

  const receiptCase = useMemo(
    () =>
      receiptInstallment
        ? cases.find((c) => c.id === receiptInstallment.caseId) ?? null
        : null,
    [cases, receiptInstallment],
  );

  const selectedNotes = useMemo(
    () => (selectedCase ? caseNotes.filter((n) => n.caseId === selectedCase.id) : []),
    [caseNotes, selectedCase],
  );

  const pendingDocsCount = useMemo(
    () => caseDocuments.filter((d) => d.matchStatus === 'pendente').length,
    [caseDocuments],
  );

  const selectedAudios = useMemo(
    () => (selectedCase ? caseAudios.filter((a) => a.caseId === selectedCase.id) : []),
    [caseAudios, selectedCase],
  );

  const selectedDocuments = useMemo(
    () => (selectedCase ? caseDocuments.filter((d) => d.caseId === selectedCase.id) : []),
    [caseDocuments, selectedCase],
  );

  const editingInstallments = useMemo(
    () => (editingCase ? installments.filter((i) => i.caseId === editingCase.id) : []),
    [installments, editingCase],
  );

  async function handleSaveCase(
    draft: CaseFormDraft,
    regenerateSchedule: boolean,
    customSchedule: CustomInstallmentDraft[],
    nextChecklist?: ClientDocChecklistItem[],
  ) {
    if (!user) return;
    setSaving(true);
    setDataError(null);
    try {
      if (editingCase) {
        await updateCaseDetails(
          user.uid,
          editingCase.id,
          draft,
          editingInstallments,
          regenerateSchedule,
          customSchedule,
          nextChecklist,
        );
        showToast(
          nextChecklist
            ? 'Processo e checklist da inicial atualizados.'
            : 'Processo atualizado com sucesso.',
        );
      } else {
        await createCaseWithInstallments(user.uid, draft, customSchedule);
        showToast('Processo e parcelas cadastrados.');
      }
      setEditingCase(null);
      await loadData(user.uid);
      setView('processos');
    } catch (err) {
      console.error(err);
      setDataError('Erro ao salvar processo. Verifique os campos e tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateInstallment(
    installmentId: string,
    updates: {
      dueDate: string;
      amount: number;
      label: string;
      isSplit: boolean;
      splits: InstallmentSplit[];
    },
  ) {
    if (!user) return;
    try {
      await updateInstallmentFields(installmentId, updates);
      await loadData(user.uid);
      showToast('Parcela atualizada.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar a parcela.');
      throw err;
    }
  }

  async function handleCreateColleague(data: { name: string; oabNumber: string }): Promise<Colleague> {
    if (!user) throw new Error('Sessão expirada');
    const created = await createColleague(user.uid, data);
    await loadData(user.uid);
    showToast('Colega cadastrado.');
    return created;
  }

  async function handleUpdateColleague(id: string, data: { name: string; oabNumber: string }) {
    if (!user) return;
    await updateColleague(id, data);
    await loadData(user.uid);
    showToast('Dados do colega atualizados.');
  }

  async function handleDeleteColleague(id: string) {
    if (!user) return;
    await deleteColleague(id);
    await loadData(user.uid);
    showToast('Colega removido.');
  }

  async function handleApplyColleagueSplit(params: {
    colleague: Colleague;
    targetInstallments: Installment[];
    percentage: number;
    clientName: string;
  }) {
    if (!user) throw new Error('Sessão expirada');
    const result = await applyColleagueSplitToInstallments(
      params.targetInstallments,
      params.colleague,
      params.percentage,
    );
    if (result.updatedCount > 0) {
      await loadData(user.uid);
      showToast(`Rateio salvo no Financeiro (${params.clientName}).`);
    }
    return result;
  }

  async function handleTogglePaid(inst: Installment, nextPaid: boolean) {
    if (!user) return;
    const parent = cases.find((c) => c.id === inst.caseId);
    try {
      await toggleInstallmentPaid(inst, nextPaid, parent);
      await loadData(user.uid);
      if (nextPaid) {
        showToast('Pagamento registrado.', {
          label: 'Emitir recibo',
          onClick: () => setReceiptInstId(inst.id),
        });
      } else {
        showToast('Parcela reaberta.');
      }
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar o status da parcela.');
    }
  }

  async function handleSaveReceipt(
    inst: Installment,
    payload: {
      payerName: string;
      payerDocument: string;
      payerAddress: string;
      paymentMethod: PaymentMethod | '';
      paidAt: string;
      receiptIssuedAt: string;
      receiptNotes: string;
    },
  ): Promise<Installment> {
    if (!user) throw new Error('Sessão expirada');
    const saved = await saveInstallmentReceipt(user.uid, inst, payload);
    const updatedInst: Installment = {
      ...inst,
      paid: true,
      paidAt: saved.paidAt,
      receiptNumber: saved.receiptNumber,
      paymentMethod: saved.paymentMethod,
      payerName: saved.payerName,
      payerDocument: saved.payerDocument,
      payerAddress: saved.payerAddress,
      receiptNotes: saved.receiptNotes,
      receiptIssuedAt: saved.receiptIssuedAt,
    };
    setInstallments((prev) => prev.map((item) => (item.id === inst.id ? updatedInst : item)));
    setPreferences((prev) =>
      prev
        ? { ...prev, lastReceiptNumber: saved.lastReceiptNumber }
        : {
            ownerId: user.uid,
            officeName: '',
            oabNumber: '',
            alertDaysAhead: 7,
            defaultCourt: 'TJSP',
            lastReceiptNumber: saved.lastReceiptNumber,
          },
    );
    return updatedInst;
  }

  async function handleSaveGeneralNotes(caseId: string, notes: string) {
    if (!user) return;
    try {
      await updateCaseNotesText(caseId, notes);
      setCases((prev) => prev.map((c) => (c.id === caseId ? { ...c, notes } : c)));
      showToast('Anotações gerais salvas.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível salvar as anotações gerais.');
      throw err;
    }
  }

  async function handleSaveDocChecklist(caseId: string, checklist: ClientDocChecklistItem[]) {
    if (!user) return;
    try {
      const saved = await updateCaseDocChecklist(caseId, checklist);
      setCases((prev) =>
        prev.map((c) => (c.id === caseId ? { ...c, docChecklist: saved } : c)),
      );
      showToast('Checklist de documentos atualizado.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível salvar o checklist de documentos.');
      throw err;
    }
  }

  async function handleApplyActionToCase(
    caseId: string,
    actionType: string,
    checklist: ClientDocChecklistItem[],
  ) {
    if (!user) return;
    try {
      const saved = await updateCaseActionTypeAndChecklist(caseId, actionType, checklist);
      setCases((prev) =>
        prev.map((c) =>
          c.id === caseId
            ? { ...c, actionType: saved.actionType, docChecklist: saved.docChecklist }
            : c,
        ),
      );
      showToast('Ação específica e checklist da inicial atualizados.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar a ação específica deste processo.');
      throw err;
    }
  }

  async function handleCreateClient(input: any) {
    if (!user) return;
    const created = await createClient(user.uid, input);
    setClients((prev) =>
      [...prev, created].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR')),
    );
    showToast('Cliente cadastrado com sucesso.');
  }

  async function handleUpdateClient(clientId: string, input: any) {
    if (!user) return;
    await updateClient(clientId, user.uid, input);
    setClients((prev) =>
      prev
        .map((c) => (c.id === clientId ? { ...c, ...input } : c))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR')),
    );
    showToast('Cliente atualizado com sucesso.');
  }

  async function handleDeleteClient(clientId: string) {
    await deleteClient(clientId);
    setClients((prev) => prev.filter((c) => c.id !== clientId));
    showToast('Cliente removido.');
  }

  async function handleSaveLinkedTemplates(caseId: string, templateIds: string[]) {
    if (!user) return;
    try {
      const saved = await updateCaseLinkedTemplates(caseId, templateIds);
      setCases((prev) =>
        prev.map((c) => (c.id === caseId ? { ...c, linkedTemplateIds: saved } : c)),
      );
      showToast('Modelos do Acervo atualizados neste processo.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar os modelos vinculados.');
      throw err;
    }
  }

  async function handleAddNote(caseId: string, data: { entryDate: string; text: string }) {
    if (!user) return;
    try {
      const created = await createCaseNote(user.uid, caseId, data);
      setCaseNotes((prev) =>
        [created, ...prev].sort((a, b) => b.entryDate.localeCompare(a.entryDate)),
      );
      showToast('Acompanhamento registrado.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível registrar o acompanhamento.');
      throw err;
    }
  }

  async function handleUpdateNote(noteId: string, data: { entryDate: string; text: string }) {
    if (!user) return;
    try {
      await updateCaseNote(noteId, data);
      setCaseNotes((prev) =>
        prev
          .map((n) => (n.id === noteId ? { ...n, entryDate: data.entryDate, text: data.text } : n))
          .sort((a, b) => b.entryDate.localeCompare(a.entryDate)),
      );
      showToast('Anotação atualizada.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar a anotação.');
      throw err;
    }
  }

  async function handleDeleteNote(noteId: string) {
    if (!user) return;
    try {
      await deleteCaseNote(noteId);
      setCaseNotes((prev) => prev.filter((n) => n.id !== noteId));
      showToast('Anotação removida.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível remover a anotação.');
      throw err;
    }
  }

  async function handleCreateAudio(
    caseId: string,
    meta: {
      id: string;
      title: string;
      recordedDate: string;
      durationSec: number;
      mimeType: string;
      sizeBytes: number;
    },
  ): Promise<CaseAudio> {
    if (!user) throw new Error('Sessão expirada');
    try {
      const created = await createCaseAudioMeta(user.uid, caseId, meta);
      setCaseAudios((prev) =>
        [created, ...prev].sort((a, b) => b.recordedDate.localeCompare(a.recordedDate)),
      );
      showToast('Áudio salvo neste processo.');
      return created;
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível salvar os dados do áudio.');
      throw err;
    }
  }

  async function handleUpdateAudioTitle(audioId: string, title: string) {
    if (!user) return;
    try {
      await updateCaseAudioTitle(audioId, title);
      setCaseAudios((prev) => prev.map((a) => (a.id === audioId ? { ...a, title } : a)));
      showToast('Título do áudio atualizado.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível renomear o áudio.');
      throw err;
    }
  }

  async function handleUpdateAudioDrive(
    audioId: string,
    driveFileId: string,
    driveWebViewLink: string,
  ) {
    if (!user) return;
    try {
      await updateCaseAudioDriveLink(audioId, driveFileId, driveWebViewLink);
      setCaseAudios((prev) =>
        prev.map((a) => (a.id === audioId ? { ...a, driveFileId, driveWebViewLink } : a)),
      );
      showToast('Áudio enviado ao Google Drive.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível vincular o áudio ao Google Drive.');
      throw err;
    }
  }

  async function handleDeleteAudio(audioId: string) {
    if (!user) return;
    try {
      await deleteCaseAudioMeta(audioId);
      setCaseAudios((prev) => prev.filter((a) => a.id !== audioId));
      showToast('Áudio removido.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível remover o áudio.');
      throw err;
    }
  }

  async function runDocumentIdentification(
    docId: string,
    blob: Blob,
    fileName: string,
    mimeType: string,
    allowAutoArchive: boolean,
  ) {
    setAnalyzingDocIds((prev) => (prev.includes(docId) ? prev : [...prev, docId]));
    try {
      const analysis = await identifyDocumentBlob(blob, fileName, mimeType);
      const saved = await updateCaseDocumentAnalysis(docId, analysis);
      setCaseDocuments((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, ...saved } : d)),
      );

      if (allowAutoArchive) {
        const candidates = matchDocumentToCases(
          {
            detectedCpf: saved.detectedCpf,
            detectedName: saved.detectedName,
            fileName,
          },
          cases,
        );
        const exactCpfMatches = candidates.filter((c) => c.method === 'cpf');
        // Arquiva automaticamente SOMENTE quando o CPF conferir 100% com um único processo
        if (exactCpfMatches.length === 1) {
          const target = exactCpfMatches[0].legalCase;
          await assignCaseDocument(docId, {
            caseId: target.id,
            clientName: target.clientName,
            matchStatus: 'arquivado',
            matchMethod: 'cpf',
          });
          setCaseDocuments((prev) =>
            prev.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    caseId: target.id,
                    clientName: target.clientName,
                    matchStatus: 'arquivado',
                    matchMethod: 'cpf',
                  }
                : d,
            ),
          );
          showToast(`Arquivado automaticamente em ${target.clientName} (CPF exato).`);
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível ler o documento automaticamente.';
      showToast(msg);
    } finally {
      setAnalyzingDocIds((prev) => prev.filter((id) => id !== docId));
    }
  }

  async function handleImportDocuments(files: File[], autoArchiveExactCpf: boolean) {
    if (!user) return;
    let added = 0;
    const knownDocs = [...caseDocuments];
    const blockedMessages: string[] = [];

    const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
    for (const file of files) {
      if (file.size > MAX_IMPORT_BYTES) {
        blockedMessages.push(`"${file.name}" excede o limite de 25 MB.`);
        continue;
      }
      let contentHash = '';
      try {
        contentHash = await computeFileSha256(file);
      } catch {
        contentHash = '';
      }

      const duplicate = findDuplicateMatch(knownDocs, {
        contentHash,
        fileName: file.name,
        sizeBytes: file.size,
      });
      if (duplicate) {
        const reasonLabel =
          duplicate.reason === 'hash'
            ? 'conteúdo idêntico (SHA-256)'
            : 'mesmo nome e tamanho';
        const folderLabel = duplicate.item.clientName
          ? ` — pasta ${duplicate.item.clientName}`
          : '';
        blockedMessages.push(
          `"${file.name}" bloqueado (${reasonLabel}): já existe como "${duplicate.item.fileName}"${folderLabel}.`,
        );
        continue;
      }

      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
          : Math.random().toString(36).slice(2, 10);
      const id = `doc_${Date.now()}_${rand}`.slice(0, 128);
      const mimeType = getCanonicalMimeType(file.name, file.type);

      try {
        await saveDocumentBlob(id, file);
        const created = await createCaseDocumentMeta(user.uid, {
          id,
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          contentHash,
        });
        knownDocs.unshift(created);
        setCaseDocuments((prev) =>
          [created, ...prev].sort((a, b) => b.addedDate.localeCompare(a.addedDate)),
        );
        added += 1;
        void runDocumentIdentification(id, file, file.name, mimeType, autoArchiveExactCpf);
      } catch (err) {
        console.error(err);
        setDataError(`Não foi possível adicionar "${file.name}" à biblioteca.`);
      }
    }

    if (blockedMessages.length > 0) {
      setDataError(
        blockedMessages.length === 1
          ? `Envio duplicado evitado: ${blockedMessages[0]}`
          : `${blockedMessages.length} envios duplicados evitados. Primeiro: ${blockedMessages[0]}`,
      );
    }

    if (added > 0 && blockedMessages.length > 0) {
      showToast(
        `${added} adicionado(s) e ${blockedMessages.length} duplicado(s) bloqueado(s).`,
      );
    } else if (added > 0) {
      showToast(
        added === 1
          ? 'Documento adicionado. Identificando nome e CPF...'
          : `${added} documentos adicionados. Identificando nome e CPF...`,
      );
    } else if (blockedMessages.length > 0) {
      showToast(
        blockedMessages.length === 1
          ? 'Arquivo duplicado bloqueado — já existe na biblioteca.'
          : `${blockedMessages.length} arquivos duplicados bloqueados.`,
      );
    }
  }

  async function handleReanalyzeDocument(docItem: CaseDocument) {
    const blob = await getDocumentBlob(docItem.id);
    if (!blob) {
      showToast('Cópia local não encontrada neste aparelho para reler o arquivo.');
      return;
    }
    await runDocumentIdentification(docItem.id, blob, docItem.fileName, docItem.mimeType, false);
  }

  async function handleAssignDocument(
    docItem: CaseDocument,
    targetCase: LegalCase,
    method: DocumentMatchMethod,
  ) {
    if (!user) return;
    try {
      await assignCaseDocument(docItem.id, {
        caseId: targetCase.id,
        clientName: targetCase.clientName,
        matchStatus: 'arquivado',
        matchMethod: method,
      });
      setCaseDocuments((prev) =>
        prev.map((d) =>
          d.id === docItem.id
            ? {
                ...d,
                caseId: targetCase.id,
                clientName: targetCase.clientName,
                matchStatus: 'arquivado',
                matchMethod: method,
              }
            : d,
        ),
      );
      showToast(`Arquivado na pasta de ${targetCase.clientName}.`);
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível arquivar o documento.');
      throw err;
    }
  }

  async function handleUnassignDocument(docItem: CaseDocument) {
    if (!user) return;
    try {
      await assignCaseDocument(docItem.id, {
        caseId: '',
        clientName: '',
        matchStatus: 'pendente',
        matchMethod: 'nenhum',
      });
      setCaseDocuments((prev) =>
        prev.map((d) =>
          d.id === docItem.id
            ? {
                ...d,
                caseId: '',
                clientName: '',
                matchStatus: 'pendente',
                matchMethod: 'nenhum',
              }
            : d,
        ),
      );
      showToast('Documento retornado para a triagem.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível mover o documento para a triagem.');
    }
  }

  async function handleUploadDocumentToDrive(docItem: CaseDocument) {
    if (!user) return;
    const blob = await getDocumentBlob(docItem.id);
    if (!blob) {
      showToast('Cópia local não encontrada neste aparelho para enviar ao Drive.');
      return;
    }

    setUploadingDriveDocIds((prev) => (prev.includes(docItem.id) ? prev : [...prev, docItem.id]));
    try {
      if (!getDriveAccessToken()) {
        await authorizeGoogleDrive(AUTHORIZED_EMAIL);
      }
      const targetCase = docItem.caseId ? cases.find((c) => c.id === docItem.caseId) : undefined;
      const clientFolder = targetCase
        ? { name: targetCase.clientName, cpf: targetCase.clientCpf }
        : undefined;

      let uploaded;
      try {
        uploaded = await uploadFileToDrive({
          blob,
          filename: docItem.fileName,
          mimeType: docItem.mimeType,
          clientFolder,
        });
      } catch (innerErr) {
        if (innerErr instanceof Error && innerErr.message === 'DRIVE_AUTH_REQUIRED') {
          await authorizeGoogleDrive(AUTHORIZED_EMAIL);
          uploaded = await uploadFileToDrive({
            blob,
            filename: docItem.fileName,
            mimeType: docItem.mimeType,
            clientFolder,
          });
        } else {
          throw innerErr;
        }
      }

      const webLink = uploaded.webViewLink || '';
      await updateCaseDocumentDriveLink(docItem.id, uploaded.id, webLink);
      setCaseDocuments((prev) =>
        prev.map((d) =>
          d.id === docItem.id
            ? { ...d, driveFileId: uploaded.id, driveWebViewLink: webLink }
            : d,
        ),
      );
      showToast(
        targetCase
          ? `Salvo na pasta de ${targetCase.clientName} no Drive.`
          : 'Documento salvo no Google Drive.',
      );
    } catch (err) {
      console.error(err);
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/popup-closed-by-user') {
        showToast('Envio ao Drive cancelado.');
      } else {
        setDataError('Não foi possível enviar o documento ao Google Drive.');
      }
    } finally {
      setUploadingDriveDocIds((prev) => prev.filter((id) => id !== docItem.id));
    }
  }

  async function handleDeleteDocument(docItem: CaseDocument) {
    if (!user) return;
    try {
      await deleteCaseDocumentMeta(docItem.id);
      setCaseDocuments((prev) => prev.filter((d) => d.id !== docItem.id));
      showToast('Documento removido.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível remover o documento.');
    }
  }

  async function handleCreateLegalText(input: LegalTextInput): Promise<LegalText> {
    if (!user) throw new Error('Sessão expirada');
    try {
      const created = await createLegalText(user.uid, input);
      setLegalTexts((prev) =>
        [created, ...prev].sort((a, b) => {
          if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
          return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
        }),
      );
      showToast('Texto salvo no acervo.');
      return created;
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível salvar o texto jurídico.');
      throw err;
    }
  }

  async function handleUpdateLegalText(textId: string, input: LegalTextInput) {
    if (!user) return;
    try {
      const updated = await updateLegalText(textId, input);
      setLegalTexts((prev) =>
        prev
          .map((t) => (t.id === textId ? { ...t, ...updated } : t))
          .sort((a, b) => {
            if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
            return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
          }),
      );
      showToast('Texto jurídico atualizado.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar o texto jurídico.');
      throw err;
    }
  }

  async function handleToggleLegalTextFavorite(textId: string, nextFavorite: boolean) {
    if (!user) return;
    try {
      await toggleLegalTextFavorite(textId, nextFavorite);
      setLegalTexts((prev) =>
        prev
          .map((t) => (t.id === textId ? { ...t, favorite: nextFavorite } : t))
          .sort((a, b) => {
            if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
            return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
          }),
      );
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar os favoritos do acervo.');
      throw err;
    }
  }

  async function handleDeleteLegalText(textId: string) {
    if (!user) return;
    try {
      await deleteLegalText(textId);
      setLegalTexts((prev) => prev.filter((t) => t.id !== textId));
      showToast('Texto removido do acervo.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível remover o texto do acervo.');
    }
  }

  function describeDriveFailure(err: unknown): string {
    const authCode = getAuthErrorCode(err);
    if (authCode) {
      return formatAuthErrorMessage(err);
    }
    const raw = err instanceof Error ? err.message : String(err ?? '');
    if (raw === 'DRIVE_AUTH_REQUIRED') {
      return 'A autorização do Google Drive expirou. Clique em "Conectar Google Drive" e tente novamente.';
    }
    if (raw.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string; code?: number } };
        const apiMsg = parsed.error?.message;
        if (apiMsg) {
          if (/api has not been used|disabled/i.test(apiMsg)) {
            return 'A Google Drive API não está ativada neste projeto do Google Cloud.';
          }
          if (/insufficient authentication scopes|insufficient permission/i.test(apiMsg)) {
            return 'Faltou permissão de acesso ao Google Drive. Clique em "Conectar Google Drive" e aceite a permissão.';
          }
          return `Erro do Google Drive: ${apiMsg}`;
        }
      } catch {
        // Ignora parse inválido
      }
    }
    return raw && raw.length <= 220
      ? `Não foi possível enviar ao Google Drive: ${raw}`
      : 'Não foi possível enviar o PDF do acervo ao Google Drive.';
  }

  async function uploadLegalTextBlobToDrive(
    textId: string,
    blob: Blob,
    fileName: string,
    area: string,
    allowAuthPrompt = true,
    mimeType?: string,
  ): Promise<boolean> {
    setUploadingDriveTextIds((prev) => (prev.includes(textId) ? prev : [...prev, textId]));
    const resolvedMime = getCanonicalMimeType(fileName, mimeType || blob.type);
    const formatLabel = getFileFormatLabel(fileName, resolvedMime);
    try {
      if (!getDriveAccessToken()) {
        if (!allowAuthPrompt) {
          setDataError(
            'Google Drive ainda não conectado neste aparelho. Clique em "Conectar Google Drive" (ou "Salvar no Drive" no arquivo) para autorizar.',
          );
          return false;
        }
        await authorizeGoogleDrive(AUTHORIZED_EMAIL);
      }
      const clientFolder = { name: `Acervo Jurídico - ${area}`, cpf: '' };
      let uploaded;
      try {
        uploaded = await uploadFileToDrive({
          blob,
          filename: fileName,
          mimeType: resolvedMime,
          clientFolder,
        });
      } catch (innerErr) {
        if (innerErr instanceof Error && innerErr.message === 'DRIVE_AUTH_REQUIRED') {
          if (!allowAuthPrompt) {
            setDataError(
              'A autorização do Google Drive expirou. Clique em "Salvar no Drive" no arquivo para reconectar.',
            );
            return false;
          }
          await authorizeGoogleDrive(AUTHORIZED_EMAIL);
          uploaded = await uploadFileToDrive({
            blob,
            filename: fileName,
            mimeType: resolvedMime,
            clientFolder,
          });
        } else {
          throw innerErr;
        }
      }
      const webLink = uploaded.webViewLink || '';
      await updateLegalTextDriveLink(textId, uploaded.id, webLink);
      setLegalTexts((prev) =>
        prev.map((t) =>
          t.id === textId
            ? { ...t, driveFileId: uploaded.id, driveWebViewLink: webLink }
            : t,
        ),
      );
      showToast(`${formatLabel} salvo no Google Drive (Acervo Jurídico).`);
      return true;
    } catch (err) {
      console.error(err);
      const code = getAuthErrorCode(err);
      if (code === 'auth/popup-closed-by-user') {
        showToast('Envio ao Drive cancelado.');
      } else {
        setDataError(describeDriveFailure(err));
      }
      return false;
    } finally {
      setUploadingDriveTextIds((prev) => prev.filter((id) => id !== textId));
    }
  }

  async function runLegalTextAnalysis(
    textId: string,
    blob: Blob,
    fileName: string,
    mimeType?: string,
  ): Promise<string | null> {
    setAnalyzingTextIds((prev) => (prev.includes(textId) ? prev : [...prev, textId]));
    try {
      const analysis = await analyzeLegalTextPdf(blob, fileName, mimeType);
      const saved = await updateLegalTextAnalysis(textId, analysis);
      setLegalTexts((prev) =>
        prev
          .map((t) => (t.id === textId ? { ...t, ...saved } : t))
          .sort((a, b) => {
            if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
            return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
          }),
      );
      showToast(`Catalogado em ${saved.area}: ${saved.title}`);
      return saved.area;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível identificar o conteúdo do PDF automaticamente.';
      showToast(msg);
      setDataError(msg);
      return null;
    } finally {
      setAnalyzingTextIds((prev) => prev.filter((id) => id !== textId));
    }
  }

  async function handleImportLegalTextPdfs(files: File[], autoUploadToDrive: boolean) {
    if (!user) return;

    const knownTexts = [...legalTexts];
    const blockedMessages: string[] = [];
    const accepted: Array<{
      file: File;
      contentHash: string;
      resolvedMime: string;
      formatLabel: string;
    }> = [];

    const MAX_ACERVO_BYTES = 25 * 1024 * 1024;
    for (const file of files) {
      if (!isAcervoSupportedFile(file.name, file.type)) {
        showToast(`"${file.name}" ignorado — envie PDF, Word (.doc/.docx) ou Excel (.xls/.xlsx).`);
        continue;
      }
      if (file.size > MAX_ACERVO_BYTES) {
        blockedMessages.push(`"${file.name}" excede o limite de 25 MB.`);
        continue;
      }

      let contentHash = '';
      try {
        contentHash = await computeFileSha256(file);
      } catch {
        contentHash = '';
      }

      const duplicate = findDuplicateMatch(knownTexts, {
        contentHash,
        fileName: file.name,
        sizeBytes: file.size,
      });
      if (duplicate) {
        const reasonLabel =
          duplicate.reason === 'hash'
            ? 'conteúdo idêntico (SHA-256)'
            : 'mesmo nome e tamanho';
        blockedMessages.push(
          `"${file.name}" bloqueado (${reasonLabel}): já existe como "${duplicate.item.title}" (${duplicate.item.area}).`,
        );
        continue;
      }

      const resolvedMime = getCanonicalMimeType(file.name, file.type);
      const formatLabel = getFileFormatLabel(file.name, resolvedMime);
      accepted.push({ file, contentHash, resolvedMime, formatLabel });
      knownTexts.unshift({
        id: `__pending_${accepted.length}`,
        ownerId: user.uid,
        title: file.name,
        area: 'Outro',
        category: 'Outro',
        content: '',
        reference: '',
        tags: [],
        favorite: false,
        externalUrl: '',
        addedDate: new Date().toISOString().slice(0, 10),
        fileName: file.name,
        mimeType: resolvedMime,
        sizeBytes: file.size,
        contentHash,
      });
    }

    if (accepted.length === 0) {
      if (blockedMessages.length > 0) {
        setDataError(
          blockedMessages.length === 1
            ? `Envio duplicado evitado: ${blockedMessages[0]}`
            : `${blockedMessages.length} envios duplicados evitados. Primeiro: ${blockedMessages[0]}`,
        );
        showToast(
          blockedMessages.length === 1
            ? 'Arquivo duplicado bloqueado — já existe no acervo.'
            : `${blockedMessages.length} arquivos duplicados bloqueados.`,
        );
      }
      return;
    }

    // Autoriza o Google Drive imediatamente dentro do gesto do usuário (evita bloqueio de pop-up após a análise)
    let driveAuthorizedForBatch = Boolean(getDriveAccessToken());
    if (autoUploadToDrive && !driveAuthorizedForBatch) {
      try {
        await authorizeGoogleDrive(AUTHORIZED_EMAIL);
        driveAuthorizedForBatch = true;
      } catch (err) {
        const code = getAuthErrorCode(err);
        if (code === 'auth/popup-closed-by-user') {
          showToast('Google Drive não autorizado. Os arquivos serão salvos apenas no acervo por enquanto.');
        } else {
          setDataError(describeDriveFailure(err));
        }
      }
    }

    let added = 0;
    for (const entry of accepted) {
      const { file, contentHash, resolvedMime, formatLabel } = entry;
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
          : Math.random().toString(36).slice(2, 10);
      const id = `txt_${Date.now()}_${rand}`.slice(0, 128);
      const cleanInitialTitle =
        file.name
          .replace(/\.(pdf|docx?|xlsx?)$/i, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 160) || `${formatLabel} jurídico`;

      try {
        await saveDocumentBlob(id, file);
        const created = await createLegalText(user.uid, {
          id,
          title: cleanInitialTitle.length >= 2 ? cleanInitialTitle : `${formatLabel} jurídico`,
          area: 'Outro',
          category: 'Outro',
          content: 'Aguardando leitura automática do arquivo...',
          summary: '',
          reference: '',
          tags: [],
          externalUrl: '',
          favorite: false,
          fileName: file.name,
          mimeType: resolvedMime,
          sizeBytes: file.size,
          contentHash,
          driveFileId: '',
          driveWebViewLink: '',
        });
        setLegalTexts((prev) =>
          [created, ...prev].sort((a, b) => {
            if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
            return b.addedDate.localeCompare(a.addedDate) || a.title.localeCompare(b.title, 'pt-BR');
          }),
        );
        added += 1;

        void (async () => {
          const detectedArea = await runLegalTextAnalysis(id, file, file.name, resolvedMime);
          if (autoUploadToDrive && driveAuthorizedForBatch) {
            await uploadLegalTextBlobToDrive(
              id,
              file,
              file.name,
              detectedArea || 'Geral',
              false,
              resolvedMime,
            );
          }
        })();
      } catch (err) {
        console.error(err);
        setDataError(`Não foi possível adicionar "${file.name}" ao acervo.`);
      }
    }

    if (blockedMessages.length > 0) {
      setDataError(
        blockedMessages.length === 1
          ? `Envio duplicado evitado: ${blockedMessages[0]}`
          : `${blockedMessages.length} envios duplicados evitados. Primeiro: ${blockedMessages[0]}`,
      );
    }

    if (added > 0 && blockedMessages.length > 0) {
      showToast(
        `${added} enviado(s) e ${blockedMessages.length} duplicado(s) bloqueado(s).`,
      );
    } else if (added > 0) {
      showToast(
        added === 1
          ? 'Arquivo enviado. Identificando formato, assunto, área e nomeando...'
          : `${added} arquivos enviados. Identificando e nomeando automaticamente...`,
      );
    }
  }

  async function handleReanalyzeLegalText(item: LegalText) {
    let blob = await getDocumentBlob(item.id);
    if (!blob && item.driveFileId) {
      try {
        if (!getDriveAccessToken()) {
          await authorizeGoogleDrive(AUTHORIZED_EMAIL);
        }
        blob = await downloadDriveFileBlob(item.driveFileId);
        await saveDocumentBlob(item.id, blob);
      } catch (err) {
        const msg = describeDriveFailure(err);
        showToast(msg);
        setDataError(msg);
        return;
      }
    }
    if (!blob) {
      showToast('Cópia local não encontrada neste aparelho. Salve o PDF no Drive para acessar em qualquer lugar.');
      return;
    }
    await runLegalTextAnalysis(
      item.id,
      blob,
      item.fileName || `${item.title}.pdf`,
      item.mimeType,
    );
  }

  async function handleUploadLegalTextToDrive(item: LegalText) {
    // Solicita autorização antes de qualquer leitura assíncrona para evitar bloqueio de pop-up
    if (!getDriveAccessToken()) {
      try {
        await authorizeGoogleDrive(AUTHORIZED_EMAIL);
      } catch (err) {
        const code = getAuthErrorCode(err);
        if (code === 'auth/popup-closed-by-user') {
          showToast('Envio ao Drive cancelado.');
        } else {
          setDataError(describeDriveFailure(err));
        }
        return;
      }
    }
    const blob = await getDocumentBlob(item.id);
    if (!blob) {
      showToast('Cópia local não encontrada neste aparelho para enviar ao Drive.');
      return;
    }
    const safeFileName = item.fileName || `${item.title}.pdf`;
    await uploadLegalTextBlobToDrive(item.id, blob, safeFileName, item.area, false, item.mimeType);
  }

  async function handleDeleteCase(
    legalCase: LegalCase,
    relatedInstallments: Installment[],
    relatedNotes: CaseNote[],
    relatedAudios: CaseAudio[],
    relatedDocuments: CaseDocument[],
  ) {
    if (!user) return;
    try {
      await deleteCaseWithInstallments(
        legalCase.id,
        relatedInstallments,
        relatedNotes,
        relatedAudios,
        relatedDocuments,
      );
      setSelectedCaseId(null);
      await loadData(user.uid);
      showToast('Processo excluído.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível excluir o processo.');
    }
  }

  async function handleDeleteAllData() {
    if (!user) return;
    setDataError(null);
    try {
      await deleteAllLegalData(cases, installments, caseNotes, caseAudios, caseDocuments);
      setSelectedCaseId(null);
      setEditingCase(null);
      await loadData(user.uid);
      showToast('Todos os processos e valores foram removidos.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível limpar os dados da conta.');
    }
  }

  async function handleSavePreferences(nextPrefs: {
    officeName: string;
    oabNumber: string;
    alertDaysAhead: number;
    defaultCourt: string;
    printSettings?: PrintSettings;
  }) {
    if (!user) return;
    setSaving(true);
    setDataError(null);
    try {
      await saveUserPreferences(user.uid, nextPrefs, Boolean(preferences));
      await loadData(user.uid);
      showToast('Preferências salvas.');
    } catch (err) {
      console.error(err);
      setDataError('Erro ao salvar preferências.');
    } finally {
      setSaving(false);
    }
  }

  function openNewCaseForm() {
    setEditingCase(null);
    setView('novo');
  }

  function openCaseDetail(
    legalCase: LegalCase,
    mode: CaseDetailMode,
    focusSection: 'audios' | 'docs' | null = null,
  ) {
    setSelectedCaseMode(mode);
    setFocusSectionOnOpen(focusSection);
    setSelectedCaseId(legalCase.id);
  }

  function openEditCaseForm(legalCase: LegalCase) {
    setSelectedCaseId(null);
    setEditingCase(legalCase);
    setView('novo');
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <Scale className="w-5 h-5 text-blue-700 animate-pulse" />
          <span>Iniciando JurisControle...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        initialError={initialAuthError}
        onDismissInitialError={() => {
          clearInitialAuthError();
          setInitialAuthError(null);
        }}
      />
    );
  }

  const navItems: Array<{
    id: AppView;
    label: string;
    mobileLabel: string;
    icon: typeof FolderOpen;
    badge?: number;
  }> = [
    { id: 'processos', label: 'Processos', mobileLabel: 'Processos', icon: FolderOpen },
    { id: 'clientes', label: 'Clientes Cadastrados', mobileLabel: 'Cadastrados', icon: UserCheck },
    { id: 'cadastrar_cliente', label: 'Cadastrar Clientes', mobileLabel: 'Cadastrar', icon: UserCheck },
    {
      id: 'biblioteca',
      label: 'Biblioteca Dados Clientes',
      mobileLabel: 'Bib. Clientes',
      icon: Library,
      badge: pendingDocsCount,
    },
    {
      id: 'acervo',
      label: 'Acervo jurídico',
      mobileLabel: 'Acervo',
      icon: BookOpen,
    },
    {
      id: 'financeiro',
      label: 'Financeiro',
      mobileLabel: 'Financeiro',
      icon: Wallet,
      badge: urgentCount,
    },
  ];

  const pageHeading = editingCase && view === 'novo' ? 'Editar Processo' : VIEW_TITLES[view];

  function openScanner(caseId: string | null = null) {
    setScannerCaseId(caseId);
    setScannerOpen(true);
  }

  return (
    <div className="min-h-screen bg-white flex">
      {/* Conteúdo da casca principal (oculto durante impressão de dossiê individual) */}
      <div className="app-shell-content flex-1 flex min-w-0">
        {/* Sidebar Desktop limpa em fundo branco */}
        <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:fixed lg:inset-y-0 bg-white text-slate-700 border-r border-slate-200 no-print">
          <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-100">
            <Scale className="w-5 h-5 text-blue-700 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              JurisControle
            </span>
          </div>

          <nav className="flex-1 p-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id || (item.id === 'processos' && view === 'novo');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="font-mono text-xs font-bold tabular-nums text-red-700">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="pt-3 mt-3 border-t border-slate-100 space-y-1">
              <button
                type="button"
                onClick={() => setColleaguesModalOpen(true)}
                className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>Colegas (rateio)</span>
              </button>

              <button
                type="button"
                onClick={() => setView('config')}
                className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  view === 'config'
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span>Configurações</span>
              </button>
            </div>

            <PWAInstallButton variant="sidebar" />
          </nav>

          <div className="p-4 border-t border-slate-100 space-y-3">
            <div className="min-w-0 px-1">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {preferences?.officeName || user.displayName || 'Advogado'}
              </p>
              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                {preferences?.oabNumber || user.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Sair da conta
            </button>
          </div>
        </aside>

        {/* Conteúdo principal */}
        <div className="flex-1 lg:pl-72 flex flex-col min-w-0 bg-white">
          {/* Top bar limpa (ações ficam dentro de cada departamento) */}
          <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2.5 min-w-0">
              <Scale className="w-5 h-5 text-blue-700 lg:hidden shrink-0" />
              <h1 className="font-display text-base sm:text-lg lg:text-xl font-bold text-slate-900 truncate">
                {pageHeading}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton variant="header" />
              <button
                type="button"
                onClick={() => setView('config')}
                aria-label="Configurações"
                className="lg:hidden w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                aria-label="Sair"
                className="lg:hidden w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Área de trabalho */}
          <PrintChrome
            preferences={preferences}
            moduleLabel={
              receiptInstallment
                ? 'Recibo de Pagamento'
                : selectedCase
                  ? 'Dossiê do Processo'
                  : view === 'financeiro'
                    ? 'Financeiro'
                    : view === 'clientes'
                      ? 'Clientes Cadastrados'
                    : view === 'cadastrar_cliente'
                      ? 'Cadastrar Cliente'
                      : view === 'config'
                        ? 'Teste de Impressão'
                        : 'Processos'
            }
            referenceLabel={
              receiptInstallment
                ? `${formatReceiptNumber(receiptInstallment.receiptNumber, receiptInstallment.receiptIssuedAt || receiptInstallment.paidAt)} — ${receiptInstallment.payerName || receiptInstallment.clientName}`
                : selectedCase
                  ? `${selectedCase.clientName}${selectedCase.processNumber ? ` (${selectedCase.processNumber})` : ''}`
                  : pageHeading
            }
          />
          <main className="print-main-container flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-10">
          {dataError && (
            <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center justify-between gap-3">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => setDataError(null)}
                className="text-xs font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}

          {loadingData && cases.length === 0 ? (
            <div className="space-y-3">
              <div className="h-12 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="h-11 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-16 px-5 py-4 animate-pulse" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {view === 'processos' && (
                <CasesView
                  cases={cases}
                  installments={installments}
                  caseAudios={caseAudios}
                  caseDocuments={caseDocuments}
                  alertDaysAhead={alertDaysAhead}
                  onSelectCase={(c) => openCaseDetail(c, 'processo', null)}
                  onOpenAudios={(c) => openCaseDetail(c, 'processo', 'audios')}
                  onOpenDocuments={(c) => openCaseDetail(c, 'processo', 'docs')}
                  onEditCase={openEditCaseForm}
                  onNewCase={openNewCaseForm}
                  onOpenScanner={() => openScanner(null)}
                />
              )}

              {view === 'clientes' && (
                <ClientsView
                  cases={cases}
                  caseDocuments={caseDocuments}
                  installments={installments}
                  preferences={preferences}
                  legalTexts={legalTexts}
                  clients={clients}
                  onEditCase={openEditCaseForm}
                  onSelectCase={(c) => openCaseDetail(c, 'processo', null)}
                  onNewClient={() => setView('cadastrar_cliente')}
                  onNewCaseForClient={(client) => { setPrefillClient(client); setEditingCase(null); setView('novo'); }}
                  onOpenScanner={(caseId) => openScanner(caseId)}
                  onSaveDocChecklist={handleSaveDocChecklist}
                  onSaveLinkedTemplates={handleSaveLinkedTemplates}
                  onOpenAcervo={() => setView('acervo')}
                  onNotify={showToast}
                />
              )}

              {view === 'cadastrar_cliente' && (
                <ClientRegisterView
                  clients={clients}
                  cases={cases}
                  onCreate={handleCreateClient}
                  onUpdate={handleUpdateClient}
                  onDelete={handleDeleteClient}
                />
              )}

              {view === 'biblioteca' && (
                <LibraryView
                  cases={cases}
                  documents={caseDocuments}
                  analyzingDocIds={analyzingDocIds}
                  uploadingDriveDocIds={uploadingDriveDocIds}
                  onImportFiles={handleImportDocuments}
                  onReanalyzeDocument={handleReanalyzeDocument}
                  onAssignDocument={handleAssignDocument}
                  onUnassignDocument={handleUnassignDocument}
                  onUploadToDrive={handleUploadDocumentToDrive}
                  onDeleteDocument={handleDeleteDocument}
                  onOpenCase={(c) => openCaseDetail(c, 'processo', null)}
                />
              )}

              {view === 'acervo' && (
                <LegalTextsView
                  texts={legalTexts}
                  analyzingIds={analyzingTextIds}
                  uploadingDriveIds={uploadingDriveTextIds}
                  onImportPdfs={handleImportLegalTextPdfs}
                  onReanalyze={handleReanalyzeLegalText}
                  onUploadToDrive={handleUploadLegalTextToDrive}
                  onCreate={handleCreateLegalText}
                  onUpdate={handleUpdateLegalText}
                  onToggleFavorite={handleToggleLegalTextFavorite}
                  onDelete={handleDeleteLegalText}
                  onNotify={showToast}
                />
              )}

              {view === 'financeiro' && (
                <FinanceView
                  cases={cases}
                  installments={installments}
                  alertDaysAhead={alertDaysAhead}
                  onNewCase={openNewCaseForm}
                  onSelectCase={(c) => openCaseDetail(c, 'financeiro', null)}
                  onTogglePaid={(inst, next) => void handleTogglePaid(inst, next)}
                  onOpenScanner={() => openScanner(null)}
                  onOpenColleaguesModal={() => setColleaguesModalOpen(true)}
                  onOpenAlertPopup={() => setAlertPopupMode('manual')}
                  onOpenReceipt={(inst) => setReceiptInstId(inst.id)}
                />
              )}

              {view === 'novo' && (
                <CaseFormView
                  defaultCourt={defaultCourt}
                  colleagues={colleagues}
                  clients={clients}
                  prefillClient={prefillClient}
                  editingCase={editingCase}
                  editingInstallments={editingInstallments}
                  saving={saving}
                  onCancel={() => {
                    setEditingCase(null);
                    setPrefillClient(null);
                    setView('processos');
                  }}
                  onOpenColleaguesModal={() => setColleaguesModalOpen(true)}
                  onSubmit={async (...args) => { await handleSaveCase(...args); setPrefillClient(null); }}
                />
              )}

              {view === 'config' && (
                <SettingsView
                  preferences={preferences}
                  colleagues={colleagues}
                  caseCount={cases.length}
                  installmentCount={installments.length}
                  saving={saving}
                  onSave={handleSavePreferences}
                  onCreateColleague={handleCreateColleague}
                  onUpdateColleague={handleUpdateColleague}
                  onDeleteColleague={handleDeleteColleague}
                  onDeleteAllData={handleDeleteAllData}
                />
              )}
            </>
          )}
        </main>
        </div>

        {/* Bottom Navigation Bar (Mobile) — 5 departamentos */}
        <nav
          aria-label="Navegação principal"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-5 safe-bottom no-print"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id || (item.id === 'processos' && view === 'novo');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                aria-label={item.label}
                className={`min-h-[54px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer relative ${
                  active ? 'text-blue-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full px-0.5">{item.mobileLabel}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute top-1.5 right-3 font-mono text-[10px] font-bold text-red-700 tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Modal/Drawer de detalhes do caso */}
      {selectedCase && (
        <CaseDetailModal
          mode={selectedCaseMode}
          legalCase={selectedCase}
          preferences={preferences}
          installments={selectedInstallments}
          colleagues={colleagues}
          caseNotes={selectedNotes}
          caseAudios={selectedAudios}
          caseDocuments={selectedDocuments}
          legalTexts={legalTexts}
          uploadingDriveDocIds={uploadingDriveDocIds}
          alertDaysAhead={alertDaysAhead}
          autoFocusSection={focusSectionOnOpen}
          onAudioActiveChange={setAudioActive}
          onClose={() => {
            setSelectedCaseId(null);
            setFocusSectionOnOpen(null);
          }}
          onSwitchMode={setSelectedCaseMode}
          onEdit={openEditCaseForm}
          onDelete={handleDeleteCase}
          onTogglePaid={(inst, next) => void handleTogglePaid(inst, next)}
          onUpdateInstallment={handleUpdateInstallment}
          onSaveGeneralNotes={handleSaveGeneralNotes}
          onAddNote={handleAddNote}
          onUpdateNote={handleUpdateNote}
          onDeleteNote={handleDeleteNote}
          onCreateAudio={handleCreateAudio}
          onUpdateAudioTitle={handleUpdateAudioTitle}
          onUpdateAudioDrive={handleUpdateAudioDrive}
          onDeleteAudio={handleDeleteAudio}
          onScanDocument={(caseId) => {
            setSelectedCaseId(null);
            openScanner(caseId);
          }}
          onUploadDocToDrive={handleUploadDocumentToDrive}
          onUnassignDocument={handleUnassignDocument}
          onDeleteDocument={handleDeleteDocument}
          onSaveDocChecklist={handleSaveDocChecklist}
          onApplyActionType={handleApplyActionToCase}
          onSaveLinkedTemplates={handleSaveLinkedTemplates}
          onOpenLibrary={() => setView('biblioteca')}
          onOpenAcervo={() => setView('acervo')}
          onNotify={showToast}
          onOpenColleaguesModal={() => setColleaguesModalOpen(true)}
          onOpenReceipt={(inst) => setReceiptInstId(inst.id)}
        />
      )}

      {/* Janela de cadastro de colegas e vinculação de rateio por nome do beneficiário */}
      {colleaguesModalOpen && (
        <ColleaguesModal
          colleagues={colleagues}
          cases={cases}
          installments={installments}
          onCreate={handleCreateColleague}
          onUpdate={handleUpdateColleague}
          onDelete={handleDeleteColleague}
          onApplySplit={handleApplyColleagueSplit}
          onClose={() => setColleaguesModalOpen(false)}
        />
      )}

      {/* Aviso discreto de vencimento (15s a cada 4h para hoje) ou lista manual no Financeiro */}
      {alertPopupMode === 'auto' && todayDueInstallments.length > 0 && !audioActive && (
        <DueDateAlertModal
          variant="auto"
          installments={todayDueInstallments}
          cases={cases}
          alertDaysAhead={alertDaysAhead}
          onClose={() => setAlertPopupMode('closed')}
          onGoToFinance={() => setView('financeiro')}
          onMarkPaid={(inst) => void handleTogglePaid(inst, true)}
        />
      )}

      {alertPopupMode === 'manual' && urgentInstallments.length > 0 && (
        <DueDateAlertModal
          variant="manual"
          installments={urgentInstallments}
          cases={cases}
          alertDaysAhead={alertDaysAhead}
          onClose={() => setAlertPopupMode('closed')}
          onGoToFinance={() => setView('financeiro')}
          onMarkPaid={(inst) => void handleTogglePaid(inst, true)}
        />
      )}

      {/* Digitalizador discreto com envio ao Google Drive */}
      {scannerOpen && (
        <DocumentScannerModal
          cases={cases}
          initialCaseId={scannerCaseId}
          onClose={() => setScannerOpen(false)}
          onNotify={showToast}
        />
      )}

      {/* Modal de emissão / edição de recibo de pagamento */}
      {receiptInstallment && (
        <ReceiptModal
          installment={receiptInstallment}
          legalCase={receiptCase}
          preferences={preferences}
          onSaveReceipt={handleSaveReceipt}
          onClose={() => setReceiptInstId(null)}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {/* Toast discreto */}
      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium shadow-lg whitespace-nowrap flex items-center gap-3"
        >
          <span>{toast}</span>
          {toastAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toastAction.onClick;
                setToast(null);
                setToastAction(null);
                fn();
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              {toastAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
