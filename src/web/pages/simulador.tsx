import { useEffect, useState, useCallback, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// ─── tipos ─────────────────────────────────────────────────────────────────────

type SimType = "CENARIO_ELEITORAL" | "OPINIAO_PUBLICA" | "COMUNICACAO" | "GESTAO_CRISE" | "DEBATE" | "CUSTOM";
type SimStatus = "DRAFT" | "RUNNING" | "DONE" | "ERROR";
type CtxType = "TEXT" | "URL" | "DOCUMENT" | "VIDEO" | "CANDIDATE" | "DATA";

interface SimSession {
  id: string;
  title: string;
  description?: string;
  type: SimType;
  status: SimStatus;
  customPrompt?: string;
  createdAt: string | number;
  updatedAt: string | number;
}

interface SimContext {
  id: string;
  sessionId: string;
  contextType: CtxType;
  label: string;
  content: string;
  candidateId?: string;
  orderIndex: number;
}

interface SimResult {
  id: string;
  sessionId: string;
  agentRole: string;
  agentPersona?: string;
  content: string;
  roundIndex: number;
  createdAt: string | number;
}

interface SessionDetail extends SimSession {
  contexts: SimContext[];
  results: SimResult[];
}

interface Candidacy {
  id: string;
  personName?: string;
  partyAcronym?: string;
  officeName?: string;
}

// ─── constantes ────────────────────────────────────────────────────────────────

const SIM_TYPE_LABELS: Record<SimType, string> = {
  CENARIO_ELEITORAL: "Cenário Eleitoral",
  OPINIAO_PUBLICA: "Opinião Pública",
  COMUNICACAO: "Estratégia de Comunicação",
  GESTAO_CRISE: "Gestão de Crise",
  DEBATE: "Simulação de Debate",
  CUSTOM: "Simulação Livre",
};

const SIM_TYPE_ICONS: Record<SimType, string> = {
  CENARIO_ELEITORAL: "◎",
  OPINIAO_PUBLICA: "◉",
  COMUNICACAO: "◈",
  GESTAO_CRISE: "⚠",
  DEBATE: "◑",
  CUSTOM: "⬡",
};

const SIM_TYPE_DESCS: Record<SimType, string> = {
  CENARIO_ELEITORAL: "Projeção de votos, segundo turno e riscos eleitorais",
  OPINIAO_PUBLICA: "Reação de diferentes perfis de eleitor ao candidato ou mensagem",
  COMUNICACAO: "Posicionamento, mensagens-chave e estratégia de campanha",
  GESTAO_CRISE: "Plano de resposta a crises, escândalos e ataques",
  DEBATE: "Candidatos defendem posições sobre temas do contexto",
  CUSTOM: "Prompt personalizado — análise livre",
};

const CTX_TYPE_LABELS: Record<CtxType, string> = {
  TEXT: "Texto",
  URL: "URL",
  DOCUMENT: "Documento",
  VIDEO: "Vídeo",
  CANDIDATE: "Candidato",
  DATA: "Dados",
};

const CTX_TYPE_ICONS: Record<CtxType, string> = {
  TEXT: "◧",
  URL: "⬡",
  DOCUMENT: "▣",
  VIDEO: "▶",
  CANDIDATE: "◉",
  DATA: "◈",
};

const STATUS_COLORS: Record<SimStatus, string> = {
  DRAFT: "text-green-700 border-green-900/40",
  RUNNING: "text-yellow-400 border-yellow-700",
  DONE: "text-green-400 border-green-600",
  ERROR: "text-red-400 border-red-800",
};

const AGENT_COLORS = [
  "border-l-green-500 bg-green-900/10",
  "border-l-cyan-500 bg-cyan-900/10",
  "border-l-yellow-500 bg-yellow-900/10",
  "border-l-purple-500 bg-purple-900/10",
  "border-l-orange-500 bg-orange-900/10",
];

function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDateTime = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleString("pt-BR") : "—"; };

// ─── componente principal ──────────────────────────────────────────────────────

