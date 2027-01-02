import { useMemo, useState } from 'react';
import { Pencil, Plus, Save, Search, Trash2, User, X } from 'lucide-react';
import { SCHEMA_LIMITS, MARITAL_STATUSES, type ClientRecord, type LegalCase, type MaritalStatus } from '../types/legal';

interface Props {
  clients: ClientRecord[];
  cases: LegalCase[];
  onCreate: (input: any) => Promise<void>;
  onUpdate: (id: string, input: any) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const empty = {
  name: '',
  cpf: '',
  maritalStatus: '' as MaritalStatus | '',
  cep: '',
  address: '',
  phone: '',
  notes: '',
};

function onlyDigits(v: string) { return v.replace(/\D/g, ''); }
function formatCpf(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  const p1 = d.slice(0,3); const p2 = d.slice(3,6); const p3 = d.slice(6,9); const p4 = d.slice(9,11);
  if (d.length <= 3) return p1;
  if (d.length <= 6) return `${p1}.${p2}`;
  if (d.length <= 9) return `${p1}.${p2}.${p3}`;
  return `${p1}.${p2}.${p3}-${p4}`;
}
function formatCep(v: string) {
  const d = onlyDigits(v).slice(0,8);
  if (d.length <= 5) return d;
  return `${d.slice(0,5)}-${d.slice(5)}`;
}
function formatPhone(v: string) {
  const d = onlyDigits(v).slice(0,11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}
function isValidCep(v: string) { return /^$|^\d{5}-?\d{3}$/.test(v.trim()); }

export function ClientRegisterView({ clients, cases, onCreate, onUpdate, onDelete }: Props) {
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = [...clients].sort((a,b)=> (a.name||'').localeCompare(b.name||'', 'pt-BR'));
    if (!q) return base;
    return base.filter(c => (c.name||'').toLowerCase().includes(q) || onlyDigits(c.cpf||'').includes(onlyDigits(q)));
  }, [clients, search]);

  const casesByClientId = useMemo(() => {
    const map = new Map<string, LegalCase[]>();
    for (const c of cases) {
      const key = c.clientId || '';
      if (!key) continue;
      const arr = map.get(key) || [];
      arr.push(c);
      map.set(key, arr);
    }
    return map;
  }, [cases]);

  function startEdit(c: ClientRecord) {
    setEditingId(c.id);
    setForm({
      name: c.name || '',
      cpf: c.cpf || '',
      maritalStatus: (c.maritalStatus || '') as any,
      cep: c.cep || '',
      address: c.address || '',
      phone: c.phone || '',
      notes: c.notes || '',
    });
    setError(null);
  }

  function reset() {
    setEditingId(null);
    setForm(empty);
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < SCHEMA_LIMITS.MIN_CLIENT_NAME) {
      setError('Informe o nome do cliente.');
      return;
    }
    if (form.cep && !isValidCep(form.cep)) {
      setError('CEP inv?lido. Use o formato 00000-000.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        cpf: formatCpf(form.cpf),
        cep: formatCep(form.cep),
        phone: formatPhone(form.phone),
        phones: form.phone ? [{ label: 'Principal', number: formatPhone(form.phone), isWhatsapp: true }] : [],
      };
      if (editingId) await onUpdate(editingId, payload);
      else await onCreate(payload);
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Cadastrar Clientes</h2>
        <p className="text-sm text-slate-500 mt-1">Cadastre os dados do cliente uma vez e reutilize em v?rios processos, recibos e documentos.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2"><User className="h-4 w-4 text-blue-600" />{editingId ? 'Editar cliente' : 'Novo cliente'}</h3>
            {editingId && <button type="button" onClick={reset} className="text-xs text-slate-500 hover:text-slate-700 inline-flex items-center gap-1"><X className="h-3.5 w-3.5" />Cancelar edi??o</button>}
          </div>

          {error && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</div>}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Nome completo *</label>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} maxLength={SCHEMA_LIMITS.MAX_CLIENT_NAME} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">CPF</label>
              <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.cpf} onChange={e=>setForm({...form,cpf:formatCpf(e.target.value)})} placeholder="000.000.000-00" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Estado civil</label>
              <select className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white" value={form.maritalStatus} onChange={e=>setForm({...form,maritalStatus:e.target.value as any})}>
                <option value="">Selecione</option>
                {MARITAL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">CEP (v?lido)</label>
              <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.cep} onChange={e=>setForm({...form,cep:formatCep(e.target.value)})} placeholder="00000-000" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Telefone / WhatsApp</label>
              <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.phone} onChange={e=>setForm({...form,phone:formatPhone(e.target.value)})} placeholder="(00) 00000-0000" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Endere?o</label>
            <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.address} onChange={e=>setForm({...form,address:e.target.value})} maxLength={SCHEMA_LIMITS.MAX_ADDRESS} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Observa??es</label>
            <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[80px]" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} maxLength={SCHEMA_LIMITS.MAX_NOTES} />
          </div>

          <button disabled={saving} type="submit" className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
            <Save className="h-4 w-4" />{saving ? 'Salvando...' : editingId ? 'Salvar altera??es' : 'Cadastrar cliente'}
          </button>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="font-semibold text-slate-900">Clientes cadastrados</h3>
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm" placeholder="Buscar por nome ou CPF..." value={search} onChange={e=>setSearch(e.target.value)} />
            </div>
          </div>

          <div className="space-y-3 max-h-[680px] overflow-auto pr-1">
            {filtered.length === 0 && <p className="text-sm text-slate-500">Nenhum cliente cadastrado.</p>}
            {filtered.map(c => {
              const linked = casesByClientId.get(c.id) || [];
              return (
                <div key={c.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">CPF: {c.cpf || '?'} ? CEP: {c.cep || '?'} ? Estado civil: {c.maritalStatus || '?'}</p>
                      <p className="text-xs text-slate-500">{c.phone || 'Sem telefone'} {c.address ? `? ${c.address}` : ''}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={()=>startEdit(c)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-600" title="Editar"><Pencil className="h-4 w-4" /></button>
                      <button type="button" onClick={()=>{ if(confirm(`Remover cliente "${c.name}"?`)) onDelete(c.id); }} className="p-2 rounded-lg hover:bg-red-50 text-red-600" title="Excluir"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                  <div className="mt-3">
                    <p className="text-xs font-medium text-slate-700">Processos vinculados ({linked.length})</p>
                    {linked.length === 0 ? (
                      <p className="text-xs text-slate-400 mt-1">Nenhum processo vinculado ainda.</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {linked.slice(0,5).map(proc => (
                          <li key={proc.id} className="text-xs text-slate-600">? {proc.processNumber || 'Sem n?mero'} ? {proc.causeType} ({proc.status})</li>
                        ))}
                        {linked.length > 5 && <li className="text-xs text-slate-400">+ {linked.length - 5} processo(s)</li>}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
