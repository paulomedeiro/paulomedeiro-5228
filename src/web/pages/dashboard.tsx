import { useEffect, useState, useRef, useCallback } from "react";
import { useRefreshInterval } from "../lib/refresh-context";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// ─── tipos ────────────────────────────────────────────────────────────────────

interface Stats {
  electionCycles: number;
  activeParties: number;
  persons: number;
  candidacies: number;
  pollResearches: number;
  unreadAlerts: number;
}

interface LogEntry { id: string; action: string; entity: string; userEmail?: string; createdAt: number; severity: string; }
interface Poll { id: string; registrationCode: string; instituteName: string; actualReleaseAt?: number; status: string; }
interface PollResult { candidateName: string; percentage: number; tendency?: string; }

interface CandidateConsolidation {
  name: string;
  partyAcronym?: string;
  partyColorHex?: string;
  tendency?: string;
  pollCount: number;
  indicators: Record<string, { avg: number; min: number; max: number; count: number }>;
}

interface ConsolidationData {
  polls: { pollId: string; registrationCode: string; instituteName: string; actualReleaseAt?: number; sampleSize?: number; marginOfError?: number; status: string }[];
  candidates: CandidateConsolidation[];
  summary: {
    totalPolls: number;
    totalSample: number;
    lastUpdate?: number;
    generalIndicators: { code: string; label: string; avg: number; min: number; max: number }[];
  };
}

// ─── constantes ───────────────────────────────────────────────────────────────

const SEVERITY_COLOR: Record<string, string> = { INFO: "#4ade80", WARNING: "#fbbf24", CRITICAL: "#dc2626", ERROR: "#f87171" };
const TENDENCY_ICON: Record<string, string> = { SUBINDO: "▲", ESTAVEL: "━", CAINDO: "▼" };
const TENDENCY_COLOR: Record<string, string> = { SUBINDO: "#4ade80", ESTAVEL: "#fbbf24", CAINDO: "#dc2626" };
const CHART_COLORS = ["#4ade80", "#dc2626", "#fbbf24", "#60a5fa", "#a78bfa", "#34d399"];
const INDICATOR_COLORS: Record<string, string> = {
  INTENCAO_VOTO: "#4ade80",
  APROVACAO: "#34d399",
  REJEICAO: "#dc2626",
  BRANCO_NULO: "#6b7280",
  INDECISOS: "#fbbf24",
};

const REFRESH_OPTIONS = [
  { label: "OFF", value: 0 },
  { label: "5 min", value: 5 * 60 * 1000 },
  { label: "15 min", value: 15 * 60 * 1000 },
  { label: "30 min", value: 30 * 60 * 1000 },
  { label: "45 min", value: 45 * 60 * 1000 },
  { label: "60 min", value: 60 * 60 * 1000 },
];

const daysToElection = () =>
  Math.max(0, Math.ceil((new Date("2026-10-04").getTime() - Date.now()) / 86400000));

// ─── helpers de data universais ──────────────────────────────────────────────
function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDate = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleDateString("pt-BR") : "—"; };
const fmtDateTime = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleString("pt-BR") : "—"; };
const fmtTime = (d: Date) => d.toLocaleTimeString("pt-BR");

