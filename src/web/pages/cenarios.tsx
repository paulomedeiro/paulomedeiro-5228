import { useEffect, useState, useRef, useCallback } from "react";

function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDateTime = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleString("pt-BR") : "—"; };
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, RadarChart, PolarGrid, PolarAngleAxis, Radar,
  PieChart, Pie, Cell, Legend,
} from "recharts";

// ─── tipos ────────────────────────────────────────────────────────────────────

interface ScenarioAnalysis {
  id: string;
  name: string;
  description?: string;
  jurisdictionId: string;
  officeId: string;
  electionCycleId?: string;
  status: "RASCUNHO" | "ATIVO" | "ARQUIVADO";
  totalElectorate?: number;
  estimatedTurnout?: number;
  estimatedAbstention?: number;
  estimatedNullBlank?: number;
  estimatedValidVotes?: number;
  pctMale?: number;
  pctFemale?: number;
  pctYouth?: number;
  pctElderly?: number;
  pctFarLeft?: number;
  pctLeft?: number;
  pctCenterLeft?: number;
  pctCenter?: number;
  pctCenterRight?: number;
  pctRight?: number;
  pctFarRight?: number;
  pctIdeologicalVote?: number;
  pctCandidateVote?: number;
  pctPartyVote?: number;
  seatsTotal?: number;
  aiAnalysis?: string;
  aiGeneratedAt?: number;
  additionalContext?: string;
  jurisdictionName?: string;
  jurisdictionUf?: string;
  officeName?: string;
  officeSphere?: string;
  updatedAt?: number;
}

interface ScenarioCandidate {
  id: string;
  scenarioAnalysisId: string;
  candidateName: string;
  partyAcronym?: string;
  partyColorHex?: string;
  baseVotingIntention?: number;
  baseApproval?: number;
  baseRejection?: number;
  voterPctMale?: number;
  voterPctFemale?: number;
  voterPctYouth?: number;
  voterPctElderly?: number;
  voterPctFarLeft?: number;
  voterPctLeft?: number;
  voterPctCenterLeft?: number;
  voterPctCenter?: number;
  voterPctCenterRight?: number;
  voterPctRight?: number;
  voterPctFarRight?: number;
  projectedVotes?: number;
  projectedPct?: number;
  viabilityScore?: number;
  orderIndex: number;
  notes?: string;
}

interface Jurisdiction { id: string; name: string; ufCode?: string; }
interface Office { id: string; name: string; sphere: string; }

// ─── constantes ───────────────────────────────────────────────────────────────

const SPECTRUM_LABELS = [
  { key: "pctFarLeft",     voterKey: "voterPctFarLeft",     label: "Ext. Esquerda",  short: "E.Esq",  color: "#7c3aed" },
  { key: "pctLeft",        voterKey: "voterPctLeft",        label: "Esquerda",        short: "Esq",    color: "#dc2626" },
  { key: "pctCenterLeft",  voterKey: "voterPctCenterLeft",  label: "Centro-Esquerda", short: "C.Esq",  color: "#f97316" },
  { key: "pctCenter",      voterKey: "voterPctCenter",      label: "Centro",          short: "Centro", color: "#fbbf24" },
  { key: "pctCenterRight", voterKey: "voterPctCenterRight", label: "Centro-Direita",  short: "C.Dir",  color: "#34d399" },
  { key: "pctRight",       voterKey: "voterPctRight",       label: "Direita",         short: "Dir",    color: "#2563eb" },
  { key: "pctFarRight",    voterKey: "voterPctFarRight",    label: "Ext. Direita",    short: "E.Dir",  color: "#1e3a8a" },
];

const CHART_COLORS = ["#4ade80", "#dc2626", "#fbbf24", "#60a5fa", "#a78bfa", "#34d399", "#f97316"];

const STATUS_COLORS = { RASCUNHO: "#6b7280", ATIVO: "#4ade80", ARQUIVADO: "#374151" };

const viabilityLabel = (score?: number) => {
  if (!score) return { label: "—", color: "#6b7280" };
  if (score >= 70) return { label: "🟢 ELEITO", color: "#4ade80" };
  if (score >= 45) return { label: "🟡 DISPUTA", color: "#fbbf24" };
  if (score >= 20) return { label: "🔴 FORA", color: "#dc2626" };
  return { label: "⚫ INVIÁVEL", color: "#374151" };
};

const n = (v?: number | null, decimals = 1) =>
  v !== undefined && v !== null ? `${v.toFixed(decimals)}%` : "—";

const fmtNum = (v?: number | null) =>
  v !== undefined && v !== null ? v.toLocaleString("pt-BR") : "—";

