import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  BellRing,
  Camera,
  FolderOpen,
  LogOut,
  Plus,
  Scale,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { AlertsView } from './components/AlertsView';
import { CaseDetailModal } from './components/CaseDetailModal';
import { CaseFormView } from './components/CaseFormView';
import { CasesView } from './components/CasesView';
import { ColleaguesModal } from './components/ColleaguesManager';
import { FinanceView } from './components/FinanceView';
import { DocumentScannerModal } from './components/DocumentScannerModal';
import { LoginView } from './components/LoginView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import {
  auth,
  clearInitialAuthError,
  getInitialAuthError,
  redirectAuthReadyPromise,
} from './lib/firebase';
import { classifyAlert } from './lib/legalUtils';
import {
  createCaseAudioMeta,
  createCaseNote,
  createCaseWithInstallments,
  createColleague,
  deleteAllLegalData,
  deleteCaseAudioMeta,
  deleteCaseNote,
  deleteCaseWithInstallments,
  deleteColleague,
  fetchAllLegalData,
  saveUserPreferences,
  toggleInstallmentPaid,
  updateCaseAudioDriveLink,
  updateCaseAudioTitle,
  updateCaseDetails,
  updateCaseNote,
  updateCaseNotesText,
  updateColleague,
  updateInstallmentFields,
} from './services/legalStore';
import type {
  AppView,
  CaseAudio,
  CaseDetailMode,
  CaseFormDraft,
  CaseNote,
  Colleague,
  CustomInstallmentDraft,
  Installment,
  InstallmentSplit,
  LegalCase,
  UserPreference,
} from './types/legal';