export default function Simulador() {
  const [sessions, setSessions] = useState<SimSession[]>([]);
  const [selected, setSelected] = useState<SessionDetail | null>(null);
  const [candidacies, setCandidacies] = useState<Candidacy[]>([]);
  const [loading, setLoading] = useState(false);

  // form nova sessão
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newType, setNewType] = useState<SimType>("CENARIO_ELEITORAL");
  const [newCustomPrompt, setNewCustomPrompt] = useState("");
  const [savingSession, setSavingSession] = useState(false);

  // form contexto
  const [showCtxForm, setShowCtxForm] = useState(false);
  const [ctxType, setCtxType] = useState<CtxType>("TEXT");
  const [ctxLabel, setCtxLabel] = useState("");
  const [ctxContent, setCtxContent] = useState("");
  const [ctxCandidateId, setCtxCandidateId] = useState("");
  const [savingCtx, setSavingCtx] = useState(false);

  // streaming
  const [isRunning, setIsRunning] = useState(false);
  const [streamingAgents, setStreamingAgents] = useState<Record<string, string>>({});
  const [activeAgentIndex, setActiveAgentIndex] = useState<number>(-1);
  const streamAbortRef = useRef<AbortController | null>(null);

  // tab resultados
  const [resultsTab, setResultsTab] = useState<"live" | "history">("live");
  const [historyRound, setHistoryRound] = useState<number | null>(null);

  // ─── fetch ──────────────────────────────────────────────────────────────────

  const fetchSessions = useCallback(async () => {
    const r = await fetch("/api/simulator/sessions");
    if (r.ok) setSessions(await r.json());
  }, []);

  const fetchSession = useCallback(async (id: string) => {
    const r = await fetch(`/api/simulator/sessions/${id}`);
    if (r.ok) {
      const data = await r.json();
      setSelected(data);
      // Set history to latest round
      if (data.results?.length > 0) {
        const maxRound = Math.max(...data.results.map((r: SimResult) => r.roundIndex));
        setHistoryRound(maxRound);
      }
    }
  }, []);

  useEffect(() => {
    fetchSessions();
    fetch("/api/candidacies").then(r => r.ok ? r.json() : []).then(setCandidacies).catch(() => {});
  }, [fetchSessions]);

  // ─── create session ──────────────────────────────────────────────────────────

  const createSession = async () => {
    if (!newTitle.trim()) return;
    setSavingSession(true);
    const r = await fetch("/api/simulator/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle, description: newDesc, type: newType, customPrompt: newCustomPrompt }),
    });
    if (r.ok) {
      const session = await r.json();
      setSessions(prev => [session, ...prev]);
      setShowNewForm(false);
      setNewTitle(""); setNewDesc(""); setNewType("CENARIO_ELEITORAL"); setNewCustomPrompt("");
      fetchSession(session.id);
    }
    setSavingSession(false);
  };

  const deleteSession = async (id: string) => {
    if (!confirm("Remover esta sessão?")) return;
    await fetch(`/api/simulator/sessions/${id}`, { method: "DELETE" });
    setSessions(prev => prev.filter(s => s.id !== id));
    if (selected?.id === id) setSelected(null);
  };

  // ─── add context ────────────────────────────────────────────────────────────

  const addContext = async () => {
    if (!selected || !ctxLabel.trim()) return;
    setSavingCtx(true);
    const body: Record<string, string> = {
      contextType: ctxType,
      label: ctxLabel,
      content: ctxType === "CANDIDATE" ? ctxCandidateId : ctxContent,
    };
    if (ctxType === "CANDIDATE" && ctxCandidateId) body.candidateId = ctxCandidateId;
    const r = await fetch(`/api/simulator/sessions/${selected.id}/context`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      await fetchSession(selected.id);
      setShowCtxForm(false);
      setCtxLabel(""); setCtxContent(""); setCtxCandidateId(""); setCtxType("TEXT");
    }
    setSavingCtx(false);
  };

  const removeContext = async (ctxId: string) => {
    if (!selected) return;
    await fetch(`/api/simulator/sessions/${selected.id}/context/${ctxId}`, { method: "DELETE" });
    setSelected(prev => prev ? { ...prev, contexts: prev.contexts.filter(c => c.id !== ctxId) } : prev);
  };

  // ─── run simulation ─────────────────────────────────────────────────────────

  const runSimulation = async () => {
    if (!selected || isRunning) return;
    setIsRunning(true);
    setStreamingAgents({});
    setActiveAgentIndex(-1);
    setResultsTab("live");

    const abort = new AbortController();
    streamAbortRef.current = abort;

    try {
      const r = await fetch(`/api/simulator/sessions/${selected.id}/run`, {
        method: "POST",
        signal: abort.signal,
      });
      if (!r.ok || !r.body) { setIsRunning(false); return; }

      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));
            if (event.type === "agent_start") {
              setActiveAgentIndex(event.agentIndex);
              setStreamingAgents(prev => ({ ...prev, [event.agentRole]: "" }));
            } else if (event.type === "chunk") {
              setStreamingAgents(prev => ({
                ...prev,
                [event.agentRole]: (prev[event.agentRole] ?? "") + event.content,
              }));
            } else if (event.type === "simulation_done") {
              await fetchSession(selected.id);
              setHistoryRound(event.roundIndex);
              setResultsTab("history");
            }
          } catch { /* noop */ }
        }
      }
    } catch (e: unknown) {
      if ((e as Error).name !== "AbortError") console.error(e);
    } finally {
      setIsRunning(false);
      setActiveAgentIndex(-1);
    }
  };

  const stopSimulation = () => {
    streamAbortRef.current?.abort();
    setIsRunning(false);
  };

  // ─── derived (antes de exportPDF para evitar use-before-declare) ────────────

  const rounds = selected ? [...new Set(selected.results.map(r => r.roundIndex))].sort((a, b) => b - a) : [];
  const currentRoundResults = selected?.results.filter(r => r.roundIndex === historyRound) ?? [];

  // ─── export PDF ─────────────────────────────────────────────────────────────

  const exportPDF = useCallback(() => {
    if (!selected || currentRoundResults.length === 0) return;

    const mdToHtml = (text: string) => text
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      // headings
      .replace(/^### (.+)$/gm, "<h3>$1</h3>")
      .replace(/^## (.+)$/gm, "<h2>$1</h2>")
      .replace(/^# (.+)$/gm, "<h1>$1</h1>")
      // bold + italic
      .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      // hr
      .replace(/^---+$/gm, "<hr>")
      // unordered lists
      .replace(/^[-*] (.+)$/gm, "<li>$1</li>")
      .replace(/(<li>.*<\/li>\n?)+/gs, (m) => `<ul>${m}</ul>`)
      // ordered lists
      .replace(/^\d+\. (.+)$/gm, "<li>$1</li>")
      // paragraphs
      .replace(/\n{2,}/g, "</p><p>")
      .replace(/^(?!<[hul])(.+)$/gm, (m) => m.trim() ? m : "")
      .replace(/^(.+)$/, "<p>$1</p>");

    const agentsHtml = currentRoundResults.map((r, i) => {
      const label = r.agentRole.replace(/_/g, " ");
      const colors = ["#22c55e", "#06b6d4", "#eab308", "#a855f7", "#f97316"];
      const color = colors[i % colors.length];
      return `
        <div class="agent-card" style="border-left-color: ${color}">
          <div class="agent-header">
            <span class="agent-role" style="color: ${color}">${label}</span>
            <span class="agent-time">${fmtDateTime(r.createdAt)}</span>
          </div>
          ${r.agentPersona ? `<p class="agent-persona">${r.agentPersona}</p>` : ""}
          <div class="agent-content">${mdToHtml(r.content)}</div>
        </div>`;
    }).join("");

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Simulador — ${selected.title}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Courier New', monospace; background: #fff; color: #1a1a1a; padding: 32px 40px; font-size: 11px; line-height: 1.6; }
    .header { border-bottom: 2px solid #1a1a1a; padding-bottom: 16px; margin-bottom: 24px; }
    .header-brand { font-size: 10px; letter-spacing: 4px; text-transform: uppercase; color: #666; margin-bottom: 6px; }
    .header-title { font-size: 20px; font-weight: bold; letter-spacing: 1px; color: #111; margin-bottom: 4px; }
    .header-meta { font-size: 10px; color: #555; display: flex; gap: 20px; flex-wrap: wrap; margin-top: 8px; }
    .header-meta span { background: #f0f0f0; padding: 2px 8px; border: 1px solid #ddd; }
    .agent-card { margin-bottom: 28px; border-left: 3px solid #333; padding-left: 16px; padding-top: 4px; page-break-inside: avoid; }
    .agent-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
    .agent-role { font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 2px; }
    .agent-time { font-size: 9px; color: #999; }
    .agent-persona { font-size: 10px; color: #777; font-style: italic; margin-bottom: 10px; padding: 6px 10px; background: #f9f9f9; border: 1px solid #eee; }
    .agent-content { font-size: 11px; color: #222; line-height: 1.7; }
    .agent-content h1 { font-size: 14px; font-weight: bold; margin: 12px 0 6px; text-transform: uppercase; letter-spacing: 1px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
    .agent-content h2 { font-size: 12px; font-weight: bold; margin: 10px 0 4px; text-transform: uppercase; letter-spacing: 0.5px; }
    .agent-content h3 { font-size: 11px; font-weight: bold; margin: 8px 0 3px; }
    .agent-content p { margin-bottom: 8px; }
    .agent-content ul, .agent-content ol { padding-left: 20px; margin-bottom: 8px; }
    .agent-content li { margin-bottom: 3px; }
    .agent-content strong { font-weight: bold; color: #111; }
    .agent-content em { font-style: italic; color: #444; }
    .agent-content hr { border: none; border-top: 1px solid #ddd; margin: 12px 0; }
    .divider { border-top: 1px solid #eee; margin: 20px 0; }
    .footer { margin-top: 32px; padding-top: 12px; border-top: 2px solid #1a1a1a; font-size: 9px; color: #999; text-align: center; letter-spacing: 2px; text-transform: uppercase; }
    @media print {
      body { padding: 0; }
      .agent-card { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-brand">POLITIKOS — SIMULADOR ELEITORAL</div>
    <div class="header-title">${selected.title}</div>
    ${selected.description ? `<div style="font-size:11px;color:#555;margin-top:4px">${selected.description}</div>` : ""}
    <div class="header-meta">
      <span>TIPO: ${SIM_TYPE_LABELS[selected.type]}</span>
      <span>EXECUÇÃO: #${(historyRound ?? 0) + 1}</span>
      <span>AGENTES: ${currentRoundResults.length}</span>
      <span>GERADO: ${new Date().toLocaleString("pt-BR")}</span>
    </div>
  </div>
  ${agentsHtml}
  <div class="footer">POLITIKOS INTEL — DOCUMENTO GERADO AUTOMATICAMENTE POR IA — USO INTERNO</div>
</body>
</html>`;

    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); }, 400);
  }, [selected, currentRoundResults, historyRound]);

  // ─── render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-[calc(100vh-56px)] overflow-hidden">
      {/* ── Coluna 1: lista de sessões ───────────────────────── */}
      <div className="w-64 flex-shrink-0 border-r border-green-900/30 flex flex-col bg-[#080d08]">
        <div className="px-3 py-2.5 border-b border-green-900/20">
          <div className="font-rajdhani text-[11px] font-bold text-green-600 tracking-widest">SESSÕES</div>
          <div className="font-mono-mil text-[10px] text-green-800">{sessions.length} SIMULAÇÕES</div>
        </div>

        <div className="p-2">
          <button
            onClick={() => setShowNewForm(true)}
            className="w-full mil-btn text-[10px] py-1.5 flex items-center justify-center gap-1.5"
          >
            <span>+</span> NOVA SESSÃO
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
          {sessions.map(s => (
            <div
              key={s.id}
              onClick={() => { setLoading(true); fetchSession(s.id).finally(() => setLoading(false)); }}
              className={`cursor-pointer p-2 border transition-all group ${selected?.id === s.id
                ? "border-green-600/60 bg-green-900/15"
                : "border-green-900/20 hover:border-green-800/50 hover:bg-green-900/8"
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <div className="flex-1 min-w-0">
                  <div className="font-mono-mil text-[10px] text-green-500 truncate">{SIM_TYPE_ICONS[s.type]} {s.title}</div>
                  <div className={`font-mono-mil text-[9px] border px-1 inline-block mt-0.5 ${STATUS_COLORS[s.status]}`}>
                    {s.status}
                  </div>
                </div>
                <button
                  onClick={e => { e.stopPropagation(); deleteSession(s.id); }}
                  className="opacity-0 group-hover:opacity-100 text-red-800 hover:text-red-500 text-[10px] font-bold transition-opacity"
                >✕</button>
              </div>
              <div className="font-mono-mil text-[9px] text-green-800 mt-0.5 truncate">
                {SIM_TYPE_LABELS[s.type]}
              </div>
            </div>
          ))}
          {sessions.length === 0 && (
            <div className="font-mono-mil text-[10px] text-green-900 text-center py-8">
              Nenhuma sessão ainda
            </div>
          )}
        </div>
      </div>

      {/* ── Modal: Nova sessão ───────────────────────────────── */}
      {showNewForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
          <div className="w-[480px] bg-[#080d08] border border-green-700/50 p-5 space-y-4">
            <div className="font-rajdhani text-lg font-bold text-green-400 tracking-widest">⟁ NOVA SESSÃO</div>

            <div className="space-y-1">
              <label className="mil-label">TÍTULO</label>
              <input className="mil-input w-full" value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Ex: Cenário Presidencial 2026" />
            </div>

            <div className="space-y-1">
              <label className="mil-label">DESCRIÇÃO (opcional)</label>
              <textarea className="mil-input w-full h-16 resize-none" value={newDesc} onChange={e => setNewDesc(e.target.value)} />
            </div>

            <div className="space-y-1">
              <label className="mil-label">TIPO DE SIMULAÇÃO</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(Object.keys(SIM_TYPE_LABELS) as SimType[]).map(t => (
                  <button
                    key={t}
                    onClick={() => setNewType(t)}
                    className={`p-2 border text-left transition-all ${newType === t
                      ? "border-green-500 bg-green-900/20"
                      : "border-green-900/30 hover:border-green-800/60"}`}
                  >
                    <div className="font-mono-mil text-[10px] text-green-400">{SIM_TYPE_ICONS[t]} {SIM_TYPE_LABELS[t]}</div>
                    <div className="font-mono-mil text-[9px] text-green-800 mt-0.5 leading-tight">{SIM_TYPE_DESCS[t]}</div>
                  </button>
                ))}
              </div>
            </div>

            {newType === "CUSTOM" && (
              <div className="space-y-1">
                <label className="mil-label">PROMPT PERSONALIZADO</label>
                <textarea
                  className="mil-input w-full h-20 resize-none"
                  value={newCustomPrompt}
                  onChange={e => setNewCustomPrompt(e.target.value)}
                  placeholder="Descreva o que deseja simular..."
                />
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button onClick={createSession} disabled={savingSession || !newTitle.trim()} className="mil-btn flex-1">
                {savingSession ? "CRIANDO..." : "▶ CRIAR SESSÃO"}
              </button>
              <button onClick={() => setShowNewForm(false)} className="mil-btn-secondary px-4">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Coluna 2 + 3: configuração + resultados ──────────── */}
      {selected ? (
        <div className="flex-1 flex overflow-hidden">
          {/* Coluna 2: configuração */}
          <div className="w-80 flex-shrink-0 border-r border-green-900/30 flex flex-col overflow-y-auto">
            <div className="px-3 py-2.5 border-b border-green-900/20">
              <div className="font-rajdhani text-sm font-bold text-green-400 tracking-wider truncate">
                {SIM_TYPE_ICONS[selected.type]} {selected.title}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className={`font-mono-mil text-[9px] border px-1.5 py-0.5 ${STATUS_COLORS[selected.status]}`}>
                  {selected.status}
                </span>
                <span className="font-mono-mil text-[9px] text-green-700">
                  {SIM_TYPE_LABELS[selected.type]}
                </span>
              </div>
            </div>

            {/* Contextos */}
            <div className="px-3 py-2 border-b border-green-900/20">
              <div className="flex items-center justify-between mb-2">
                <div className="font-rajdhani text-[11px] font-bold text-green-600 tracking-widest">CONTEXTO</div>
                <button onClick={() => setShowCtxForm(true)} className="font-mono-mil text-[10px] text-green-600 hover:text-green-400 transition-colors">
                  + ADICIONAR
                </button>
              </div>

              <div className="space-y-1">
                {selected.contexts.map(ctx => (
                  <div key={ctx.id} className="flex items-start gap-2 group p-1.5 border border-green-900/20 hover:border-green-900/40">
                    <span className="font-mono-mil text-[11px] text-green-600 mt-0.5 flex-shrink-0">{CTX_TYPE_ICONS[ctx.contextType]}</span>
                    <div className="flex-1 min-w-0">
                      <div className="font-mono-mil text-[10px] text-green-400 truncate">{ctx.label}</div>
                      <div className="font-mono-mil text-[9px] text-green-800 truncate">
                        {CTX_TYPE_LABELS[ctx.contextType]} — {ctx.content.slice(0, 60)}{ctx.content.length > 60 ? "..." : ""}
                      </div>
                    </div>
                    <button
                      onClick={() => removeContext(ctx.id)}
                      className="opacity-0 group-hover:opacity-100 text-red-800 hover:text-red-500 text-[10px] font-bold transition-opacity flex-shrink-0"
                    >✕</button>
                  </div>
                ))}
                {selected.contexts.length === 0 && (
                  <div className="font-mono-mil text-[10px] text-green-900 text-center py-4 border border-dashed border-green-900/20">
                    Nenhum contexto adicionado
                  </div>
                )}
              </div>
            </div>

            {/* Dica de agentes */}
            <div className="px-3 py-2 border-b border-green-900/20">
              <div className="font-rajdhani text-[11px] font-bold text-green-600 tracking-widest mb-1.5">AGENTES</div>
              {selected.type === "DEBATE" ? (
                <div className="font-mono-mil text-[9px] text-green-800 leading-relaxed">
                  Agentes gerados a partir dos candidatos no contexto. Adicione contextos do tipo CANDIDATO.
                </div>
              ) : (
                <AgentList type={selected.type} />
              )}
            </div>

            {/* Botão executar */}
            <div className="px-3 py-3 mt-auto border-t border-green-900/20">
              {isRunning ? (
                <button onClick={stopSimulation} className="w-full py-2 font-rajdhani text-[11px] font-bold tracking-widest border border-yellow-700 text-yellow-400 bg-yellow-900/10 hover:bg-yellow-900/20 transition-all">
                  ◼ PARAR SIMULAÇÃO
                </button>
              ) : (
                <button
                  onClick={runSimulation}
                  disabled={selected.contexts.length === 0}
                  className="w-full py-2.5 font-rajdhani text-[12px] font-bold tracking-widest border border-green-600 text-green-400 bg-green-900/15 hover:bg-green-900/25 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  ▶ EXECUTAR SIMULAÇÃO
                </button>
              )}
              {selected.contexts.length === 0 && (
                <div className="font-mono-mil text-[9px] text-green-900 text-center mt-1.5">
                  Adicione ao menos um contexto
                </div>
              )}
              {rounds.length > 0 && (
                <div className="font-mono-mil text-[9px] text-green-800 text-center mt-1.5">
                  {rounds.length} execução(ões) anteriores
                </div>
              )}
            </div>
          </div>

          {/* Modal: Adicionar contexto */}
          {showCtxForm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
              <div className="w-[440px] bg-[#080d08] border border-green-700/50 p-5 space-y-3">
                <div className="font-rajdhani text-base font-bold text-green-400 tracking-widest">+ ADICIONAR CONTEXTO</div>

                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(CTX_TYPE_LABELS) as CtxType[]).map(t => (
                    <button
                      key={t}
                      onClick={() => setCtxType(t)}
                      className={`py-1.5 border font-mono-mil text-[10px] transition-all ${ctxType === t
                        ? "border-green-500 text-green-400 bg-green-900/20"
                        : "border-green-900/30 text-green-800 hover:border-green-800/50"}`}
                    >
                      {CTX_TYPE_ICONS[t]} {CTX_TYPE_LABELS[t]}
                    </button>
                  ))}
                </div>

                <div className="space-y-1">
                  <label className="mil-label">LABEL / TÍTULO</label>
                  <input className="mil-input w-full" value={ctxLabel} onChange={e => setCtxLabel(e.target.value)} placeholder="Ex: Dados da pesquisa Datafolha" />
                </div>

                {ctxType === "CANDIDATE" ? (
                  <div className="space-y-1">
                    <label className="mil-label">CANDIDATO</label>
                    <select className="mil-input w-full" value={ctxCandidateId} onChange={e => setCtxCandidateId(e.target.value)}>
                      <option value="">Selecione...</option>
                      {candidacies.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.personName ?? c.id} ({c.partyAcronym ?? "—"}) — {c.officeName ?? "—"}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="mil-label">
                      {ctxType === "URL" ? "URL" : ctxType === "VIDEO" ? "URL DO VÍDEO" : "CONTEÚDO"}
                    </label>
                    <textarea
                      className="mil-input w-full h-28 resize-none"
                      value={ctxContent}
                      onChange={e => setCtxContent(e.target.value)}
                      placeholder={
                        ctxType === "URL" ? "https://..." :
                        ctxType === "VIDEO" ? "https://youtube.com/..." :
                        ctxType === "DATA" ? "Cole dados em formato JSON, CSV ou texto estruturado..." :
                        "Digite ou cole o conteúdo aqui..."
                      }
                    />
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button onClick={addContext} disabled={savingCtx || !ctxLabel.trim() || (ctxType !== "CANDIDATE" && !ctxContent.trim())} className="mil-btn flex-1">
                    {savingCtx ? "SALVANDO..." : "+ ADICIONAR"}
                  </button>
                  <button onClick={() => setShowCtxForm(false)} className="mil-btn-secondary px-4">CANCELAR</button>
                </div>
              </div>
            </div>
          )}

          {/* Coluna 3: resultados */}
          <div className="flex-1 flex flex-col overflow-hidden bg-[#080d08]">
            <div className="px-4 py-2.5 border-b border-green-900/20 flex items-center gap-3">
              <div className="font-rajdhani text-[11px] font-bold text-green-600 tracking-widest">RESULTADOS</div>
              <div className="flex gap-1">
                <button
                  onClick={() => setResultsTab("live")}
                  className={`font-mono-mil text-[10px] px-2.5 py-0.5 border transition-all ${resultsTab === "live" ? "border-green-600 text-green-400" : "border-green-900/30 text-green-800 hover:border-green-800/50"}`}
                >
                  AO VIVO
                </button>
                <button
                  onClick={() => setResultsTab("history")}
                  className={`font-mono-mil text-[10px] px-2.5 py-0.5 border transition-all ${resultsTab === "history" ? "border-green-600 text-green-400" : "border-green-900/30 text-green-800 hover:border-green-800/50"}`}
                >
                  HISTÓRICO {rounds.length > 0 && `(${rounds.length})`}
                </button>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {rounds.length > 1 && resultsTab === "history" && (
                  <select
                    className="mil-input text-[10px] py-0.5 px-2"
                    value={historyRound ?? ""}
                    onChange={e => setHistoryRound(Number(e.target.value))}
                  >
                    {rounds.map(r => <option key={r} value={r}>Execução #{r + 1}</option>)}
                  </select>
                )}
                {resultsTab === "history" && currentRoundResults.length > 0 && (
                  <button
                    onClick={exportPDF}
                    className="font-mono-mil text-[10px] px-2.5 py-0.5 border border-green-800/50 text-green-700 hover:border-green-600 hover:text-green-400 transition-all flex items-center gap-1"
                    title="Exportar resultados como PDF"
                  >
                    ↓ PDF
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {resultsTab === "live" && (
                <>
                  {isRunning && Object.keys(streamingAgents).length === 0 && (
                    <div className="font-mono-mil text-[11px] text-green-700 text-center py-8 flex flex-col items-center gap-2">
                      <span className="inline-block w-5 h-5 border border-green-600 border-t-transparent rounded-full animate-spin" />
                      INICIANDO SIMULAÇÃO...
                    </div>
                  )}
                  {Object.entries(streamingAgents).map(([role, content], i) => (
                    <AgentCard
                      key={role}
                      role={role}
                      content={content}
                      colorClass={AGENT_COLORS[i % AGENT_COLORS.length]}
                      isActive={isRunning && i === activeAgentIndex}
                    />
                  ))}
                  {!isRunning && Object.keys(streamingAgents).length === 0 && (
                    <div className="font-mono-mil text-[10px] text-green-900 text-center py-12">
                      Execute uma simulação para ver os resultados ao vivo
                    </div>
                  )}
                </>
              )}

              {resultsTab === "history" && (
                <>
                  {currentRoundResults.length > 0 ? (
                    currentRoundResults.map((r, i) => (
                      <AgentCard
                        key={r.id}
                        role={r.agentRole}
                        content={r.content}
                        colorClass={AGENT_COLORS[i % AGENT_COLORS.length]}
                        isActive={false}
                        persona={r.agentPersona}
                        timestamp={fmtDateTime(r.createdAt)}
                      />
                    ))
                  ) : (
                    <div className="font-mono-mil text-[10px] text-green-900 text-center py-12">
                      {rounds.length === 0 ? "Nenhuma execução ainda. Execute a simulação acima." : "Selecione uma execução acima."}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center bg-[#080d08]">
          {loading ? (
            <div className="flex flex-col items-center gap-3">
              <span className="inline-block w-8 h-8 border-2 border-green-600 border-t-transparent rounded-full animate-spin" />
              <div className="font-mono-mil text-[11px] text-green-700">CARREGANDO...</div>
            </div>
          ) : (
            <div className="text-center space-y-4 max-w-sm">
              <div className="font-rajdhani text-4xl text-green-900/60">⟁</div>
              <div className="font-rajdhani text-xl font-bold text-green-700 tracking-widest">SIMULADOR ELEITORAL</div>
              <div className="font-mono-mil text-[11px] text-green-800 leading-relaxed">
                Selecione uma sessão ou crie uma nova para iniciar.<br />
                Alimente com contexto, escolha o tipo de simulação e execute.
              </div>
              <button
                onClick={() => setShowNewForm(true)}
                className="mil-btn px-6 py-2"
              >
                + NOVA SESSÃO
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── sub-componentes ───────────────────────────────────────────────────────────

function AgentList({ type }: { type: SimType }) {
  const agentDefs: Record<SimType, string[]> = {
    CENARIO_ELEITORAL: ["Analista Quantitativo", "Estrategista Político", "Especialista Regional"],
    OPINIAO_PUBLICA: ["Eleitor Jovem Urbano", "Eleitor Idoso Rural", "Mulher Classe Média", "Eleitor Evangélico", "Nordeste Baixa Renda"],
    COMUNICACAO: ["Marqueteiro Eleitoral", "Especialista em Redes", "Consultor de Imagem", "Diretor de Mídia"],
    GESTAO_CRISE: ["Assessor de Comunicação", "Advogado Eleitoral", "Consultor Anti-Crise", "Porta-Voz"],
    DEBATE: ["(gerado a partir dos candidatos)"],
    CUSTOM: ["Analista Sênior", "Opositor Crítico", "Otimista Estratégico"],
  };
  const agents = agentDefs[type] ?? [];
  return (
    <div className="space-y-0.5">
      {agents.map((a, i) => (
        <div key={i} className="font-mono-mil text-[9px] text-green-700 flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${["bg-green-500", "bg-cyan-500", "bg-yellow-500", "bg-purple-500", "bg-orange-500"][i % 5]}`} />
          {a}
        </div>
      ))}
    </div>
  );
}

function AgentCard({
  role, content, colorClass, isActive, persona, timestamp,
}: {
  role: string;
  content: string;
  colorClass: string;
  isActive: boolean;
  persona?: string | null;
  timestamp?: string;
}) {
  const label = role.replace(/_/g, " ");
  return (
    <div className={`border-l-2 pl-3 py-2 pr-3 border border-green-900/20 ${colorClass} transition-all`}>
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-2">
          <span className="font-rajdhani text-[11px] font-bold text-green-400 tracking-wider">{label}</span>
          {isActive && (
            <span className="flex items-center gap-1 font-mono-mil text-[9px] text-yellow-400">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
              GERANDO...
            </span>
          )}
        </div>
        {timestamp && <span className="font-mono-mil text-[9px] text-green-900">{timestamp}</span>}
      </div>
      {persona && (
        <div className="font-mono-mil text-[9px] text-green-800 mb-1.5 leading-relaxed italic">{persona}</div>
      )}
      <div className="
        [&_h1]:font-rajdhani [&_h1]:text-sm [&_h1]:font-bold [&_h1]:text-green-400 [&_h1]:mb-2 [&_h1]:mt-3 [&_h1]:tracking-wide [&_h1]:border-b [&_h1]:border-green-900/30 [&_h1]:pb-1
        [&_h2]:font-rajdhani [&_h2]:text-[12px] [&_h2]:font-bold [&_h2]:text-green-400 [&_h2]:mb-1.5 [&_h2]:mt-2.5 [&_h2]:tracking-wide
        [&_h3]:font-rajdhani [&_h3]:text-[11px] [&_h3]:font-bold [&_h3]:text-green-500 [&_h3]:mb-1 [&_h3]:mt-2
        [&_p]:font-mono-mil [&_p]:text-[11px] [&_p]:text-green-300 [&_p]:leading-relaxed [&_p]:mb-2
        [&_strong]:text-green-100 [&_strong]:font-bold
        [&_em]:text-green-400 [&_em]:italic
        [&_ul]:pl-4 [&_ul]:mb-2 [&_ul]:space-y-0.5
        [&_ol]:pl-5 [&_ol]:mb-2 [&_ol]:space-y-0.5
        [&_li]:font-mono-mil [&_li]:text-[11px] [&_li]:text-green-200 [&_li]:leading-relaxed
        [&_li]:marker:text-green-600
        [&_blockquote]:border-l-2 [&_blockquote]:border-green-600/60 [&_blockquote]:bg-green-900/10 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:my-2 [&_blockquote]:italic [&_blockquote]:text-green-400
        [&_code]:font-mono-mil [&_code]:bg-green-900/20 [&_code]:text-green-300 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[10px]
        [&_hr]:border-green-900/40 [&_hr]:my-3
      ">
        {content
          ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
          : <span className="font-mono-mil text-[10px] text-green-900">Aguardando...</span>
        }
      </div>
    </div>
  );
}
