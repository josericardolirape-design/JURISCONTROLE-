export interface CodeSnippet {
  id: string;
  title: string;
  filename: string;
  language: string;
  description: string;
  code: string;
}

export const SUPABASE_VERCEL_SNIPPETS: CodeSnippet[] = [
  {
    id: 'sql',
    title: '1. Schema SQL (Supabase)',
    filename: 'supabase/schema.sql',
    language: 'sql',
    description:
      'Execute este script no SQL Editor do Supabase para criar as tabelas de processos e parcelas com Row Level Security (RLS) por usuário autenticado.',
    code: `-- Habilita UUID automático
create extension if not exists "pgcrypto";

-- Tabela de processos / clientes
create table public.cases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null check (char_length(client_name) between 2 and 120),
  client_cpf text not null check (client_cpf ~ '^[0-9]{3}\\.[0-9]{3}\\.[0-9]{3}-[0-9]{2}$'),
  client_address text not null,
  client_phone text default '',
  cause_type text not null,
  process_number text default '',
  court_code text not null default 'TJSP',
  process_url text default '',
  case_value numeric(14, 2) not null default 0 check (case_value >= 0),
  fee_total numeric(14, 2) not null default 0 check (fee_total >= 0),
  down_payment numeric(14, 2) not null default 0 check (down_payment >= 0),
  down_payment_date date,
  down_payment_paid boolean not null default false,
  installment_count integer not null default 0 check (installment_count between 0 and 60),
  status text not null default 'Em andamento',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Tabela de parcelas e sinal com datas de vencimento e alerta
create table public.installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  label text not null,
  kind text not null check (kind in ('sinal', 'parcela')),
  installment_number integer not null default 0,
  amount numeric(14, 2) not null check (amount >= 0),
  due_date date not null,
  paid boolean not null default false,
  paid_at date,
  created_at timestamptz not null default now()
);

-- Índices para consultas rápidas de painel e alertas
create index idx_cases_user_id on public.cases(user_id);
create index idx_installments_user_due on public.installments(user_id, due_date, paid);
create index idx_installments_case_id on public.installments(case_id);

-- Row Level Security (isolamento total dos dados do escritório)
alter table public.cases enable row level security;
alter table public.installments enable row level security;

create policy "Usuário acessa apenas seus casos"
  on public.cases for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Usuário acessa apenas suas parcelas"
  on public.installments for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);`,
  },
  {
    id: 'client',
    title: '2. Cliente Supabase + .env',
    filename: 'src/lib/supabase.ts',
    language: 'typescript',
    description:
      'Instale @supabase/supabase-js e configure as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY localmente e no painel da Vercel.',
    code: `// npm install @supabase/supabase-js
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env ou na Vercel.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/*
  Arquivo .env (local — NÃO commite no Git!):
  VITE_SUPABASE_URL=https://SEU_PROJETO.supabase.co
  VITE_SUPABASE_ANON_KEY=sua_chave_anon_publica
*/`,
  },
  {
    id: 'register',
    title: '3. Cadastro + Parcelas (React + Supabase)',
    filename: 'src/components/CadastroProcessoSupabase.tsx',
    language: 'tsx',
    description:
      'Exemplo completo de gravação de cliente, sinal, geração automática das parcelas e link automático para o tribunal no Supabase.',
    code: `import { useState } from 'react';
import { supabase } from '../lib/supabase';

function gerarLinkProcesso(tribunal: string, numeroCnj: string): string {
  const limpo = numeroCnj.replace(/\\D/g, '');
  if (tribunal === 'TJSP') {
    return \`https://esaj.tjsp.jus.br/cpopg/search.do?cbPesquisa=NUMPROC&dadosConsulta.valorConsultaNuUnificado=\${encodeURIComponent(numeroCnj)}&dadosConsulta.tipoNuProcesso=UNIFICADO\`;
  }
  if (tribunal === 'TJRJ') {
    return \`https://www3.tjrj.jus.br/consultaprocessual/#/consultapublica?numProcessoCNJ=\${limpo}\`;
  }
  if (tribunal === 'TJPE') {
    return \`https://pje.tjpe.jus.br/1g/ConsultaPublica/listView.seam?numeroProcesso=\${encodeURIComponent(numeroCnj)}\`;
  }
  return \`https://www.jusbrasil.com.br/processos/nome/?q=\${encodeURIComponent(numeroCnj)}\`;
}

function somarMeses(dataIso: string, meses: number): string {
  const [ano, mes, dia] = dataIso.split('-').map(Number);
  const d = new Date(ano, mes - 1 + meses, 1);
  const maxDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, maxDia));
  return d.toISOString().slice(0, 10);
}

export function CadastroProcessoSupabase({ onSalvo }: { onSalvo: () => void }) {
  const [clientName, setClientName] = useState('');
  const [clientCpf, setClientCpf] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [causeType, setCauseType] = useState('Cível');
  const [courtCode, setCourtCode] = useState('TJSP');
  const [processNumber, setProcessNumber] = useState('');
  const [caseValue, setCaseValue] = useState(0);
  const [feeTotal, setFeeTotal] = useState(0);
  const [downPayment, setDownPayment] = useState(0);
  const [downPaymentDate, setDownPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [installmentCount, setInstallmentCount] = useState(6);
  const [salvando, setSalvando] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) throw new Error('Faça login antes de cadastrar.');

      const processUrl = gerarLinkProcesso(courtCode, processNumber);

      // 1. Insere o processo
      const { data: createdCase, error: caseErr } = await supabase
        .from('cases')
        .insert({
          user_id: userId,
          client_name: clientName,
          client_cpf: clientCpf,
          client_address: clientAddress,
          cause_type: causeType,
          court_code: courtCode,
          process_number: processNumber,
          process_url: processUrl,
          case_value: caseValue,
          fee_total: feeTotal,
          down_payment: downPayment,
          down_payment_date: downPaymentDate,
          installment_count: installmentCount,
        })
        .select()
        .single();

      if (caseErr) throw caseErr;

      // 2. Gera automaticamente o sinal e as parcelas mensais
      const parcelas: Array<Record<string, unknown>> = [];
      if (downPayment > 0) {
        parcelas.push({
          user_id: userId,
          case_id: createdCase.id,
          label: 'Sinal / Entrada',
          kind: 'sinal',
          installment_number: 0,
          amount: downPayment,
          due_date: downPaymentDate,
          paid: true,
          paid_at: downPaymentDate,
        });
      }

      const saldo = Math.max(0, feeTotal - downPayment);
      const valorParcela = installmentCount > 0 ? Number((saldo / installmentCount).toFixed(2)) : 0;

      for (let i = 1; i <= installmentCount; i++) {
        parcelas.push({
          user_id: userId,
          case_id: createdCase.id,
          label: \`Parcela \${i}/\${installmentCount}\`,
          kind: 'parcela',
          installment_number: i,
          amount: valorParcela,
          due_date: somarMeses(downPaymentDate, i),
          paid: false,
        });
      }

      if (parcelas.length > 0) {
        const { error: instErr } = await supabase.from('installments').insert(parcelas);
        if (instErr) throw instErr;
      }

      onSalvo();
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-xl mx-auto p-4">
      <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Nome completo" required />
      <input value={clientCpf} onChange={(e) => setClientCpf(e.target.value)} placeholder="000.000.000-00" required />
      <input value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} placeholder="Endereço completo" required />
      <select value={causeType} onChange={(e) => setCauseType(e.target.value)}>
        <option>Cível</option>
        <option>Trabalhista</option>
        <option>Família</option>
        <option>Previdenciário</option>
      </select>
      <select value={courtCode} onChange={(e) => setCourtCode(e.target.value)}>
        <option>TJSP</option>
        <option>TJRJ</option>
        <option>TJPE</option>
      </select>
      <input value={processNumber} onChange={(e) => setProcessNumber(e.target.value)} placeholder="Número CNJ" />
      <input type="number" value={caseValue} onChange={(e) => setCaseValue(Number(e.target.value))} placeholder="Valor da causa" />
      <input type="number" value={feeTotal} onChange={(e) => setFeeTotal(Number(e.target.value))} placeholder="Honorários" />
      <input type="number" value={downPayment} onChange={(e) => setDownPayment(Number(e.target.value))} placeholder="Sinal" />
      <input type="date" value={downPaymentDate} onChange={(e) => setDownPaymentDate(e.target.value)} />
      <input type="number" value={installmentCount} onChange={(e) => setInstallmentCount(Number(e.target.value))} placeholder="Qtd. parcelas" />
      <button type="submit" disabled={salvando}>
        {salvando ? 'Salvando...' : 'Salvar processo e gerar parcelas'}
      </button>
    </form>
  );
}`,
  },
  {
    id: 'dashboard',
    title: '4. Painel de Alertas (React + Supabase)',
    filename: 'src/components/PainelControleSupabase.tsx',
    language: 'tsx',
    description:
      'Consulta de parcelas vencidas e próximas do vencimento com baixa em um clique e link direto para o tribunal.',
    code: `import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

interface ParcelaAlerta {
  id: string;
  label: string;
  amount: number;
  due_date: string;
  paid: boolean;
  cases: {
    client_name: string;
    process_number: string;
    process_url: string;
  } | null;
}

export function PainelControleSupabase() {
  const [alertas, setAlertas] = useState<ParcelaAlerta[]>([]);

  async function carregarAlertas() {
    const limite = new Date();
    limite.setDate(limite.getDate() + 7);
    const limiteIso = limite.toISOString().slice(0, 10);

    const { data, error } = await supabase
      .from('installments')
      .select('id, label, amount, due_date, paid, cases ( client_name, process_number, process_url )')
      .eq('paid', false)
      .lte('due_date', limiteIso)
      .order('due_date', { ascending: true });

    if (!error && data) setAlertas(data as unknown as ParcelaAlerta[]);
  }

  async function darBaixa(id: string) {
    const hoje = new Date().toISOString().slice(0, 10);
    await supabase.from('installments').update({ paid: true, paid_at: hoje }).eq('id', id);
    await carregarAlertas();
  }

  useEffect(() => {
    void carregarAlertas();
  }, []);

  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">Alertas de Vencimento (Atrasadas + 7 dias)</h2>
      {alertas.map((item) => {
        const atrasada = item.due_date < new Date().toISOString().slice(0, 10);
        return (
          <div key={item.id} className="border p-4 rounded-lg flex items-center justify-between gap-4">
            <div>
              <p className="font-semibold">{item.cases?.client_name} — {item.label}</p>
              <p className={atrasada ? 'text-red-700 text-sm' : 'text-amber-700 text-sm'}>
                Vencimento: {item.due_date} · R$ {item.amount.toFixed(2)}
              </p>
              {item.cases?.process_url && (
                <a href={item.cases.process_url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline text-sm">
                  Abrir processo automaticamente
                </a>
              )}
            </div>
            <button onClick={() => void darBaixa(item.id)}>Marcar como paga</button>
          </div>
        );
      })}
    </section>
  );
}`,
  },
  {
    id: 'vercel-git',
    title: '5. Deploy no Git e Vercel',
    filename: 'vercel.json',
    language: 'json',
    description:
      'Adicione o vercel.json na raiz para suportar rotas SPA (PC e celular) e siga os comandos Git abaixo para publicar na Vercel.',
    code: `{
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ],
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" }
      ]
    }
  ]
}

/*
  Passo a passo Git + Vercel:

  1. Inicialize o repositório Git:
     git init
     git add .
     git commit -m "Versão inicial JurisControle"
     git branch -M main
     git remote add origin https://github.com/SEU_USUARIO/juriscontrole.git
     git push -u origin main

  2. Na Vercel (vercel.com):
     - Clique em "Add New > Project" e importe o repositório do GitHub.
     - Framework Preset: Vite
     - Build Command: npm run build
     - Output Directory: dist
     - Em "Environment Variables", adicione:
       VITE_SUPABASE_URL
       VITE_SUPABASE_ANON_KEY
     - Clique em "Deploy".

  3. No celular:
     - Abra o link HTTPS gerado pela Vercel no Chrome (Android) ou Safari (iOS).
     - Toque em "Adicionar à tela inicial" para usar como aplicativo!
*/`,
  },
];