// ─── componente principal ─────────────────────────────────────────────────────
export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [topResults, setTopResults] = useState<PollResult[]>([]);
  const [consolidation, setConsolidation] = useState<ConsolidationData | null>(null);
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { refreshInterval, setRefreshInterval } = useRefreshInterval();
  const refreshIntervalRef = useRef(refreshInterval);
  const [countdown, setCountdown] = useState(daysToElection());
  const [nextRefreshIn, setNextRefreshIn] = useState(0);
  const [aiTriggered, setAiTriggered] = useState(false);
  const [aiCompletion, setAiCompletion] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<Error | null>(null);
  const fullscreenRef = useRef<HTMLDivElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval>>();
  const countdownRef = useRef<ReturnType<typeof setInterval>>();

  // ─── AI streaming (fetch manual com ReadableStream) ───────────────────────────
  const triggerAiAnalysis = useCallback(async (data: ConsolidationData) => {
    if (!data.candidates.length) return;
    setAiTriggered(true);
    setAiLoading(true);
    setAiCompletion("");
    setAiError(null);

    try {
      const res = await fetch("/api/dashboard/ai-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consolidation: data }),
      });

      if (!res.ok) throw new Error(`Erro ${res.status}: ${await res.text()}`);
      if (!res.body) throw new Error("Stream vazio");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        // toTextStreamResponse envia texto puro
        const chunk = decoder.decode(value, { stream: true });
        setAiCompletion(prev => prev + chunk);
      }
    } catch (e) {
      setAiError(e instanceof Error ? e : new Error("Erro desconhecido"));
    } finally {
      setAiLoading(false);
    }
  }, []);

  // ─── fetch data ───────────────────────────────────────────────────────────────
  const fetchAll = useCallback(async () => {
    const [statsRes, pollsRes, logsRes, consolidRes] = await Promise.all([
      fetch("/api/dashboard/stats"),
      fetch("/api/polls"),
      fetch("/api/dashboard/recent-activity"),
      fetch("/api/dashboard/presidential-consolidation"),
    ]);

    const [statsData, pollsData, logsData, consolidData] = await Promise.all([
      statsRes.json(),
      pollsRes.json(),
      logsRes.json(),
      consolidRes.json(),
    ]);

    setStats(statsData);
    setPolls(pollsData.slice(0, 6));
    setLogs(logsData.slice(0, 10));
    setConsolidation(consolidData);
    setLastUpdated(new Date());

    if (pollsData.length > 0) {
      const rr = await fetch(`/api/polls/${pollsData[0].id}/results`);
      if (rr.ok) setTopResults(await rr.json());
    }
  }, []);

  // ─── setup intervals ──────────────────────────────────────────────────────────
  useEffect(() => {
    fetchAll();
    setCountdown(daysToElection());
    const ct = setInterval(() => setCountdown(daysToElection()), 60000);
    return () => clearInterval(ct);
  }, [fetchAll]);

  // Manter ref sincronizado com state (evita closure stale no setInterval)
  useEffect(() => { refreshIntervalRef.current = refreshInterval; }, [refreshInterval]);

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (countdownRef.current) clearInterval(countdownRef.current);

    if (refreshInterval === 0) {
      // OFF — sem auto-refresh
      setNextRefreshIn(0);
      return;
    }

    setNextRefreshIn(refreshInterval / 1000);

    intervalRef.current = setInterval(() => {
      fetchAll();
      setNextRefreshIn(refreshIntervalRef.current / 1000);
    }, refreshInterval);

    countdownRef.current = setInterval(() => {
      setNextRefreshIn(n => Math.max(0, n - 1));
    }, 1000);

    return () => {
      clearInterval(intervalRef.current);
      clearInterval(countdownRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshInterval]);

  // ─── fullscreen API ───────────────────────────────────────────────────────────
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      fullscreenRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  // ─── trend data para gráfico ──────────────────────────────────────────────────
  const trendData = polls.map(p => {
    const entry: Record<string, string | number> = {
      date: fmtDate(p.actualReleaseAt),
      instituto: p.instituteName,
    };
    return entry;
  });

  const calendarMarkers = [
    { date: "06/04", label: "Filiação", days: Math.ceil((new Date("2026-04-06").getTime() - Date.now()) / 86400000), type: "danger" },
    { date: "06/05", label: "Alistamento", days: Math.ceil((new Date("2026-05-06").getTime() - Date.now()) / 86400000), type: "warning" },
    { date: "15/08", label: "Registro cand.", days: Math.ceil((new Date("2026-08-15").getTime() - Date.now()) / 86400000), type: "danger" },
    { date: "04/10", label: "1° TURNO", days: countdown, type: "critical" },
    { date: "25/10", label: "2° TURNO", days: Math.ceil((new Date("2026-10-25").getTime() - Date.now()) / 86400000), type: "critical" },
  ];

  // ─── render ───────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      {/* ── HEADER ── */}
      <div className="flex items-start justify-between flex-shrink-0">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400 text-glow-green">CENTRAL DE OPERAÇÕES</h1>
          <p className="font-mono-mil text-[11px] text-green-800">
            MONITORAMENTO ELEITORAL BRASIL — ELEIÇÕES GERAIS 2026
          </p>
        </div>
        <div className="text-right">
          <div className="font-rajdhani text-5xl font-bold text-amber-400 text-glow-amber tabular-nums leading-none">D-{countdown}</div>
          <div className="font-mono-mil text-[9px] text-amber-700 mt-0.5">DIAS PARA O 1° TURNO</div>
          <div className="flex items-center justify-end gap-1.5 mt-1">
            <span className="status-dot online" />
            <span className="font-mono-mil text-[9px] text-green-700">ATZ {fmtTime(lastUpdated)}</span>
          </div>
        </div>
      </div>

      {/* ── STATS ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
        {[
          { label: "Ciclos", value: stats?.electionCycles, icon: "◇", color: "#4ade80" },
          { label: "Partidos", value: stats?.activeParties, icon: "⬠", color: "#60a5fa" },
          { label: "Pessoas", value: stats?.persons, icon: "◉", color: "#a78bfa" },
          { label: "Candidaturas", value: stats?.candidacies, icon: "▣", color: "#34d399" },
          { label: "Pesquisas", value: stats?.pollResearches, icon: "◈", color: "#fbbf24" },
          { label: "Alertas", value: stats?.unreadAlerts, icon: "⚠", color: "#dc2626" },
        ].map(card => (
          <div key={card.label} className="mil-card p-3 angled-card relative overflow-hidden">
            <div className="absolute -bottom-2 -right-2 text-3xl opacity-5" style={{ color: card.color }}>{card.icon}</div>
            <div className="font-mono-mil text-[9px] text-green-800 uppercase tracking-widest mb-0.5">{card.label}</div>
            <div className="font-rajdhani font-bold text-3xl leading-none" style={{ color: card.color }}>{card.value ?? "—"}</div>
          </div>
        ))}
      </div>

      {/* ── PAINEL 1: CONSOLIDAÇÃO PRESIDENCIAL ── */}
      <PresidentialPanel
        consolidation={consolidation}
        fullscreenRef={fullscreenRef}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        refreshInterval={refreshInterval}
        onRefreshIntervalChange={setRefreshInterval}
        nextRefreshIn={nextRefreshIn}
        onManualRefresh={fetchAll}
        lastUpdated={lastUpdated}
      />

      {/* ── PAINEL 2: ANÁLISE DE IA ── */}
      <AiAnalysisPanel
        consolidation={consolidation}
        completion={aiCompletion}
        isLoading={aiLoading}
        error={aiError ?? undefined}
        triggered={aiTriggered}
        onTrigger={() => consolidation && triggerAiAnalysis(consolidation)}
      />

      {/* ── GRID INFERIOR ── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Últimas pesquisas */}
        <div className="xl:col-span-2 mil-card p-4">
          <h2 className="font-rajdhani font-bold text-sm text-green-400 tracking-widest mb-3">◈ PESQUISAS RECENTES</h2>
          <table className="w-full mil-table">
            <thead><tr><th className="text-left">Código</th><th className="text-left">Instituto</th><th className="text-left">Data</th><th className="text-left">Status</th></tr></thead>
            <tbody>
              {polls.map(p => (
                <tr key={p.id}>
                  <td className="text-green-500 font-bold">{p.registrationCode}</td>
                  <td>{p.instituteName}</td>
                  <td>{fmtDate(p.actualReleaseAt)}</td>
                  <td><span className={`rank-badge text-[8px] ${p.status === "DIVULGADA" ? "text-green-400 border-green-800" : p.status === "IMPUGNADA" ? "text-red-400 border-red-800" : "text-amber-400 border-amber-800"}`}>{p.status}</span></td>
                </tr>
              ))}
              {polls.length === 0 && <tr><td colSpan={4} className="text-center py-4 text-green-800 text-xs">NENHUMA PESQUISA</td></tr>}
            </tbody>
          </table>
        </div>

        {/* Right column */}
        <div className="space-y-3">
          {/* Marcos */}
          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">◆ MARCOS CRÍTICOS</h3>
            <div className="space-y-2">
              {calendarMarkers.map((m, i) => (
                <div key={i} className={`flex items-center gap-2 p-2 border-l-2 ${m.type === "critical" ? "border-l-red-500 bg-red-900/05" : m.type === "danger" ? "border-l-amber-500 bg-amber-900/05" : "border-l-green-700"}`}>
                  <span className="font-mono-mil text-[9px] text-green-700 w-10 flex-shrink-0">{m.date}</span>
                  <span className="font-mono-mil text-[9px] text-green-300 flex-1 leading-tight">{m.label}</span>
                  <span className={`font-rajdhani font-bold text-sm flex-shrink-0 ${m.type === "critical" ? "text-red-400" : m.type === "danger" ? "text-amber-400" : "text-green-500"}`}>D-{m.days}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Log */}
          <div className="mil-card p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="status-dot online" />
              <h3 className="font-rajdhani font-bold text-sm text-green-400">ATIVIDADE RECENTE</h3>
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {logs.map(log => (
                <div key={log.id} className="flex items-start gap-2 pb-1.5 border-b border-green-900/20 last:border-0">
                  <div className="status-dot mt-1 flex-shrink-0" style={{ background: SEVERITY_COLOR[log.severity], boxShadow: `0 0 4px ${SEVERITY_COLOR[log.severity]}` }} />
                  <div className="min-w-0">
                    <div className="font-rajdhani font-semibold text-[11px] text-green-300">{log.action} → <span className="text-green-500">{log.entity}</span></div>
                    <div className="font-mono-mil text-[9px] text-green-800">{log.userEmail ?? "sistema"} · {safeDate(log.createdAt)?.toLocaleTimeString("pt-BR") ?? "—"}</div>
                  </div>
                </div>
              ))}
              {logs.length === 0 && <p className="font-mono-mil text-[10px] text-green-800 text-center py-2">SEM ATIVIDADE</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── PAINEL 1: Consolidação Presidencial ─────────────────────────────────────
function PresidentialPanel({
  consolidation,
  fullscreenRef,
  isFullscreen,
  onToggleFullscreen,
  refreshInterval,
  onRefreshIntervalChange,
  nextRefreshIn,
  onManualRefresh,
  lastUpdated,
}: {
  consolidation: ConsolidationData | null;
  fullscreenRef: React.RefObject<HTMLDivElement>;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  refreshInterval: number;
  onRefreshIntervalChange: (v: number) => void;
  nextRefreshIn: number;
  onManualRefresh: () => void;
  lastUpdated: Date;
}) {
  const [activeIndicator, setActiveIndicator] = useState("INTENCAO_VOTO");

  const candidates = consolidation?.candidates ?? [];
  const general = consolidation?.summary?.generalIndicators ?? [];

  const barData = candidates.map((c, i) => ({
    name: c.name.split(" ")[0],
    fullName: c.name,
    value: c.indicators[activeIndicator]?.avg ?? 0,
    min: c.indicators[activeIndicator]?.min ?? 0,
    max: c.indicators[activeIndicator]?.max ?? 0,
    color: c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length],
    tendency: c.tendency,
  })).sort((a, b) => b.value - a.value);

  // Gráfico radar de aprovação vs rejeição
  const approvalData = candidates.slice(0, 5).map((c, i) => ({
    name: c.name.split(" ")[0],
    aprovação: c.indicators["APROVACAO"]?.avg ?? 0,
    rejeição: c.indicators["REJEICAO"]?.avg ?? 0,
    intenção: c.indicators["INTENCAO_VOTO"]?.avg ?? 0,
    color: c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length],
  }));

  const fmtCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const progressPct = refreshInterval === 0 ? 0 : (nextRefreshIn / (refreshInterval / 1000)) * 100;

  return (
    <div
      ref={fullscreenRef}
      className={`mil-card ${isFullscreen ? "fixed inset-0 z-50 overflow-auto p-6 mil-grid-bg" : "p-4"}`}
    >
      {/* Topbar do painel */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div>
          <h2 className="font-rajdhani font-bold text-base text-green-400 tracking-widest flex items-center gap-2">
            ◈ CONSOLIDADO — PESQUISAS PRESIDENCIAIS
            {consolidation && (
              <span className="rank-badge text-[8px] text-green-500 border-green-800">
                {consolidation.summary.totalPolls} pesquisa{consolidation.summary.totalPolls !== 1 ? "s" : ""}
              </span>
            )}
          </h2>
          <p className="font-mono-mil text-[10px] text-green-700">
            MÉDIA PONDERADA POR AMOSTRA — CENÁRIOS ESTIMULADOS — {(consolidation?.summary.totalSample ?? 0).toLocaleString("pt-BR")} ELEITORES
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Barra de progresso do refresh — oculta quando OFF */}
          {refreshInterval > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="font-mono-mil text-[9px] text-green-700">PRÓXIMA ATZ</span>
              <div className="w-20 h-1.5 bg-green-900/30 border border-green-900/50 overflow-hidden">
                <div className="h-full bg-green-600 transition-all duration-1000" style={{ width: `${progressPct}%` }} />
              </div>
              <span className="font-mono-mil text-[10px] text-green-500 tabular-nums w-10">{fmtCountdown(nextRefreshIn)}</span>
            </div>
          )}

          {/* Seletor de intervalo */}
          <div className="flex gap-1">
            {REFRESH_OPTIONS.map(opt => {
              const isActive = refreshInterval === opt.value;
              const isOff = opt.value === 0;
              return (
                <button
                  key={opt.value}
                  onClick={() => onRefreshIntervalChange(opt.value)}
                  className={`font-rajdhani text-[9px] font-bold tracking-widest uppercase px-2 py-1 border transition-all ${
                    isActive
                      ? isOff
                        ? "border-red-600 bg-red-900/30 text-red-400"
                        : "border-green-500 bg-green-900/30 text-green-400"
                      : isOff
                        ? "border-red-900/40 text-red-900 hover:text-red-600 hover:border-red-700"
                        : "border-green-900/40 text-green-800 hover:text-green-600"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Botão atualizar agora */}
          <button onClick={onManualRefresh} className="font-rajdhani text-[9px] font-bold tracking-widest uppercase px-2 py-1 border border-green-700/50 text-green-600 hover:text-green-400 hover:border-green-500 transition-all">
            ↻ AGORA
          </button>

          {/* Fullscreen */}
          <button
            onClick={onToggleFullscreen}
            className="font-rajdhani text-[9px] font-bold tracking-widest uppercase px-2 py-1 border border-blue-800/50 text-blue-600 hover:text-blue-300 hover:border-blue-500 transition-all"
            title={isFullscreen ? "Sair do modo tela cheia" : "Tela cheia"}
          >
            {isFullscreen ? "⊠ SAIR" : "⊞ FULLSCREEN"}
          </button>
        </div>
      </div>

      {candidates.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3">
          <span className="text-3xl text-green-900">◈</span>
          <p className="font-mono-mil text-xs text-green-800">NENHUMA PESQUISA PRESIDENCIAL CADASTRADA</p>
          <a href="/pesquisas" className="mil-btn text-xs">CADASTRAR PESQUISA</a>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Seletor de indicador */}
          <div className="flex gap-1.5 flex-wrap">
            {["INTENCAO_VOTO", "APROVACAO", "REJEICAO"].map(ind => (
              <button
                key={ind}
                onClick={() => setActiveIndicator(ind)}
                className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-3 py-1 border transition-all ${activeIndicator === ind ? "text-black font-bold" : "text-green-800 border-green-900/40 hover:text-green-600"}`}
                style={activeIndicator === ind ? { background: INDICATOR_COLORS[ind] ?? "#4ade80", borderColor: INDICATOR_COLORS[ind] ?? "#4ade80" } : {}}
              >
                {ind === "INTENCAO_VOTO" ? "INTENÇÃO DE VOTO" : ind === "APROVACAO" ? "APROVAÇÃO" : "REJEIÇÃO"}
              </button>
            ))}
          </div>

          <div className={`grid gap-4 ${isFullscreen ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1 lg:grid-cols-2"}`}>
            {/* Barras horizontais */}
            <div className="space-y-3">
              {barData.map((d, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 flex-shrink-0" style={{ background: d.color }} />
                    <span className="font-mono-mil text-[11px] text-green-300 flex-1">{d.fullName}</span>
                    {d.tendency && (
                      <span className="font-rajdhani font-bold text-xs" style={{ color: TENDENCY_COLOR[d.tendency] }}>
                        {TENDENCY_ICON[d.tendency]}
                      </span>
                    )}
                    <span className="font-rajdhani font-bold text-xl tabular-nums" style={{ color: d.color }}>
                      {d.value}%
                    </span>
                  </div>
                  {/* Barra principal */}
                  <div className="relative">
                    <div className="mil-progress h-5">
                      <div
                        className="h-full bar-fill flex items-center"
                        style={{ width: `${Math.min(d.value, 100)}%`, background: `linear-gradient(90deg, ${d.color}30, ${d.color})` }}
                      />
                    </div>
                    {/* Faixa min-max */}
                    {d.min !== d.max && (
                      <div
                        className="absolute top-0 h-5 border-x-2 opacity-40"
                        style={{
                          left: `${d.min}%`,
                          width: `${d.max - d.min}%`,
                          borderColor: d.color,
                          background: `${d.color}10`,
                        }}
                      />
                    )}
                    {/* Label dentro da barra */}
                    {d.value > 8 && (
                      <span className="absolute left-2 top-0 h-5 flex items-center font-mono-mil text-[9px]" style={{ color: d.color }}>
                        {d.min < d.max ? `${d.min}–${d.max}%` : ""}
                      </span>
                    )}
                  </div>
                </div>
              ))}

              {/* Indicadores gerais */}
              {general.length > 0 && (
                <div className="border-t border-green-900/30 pt-3 grid grid-cols-2 gap-2">
                  {general.map((g, i) => (
                    <div key={i} className="flex items-center gap-2 p-2 border border-green-900/20">
                      <div>
                        <div className="font-mono-mil text-[9px] text-green-700">{g.label}</div>
                        <div className="font-rajdhani font-bold text-xl" style={{ color: INDICATOR_COLORS[g.code] ?? "#6b7280" }}>
                          {g.avg}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Gráfico Aprovação vs Rejeição */}
            <div>
              <div className="font-mono-mil text-[9px] text-green-700 mb-2 tracking-widest">APROVAÇÃO × REJEIÇÃO × INTENÇÃO</div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={approvalData} margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke="rgba(74,222,128,0.06)" />
                    <XAxis dataKey="name" tick={{ fill: "#b8d4b8", fontSize: 10, fontFamily: "IBM Plex Mono" }} />
                    <YAxis tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} tickFormatter={v => `${v}%`} domain={[0, 70]} />
                    <Tooltip
                      contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }}
                      formatter={(v: number, name: string) => [`${v}%`, name]}
                    />
                    <Legend wrapperStyle={{ fontFamily: "IBM Plex Mono", fontSize: 10, color: "#4ade80" }} />
                    <Bar dataKey="intenção" fill="#4ade80" radius={0} maxBarSize={20} />
                    <Bar dataKey="aprovação" fill="#34d399" radius={0} maxBarSize={20} />
                    <Bar dataKey="rejeição" fill="#dc2626" radius={0} maxBarSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Tabela resumo */}
              <div className="mt-3 overflow-x-auto">
                <table className="w-full mil-table text-[10px]">
                  <thead>
                    <tr>
                      <th className="text-left">Candidato</th>
                      <th className="text-center">Part.</th>
                      <th className="text-center" style={{ color: INDICATOR_COLORS.INTENCAO_VOTO }}>Intenção</th>
                      <th className="text-center" style={{ color: INDICATOR_COLORS.APROVACAO }}>Aprovação</th>
                      <th className="text-center" style={{ color: INDICATOR_COLORS.REJEICAO }}>Rejeição</th>
                      <th className="text-center">Tend.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {candidates.map((c, i) => (
                      <tr key={i}>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <div className="w-2 h-2 flex-shrink-0" style={{ background: c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length] }} />
                            <span className="font-rajdhani font-semibold text-green-300">{c.name}</span>
                          </div>
                        </td>
                        <td className="text-center">
                          {c.partyAcronym && (
                            <span className="rank-badge text-[8px]" style={{ color: c.partyColorHex ?? "#4ade80", borderColor: (c.partyColorHex ?? "#4ade80") + "50" }}>
                              {c.partyAcronym}
                            </span>
                          )}
                        </td>
                        {["INTENCAO_VOTO", "APROVACAO", "REJEICAO"].map(ind => (
                          <td key={ind} className="text-center">
                            <span className="font-rajdhani font-bold text-base" style={{ color: INDICATOR_COLORS[ind] ?? "#4ade80" }}>
                              {c.indicators[ind]?.avg ?? "—"}{c.indicators[ind] ? "%" : ""}
                            </span>
                          </td>
                        ))}
                        <td className="text-center">
                          {c.tendency && (
                            <span className="font-rajdhani font-bold" style={{ color: TENDENCY_COLOR[c.tendency] }}>
                              {TENDENCY_ICON[c.tendency]}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Fonte */}
          <div className="flex items-center gap-3 pt-2 border-t border-green-900/20 flex-wrap">
            <span className="font-mono-mil text-[9px] text-green-800">FONTES:</span>
            {(consolidation?.polls ?? []).map(p => (
              <span key={p.pollId} className="font-mono-mil text-[9px] text-green-800">
                {p.instituteName} ({p.registrationCode})
              </span>
            ))}
            <span className="ml-auto font-mono-mil text-[9px] text-green-800">
              ÚLTIMA ATZ: {lastUpdated.toLocaleString("pt-BR")}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── PAINEL 2: Análise de IA ──────────────────────────────────────────────────
function AiAnalysisPanel({
  consolidation,
  completion,
  isLoading,
  error,
  triggered,
  onTrigger,
}: {
  consolidation: ConsolidationData | null;
  completion: string;
  isLoading: boolean;
  error?: Error;
  triggered: boolean;
  onTrigger: () => void;
}) {
  const printRef = useRef<HTMLDivElement>(null);
  const generatedAt = useRef<string>("");
  if (completion && !generatedAt.current) {
    generatedAt.current = new Date().toLocaleString("pt-BR");
  }
  if (!completion) generatedAt.current = "";

  const handleExportPDF = () => {
    const content = printRef.current;
    if (!content) return;

    const meta = `
      POLITIKOS — SISTEMA DE MONITORAMENTO ELEITORAL
      Briefing de Inteligência Eleitoral — Análise IA
      Base: ${consolidation?.summary.totalPolls ?? 0} pesquisas | ${(consolidation?.summary.totalSample ?? 0).toLocaleString("pt-BR")} eleitores
      Gerado em: ${generatedAt.current || new Date().toLocaleString("pt-BR")}
    `;

    const candidates = (consolidation?.candidates ?? [])
      .map(c => {
        const iv  = c.indicators["INTENCAO_VOTO"]?.avg  ?? "—";
        const apr = c.indicators["APROVACAO"]?.avg       ?? "—";
        const rej = c.indicators["REJEICAO"]?.avg        ?? "—";
        return `${c.name} (${c.partyAcronym ?? "—"}): intenção ${iv}% | aprovação ${apr}% | rejeição ${rej}%`;
      })
      .join("\n");

    const general = (consolidation?.summary.generalIndicators ?? [])
      .map(g => `${g.label}: ${g.avg}%`)
      .join(" | ");

    // Abre janela de impressão com HTML formatado
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) return;

    win.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<title>POLITIKOS — Briefing de Inteligência Eleitoral</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@600;700&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600&display=swap');
  :root { --green: #16a34a; --amber: #d97706; --red: #dc2626; --dark: #0a0a0a; }

  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Inter', sans-serif;
    font-size: 11pt;
    color: #1a1a1a;
    background: #fff;
    padding: 0;
  }

  /* ── CAPA / HEADER ── */
  .cover {
    background: #0a100a;
    color: #4ade80;
    padding: 32px 40px 24px;
    border-bottom: 4px solid #16a34a;
  }
  .cover-logo {
    font-family: 'Rajdhani', sans-serif;
    font-size: 28pt;
    font-weight: 700;
    letter-spacing: 0.15em;
    color: #4ade80;
    margin-bottom: 4px;
  }
  .cover-sub {
    font-family: 'IBM Plex Mono', monospace;
    font-size: 7pt;
    color: #4a7a4a;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    margin-bottom: 20px;
  }
  .cover-title {
    font-family: 'Rajdhani', sans-serif;
    font-size: 16pt;
    font-weight: 700;
    color: #fbbf24;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin-bottom: 6px;
  }
  .cover-meta {
    font-family: 'IBM Plex Mono', monospace;
    font-size: 8pt;
    color: #6aaa6a;
    display: flex;
    gap: 20px;
    flex-wrap: wrap;
  }
  .cover-meta span { display: flex; align-items: center; gap: 4px; }
  .cover-badge {
    display: inline-block;
    background: #fbbf2420;
    border: 1px solid #d97706;
    color: #fbbf24;
    font-family: 'IBM Plex Mono', monospace;
    font-size: 7pt;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    padding: 2px 8px;
    margin-left: 8px;
  }

  /* ── DADOS CONSOLIDADOS ── */
  .section { padding: 24px 40px; }
  .section-title {
    font-family: 'Rajdhani', sans-serif;
    font-size: 11pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #16a34a;
    border-bottom: 1px solid #d1fae5;
    padding-bottom: 6px;
    margin-bottom: 14px;
  }

  .candidates-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-bottom: 16px;
  }
  .candidate-card {
    border: 1px solid #e5e7eb;
    border-left: 4px solid #16a34a;
    padding: 10px 12px;
  }
  .cand-name {
    font-family: 'Rajdhani', sans-serif;
    font-size: 12pt;
    font-weight: 700;
    color: #111;
    margin-bottom: 2px;
  }
  .cand-party {
    font-family: 'IBM Plex Mono', monospace;
    font-size: 8pt;
    color: #6b7280;
    margin-bottom: 8px;
  }
  .indicators-row {
    display: flex;
    gap: 12px;
    font-family: 'IBM Plex Mono', monospace;
    font-size: 8pt;
  }
  .ind { display: flex; flex-direction: column; gap: 1px; }
  .ind-label { color: #9ca3af; font-size: 7pt; text-transform: uppercase; }
  .ind-val { font-size: 13pt; font-weight: 700; font-family: 'Rajdhani', sans-serif; }
  .ind-val.green { color: #16a34a; }
  .ind-val.amber { color: #d97706; }
  .ind-val.red   { color: #dc2626; }

  .general-row {
    display: flex; gap: 20px; flex-wrap: wrap;
    font-family: 'IBM Plex Mono', monospace; font-size: 9pt;
    background: #f9fafb; border: 1px solid #e5e7eb;
    padding: 10px 14px;
  }
  .gen-item { display: flex; flex-direction: column; gap: 1px; }
  .gen-label { font-size: 7pt; color: #9ca3af; text-transform: uppercase; }
  .gen-val { font-size: 13pt; font-weight: 700; font-family: 'Rajdhani', sans-serif; color: #6b7280; }

  /* ── DIVIDER ── */
  .divider {
    border: none;
    border-top: 1px solid #e5e7eb;
    margin: 0 40px;
  }

  /* ── ANÁLISE IA ── */
  .ai-section { padding: 24px 40px 32px; }
  .ai-header {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin-bottom: 20px;
  }
  .ai-title {
    font-family: 'Rajdhani', sans-serif;
    font-size: 13pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #d97706;
  }
  .ai-model {
    font-family: 'IBM Plex Mono', monospace;
    font-size: 7pt;
    color: #9ca3af;
  }

  /* Markdown inside analysis */
  .ai-content h1, .ai-content h2, .ai-content h3 {
    font-family: 'Rajdhani', sans-serif;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    margin-top: 18px;
    margin-bottom: 6px;
    padding-left: 10px;
  }
  .ai-content h1 { font-size: 13pt; color: #d97706; border-left: 3px solid #d97706; }
  .ai-content h2 { font-size: 11pt; color: #16a34a; border-left: 3px solid #16a34a; }
  .ai-content h3 { font-size: 10pt; color: #1d4ed8; border-left: 3px solid #1d4ed8; }
  .ai-content p {
    font-size: 10.5pt;
    color: #1f2937;
    line-height: 1.65;
    margin-bottom: 8px;
  }
  .ai-content ul, .ai-content ol {
    padding-left: 20px;
    margin-bottom: 10px;
  }
  .ai-content li {
    font-size: 10.5pt;
    color: #1f2937;
    line-height: 1.6;
    margin-bottom: 3px;
  }
  .ai-content strong { color: #111; font-weight: 600; }
  .ai-content em { color: #374151; font-style: italic; }
  .ai-content code {
    font-family: 'IBM Plex Mono', monospace;
    background: #f3f4f6;
    padding: 1px 5px;
    font-size: 9pt;
    color: #374151;
  }
  .ai-content blockquote {
    border-left: 3px solid #d97706;
    background: #fffbeb;
    padding: 8px 14px;
    margin: 10px 0;
    color: #92400e;
    font-style: italic;
  }
  .ai-content hr { border: none; border-top: 1px solid #e5e7eb; margin: 14px 0; }
  .ai-content table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 9.5pt; }
  .ai-content th { background: #f3f4f6; font-weight: 600; padding: 6px 10px; text-align: left; border: 1px solid #e5e7eb; }
  .ai-content td { padding: 5px 10px; border: 1px solid #e5e7eb; }

  /* ── DISCLAIMER ── */
  .disclaimer {
    background: #fff7ed;
    border-top: 2px solid #fbbf24;
    padding: 12px 40px;
    font-family: 'IBM Plex Mono', monospace;
    font-size: 7.5pt;
    color: #92400e;
    line-height: 1.5;
  }
  .disclaimer strong { color: #78350f; }

  /* ── FOOTER ── */
  .footer {
    background: #0a100a;
    padding: 10px 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: 'IBM Plex Mono', monospace;
    font-size: 7pt;
    color: #2d5a2d;
  }

  /* ── PRINT ── */
  @page {
    size: A4;
    margin: 0;
  }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .no-print { display: none; }
  }
</style>
</head>
<body>

<!-- CAPA -->
<div class="cover">
  <div class="cover-logo">POLITIKOS</div>
  <div class="cover-sub">Sistema de Monitoramento Eleitoral Brasileiro — Eleições 2026</div>
  <div class="cover-title">
    Briefing de Inteligência Eleitoral
    <span class="cover-badge">ANÁLISE IA</span>
  </div>
  <div class="cover-meta">
    <span>📊 ${consolidation?.summary.totalPolls ?? 0} pesquisas consolidadas</span>
    <span>👥 ${(consolidation?.summary.totalSample ?? 0).toLocaleString("pt-BR")} eleitores</span>
    <span>🕐 ${generatedAt.current || new Date().toLocaleString("pt-BR")}</span>
    <span>🤖 Modelo: PROPERO.AI</span>
  </div>
</div>

<!-- DADOS CONSOLIDADOS -->
<div class="section">
  <div class="section-title">Dados Consolidados — Intenção de Voto Presidencial</div>
  <div class="candidates-grid">
    ${(consolidation?.candidates ?? []).map(c => {
      const iv  = c.indicators["INTENCAO_VOTO"]?.avg  ?? null;
      const apr = c.indicators["APROVACAO"]?.avg       ?? null;
      const rej = c.indicators["REJEICAO"]?.avg        ?? null;
      const tendIcon = c.tendency === "SUBINDO" ? "▲" : c.tendency === "CAINDO" ? "▼" : "━";
      const tendColor = c.tendency === "SUBINDO" ? "#16a34a" : c.tendency === "CAINDO" ? "#dc2626" : "#d97706";
      return `
        <div class="candidate-card" style="border-left-color:${c.partyColorHex ?? "#16a34a"}">
          <div class="cand-name">${c.name} <span style="color:${tendColor};font-size:10pt">${tendIcon}</span></div>
          <div class="cand-party">${c.partyAcronym ?? "—"} · ${c.pollCount} pesquisa(s)</div>
          <div class="indicators-row">
            ${iv !== null ? `<div class="ind"><span class="ind-label">Intenção</span><span class="ind-val green">${iv}%</span></div>` : ""}
            ${apr !== null ? `<div class="ind"><span class="ind-label">Aprovação</span><span class="ind-val amber">${apr}%</span></div>` : ""}
            ${rej !== null ? `<div class="ind"><span class="ind-label">Rejeição</span><span class="ind-val red">${rej}%</span></div>` : ""}
          </div>
        </div>`;
    }).join("")}
  </div>
  ${(consolidation?.summary.generalIndicators ?? []).length > 0 ? `
  <div class="general-row">
    ${(consolidation?.summary.generalIndicators ?? []).map(g =>
      `<div class="gen-item"><span class="gen-label">${g.label}</span><span class="gen-val">${g.avg}%</span></div>`
    ).join("")}
  </div>` : ""}
</div>

<hr class="divider"/>

<!-- ANÁLISE IA -->
<div class="ai-section">
  <div class="ai-header">
    <div class="ai-title">Análise de Inteligência Eleitoral</div>
    <div class="ai-model">Gerado por IA (PROPERO.AI) · ${new Date().toLocaleDateString("pt-BR")}</div>
  </div>
  <div class="ai-content" id="ai-md"></div>
</div>

<!-- DISCLAIMER -->
<div class="disclaimer">
  <strong>⚠ AVISO LEGAL:</strong> Esta análise é gerada por inteligência artificial com base nos dados consolidados das pesquisas eleitorais cadastradas no sistema POLITIKOS. Não constitui previsão eleitoral definitiva, aconselhamento político ou orientação de voto. Os resultados estão sujeitos a alterações conforme a incorporação de novos dados. Uso restrito — classificação interna.
</div>

<!-- FOOTER -->
<div class="footer">
  <span>POLITIKOS v2.6.0 — ELEIÇÕES GERAIS 2026</span>
  <span>${new Date().toLocaleString("pt-BR")}</span>
  <span>1° TURNO: 04.OUT.2026 · 2° TURNO: 25.OUT.2026</span>
</div>

<script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
<script>
  document.getElementById('ai-md').innerHTML =
    marked.parse(${JSON.stringify(completion)});
  setTimeout(() => window.print(), 800);
</script>
</body></html>`);

    win.document.close();
  };

  return (
    <div className="mil-card p-4">
      {/* ── HEADER ── */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h2 className="font-rajdhani font-bold text-base text-amber-400 tracking-widest flex items-center gap-2">
            ◈ ANÁLISE DE INTELIGÊNCIA — IA ELEITORAL
            {isLoading && (
              <span className="inline-flex items-center gap-1.5 font-mono-mil text-[9px] text-amber-600">
                <span className="inline-block w-2 h-2 border border-amber-500 border-t-transparent rounded-full animate-spin" />
                PROCESSANDO ANÁLISE...
              </span>
            )}
          </h2>
          <p className="font-mono-mil text-[10px] text-green-700">
            CONDIÇÕES DE VITÓRIA — MODELO: PROPERO.AI — BASE: {consolidation?.summary.totalPolls ?? 0} PESQUISAS / {(consolidation?.summary.totalSample ?? 0).toLocaleString("pt-BR")} ELEITORES
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Export PDF — só aparece quando há conteúdo completo */}
          {completion && !isLoading && (
            <button
              onClick={handleExportPDF}
              className="flex items-center gap-1.5 font-rajdhani text-[10px] font-bold tracking-widest uppercase px-3 py-1.5 border border-blue-700/60 text-blue-400 hover:bg-blue-900/20 hover:border-blue-500 transition-all"
              title="Exportar análise como PDF"
            >
              ⬇ EXPORTAR PDF
            </button>
          )}
          <button
            onClick={onTrigger}
            disabled={isLoading || !consolidation?.candidates.length}
            className="mil-btn border-amber-700 text-amber-400 hover:bg-amber-900/20 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isLoading ? "⟳ ANALISANDO..." : triggered ? "↻ REANALISAR" : "▶ GERAR ANÁLISE"}
          </button>
        </div>
      </div>

      {/* ── ESTADO VAZIO ── */}
      {!triggered && !completion && !error && (
        <div className="flex flex-col items-center justify-center py-14 gap-4">
          <div className="relative w-16 h-16 border border-amber-900/40 flex items-center justify-center">
            <span className="text-2xl text-amber-900">◈</span>
            <div className="absolute top-0 left-0 w-3 h-3 border-t border-l border-amber-800/50" />
            <div className="absolute bottom-0 right-0 w-3 h-3 border-b border-r border-amber-800/50" />
          </div>
          <div className="text-center space-y-1">
            <p className="font-rajdhani font-bold text-sm text-amber-800 tracking-widest">
              {!consolidation?.candidates.length ? "DADOS INSUFICIENTES" : "ANÁLISE NÃO INICIADA"}
            </p>
            <p className="font-mono-mil text-[10px] text-green-800 max-w-xs">
              {!consolidation?.candidates.length
                ? "Cadastre pesquisas presidenciais com cenários e indicadores para habilitar a análise."
                : "Clique em 'Gerar Análise' para iniciar a análise de inteligência eleitoral por IA."}
            </p>
          </div>
          {(consolidation?.candidates.length ?? 0) > 0 && (
            <button onClick={onTrigger} className="mil-btn border-amber-700 text-amber-400 hover:bg-amber-900/20">
              ▶ GERAR ANÁLISE DE IA
            </button>
          )}
        </div>
      )}

      {/* ── ERRO ── */}
      {error && (
        <div className="border border-red-800/40 bg-red-900/10 p-4 flex items-start gap-3">
          <span className="text-red-500 text-lg flex-shrink-0">⚠</span>
          <div>
            <div className="font-rajdhani font-bold text-sm text-red-400 mb-1">ERRO NA ANÁLISE</div>
            <p className="font-mono-mil text-[10px] text-red-600">{error.message}</p>
            <button onClick={onTrigger} className="mt-3 font-mono-mil text-[10px] text-red-400 hover:text-red-300 underline">
              Tentar novamente
            </button>
          </div>
        </div>
      )}

      {/* ── CONTEÚDO: CABEÇALHO + MARKDOWN ── */}
      {(completion || isLoading) && (
        <div>
          {/* Barra de metadados */}
          <div className="flex items-center justify-between p-3 border border-amber-900/30 bg-amber-900/05 mb-4">
            <div className="flex items-center gap-4">
              <div className="w-1 h-8 bg-amber-500" />
              <div>
                <div className="font-rajdhani font-bold text-xs text-amber-400 tracking-widest uppercase">
                  Briefing de Inteligência Eleitoral
                </div>
                <div className="font-mono-mil text-[9px] text-green-700 mt-0.5">
                  {consolidation?.summary.totalPolls ?? 0} pesquisas consolidadas · {(consolidation?.summary.totalSample ?? 0).toLocaleString("pt-BR")} eleitores ·
                  {generatedAt.current ? ` Gerado em ${generatedAt.current}` : " Gerando..."}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="rank-badge text-[8px] text-amber-400 border-amber-700">ANÁLISE IA</span>
              <span className="rank-badge text-[8px] text-blue-400 border-blue-800">PROPERO.AI</span>
            </div>
          </div>

          {/* Markdown renderizado */}
          <div
            ref={printRef}
            className="
              max-h-[480px] overflow-y-auto px-1
              [&_h1]:font-rajdhani [&_h1]:font-bold [&_h1]:text-amber-400 [&_h1]:text-lg [&_h1]:tracking-widest [&_h1]:uppercase [&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:pl-3 [&_h1]:border-l-2 [&_h1]:border-amber-500
              [&_h2]:font-rajdhani [&_h2]:font-bold [&_h2]:text-green-400 [&_h2]:text-base [&_h2]:tracking-widest [&_h2]:uppercase [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:pl-3 [&_h2]:border-l-2 [&_h2]:border-green-600
              [&_h3]:font-rajdhani [&_h3]:font-bold [&_h3]:text-blue-400 [&_h3]:text-sm [&_h3]:tracking-wider [&_h3]:uppercase [&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:pl-2 [&_h3]:border-l [&_h3]:border-blue-700
              [&_p]:font-mono-mil [&_p]:text-[11px] [&_p]:text-green-100 [&_p]:leading-relaxed [&_p]:mb-2
              [&_strong]:text-green-300 [&_strong]:font-bold
              [&_em]:text-amber-300 [&_em]:not-italic
              [&_ul]:pl-4 [&_ul]:mb-2 [&_ul]:space-y-0.5
              [&_ol]:pl-5 [&_ol]:mb-2 [&_ol]:space-y-0.5
              [&_li]:font-mono-mil [&_li]:text-[11px] [&_li]:text-green-200 [&_li]:leading-relaxed
              [&_li]:marker:text-green-600
              [&_blockquote]:border-l-2 [&_blockquote]:border-amber-600 [&_blockquote]:bg-amber-900/10 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:my-2 [&_blockquote]:italic [&_blockquote]:text-amber-300
              [&_code]:font-mono-mil [&_code]:bg-green-900/20 [&_code]:text-green-300 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[10px]
              [&_pre]:bg-[#0a100a] [&_pre]:border [&_pre]:border-green-900/40 [&_pre]:p-3 [&_pre]:my-2 [&_pre]:overflow-x-auto
              [&_hr]:border-green-900/30 [&_hr]:my-3
              [&_table]:w-full [&_table]:text-[10px] [&_table]:my-2
              [&_th]:font-rajdhani [&_th]:font-bold [&_th]:text-green-400 [&_th]:border [&_th]:border-green-900/40 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:uppercase [&_th]:tracking-widest
              [&_td]:font-mono-mil [&_td]:text-green-200 [&_td]:border [&_td]:border-green-900/30 [&_td]:px-2 [&_td]:py-1
              [&_tr:hover_td]:bg-green-900/10
            "
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {completion}
            </ReactMarkdown>
            {isLoading && (
              <span className="inline-block w-2 h-4 bg-amber-400 ml-0.5 align-middle animate-pulse" />
            )}
          </div>

          {/* Disclaimer + ações pós-geração */}
          {completion && !isLoading && (
            <div className="mt-4 pt-3 border-t border-green-900/30 flex items-start justify-between gap-4">
              <p className="font-mono-mil text-[9px] text-green-900 leading-relaxed flex-1">
                ⚠ Esta análise é gerada por IA com base nos dados das pesquisas cadastradas. Não constitui previsão eleitoral definitiva. Resultado sujeito a alterações conforme novos dados.
              </p>
              <button
                onClick={handleExportPDF}
                className="flex-shrink-0 flex items-center gap-1.5 font-rajdhani text-[9px] font-bold tracking-widest uppercase px-2.5 py-1 border border-blue-800/50 text-blue-500 hover:border-blue-500 hover:text-blue-300 transition-all whitespace-nowrap"
              >
                ⬇ PDF
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
