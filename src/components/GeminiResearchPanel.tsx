import { Cpu, Send, Terminal } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import { clientApi } from '../lib/clientApi';

const SAMPLE_PROMPTS = [
  'Check backend health and summarize current Solana network congestion.',
  'Evaluate cross-chain deployment readiness and list all missing requirements.',
  'Explain Uniswap vs TokenPocket classifications in MFNX research (confirming neither is a blockchain).',
  'Request an urgent resolver decision for the research wallet and summarize parameters.',
  'Inspect Ethereum, Arbitrum, and BSC network expansion profiles.',
];

export function GeminiResearchPanel() {
  const [prompt, setPrompt] = useState(SAMPLE_PROMPTS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    configured: boolean;
    model: string;
    answer: string;
    toolsCalled: Array<{ name: string; args: Record<string, unknown> }>;
    disclaimer: string;
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await clientApi.askGeminiResearch(prompt.trim());
      setResult(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run Gemini research query.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-blue-400" />
              <h1 className="text-lg font-semibold text-slate-100">
                Gemini Function-Calling Research Analyst
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Server-side @google/genai · Strictly restricted to 14 read-only & resolver-decision Xano tools · Zero secret exposure
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">Model: gemini-4-hydrogen</span>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-300">Research Query Presets</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setPrompt(sample)}
                className="text-left rounded-lg border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs text-slate-300 hover:border-blue-500/50 hover:text-slate-100 transition-colors"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask Gemini to inspect Xano health, Solana network status, MFNX journey, cross-chain readiness, or Uniswap/TokenPocket research..."
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] p-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs text-slate-500">
              Disabled actions: reward claims, bridge/swap execution, DB/maintenance mutations, BI exports.
            </span>
            <button
              type="submit"
              disabled={loading || prompt.trim().length < 2}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-4 w-4" />
              {loading ? 'Calling Xano Research Tools...' : 'Run Research Query'}
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">
            {error}
          </div>
        )}
      </section>

      {result && (
        <section className="rounded-xl border border-slate-800 bg-[#111723] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
              <Terminal className="h-4 w-4 text-emerald-400" />
              <span>Executed Server Tools ({result.toolsCalled.length})</span>
            </div>
            <span className="text-xs font-mono text-slate-400">{result.model}</span>
          </div>

          {result.toolsCalled.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {result.toolsCalled.map((t, idx) => (
                <div
                  key={`${t.name}-${idx}`}
                  className="rounded-md border border-slate-800 bg-[#0B0F17] px-3 py-2 text-xs font-mono"
                >
                  <span className="text-blue-400">{t.name}</span>
                  {Object.keys(t.args).length > 0 && (
                    <span className="block text-[11px] text-slate-500 mt-0.5 truncate">
                      {JSON.stringify(t.args)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="rounded-lg border border-slate-800/80 bg-[#0B0F17] p-4">
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-200">
              {result.answer}
            </pre>
          </div>

          <p className="text-xs text-slate-500">
            {result.disclaimer || APP_CONFIG.disclaimers.investment}
          </p>
        </section>
      )}
    </div>
  );
}