const VIEW_TITLES: Record<AppView, string> = {
  processos: 'Processos',
  atencao: 'Atenção Imediata',
  financeiro: 'Financeiro',
  novo: 'Cadastrar Processo',
  config: 'Configurações',
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [initialAuthError, setInitialAuthError] = useState<string | null>(null);

  const [view, setView] = useState<AppView>('processos');
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [colleagues, setColleagues] = useState<Colleague[]>([]);
  const [caseNotes, setCaseNotes] = useState<CaseNote[]>([]);
  const [caseAudios, setCaseAudios] = useState<CaseAudio[]>([]);
  const [preferences, setPreferences] = useState<UserPreference | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [selectedCaseMode, setSelectedCaseMode] = useState<CaseDetailMode>('processo');
  const [editingCase, setEditingCase] = useState<LegalCase | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerCaseId, setScannerCaseId] = useState<string | null>(null);
  const [colleaguesModalOpen, setColleaguesModalOpen] = useState(false);

  const alertDaysAhead = preferences?.alertDaysAhead ?? 7;
  const defaultCourt = preferences?.defaultCourt ?? 'TJSP';

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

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
      setPreferences(result.preferences);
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
      setInstallments([]);
      setColleagues([]);
      setCaseNotes([]);
      setCaseAudios([]);
      setPreferences(null);
      setSelectedCaseId(null);
      setSelectedCaseMode('processo');
      setEditingCase(null);
      return;
    }
    void loadData(user.uid);
  }, [authReady, user, loadData]);

  const urgentCount = useMemo(
    () =>
      installments.filter((i) => {
        const level = classifyAlert(i, alertDaysAhead);
        return level === 'vencida' || level === 'hoje' || level === 'proxima';
      }).length,
    [installments, alertDaysAhead],
  );

  const selectedCase = useMemo(
    () => (selectedCaseId ? cases.find((c) => c.id === selectedCaseId) ?? null : null),
    [cases, selectedCaseId],
  );

  const selectedInstallments = useMemo(
    () => (selectedCase ? installments.filter((i) => i.caseId === selectedCase.id) : []),
    [installments, selectedCase],
  );

  const selectedNotes = useMemo(
    () => (selectedCase ? caseNotes.filter((n) => n.caseId === selectedCase.id) : []),
    [caseNotes, selectedCase],
  );

  const selectedAudios = useMemo(
    () => (selectedCase ? caseAudios.filter((a) => a.caseId === selectedCase.id) : []),
    [caseAudios, selectedCase],
  );

  const editingInstallments = useMemo(
    () => (editingCase ? installments.filter((i) => i.caseId === editingCase.id) : []),
    [installments, editingCase],
  );

  async function handleSaveCase(
    draft: CaseFormDraft,
    regenerateSchedule: boolean,
    customSchedule: CustomInstallmentDraft[],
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
        );
        showToast('Processo atualizado com sucesso.');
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

  async function handleTogglePaid(inst: Installment, nextPaid: boolean) {
    if (!user) return;
    const parent = cases.find((c) => c.id === inst.caseId);
    try {
      await toggleInstallmentPaid(inst, nextPaid, parent);
      await loadData(user.uid);
      showToast(nextPaid ? 'Pagamento registrado.' : 'Parcela reaberta.');
    } catch (err) {
      console.error(err);
      setDataError('Não foi possível atualizar o status da parcela.');
    }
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

  async function handleDeleteCase(
    legalCase: LegalCase,
    relatedInstallments: Installment[],
    relatedNotes: CaseNote[],
    relatedAudios: CaseAudio[],
  ) {
    if (!user) return;
    try {
      await deleteCaseWithInstallments(
        legalCase.id,
        relatedInstallments,
        relatedNotes,
        relatedAudios,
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
      await deleteAllLegalData(cases, installments, caseNotes, caseAudios);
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

  function openCaseDetail(legalCase: LegalCase, mode: CaseDetailMode) {
    setSelectedCaseMode(mode);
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
    {
      id: 'atencao',
      label: 'Atenção imediata',
      mobileLabel: 'Atenção',
      icon: BellRing,
      badge: urgentCount,
    },
    { id: 'financeiro', label: 'Financeiro', mobileLabel: 'Financeiro', icon: Wallet },
    { id: 'novo', label: 'Novo processo', mobileLabel: 'Novo', icon: Plus },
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
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white text-slate-700 border-r border-slate-200 no-print">
          <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-100">
            <Scale className="w-5 h-5 text-blue-700 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              JurisControle
            </span>
          </div>

          <nav className="flex-1 p-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => (item.id === 'novo' ? openNewCaseForm() : setView(item.id))}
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
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-blue-800' : 'text-amber-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => openScanner(null)}
              className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Digitalizar docs</span>
            </button>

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
        <div className="flex-1 lg:pl-64 flex flex-col min-w-0 bg-white">
          {/* Top bar */}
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
                onClick={() => openScanner(null)}
                aria-label="Digitalizar documento"
                className="btn-soft-3d min-h-[38px] lg:min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-4 h-4 text-blue-700" />
                <span className="hidden sm:inline">Digitalizar</span>
              </button>

              {view !== 'novo' && (
                <button
                  type="button"
                  onClick={openNewCaseForm}
                  className="btn-primary-3d min-h-[38px] lg:min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">Novo processo</span>
                  <span className="sm:hidden">Novo</span>
                </button>
              )}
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
                  alertDaysAhead={alertDaysAhead}
                  onSelectCase={(c) => openCaseDetail(c, 'processo')}
                  onEditCase={openEditCaseForm}
                  onNewCase={openNewCaseForm}
                  onOpenScanner={() => openScanner(null)}
                />
              )}

              {view === 'atencao' && (
                <AlertsView
                  cases={cases}
                  installments={installments}
                  alertDaysAhead={alertDaysAhead}
                  onSelectCase={(c) => openCaseDetail(c, 'financeiro')}
                  onTogglePaid={(inst, next) => void handleTogglePaid(inst, next)}
                />
              )}

              {view === 'financeiro' && (
                <FinanceView
                  cases={cases}
                  installments={installments}
                  alertDaysAhead={alertDaysAhead}
                  onNavigate={setView}
                  onSelectCase={(c) => openCaseDetail(c, 'financeiro')}
                  onTogglePaid={(inst, next) => void handleTogglePaid(inst, next)}
                />
              )}

              {view === 'novo' && (
                <CaseFormView
                  defaultCourt={defaultCourt}
                  colleagues={colleagues}
                  editingCase={editingCase}
                  editingInstallments={editingInstallments}
                  saving={saving}
                  onCancel={() => {
                    setEditingCase(null);
                    setView('processos');
                  }}
                  onOpenColleaguesModal={() => setColleaguesModalOpen(true)}
                  onSubmit={handleSaveCase}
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

        {/* Bottom Navigation Bar (Mobile) — <= 60px height */}
        <nav
          aria-label="Navegação principal"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-4 safe-bottom no-print"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => (item.id === 'novo' ? openNewCaseForm() : setView(item.id))}
                className={`min-h-[54px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer relative ${
                  active ? 'text-blue-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full px-1">{item.mobileLabel}</span>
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
          alertDaysAhead={alertDaysAhead}
          onClose={() => setSelectedCaseId(null)}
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
          onOpenColleaguesModal={() => setColleaguesModalOpen(true)}
        />
      )}

      {/* Janela de cadastro de colegas para rateio */}
      {colleaguesModalOpen && (
        <ColleaguesModal
          colleagues={colleagues}
          onCreate={handleCreateColleague}
          onUpdate={handleUpdateColleague}
          onDelete={handleDeleteColleague}
          onClose={() => setColleaguesModalOpen(false)}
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

      {/* Toast discreto */}
      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
