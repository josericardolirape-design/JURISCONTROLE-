import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { SUPABASE_VERCEL_SNIPPETS } from '../lib/supabaseGuideTemplates';

export function SupabaseGuideView() {
  const [selectedId, setSelectedId] = useState(SUPABASE_VERCEL_SNIPPETS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const active =
    SUPABASE_VERCEL_SNIPPETS.find((s) => s.id === selectedId) ?? SUPABASE_VERCEL_SNIPPETS[0];

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(active.code);
      setCopiedId(active.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore restricted clipboard errors
    }
  }

  function handleDownload() {
    const blob = new Blob([active.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = active.filename.split('/').pop() || 'codigo.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Configuração de Supabase, Git e Vercel
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed max-w-3xl mt-1">
            Siga a divisão de contas abaixo para publicar seu aplicativo em HTTPS (PC e celular) usando suas duas contas Google.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50 space-y-1">
            <p className="font-semibold text-slate-900">1. Supabase + Google Drive</p>
            <p className="font-mono text-blue-700 break-all">conceicaoneryadv@gmail.com</p>
            <p className="text-slate-600 leading-relaxed">
              Crie o projeto no Supabase, rode o script SQL abaixo e copie a URL e a chave anon public. As digitalizações usam o Drive desta conta.
            </p>
          </div>
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50 space-y-1">
            <p className="font-semibold text-slate-900">2. Git / GitHub</p>
            <p className="font-mono text-blue-700 break-all">jose.ricardolirape@gmail.com</p>
            <p className="text-slate-600 leading-relaxed">
              Crie o repositório privado ou público no GitHub e envie os arquivos do projeto usando os comandos da aba 5.
            </p>
          </div>
          <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50 space-y-1">
            <p className="font-semibold text-slate-900">3. Vercel (Deploy)</p>
            <p className="font-mono text-blue-700 break-all">jose.ricardolirape@gmail.com</p>
            <p className="text-slate-600 leading-relaxed">
              Importe o repositório do GitHub, cadastre as variáveis do Supabase em Environment Variables e clique em Deploy.
            </p>
          </div>
        </div>
      </div>

      {/* Seletor de arquivos */}
      <div className="overflow-x-auto">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {SUPABASE_VERCEL_SNIPPETS.map((snippet) => (
            <button
              key={snippet.id}
              type="button"
              onClick={() => setSelectedId(snippet.id)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active.id === snippet.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {snippet.title}
            </button>
          ))}
        </div>
      </div>

      {/* Bloco de código */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs font-semibold text-blue-700">{active.filename}</p>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">{active.description}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === active.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Baixar
            </button>
          </div>
        </div>

        <pre className="p-5 bg-slate-950 text-slate-100 text-xs leading-relaxed font-mono overflow-x-auto max-h-[540px]">
          <code>{active.code}</code>
        </pre>
      </section>
    </div>
  );
}
