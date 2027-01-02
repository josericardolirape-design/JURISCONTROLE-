import { useMemo, useState } from 'react';
import { FolderOpen, Pencil, Phone, Plus, Search, User, UserCheck } from 'lucide-react';
import { getCasePhones, getWhatsappPhone, buildWhatsAppUrl } from '../lib/legalUtils';
import type { CaseDocument, Installment, LegalCase, LegalText, UserPreference, ClientDocChecklistItem, ClientRecord } from '../types/legal';
import { WhatsAppIcon } from './WhatsAppIcon';

interface ClientsViewProps {
  cases: LegalCase[];
  caseDocuments: CaseDocument[];
  installments?: Installment[];
  preferences?: UserPreference | null;
  legalTexts?: LegalText[];
  clients?: ClientRecord[];
  onEditCase: (legalCase: LegalCase) => void;
  onSelectCase: (legalCase: LegalCase) => void;
  onNewClient: () => void;
  onNewCaseForClient?: (client: ClientRecord) => void;
  onOpenScanner: (caseId: string | null) => void;
  onSaveDocChecklist: (caseId: string, next: ClientDocChecklistItem[]) => Promise<void>;
  onSaveLinkedTemplates?: (caseId: string, templateIds: string[]) => Promise<void>;
  onOpenAcervo?: () => void;
  onNotify?: (msg: string) => void;
}

function onlyDigits(v: string) { return (v || '').replace(/\D/g, ''); }

export function ClientsView({
  cases,
  clients = [],
  onEditCase,
  onSelectCase,
  onNewClient,
  onNewCaseForClient,
  onNotify,
}: ClientsViewProps) {
  const [search, setSearch] = useState('');

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byClient = new Map<string, LegalCase[]>();
    const unlinked: LegalCase[] = [];

    for (const c of cases) {
      if (c.clientId) {
        const arr = byClient.get(c.clientId) || [];
        arr.push(c);
        byClient.set(c.clientId, arr);
      } else {
        unlinked.push(c);
      }
    }

    const clientRows = clients.map((client) => {
      const linkedCases = (byClient.get(client.id) || []).sort((a,b)=> (b.updatedAt as any || '').toString().localeCompare((a.updatedAt as any || '').toString()));
      return { client, linkedCases };
    }).sort((a,b)=> (a.client.name||'').localeCompare(b.client.name||'', 'pt-BR'));

    const filteredClients = q
      ? clientRows.filter(({client, linkedCases}) =>
          (client.name||'').toLowerCase().includes(q) ||
          onlyDigits(client.cpf||'').includes(onlyDigits(q)) ||
          linkedCases.some(pc => (pc.processNumber||'').toLowerCase().includes(q) || (pc.clientName||'').toLowerCase().includes(q))
        )
      : clientRows;

    const filteredUnlinked = q
      ? unlinked.filter(c => (c.clientName||'').toLowerCase().includes(q) || onlyDigits(c.clientCpf||'').includes(onlyDigits(q)) || (c.processNumber||'').toLowerCase().includes(q))
      : unlinked;

    return { filteredClients, filteredUnlinked };
  }, [cases, clients, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Clientes Cadastrados</h2>
          <p className="text-sm text-slate-500 mt-1">Um cliente pode ter v?rios processos. Selecione o cliente para ver ou criar processos.</p>
        </div>
        <button type="button" onClick={onNewClient} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          <Plus className="h-4 w-4" /> Cadastrar cliente
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar cliente, CPF ou n? do processo..." className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm bg-white" />
      </div>

      <div className="space-y-4">
        {grouped.filteredClients.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Nenhum cliente cadastrado encontrado.</div>
        )}

        {grouped.filteredClients.map(({client, linkedCases}) => {
          const primaryPhone = (client.phones || []).find(p=>p.isWhatsapp)?.number || client.phone || '';
          const wa = primaryPhone ? buildWhatsAppUrl(primaryPhone, `Ol? ${client.name},`) : '';
          return (
            <div key={client.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="h-9 w-9 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center shrink-0"><User className="h-4 w-4" /></div>
                    <div>
                      <h3 className="font-semibold text-slate-900">{client.name}</h3>
                      <p className="text-xs text-slate-500">CPF: {client.cpf || '?'} ? CEP: {client.cep || '?'} ? Estado civil: {client.maritalStatus || '?'}</p>
                      <p className="text-xs text-slate-500">{client.phone || 'Sem telefone'} {client.address ? `? ${client.address}` : ''}</p>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {wa && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"><WhatsAppIcon className="h-3.5 w-3.5" />WhatsApp</a>}
                  <button type="button" onClick={() => onNewCaseForClient?.(client)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"><Plus className="h-3.5 w-3.5" />Novo processo</button>
                </div>
              </div>

              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-700 mb-2">Processos deste cliente ({linkedCases.length})</p>
                {linkedCases.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">Nenhum processo vinculado. Clique em ?Novo processo? para cadastrar.</div>
                ) : (
                  <div className="space-y-2">
                    {linkedCases.map((proc) => (
                      <div key={proc.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-slate-200 px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{proc.processNumber || 'Sem n?mero'} ? {proc.causeType}</p>
                          <p className="text-xs text-slate-500">{proc.status} {proc.actionType ? `? ${proc.actionType}` : ''}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => onSelectCase(proc)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"><FolderOpen className="h-3.5 w-3.5" />Abrir</button>
                          <button type="button" onClick={() => onEditCase(proc)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" />Editar</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {grouped.filteredUnlinked.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
            <h3 className="font-semibold text-amber-900">Processos sem cliente cadastrado vinculado ({grouped.filteredUnlinked.length})</h3>
            <p className="text-xs text-amber-800 mt-1">Esses processos foram criados antes do cadastro separado. Abra e edite o processo para vincular ao cliente.</p>
            <div className="mt-3 space-y-2">
              {grouped.filteredUnlinked.slice(0,20).map(proc => (
                <div key={proc.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-amber-200 bg-white px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{proc.clientName || 'Sem nome'} ? {proc.processNumber || 'Sem n?mero'}</p>
                    <p className="text-xs text-slate-500">{proc.causeType} ? {proc.status}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => onSelectCase(proc)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"><FolderOpen className="h-3.5 w-3.5" />Abrir</button>
                    <button type="button" onClick={() => onEditCase(proc)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" />Vincular/Editar</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