// ─── componente principal ─────────────────────────────────────────────────────
export default function Cenarios() {
  const [analyses, setAnalyses] = useState<ScenarioAnalysis[]>([]);
  const [selected, setSelected] = useState<ScenarioAnalysis | null>(null);
  const [candidates, setCandidates] = useState<ScenarioCandidate[]>([]);
  const [jurisdictions, setJurisdictions] = useState<Jurisdiction[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [tab, setTab] = useState<"dados" | "graficos" | "ia">("dados");

  // AI state
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [additionalContext, setAdditionalContext] = useState("");
  const [contextLoading, setContextLoading] = useState(false);
  const [contextSaved, setContextSaved] = useState(false);
  const aiRef = useRef<HTMLDivElement>(null);

  // Modais
  const [showAnalysisForm, setShowAnalysisForm] = useState(false);
  const [showCandidateForm, setShowCandidateForm] = useState(false);
  const [editingAnalysis, setEditingAnalysis] = useState<ScenarioAnalysis | null>(null);
  const [editingCandidate, setEditingCandidate] = useState<ScenarioCandidate | null>(null);
  const [analysisForm, setAnalysisForm] = useState<Partial<ScenarioAnalysis>>({ status: "RASCUNHO", estimatedTurnout: 75, estimatedAbstention: 25, estimatedNullBlank: 8 });
  const [candidateForm, setCandidateForm] = useState<Partial<ScenarioCandidate>>({ partyColorHex: "#4ade80", orderIndex: 0 });

  // Projeção
  const [projection, setProjection] = useState<{ totalElectorate: number; estimatedVoters: number; estimatedValidVotes: number; estimatedNullBlankVotes: number; estimatedAbstentions: number } | null>(null);

  const [generatedAt, setGeneratedAt] = useState("");

  const fetchAnalyses = useCallback(async () => {
    const r = await fetch("/api/scenario-analyses");
    setAnalyses(await r.json());
  }, []);

  const fetchDetail = useCallback(async (id: string) => {
    const [detailRes, candRes] = await Promise.all([
      fetch(`/api/scenario-analyses/${id}`),
      fetch(`/api/scenario-analyses/${id}/candidates`),
    ]);
    const detail = await detailRes.json();
    const cands = await candRes.json();
    setSelected(detail);
    setCandidates(cands);
    if (detail.aiAnalysis) setAiText(detail.aiAnalysis);
    else setAiText("");
    setAdditionalContext(detail.additionalContext ?? "");
    setContextSaved(false);
    setProjection(null);
  }, []);

  useEffect(() => {
    fetchAnalyses();
    Promise.all([
      fetch("/api/jurisdictions").then(r => r.json()),
      fetch("/api/offices").then(r => r.json()),
    ]).then(([j, o]) => { setJurisdictions(j); setOffices(o); });
  }, []);

  const saveAnalysis = async () => {
    const method = editingAnalysis ? "PUT" : "POST";
    const url = editingAnalysis ? `/api/scenario-analyses/${editingAnalysis.id}` : "/api/scenario-analyses";
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(analysisForm) });
    const data = await res.json();
    setShowAnalysisForm(false);
    setEditingAnalysis(null);
    setAnalysisForm({ status: "RASCUNHO", estimatedTurnout: 75, estimatedAbstention: 25, estimatedNullBlank: 8 });
    await fetchAnalyses();
    if (!editingAnalysis && data.id) fetchDetail(data.id);
  };

  const deleteAnalysis = async (id: string) => {
    if (!confirm("Excluir este cenário?")) return;
    await fetch(`/api/scenario-analyses/${id}`, { method: "DELETE" });
    if (selected?.id === id) { setSelected(null); setCandidates([]); }
    fetchAnalyses();
  };

  const duplicateAnalysis = async (id: string) => {
    const res = await fetch(`/api/scenario-analyses/${id}/duplicate`, { method: "POST" });
    if (!res.ok) { alert("Erro ao duplicar cenário"); return; }
    const { id: newId } = await res.json();
    await fetchAnalyses();
    fetchDetail(newId);
  };

  const saveCandidate = async () => {
    if (!selected) return;
    const method = editingCandidate ? "PUT" : "POST";
    const url = editingCandidate
      ? `/api/scenario-analyses/${selected.id}/candidates/${editingCandidate.id}`
      : `/api/scenario-analyses/${selected.id}/candidates`;
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(candidateForm) });
    setShowCandidateForm(false);
    setEditingCandidate(null);
    setCandidateForm({ partyColorHex: "#4ade80", orderIndex: 0 });
    fetchDetail(selected.id);
  };

  const deleteCandidate = async (cid: string) => {
    if (!selected || !confirm("Remover candidato?")) return;
    await fetch(`/api/scenario-analyses/${selected.id}/candidates/${cid}`, { method: "DELETE" });
    fetchDetail(selected.id);
  };

  const runCalculation = async () => {
    if (!selected) return;
    const res = await fetch(`/api/scenario-analyses/${selected.id}/calculate`, { method: "POST" });
    const data = await res.json();
    setProjection(data);
    fetchDetail(selected.id);
  };

  const runAiAnalysis = async () => {
    if (!selected) return;
    setAiText("");
    setAiLoading(true);
    setAiError(null);
    setTab("ia");
    setGeneratedAt(new Date().toLocaleString("pt-BR"));

    try {
      const res = await fetch(`/api/scenario-analyses/${selected.id}/ai-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ additionalContext }),
      });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        fullText += chunk;
        setAiText(t => t + chunk);
      }
      // Salvar no banco
      await fetch(`/api/scenario-analyses/${selected.id}/save-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiAnalysis: fullText, additionalContext }),
      });
      fetchDetail(selected.id);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "Erro desconhecido");
    } finally {
      setAiLoading(false);
    }
  };

  // ─── PDF export ──────────────────────────────────────────────────────────────
  const exportPDF = () => {
    if (!selected) return;
    const electorate = selected.totalElectorate ?? 0;
    const turnout = selected.estimatedTurnout ?? 75;
    const nullBlank = selected.estimatedNullBlank ?? 8;
    const votersEst = Math.round(electorate * (turnout / 100));
    const validVotesEst = Math.round(votersEst * ((100 - nullBlank) / 100));

    const pdfRankMap = new Map<string, number>();
    [...candidates]
      .sort((a, b) => (b.projectedVotes ?? 0) - (a.projectedVotes ?? 0))
      .forEach((c, i) => pdfRankMap.set(c.id, i + 1));
    const candRows = candidates.map(c => {
      const pdfViab = viabilityLabel(c.viabilityScore);
      const pdfShowRank = c.viabilityScore !== undefined && c.viabilityScore < 45 && !!c.projectedVotes;
      const pdfLabel = pdfShowRank ? `${pdfRankMap.get(c.id)}º lugar` : pdfViab.label;
      const pdfColor = pdfShowRank ? "#6b7280" : pdfViab.color;
      return `
      <tr>
        <td><span style="display:inline-block;width:10px;height:10px;background:${c.partyColorHex ?? "#4ade80"};margin-right:6px;"></span>${c.candidateName}</td>
        <td>${c.partyAcronym ?? "—"}</td>
        <td style="color:#16a34a;font-weight:700">${c.baseVotingIntention ?? "—"}%</td>
        <td style="color:#d97706">${c.baseApproval ?? "—"}%</td>
        <td style="color:#dc2626">${c.baseRejection ?? "—"}%</td>
        <td>${c.projectedVotes ? c.projectedVotes.toLocaleString("pt-BR") : "—"}</td>
        <td>${c.projectedPct?.toFixed(1) ?? "—"}%</td>
        <td style="font-weight:700;color:${pdfColor}">${pdfLabel}</td>
      </tr>`;
    }).join("");

    const spectrumRows = SPECTRUM_LABELS.map(s => {
      const electVal = (selected as Record<string, unknown>)[s.key] as number | undefined;
      return electVal ? `<tr><td>${s.label}</td><td style="font-weight:600">${electVal}%</td></tr>` : "";
    }).filter(Boolean).join("");

    const win = window.open("", "_blank", "width=1000,height=700");
    if (!win) return;

    win.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8"/>
<title>POLITIKOS — Análise de Cenário Eleitoral</title>
<script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@600;700&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Inter', sans-serif; font-size: 10.5pt; color: #111; background: #fff; }

  .cover { background: #0a100a; color: #4ade80; padding: 32px 40px 20px; border-bottom: 4px solid #16a34a; }
  .logo { font-family: 'Rajdhani', sans-serif; font-size: 26pt; font-weight: 700; letter-spacing: .15em; color: #4ade80; margin-bottom: 4px; }
  .sub { font-family: 'IBM Plex Mono', monospace; font-size: 7pt; color: #4a7a4a; letter-spacing: .1em; text-transform: uppercase; margin-bottom: 20px; }
  .doc-title { font-family: 'Rajdhani', sans-serif; font-size: 16pt; font-weight: 700; color: #fbbf24; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 4px; }
  .doc-meta { font-family: 'IBM Plex Mono', monospace; font-size: 8pt; color: #6aaa6a; display: flex; gap: 18px; flex-wrap: wrap; }
  .badge { display: inline-block; border: 1px solid #d97706; color: #fbbf24; font-family: 'IBM Plex Mono', monospace; font-size: 7pt; padding: 2px 8px; margin-left: 8px; }

  .section { padding: 20px 40px; }
  .section-title { font-family: 'Rajdhani', sans-serif; font-size: 11pt; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: #16a34a; border-bottom: 1px solid #d1fae5; padding-bottom: 5px; margin-bottom: 12px; }

  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
  .info-box { border: 1px solid #e5e7eb; padding: 10px 14px; }
  .info-label { font-size: 7pt; color: #9ca3af; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 3px; }
  .info-val { font-family: 'Rajdhani', sans-serif; font-size: 18pt; font-weight: 700; color: #111; }
  .info-val.green { color: #16a34a; } .info-val.amber { color: #d97706; } .info-val.red { color: #dc2626; } .info-val.gray { color: #6b7280; }

  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-bottom: 12px; }
  th { background: #f3f4f6; font-weight: 600; padding: 6px 10px; text-align: left; border: 1px solid #e5e7eb; font-size: 8.5pt; }
  td { padding: 5px 10px; border: 1px solid #e5e7eb; font-size: 9pt; }

  .spectrum-table { display: grid; grid-template-columns: repeat(7,1fr); gap: 6px; margin-bottom: 12px; }
  .spec-cell { text-align: center; border: 1px solid #e5e7eb; padding: 8px 4px; }
  .spec-label { font-size: 7.5pt; color: #6b7280; }
  .spec-val { font-family: 'Rajdhani', sans-serif; font-size: 14pt; font-weight: 700; }

  hr.div { border: none; border-top: 1px solid #e5e7eb; margin: 0 40px; }

  .ai-section { padding: 20px 40px 28px; }
  .ai-title { font-family: 'Rajdhani', sans-serif; font-size: 13pt; font-weight: 700; color: #d97706; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 16px; }

  /* markdown */
  .ai-md h1,h2,h3 { font-family: 'Rajdhani', sans-serif; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; margin-top: 16px; margin-bottom: 5px; padding-left: 10px; }
  .ai-md h1 { font-size: 13pt; color: #d97706; border-left: 3px solid #d97706; }
  .ai-md h2 { font-size: 11pt; color: #16a34a; border-left: 3px solid #16a34a; }
  .ai-md h3 { font-size: 10pt; color: #1d4ed8; border-left: 3px solid #1d4ed8; }
  .ai-md p { font-size: 10pt; color: #1f2937; line-height: 1.65; margin-bottom: 8px; }
  .ai-md ul, .ai-md ol { padding-left: 20px; margin-bottom: 10px; }
  .ai-md li { font-size: 10pt; color: #1f2937; line-height: 1.6; margin-bottom: 3px; }
  .ai-md strong { color: #111; font-weight: 600; }
  .ai-md blockquote { border-left: 3px solid #d97706; background: #fffbeb; padding: 8px 14px; margin: 10px 0; color: #92400e; }
  .ai-md hr { border: none; border-top: 1px solid #e5e7eb; margin: 12px 0; }

  .disclaimer { background: #fff7ed; border-top: 2px solid #fbbf24; padding: 10px 40px; font-family: 'IBM Plex Mono', monospace; font-size: 7.5pt; color: #92400e; }
  .footer { background: #0a100a; padding: 10px 40px; display: flex; justify-content: space-between; font-family: 'IBM Plex Mono', monospace; font-size: 7pt; color: #2d5a2d; }

  @page { size: A4; margin: 0; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>

<div class="cover">
  <div class="logo">POLITIKOS</div>
  <div class="sub">Sistema de Monitoramento Eleitoral — Eleições 2026</div>
  <div class="doc-title">Análise de Cenário Eleitoral<span class="badge">VIABILIDADE</span></div>
  <div class="doc-meta">
    <span>📍 ${selected.jurisdictionName ?? "—"} ${selected.jurisdictionUf ? `(${selected.jurisdictionUf})` : ""}</span>
    <span>🗳️ ${selected.officeName ?? "—"}</span>
    <span>👥 ${electorate.toLocaleString("pt-BR")} eleitores</span>
    <span>🕐 ${generatedAt || new Date().toLocaleString("pt-BR")}</span>
  </div>
</div>

<div class="section">
  <div class="section-title">Parâmetros do Cenário</div>
  <div class="grid-2">
    <div class="info-box"><div class="info-label">Eleitorado Total</div><div class="info-val">${electorate.toLocaleString("pt-BR")}</div></div>
    <div class="info-box"><div class="info-label">Comparecimento Estimado</div><div class="info-val green">${turnout}% <span style="font-size:12pt">≈ ${votersEst.toLocaleString("pt-BR")}</span></div></div>
    <div class="info-box"><div class="info-label">Votos Nulos/Brancos</div><div class="info-val amber">${nullBlank}%</div></div>
    <div class="info-box"><div class="info-label">Votos Válidos Estimados</div><div class="info-val green">≈ ${validVotesEst.toLocaleString("pt-BR")}</div></div>
  </div>
  <div class="grid-2">
    <div class="info-box"><div class="info-label">Perfil de Gênero</div><div style="display:flex;gap:16px;margin-top:4px"><span><span style="font-size:8pt;color:#9ca3af">♂</span> <span class="info-val">${selected.pctMale ?? "—"}%</span></span><span><span style="font-size:8pt;color:#9ca3af">♀</span> <span class="info-val">${selected.pctFemale ?? "—"}%</span></span></div></div>
    <div class="info-box"><div class="info-label">Jovens ≤29 anos</div><div class="info-val amber">${selected.pctYouth ?? "—"}%</div></div>
  </div>
</div>

${spectrumRows ? `
<div class="section" style="padding-top:0">
  <div class="section-title">Espectro Político do Eleitorado</div>
  <div class="spectrum-table">
    ${SPECTRUM_LABELS.map(s => {
      const v = (selected as Record<string, unknown>)[s.key] as number | undefined;
      return `<div class="spec-cell"><div class="spec-label">${s.short}</div><div class="spec-val" style="color:${s.color}">${v ?? "—"}${v ? "%" : ""}</div></div>`;
    }).join("")}
  </div>
</div>` : ""}

<hr class="div"/>

<div class="section">
  <div class="section-title">Candidatos — Projeção de Viabilidade</div>
  <table>
    <thead><tr>
      <th>Candidato</th><th>Partido</th><th>Intenção</th><th>Aprovação</th><th>Rejeição</th>
      <th>Votos Proj.</th><th>% Válidos</th><th>Viabilidade</th>
    </tr></thead>
    <tbody>${candRows}</tbody>
  </table>
</div>

${aiText ? `
<hr class="div"/>
<div class="ai-section">
  <div class="ai-title">Análise de Inteligência por IA — PROPERO.AI</div>
  <div class="ai-md" id="aimd"></div>
</div>` : ""}

<div class="disclaimer">
  <strong>⚠ AVISO:</strong> Esta análise foi gerada por sistema computacional e inteligência artificial com base nos parâmetros informados pelo usuário. Não constitui previsão eleitoral oficial. Os resultados são estimativos e sujeitos a variações. Uso interno restrito — POLITIKOS v2.6.0.
</div>
<div class="footer">
  <span>POLITIKOS — ELEIÇÕES GERAIS 2026</span>
  <span>${selected.name}</span>
  <span>${new Date().toLocaleString("pt-BR")}</span>
</div>

<script>
  const md = document.getElementById('aimd');
  if (md) md.innerHTML = marked.parse(${JSON.stringify(aiText)});
  setTimeout(() => window.print(), 900);
</script>
</body></html>`);
    win.document.close();
  };

  // ─── gráficos derivados ───────────────────────────────────────────────────────
  const intentionData = candidates.map((c, i) => ({
    name: c.candidateName.split(" ")[0],
    fullName: c.candidateName,
    intenção: c.baseVotingIntention ?? 0,
    aprovação: c.baseApproval ?? 0,
    rejeição: c.baseRejection ?? 0,
    color: c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length],
  }));

  const projectionDataAll = candidates.filter(c => c.projectedVotes);
  const projectionData = projectionDataAll
    .sort((a, b) => (b.projectedVotes ?? 0) - (a.projectedVotes ?? 0))
    .slice(0, 10)
    .map((c, i) => ({
      name: c.candidateName.split(" ")[0],
      votos: c.projectedVotes ?? 0,
      pct: c.projectedPct ?? 0,
      color: c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length],
    }));

  const spectrumData = SPECTRUM_LABELS
    .filter(s => selected && (selected as Record<string, unknown>)[s.key] !== undefined && (selected as Record<string, unknown>)[s.key] !== null)
    .map(s => ({
      name: s.short,
      label: s.label,
      value: (selected as Record<string, unknown>)[s.key] as number ?? 0,
      color: s.color,
    }));

  const voterPieData = selected ? [
    { name: "Comparecimento", value: selected.estimatedTurnout ?? 75, color: "#4ade80" },
    { name: "Abstenção", value: selected.estimatedAbstention ?? 25, color: "#374151" },
  ] : [];

  const validVotesPieData = selected ? [
    { name: "Votos Válidos", value: 100 - (selected.estimatedNullBlank ?? 8), color: "#4ade80" },
    { name: "Nulos/Brancos", value: selected.estimatedNullBlank ?? 8, color: "#fbbf24" },
  ] : [];

  const viabilityData = (() => {
    const sorted = [...candidates].sort((a, b) => (b.projectedVotes ?? 0) - (a.projectedVotes ?? 0));
    const rankMapViab = new Map<string, number>();
    sorted.forEach((c, i) => rankMapViab.set(c.id, i + 1));
    return candidates.map((c, i) => ({
      name: c.candidateName.split(" ")[0],
      viabilidade: c.viabilityScore ?? 0,
      color: c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length],
      rank: rankMapViab.get(c.id),
      projectedVotes: c.projectedVotes,
    })).sort((a, b) => b.viabilidade - a.viabilidade);
  })();

  // ─── render ───────────────────────────────────────────────────────────────────
  return (
    <div className="flex gap-4 h-full overflow-hidden">

      {/* ── COLUNA ESQUERDA: lista de cenários ── */}
      <div className="w-56 flex-shrink-0 flex flex-col gap-2 overflow-y-auto">
        <div className="flex items-center justify-between flex-shrink-0">
          <span className="font-mono-mil text-[9px] text-green-700">CENÁRIOS ({analyses.length})</span>
          <button
            onClick={() => { setEditingAnalysis(null); setAnalysisForm({ status: "RASCUNHO", estimatedTurnout: 75, estimatedAbstention: 25, estimatedNullBlank: 8 }); setShowAnalysisForm(true); }}
            className="mil-btn text-[9px] px-2 py-0.5"
          >+ NOVO</button>
        </div>

        {analyses.map(a => (
          <div
            key={a.id}
            onClick={() => fetchDetail(a.id)}
            className={`mil-card p-3 cursor-pointer transition-all ${selected?.id === a.id ? "border-green-500 glow-green" : "hover:border-green-800/50"}`}
          >
            <div className="flex items-start justify-between mb-1">
              <span className="rank-badge text-[7px]" style={{ color: STATUS_COLORS[a.status], borderColor: STATUS_COLORS[a.status] + "50" }}>
                {a.status}
              </span>
              {a.aiGeneratedAt && <span className="font-mono-mil text-[8px] text-amber-700" title="Análise IA disponível">◈ IA</span>}
            </div>
            <div className="font-rajdhani font-bold text-xs text-green-300 leading-tight mb-0.5">{a.name}</div>
            <div className="font-mono-mil text-[9px] text-green-700">{a.jurisdictionName} {a.jurisdictionUf ? `(${a.jurisdictionUf})` : ""}</div>
            <div className="font-mono-mil text-[9px] text-green-800">{a.officeName}</div>
            {a.totalElectorate && (
              <div className="font-mono-mil text-[9px] text-green-800 mt-1">
                {a.totalElectorate.toLocaleString("pt-BR")} eleitores
              </div>
            )}
            <div className="flex gap-1 mt-1.5 justify-end">
              <button onClick={async e => { e.stopPropagation(); const res = await fetch(`/api/scenario-analyses/${a.id}`); const full = await res.json(); setEditingAnalysis(full); const { jurisdictionName: _jn, jurisdictionUf: _ju, officeName: _on, officeSphere: _os, candidates: _c, aiAnalysis: _ai, ...editableFields } = full; setAnalysisForm(editableFields); setShowAnalysisForm(true); }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400">[E]</button>
              <button onClick={e => { e.stopPropagation(); duplicateAnalysis(a.id); }} className="font-mono-mil text-[8px] text-amber-700 hover:text-amber-400">[D]</button>
              <button onClick={e => { e.stopPropagation(); deleteAnalysis(a.id); }} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400">[X]</button>
            </div>
          </div>
        ))}

        {analyses.length === 0 && (
          <div className="mil-card p-6 text-center">
            <p className="font-mono-mil text-[10px] text-green-800">SEM CENÁRIOS</p>
          </div>
        )}
      </div>

      {/* ── ÁREA PRINCIPAL ── */}
      {!selected ? (
        <div className="flex-1 mil-card flex items-center justify-center">
          <div className="text-center space-y-3">
            <div className="text-4xl text-green-900">◉</div>
            <p className="font-mono-mil text-xs text-green-800">SELECIONE OU CRIE UM CENÁRIO</p>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col gap-3 overflow-hidden min-w-0">
          {/* Header */}
          <div className="mil-card p-3 flex items-center justify-between flex-shrink-0 flex-wrap gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="rank-badge text-[8px]" style={{ color: STATUS_COLORS[selected.status], borderColor: STATUS_COLORS[selected.status] + "50" }}>{selected.status}</span>
                <h2 className="font-rajdhani font-bold text-base text-green-300">{selected.name}</h2>
              </div>
              <div className="font-mono-mil text-[10px] text-green-700 mt-0.5">
                {selected.officeName} · {selected.jurisdictionName} {selected.jurisdictionUf ? `(${selected.jurisdictionUf})` : ""} · {fmtNum(selected.totalElectorate)} eleitores
                {selected.seatsTotal ? <span className="ml-2 text-amber-600">· {selected.seatsTotal} vaga{selected.seatsTotal > 1 ? "s" : ""}</span> : null}
              </div>
            </div>
            <div className="flex gap-2 flex-wrap">
              <button onClick={runCalculation} className="mil-btn text-xs border-blue-700 text-blue-400 hover:bg-blue-900/20">⚙ CALCULAR</button>
              <button onClick={runAiAnalysis} disabled={aiLoading || candidates.length === 0} className="mil-btn text-xs border-amber-700 text-amber-400 hover:bg-amber-900/20 disabled:opacity-40">
                {aiLoading ? "⟳ ANALISANDO..." : "◈ ANÁLISE IA"}
              </button>
              <button onClick={exportPDF} className="mil-btn text-xs border-blue-800 text-blue-500 hover:bg-blue-900/20">⬇ PDF</button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 flex-shrink-0">
            {(["dados", "graficos", "ia"] as const).map(t => (
              <button key={t} onClick={() => setTab(t)}
                className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-4 py-1.5 border transition-all ${tab === t ? "border-green-500 bg-green-900/30 text-green-400" : "border-green-900/40 text-green-800 hover:text-green-600"}`}>
                {t === "dados" ? "◈ DADOS" : t === "graficos" ? "▣ GRÁFICOS" : "◉ ANÁLISE IA"}
                {t === "ia" && selected.aiGeneratedAt && <span className="ml-1 text-amber-600">●</span>}
              </button>
            ))}
          </div>

          {/* Tab: DADOS */}
          {tab === "dados" && (
            <div className="flex-1 overflow-y-auto space-y-3">
              {/* Projeção calculada */}
              {projection && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                  {[
                    { label: "Eleitorado", value: fmtNum(projection.totalElectorate), color: "#b8d4b8" },
                    { label: "Comparecentes", value: fmtNum(projection.estimatedVoters), color: "#4ade80" },
                    { label: "Votos Válidos", value: fmtNum(projection.estimatedValidVotes), color: "#34d399" },
                    { label: "Nulos/Brancos", value: fmtNum(projection.estimatedNullBlankVotes), color: "#fbbf24" },
                    { label: "Abstenções", value: fmtNum(projection.estimatedAbstentions), color: "#6b7280" },
                  ].map(s => (
                    <div key={s.label} className="mil-card p-3">
                      <div className="font-mono-mil text-[9px] text-green-800">{s.label}</div>
                      <div className="font-rajdhani font-bold text-xl" style={{ color: s.color }}>{s.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Parâmetros do eleitorado */}
              <div className="mil-card p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400">PARÂMETROS DO ELEITORADO</h3>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                  {[
                    { label: "Eleitorado Total", value: fmtNum(selected.totalElectorate), color: "#b8d4b8" },
                    { label: "Comparecimento Est.", value: n(selected.estimatedTurnout, 0), color: "#4ade80" },
                    { label: "Abstenção Est.", value: n(selected.estimatedAbstention, 0), color: "#6b7280" },
                    { label: "Nulos/Brancos Est.", value: n(selected.estimatedNullBlank, 0), color: "#fbbf24" },
                    { label: "Masculino", value: n(selected.pctMale, 0), color: "#60a5fa" },
                    { label: "Feminino", value: n(selected.pctFemale, 0), color: "#f472b6" },
                    { label: "Jovens ≤29", value: n(selected.pctYouth, 0), color: "#34d399" },
                    { label: "Voto Ideológico", value: n(selected.pctIdeologicalVote, 0), color: "#a78bfa" },
                  ].map(p => (
                    <div key={p.label} className="border border-green-900/20 p-2">
                      <div className="font-mono-mil text-[9px] text-green-800">{p.label}</div>
                      <div className="font-rajdhani font-bold text-xl" style={{ color: p.color }}>{p.value}</div>
                    </div>
                  ))}
                </div>
                <div className="mb-2">
                  <div className="font-mono-mil text-[9px] text-green-700 mb-2 tracking-widest">ESPECTRO POLÍTICO DO ELEITORADO</div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {SPECTRUM_LABELS.map(s => {
                      const val = (selected as Record<string, unknown>)[s.key] as number | undefined;
                      return (
                        <div key={s.key} className="border border-green-900/20 p-2 text-center">
                          <div className="font-mono-mil text-[8px] text-green-800 leading-tight mb-1">{s.short}</div>
                          <div className="font-rajdhani font-bold text-base" style={{ color: s.color }}>{val !== undefined ? `${val}%` : "—"}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Candidatos */}
              <div className="mil-card p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400">CANDIDATOS ({candidates.length})</h3>
                  <button onClick={() => {
                    setEditingCandidate(null);
                    const defaults: Partial<ScenarioCandidate> = { partyColorHex: "#4ade80", orderIndex: candidates.length };
                    if (selected) {
                      if (selected.pctMale    != null) defaults.voterPctMale    = selected.pctMale;
                      if (selected.pctFemale  != null) defaults.voterPctFemale  = selected.pctFemale;
                      if (selected.pctYouth   != null) defaults.voterPctYouth   = selected.pctYouth;
                      if (selected.pctElderly != null) defaults.voterPctElderly = selected.pctElderly;
                      for (const s of SPECTRUM_LABELS) {
                        const v = (selected as Record<string, unknown>)[s.key] as number | undefined;
                        if (v != null) (defaults as Record<string, unknown>)[s.voterKey] = v;
                      }
                    }
                    setCandidateForm(defaults);
                    setShowCandidateForm(true);
                  }} className="mil-btn text-[9px] px-2 py-0.5">+ CANDIDATO</button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full mil-table text-[10px]">
                    <thead>
                      <tr>
                        <th className="text-left">Candidato</th>
                        <th className="text-center">Part.</th>
                        <th className="text-center" style={{ color: "#4ade80" }}>Intenção</th>
                        <th className="text-center" style={{ color: "#34d399" }}>Aprovação</th>
                        <th className="text-center" style={{ color: "#dc2626" }}>Rejeição</th>
                        <th className="text-center">Jovens</th>
                        <th className="text-center">♂/♀</th>
                        <th className="text-center">Votos Proj.</th>
                        <th className="text-center">% Válidos</th>
                        <th className="text-center" title="Baseado na posição relativa às vagas disponíveis após calcular projeção">Viabilidade ⓘ</th>
                        <th className="text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const rankMap = new Map<string, number>();
                        [...candidates]
                          .sort((a, b) => (b.projectedVotes ?? 0) - (a.projectedVotes ?? 0))
                          .forEach((c, i) => rankMap.set(c.id, i + 1));
                        return candidates.map(c => {
                        const viab = viabilityLabel(c.viabilityScore);
                        const rank = rankMap.get(c.id);
                        const showRank = c.viabilityScore !== undefined && c.viabilityScore < 45 && !!c.projectedVotes;
                        const displayLabel = showRank ? `${rank}º lugar` : viab.label;
                        const displayColor = showRank ? "#6b7280" : viab.color;
                        return (
                          <tr key={c.id}>
                            <td>
                              <div className="flex items-center gap-1.5">
                                <div className="w-2.5 h-2.5 flex-shrink-0" style={{ background: c.partyColorHex ?? "#4ade80" }} />
                                <span className="font-rajdhani font-bold text-sm text-green-300">{c.candidateName}</span>
                              </div>
                            </td>
                            <td className="text-center">
                              {c.partyAcronym && <span className="rank-badge text-[8px]" style={{ color: c.partyColorHex ?? "#4ade80", borderColor: (c.partyColorHex ?? "#4ade80") + "50" }}>{c.partyAcronym}</span>}
                            </td>
                            <td className="text-center font-rajdhani font-bold text-base text-green-400">{n(c.baseVotingIntention)}</td>
                            <td className="text-center font-rajdhani font-bold text-base" style={{ color: "#34d399" }}>{n(c.baseApproval)}</td>
                            <td className="text-center font-rajdhani font-bold text-base text-red-400">{n(c.baseRejection)}</td>
                            <td className="text-center font-mono-mil text-[10px] text-amber-400">{n(c.voterPctYouth)}</td>
                            <td className="text-center font-mono-mil text-[9px] text-green-700">{n(c.voterPctMale, 0)} / {n(c.voterPctFemale, 0)}</td>
                            <td className="text-center font-rajdhani font-bold text-base text-amber-400">{c.projectedVotes ? c.projectedVotes.toLocaleString("pt-BR") : "—"}</td>
                            <td className="text-center font-rajdhani font-bold text-base text-green-300">{c.projectedPct ? `${c.projectedPct.toFixed(1)}%` : "—"}</td>
                            <td className="text-center font-rajdhani font-bold text-xs" style={{ color: displayColor }}>{displayLabel}</td>
                            <td className="text-center">
                              <div className="flex gap-1 justify-center">
                                <button onClick={() => { setEditingCandidate(c); setCandidateForm({ ...c }); setShowCandidateForm(true); }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400">[E]</button>
                                <button onClick={() => deleteCandidate(c.id)} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400">[X]</button>
                              </div>
                            </td>
                          </tr>
                        );
                        });
                      })()}
                      {candidates.length === 0 && (
                        <tr><td colSpan={11} className="text-center py-6 text-green-800 font-mono-mil text-xs">NENHUM CANDIDATO — CLIQUE EM + CANDIDATO</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Tab: GRÁFICOS */}
          {tab === "graficos" && (
            <div className="flex-1 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Intenção / Aprovação / Rejeição */}
                <div className="mil-card p-4">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">INTENÇÃO × APROVAÇÃO × REJEIÇÃO</h3>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={intentionData} margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="2 2" stroke="rgba(74,222,128,0.06)" />
                        <XAxis dataKey="name" tick={{ fill: "#b8d4b8", fontSize: 10, fontFamily: "IBM Plex Mono" }} />
                        <YAxis tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} tickFormatter={v => `${v}%`} />
                        <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} formatter={(v: number) => [`${v}%`]} />
                        <Legend wrapperStyle={{ fontFamily: "IBM Plex Mono", fontSize: 10 }} />
                        <Bar dataKey="intenção" fill="#4ade80" maxBarSize={22} />
                        <Bar dataKey="aprovação" fill="#34d399" maxBarSize={22} />
                        <Bar dataKey="rejeição" fill="#dc2626" maxBarSize={22} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Projeção de votos */}
                {projectionData.length > 0 && (
                  <div className="mil-card p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-rajdhani font-bold text-sm text-green-400">PROJEÇÃO DE VOTOS VÁLIDOS</h3>
                      {projectionDataAll.length > 10 && (
                        <span className="font-mono text-xs text-gray-500">top 10 de {projectionDataAll.length} candidatos</span>
                      )}
                    </div>
                    <div style={{ height: `${Math.max(160, projectionData.length * 32)}px` }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={projectionData} layout="vertical" margin={{ top: 0, right: 40, left: 40, bottom: 0 }}>
                          <XAxis type="number" tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} tickFormatter={v => v.toLocaleString("pt-BR")} />
                          <YAxis type="category" dataKey="name" tick={{ fill: "#b8d4b8", fontSize: 11, fontFamily: "IBM Plex Mono" }} />
                          <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} formatter={(v: number) => [v.toLocaleString("pt-BR"), "votos"]} />
                          <Bar dataKey="votos" radius={0} label={{ position: "right", fill: "#fbbf24", fontFamily: "IBM Plex Mono", fontSize: 10, formatter: (v: number) => v.toLocaleString("pt-BR") }}>
                            {projectionData.map((d, i) => <Cell key={i} fill={d.color} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Espectro político */}
                {spectrumData.length > 0 && (
                  <div className="mil-card p-4">
                    <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">ESPECTRO POLÍTICO DO ELEITORADO</h3>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={spectrumData} margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="2 2" stroke="rgba(74,222,128,0.06)" />
                          <XAxis dataKey="name" tick={{ fill: "#b8d4b8", fontSize: 9, fontFamily: "IBM Plex Mono" }} />
                          <YAxis tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} tickFormatter={v => `${v}%`} />
                          <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} formatter={(v: number) => [`${v}%`]} />
                          <Bar dataKey="value" radius={0}>
                            {spectrumData.map((d, i) => <Cell key={i} fill={d.color} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                {/* Viabilidade score */}
                {viabilityData.length > 0 && (
                  <div className="mil-card p-4">
                    <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">SCORE DE VIABILIDADE (0–100)</h3>
                    <div className="space-y-2">
                      {viabilityData.map((d, i) => {
                        const viab = viabilityLabel(d.viabilidade);
                        const chartShowRank = d.viabilidade < 45 && !!d.projectedVotes;
                        const chartLabel = chartShowRank ? `${d.rank}º lugar` : viab.label;
                        const chartColor = chartShowRank ? "#6b7280" : viab.color;
                        return (
                          <div key={i}>
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-mono-mil text-[11px] text-green-300">{d.name}</span>
                              <span className="font-rajdhani font-bold text-sm" style={{ color: chartColor }}>{chartLabel}</span>
                            </div>
                            <div className="mil-progress h-4">
                              <div className="h-full" style={{ width: `${d.viabilidade}%`, background: `linear-gradient(90deg, ${d.color}40, ${d.color})` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Pies: Comparecimento + Votos Válidos */}
                <div className="mil-card p-4">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">COMPOSIÇÃO DO VOTO</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="font-mono-mil text-[9px] text-green-700 mb-2 text-center">COMPARECIMENTO</div>
                      <div className="h-36">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={voterPieData} cx="50%" cy="50%" innerRadius={35} outerRadius={55} paddingAngle={3} dataKey="value">
                              {voterPieData.map((d, i) => <Cell key={i} fill={d.color} />)}
                            </Pie>
                            <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} formatter={(v: number) => [`${v}%`]} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="flex justify-center gap-3">
                        {voterPieData.map(d => <div key={d.name} className="flex items-center gap-1"><div className="w-2 h-2" style={{ background: d.color }} /><span className="font-mono-mil text-[9px] text-green-700">{d.name}: {d.value}%</span></div>)}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono-mil text-[9px] text-green-700 mb-2 text-center">VOTOS VÁLIDOS</div>
                      <div className="h-36">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={validVotesPieData} cx="50%" cy="50%" innerRadius={35} outerRadius={55} paddingAngle={3} dataKey="value">
                              {validVotesPieData.map((d, i) => <Cell key={i} fill={d.color} />)}
                            </Pie>
                            <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} formatter={(v: number) => [`${v}%`]} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="flex justify-center gap-3">
                        {validVotesPieData.map(d => <div key={d.name} className="flex items-center gap-1"><div className="w-2 h-2" style={{ background: d.color }} /><span className="font-mono-mil text-[9px] text-green-700">{d.name}: {d.value}%</span></div>)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Radar por candidato */}
                {candidates.length > 0 && candidates.some(c => c.voterPctFarLeft || c.voterPctLeft || c.voterPctCenter) && (
                  <div className="mil-card p-4">
                    <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">PERFIL IDEOLÓGICO DO ELEITORADO (por candidato)</h3>
                    <div className="h-52">
                      <ResponsiveContainer width="100%" height="100%">
                        <RadarChart data={SPECTRUM_LABELS.map(s => ({
                          label: s.short,
                          ...Object.fromEntries(candidates.map(c => [c.candidateName.split(" ")[0], (c as Record<string, unknown>)[s.voterKey] ?? 0])),
                        }))}>
                          <PolarGrid stroke="rgba(74,222,128,0.15)" />
                          <PolarAngleAxis dataKey="label" tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} />
                          {candidates.map((c, i) => (
                            <Radar key={c.id} name={c.candidateName.split(" ")[0]} dataKey={c.candidateName.split(" ")[0]}
                              stroke={c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length]}
                              fill={c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length]}
                              fillOpacity={0.15} />
                          ))}
                          <Legend wrapperStyle={{ fontFamily: "IBM Plex Mono", fontSize: 10 }} />
                          <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} />
                        </RadarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab: ANÁLISE IA */}
          {tab === "ia" && (
            <div className="flex-1 overflow-y-auto space-y-3" ref={aiRef}>

              {/* Contexto adicional */}
              <div className="mil-card p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400">◎ CONTEXTO ADICIONAL</h3>
                  <button
                    disabled={contextLoading}
                    onClick={async () => {
                      if (!selected) return;
                      setContextLoading(true);
                      try {
                        const res = await fetch("/api/scenario-analyses/generate-context", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            jurisdictionId: selected.jurisdictionId,
                            officeId: selected.officeId,
                            electionYear: new Date().getFullYear() + 1,
                            candidateNames: candidates.map(c => c.candidateName),
                          }),
                        });
                        const data = await res.json();
                        if (data.context) {
                          setAdditionalContext(data.context);
                          setContextSaved(false);
                        }
                      } finally {
                        setContextLoading(false);
                      }
                    }}
                    className="mil-btn text-xs border-green-800 text-green-400 hover:bg-green-900/20 disabled:opacity-40"
                  >
                    {contextLoading ? "⟳ GERANDO..." : "⚡ GERAR IA"}
                  </button>
                </div>
                <textarea
                  value={additionalContext}
                  onChange={e => { setAdditionalContext(e.target.value); setContextSaved(false); }}
                  rows={5}
                  placeholder="Pesquisas eleitorais recentes, alianças regionais, escândalos, eventos políticos relevantes para este pleito..."
                  className="w-full bg-black/40 border border-green-900/40 text-green-200 font-mono text-xs p-2 resize-y focus:outline-none focus:border-green-700/60 placeholder-green-900"
                />
                <div className="flex items-center justify-between">
                  <p className="font-mono-mil text-[9px] text-green-800">Este contexto será incluído no prompt da análise IA e salvo para uso futuro.</p>
                  <button
                    onClick={async () => {
                      if (!selected) return;
                      await fetch(`/api/scenario-analyses/${selected.id}/save-context`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ additionalContext }),
                      });
                      setContextSaved(true);
                      setTimeout(() => setContextSaved(false), 3000);
                    }}
                    className="mil-btn text-xs border-green-900 text-green-600 hover:bg-green-900/20"
                  >
                    {contextSaved ? "✓ SALVO" : "💾 SALVAR"}
                  </button>
                </div>
              </div>

              {/* Header IA */}
              <div className="mil-card p-3 flex items-center justify-between">
                <div>
                  <h3 className="font-rajdhani font-bold text-sm text-amber-400 flex items-center gap-2">
                    ◈ ESTUDO DE VIABILIDADE ELEITORAL — IA
                    {aiLoading && <span className="inline-flex items-center gap-1 font-mono-mil text-[9px] text-amber-600"><span className="inline-block w-2 h-2 border border-amber-500 border-t-transparent rounded-full animate-spin" /> GERANDO...</span>}
                  </h3>
                  <p className="font-mono-mil text-[9px] text-green-700">
                    MODELO: PROPERO.AI ·
                    {selected.aiGeneratedAt
                      ? ` GERADO: ${fmtDateTime(selected.aiGeneratedAt)}`
                      : " NÃO GERADO"}
                  </p>
                </div>
                <div className="flex gap-2">
                  {aiText && !aiLoading && (
                    <button onClick={exportPDF} className="mil-btn text-xs border-blue-800 text-blue-500 hover:bg-blue-900/20">⬇ PDF</button>
                  )}
                  <button onClick={runAiAnalysis} disabled={aiLoading || candidates.length === 0}
                    className="mil-btn text-xs border-amber-700 text-amber-400 hover:bg-amber-900/20 disabled:opacity-40">
                    {aiLoading ? "⟳ GERANDO..." : aiText ? "↻ REGENERAR" : "▶ GERAR"}
                  </button>
                </div>
              </div>

              {aiError && (
                <div className="border border-red-800/40 bg-red-900/10 p-3">
                  <p className="font-mono-mil text-[10px] text-red-400">⚠ {aiError}</p>
                </div>
              )}

              {!aiText && !aiLoading && !aiError && (
                <div className="mil-card p-12 flex flex-col items-center gap-4">
                  <span className="text-3xl text-amber-900">◈</span>
                  <p className="font-mono-mil text-xs text-green-800">
                    {candidates.length === 0
                      ? "Adicione candidatos ao cenário antes de gerar a análise."
                      : "Clique em 'GERAR' para iniciar o estudo de viabilidade por IA."}
                  </p>
                  {candidates.length > 0 && (
                    <button onClick={runAiAnalysis} className="mil-btn border-amber-700 text-amber-400 hover:bg-amber-900/20">▶ GERAR ESTUDO DE VIABILIDADE</button>
                  )}
                </div>
              )}

              {(aiText || aiLoading) && (
                <div className="mil-card p-4">
                  <div
                    className="
                      [&_h1]:font-rajdhani [&_h1]:font-bold [&_h1]:text-amber-400 [&_h1]:text-lg [&_h1]:tracking-widest [&_h1]:uppercase [&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:pl-3 [&_h1]:border-l-2 [&_h1]:border-amber-500
                      [&_h2]:font-rajdhani [&_h2]:font-bold [&_h2]:text-green-400 [&_h2]:text-base [&_h2]:tracking-widest [&_h2]:uppercase [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:pl-3 [&_h2]:border-l-2 [&_h2]:border-green-600
                      [&_h3]:font-rajdhani [&_h3]:font-bold [&_h3]:text-blue-400 [&_h3]:text-sm [&_h3]:tracking-wider [&_h3]:uppercase [&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:pl-2 [&_h3]:border-l [&_h3]:border-blue-700
                      [&_p]:font-mono-mil [&_p]:text-[11px] [&_p]:text-green-100 [&_p]:leading-relaxed [&_p]:mb-2
                      [&_strong]:text-green-300 [&_strong]:font-bold
                      [&_em]:text-amber-300
                      [&_ul]:pl-4 [&_ul]:mb-2 [&_ul]:space-y-0.5
                      [&_ol]:pl-5 [&_ol]:mb-2 [&_ol]:space-y-0.5
                      [&_li]:font-mono-mil [&_li]:text-[11px] [&_li]:text-green-200 [&_li]:leading-relaxed [&_li]:marker:text-green-600
                      [&_blockquote]:border-l-2 [&_blockquote]:border-amber-600 [&_blockquote]:bg-amber-900/10 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:my-2 [&_blockquote]:text-amber-300
                      [&_code]:font-mono-mil [&_code]:bg-green-900/20 [&_code]:text-green-300 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[10px]
                      [&_hr]:border-green-900/30 [&_hr]:my-3
                      [&_table]:w-full [&_table]:text-[10px] [&_table]:my-2
                      [&_th]:font-rajdhani [&_th]:font-bold [&_th]:text-green-400 [&_th]:border [&_th]:border-green-900/40 [&_th]:px-2 [&_th]:py-1 [&_th]:uppercase [&_th]:tracking-widest
                      [&_td]:font-mono-mil [&_td]:text-green-200 [&_td]:border [&_td]:border-green-900/30 [&_td]:px-2 [&_td]:py-1
                      [&_tr:hover_td]:bg-green-900/10
                    "
                  >
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiText}</ReactMarkdown>
                    {aiLoading && <span className="inline-block w-2 h-4 bg-amber-400 ml-0.5 align-middle animate-pulse" />}
                  </div>

                  {aiText && !aiLoading && (
                    <div className="mt-4 pt-3 border-t border-green-900/30 flex items-center justify-between gap-4">
                      <p className="font-mono-mil text-[9px] text-green-900 leading-relaxed">
                        ⚠ Análise gerada por IA com base nos parâmetros informados. Não constitui previsão eleitoral definitiva.
                      </p>
                      <button onClick={exportPDF} className="flex-shrink-0 mil-btn text-xs border-blue-800 text-blue-500 hover:bg-blue-900/20">⬇ EXPORTAR PDF</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── MODAL: Cenário ── */}
      {showAnalysisForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-3xl angled-card max-h-[92vh] overflow-y-auto">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">
              {editingAnalysis ? "EDITAR CENÁRIO" : "NOVO CENÁRIO DE ANÁLISE"}
            </h2>
            <div className="space-y-4">
              {/* Básico */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="md:col-span-2">
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome do Cenário *</label>
                  <input className="mil-input w-full" value={analysisForm.name ?? ""} onChange={e => setAnalysisForm(f => ({...f, name: e.target.value}))} placeholder="Ex: Cenário Base — SP 2026" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Região / Município *</label>
                  <select className="mil-input w-full" value={analysisForm.jurisdictionId ?? ""} onChange={e => setAnalysisForm(f => ({...f, jurisdictionId: e.target.value}))}>
                    <option value="">SELECIONAR</option>
                    {jurisdictions.map(j => <option key={j.id} value={j.id}>{j.name} {j.ufCode ? `(${j.ufCode})` : ""}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cargo *</label>
                  <select className="mil-input w-full" value={analysisForm.officeId ?? ""} onChange={e => setAnalysisForm(f => ({...f, officeId: e.target.value}))}>
                    <option value="">SELECIONAR</option>
                    {offices.map(o => <option key={o.id} value={o.id}>{o.name} ({o.sphere})</option>)}
                  </select>
                </div>
              </div>

              {/* Eleitorado */}
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">PARÂMETROS DO ELEITORADO</div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div>
                    <label className="block font-rajdhani text-[10px] text-amber-600 tracking-widest uppercase mb-1" title="Número de vagas em disputa neste pleito">Vagas em Disputa ★</label>
                    <input type="number" min="1" className="mil-input w-full" style={{ borderBottomColor: "#d97706" }} value={analysisForm.seatsTotal ?? 1} onChange={e => setAnalysisForm(f => ({...f, seatsTotal: e.target.value === "" ? 1 : Number(e.target.value)}))} placeholder="1" />
                  </div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Eleitorado Total</label><input type="number" className="mil-input w-full" value={analysisForm.totalElectorate ?? ""} onChange={e => setAnalysisForm(f => ({...f, totalElectorate: e.target.value === "" ? undefined : Number(e.target.value)}))} placeholder="1000000" /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Comparecimento (%)</label><input type="number" step="0.1" className="mil-input w-full" value={analysisForm.estimatedTurnout ?? ""} onChange={e => setAnalysisForm(f => ({...f, estimatedTurnout: e.target.value === "" ? undefined : Number(e.target.value)}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Abstenção (%)</label><input type="number" step="0.1" className="mil-input w-full" value={analysisForm.estimatedAbstention ?? ""} onChange={e => setAnalysisForm(f => ({...f, estimatedAbstention: e.target.value === "" ? undefined : Number(e.target.value)}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nulos/Brancos (%)</label><input type="number" step="0.1" className="mil-input w-full" value={analysisForm.estimatedNullBlank ?? ""} onChange={e => setAnalysisForm(f => ({...f, estimatedNullBlank: e.target.value === "" ? undefined : Number(e.target.value)}))} /></div>
                </div>
              </div>

              {/* Perfil demográfico */}
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">PERFIL DEMOGRÁFICO DO ELEITORADO</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { key: "pctMale", label: "Masculino (%)" },
                    { key: "pctFemale", label: "Feminino (%)" },
                    { key: "pctYouth", label: "Jovens ≤29 (%)" },
                    { key: "pctElderly", label: "Idosos 60+ (%)" },
                    { key: "pctIdeologicalVote", label: "Voto Ideológico (%)" },
                    { key: "pctCandidateVote", label: "Voto no Candidato (%)" },
                    { key: "pctPartyVote", label: "Voto na Legenda (%)" },
                  ].map(f => (
                    <div key={f.key}>
                      <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">{f.label}</label>
                      <input type="number" step="0.1" className="mil-input w-full"
                        value={(analysisForm as Record<string, unknown>)[f.key] as number ?? ""}
                        onChange={e => setAnalysisForm(prev => ({...prev, [f.key]: e.target.value === "" ? undefined : Number(e.target.value)}))} />
                    </div>
                  ))}
                </div>
              </div>

              {/* Espectro político */}
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">ESPECTRO POLÍTICO DO ELEITORADO</div>
                <div className="grid grid-cols-3 md:grid-cols-7 gap-2">
                  {SPECTRUM_LABELS.map(s => (
                    <div key={s.key}>
                      <label className="block font-mono-mil text-[9px] tracking-widest uppercase mb-1" style={{ color: s.color }}>{s.short}</label>
                      <input type="number" step="0.1" className="mil-input w-full text-xs"
                        style={{ borderBottomColor: s.color }}
                        value={(analysisForm as Record<string, unknown>)[s.key] as number ?? ""}
                        onChange={e => setAnalysisForm(prev => ({...prev, [s.key]: e.target.value === "" ? undefined : Number(e.target.value)}))} />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                <select className="mil-input w-full" value={analysisForm.status ?? "RASCUNHO"} onChange={e => setAnalysisForm(f => ({...f, status: e.target.value as ScenarioAnalysis["status"]}))}>
                  <option value="RASCUNHO">RASCUNHO</option>
                  <option value="ATIVO">ATIVO</option>
                  <option value="ARQUIVADO">ARQUIVADO</option>
                </select>
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={saveAnalysis} className="mil-btn flex-1">SALVAR CENÁRIO</button>
              <button onClick={() => { setShowAnalysisForm(false); setEditingAnalysis(null); }} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Candidato ── */}
      {showCandidateForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-2xl angled-card max-h-[92vh] overflow-y-auto">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">
              {editingCandidate ? "EDITAR CANDIDATO" : "ADICIONAR CANDIDATO AO CENÁRIO"}
            </h2>
            <div className="space-y-4">
              {/* Identificação */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome do Candidato *</label>
                  <input className="mil-input w-full" value={candidateForm.candidateName ?? ""} onChange={e => setCandidateForm(f => ({...f, candidateName: e.target.value}))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Partido</label>
                  <input className="mil-input w-full" value={candidateForm.partyAcronym ?? ""} onChange={e => setCandidateForm(f => ({...f, partyAcronym: e.target.value}))} placeholder="PT / PL / MDB" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cor</label>
                  <input type="color" className="mil-input w-full h-9 p-1" value={candidateForm.partyColorHex ?? "#4ade80"} onChange={e => setCandidateForm(f => ({...f, partyColorHex: e.target.value}))} />
                </div>
              </div>

              {/* Indicadores base */}
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">INDICADORES ELEITORAIS (da pesquisa)</div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      className="block font-rajdhani text-[10px] text-green-600 tracking-widest uppercase mb-1 cursor-help"
                      title="% de eleitores que votariam neste candidato hoje. Usado na projeção de votos — campo obrigatório para o cálculo."
                    >Intenção de Voto (%) ★</label>
                    <input type="number" step="0.1" className="mil-input w-full" style={{ borderBottomColor: "#4ade80" }}
                      value={candidateForm.baseVotingIntention ?? ""}
                      onChange={e => setCandidateForm(f => ({...f, baseVotingIntention: e.target.value === "" ? undefined : Number(e.target.value)}))}
                      placeholder="ex: 35.0" />
                    <p className="font-mono-mil text-[8px] text-green-800 mt-0.5">Base do cálculo de votos projetados</p>
                  </div>
                  <div>
                    <label
                      className="block font-rajdhani text-[10px] tracking-widest uppercase mb-1 cursor-help"
                      style={{ color: "#34d399" }}
                      title="% de eleitores que aprovam o candidato ou sua gestão. Indica o teto eleitoral potencial — pode ser maior que a intenção de voto."
                    >Aprovação (%)</label>
                    <input type="number" step="0.1" className="mil-input w-full"
                      value={candidateForm.baseApproval ?? ""}
                      onChange={e => setCandidateForm(f => ({...f, baseApproval: e.target.value === "" ? null : Number(e.target.value)}))}
                      placeholder="ex: 52.0" />
                    <p className="font-mono-mil text-[8px] mt-0.5" style={{ color: "#1e5c3a" }}>Teto eleitoral potencial</p>
                  </div>
                  <div>
                    <label
                      className="block font-rajdhani text-[10px] text-red-600 tracking-widest uppercase mb-1 cursor-help"
                      title="% de eleitores que jamais votariam neste candidato. Define o piso de resistência — limita o crescimento da intenção de voto."
                    >Rejeição (%)</label>
                    <input type="number" step="0.1" className="mil-input w-full"
                      value={candidateForm.baseRejection ?? ""}
                      onChange={e => setCandidateForm(f => ({...f, baseRejection: e.target.value === "" ? null : Number(e.target.value)}))}
                      placeholder="ex: 18.0" />
                    <p className="font-mono-mil text-[8px] text-red-900 mt-0.5">Piso de resistência eleitoral</p>
                  </div>
                </div>
              </div>

              {/* Perfil do eleitor */}
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">PERFIL DO ELEITOR DESTE CANDIDATO</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Masculino (%)</label><input type="number" step="0.1" className="mil-input w-full" value={candidateForm.voterPctMale ?? ""} onChange={e => setCandidateForm(f => ({...f, voterPctMale: e.target.value === "" ? undefined : Number(e.target.value)}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Feminino (%)</label><input type="number" step="0.1" className="mil-input w-full" value={candidateForm.voterPctFemale ?? ""} onChange={e => setCandidateForm(f => ({...f, voterPctFemale: e.target.value === "" ? undefined : Number(e.target.value)}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Jovens ≤29 (%)</label><input type="number" step="0.1" className="mil-input w-full" value={candidateForm.voterPctYouth ?? ""} onChange={e => setCandidateForm(f => ({...f, voterPctYouth: e.target.value === "" ? undefined : Number(e.target.value)}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Idosos 60+ (%)</label><input type="number" step="0.1" className="mil-input w-full" value={candidateForm.voterPctElderly ?? ""} onChange={e => setCandidateForm(f => ({...f, voterPctElderly: e.target.value === "" ? undefined : Number(e.target.value)}))} /></div>
                </div>
              </div>

              {/* Espectro do eleitor */}
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">ESPECTRO IDEOLÓGICO DO ELEITORADO DESTE CANDIDATO</div>
                <div className="grid grid-cols-3 md:grid-cols-7 gap-2">
                  {SPECTRUM_LABELS.map(s => (
                    <div key={s.voterKey}>
                      <label className="block font-mono-mil text-[9px] tracking-widest uppercase mb-1" style={{ color: s.color }}>{s.short}</label>
                      <input type="number" step="0.1" className="mil-input w-full text-xs"
                        style={{ borderBottomColor: s.color }}
                        value={(candidateForm as Record<string, unknown>)[s.voterKey] as number ?? ""}
                        onChange={e => setCandidateForm(prev => ({...prev, [s.voterKey]: e.target.value === "" ? undefined : Number(e.target.value)}))} />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-rajdhani text-[10px] text-green-700 tracking-widest uppercase">Perfil / Contexto político</label>
                  <button
                    type="button"
                    disabled={profileLoading || !candidateForm.candidateName}
                    onClick={async () => {
                      if (!candidateForm.candidateName) return;
                      setProfileLoading(true);
                      try {
                        const res = await fetch("/api/scenario-analyses/candidate-profile", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            candidateName: candidateForm.candidateName,
                            partyAcronym: candidateForm.partyAcronym,
                            jurisdiction: selected ? `${selected.jurisdictionId}` : undefined,
                            office: selected ? `${selected.officeId}` : undefined,
                          }),
                        });
                        const data = await res.json();
                        if (data.profile) setCandidateForm(f => ({ ...f, notes: data.profile }));
                      } catch { /* noop */ } finally {
                        setProfileLoading(false);
                      }
                    }}
                    className="font-mono-mil text-[8px] px-2 py-0.5 border border-amber-700/50 text-amber-500 hover:text-amber-300 hover:border-amber-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {profileLoading ? "BUSCANDO..." : "⚡ GERAR PERFIL IA"}
                  </button>
                </div>
                <textarea className="mil-input w-full" rows={5} value={candidateForm.notes ?? ""} onChange={e => setCandidateForm(f => ({...f, notes: e.target.value}))} placeholder="Ex: Governador de TO (2023–2026). Clique em ⚡ GERAR PERFIL IA para buscar automaticamente..." />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={saveCandidate} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => { setShowCandidateForm(false); setEditingCandidate(null); }} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
