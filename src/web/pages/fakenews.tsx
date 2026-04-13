import { useEffect, useState, useRef, useCallback } from "react";
import { useRefreshInterval } from "../lib/refresh-context";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, PieChart, Pie, Cell,
} from "recharts";

// ─── tipos ────────────────────────────────────────────────────────────────────

interface FakeNews {
  id: string;
  title: string;
  content: string;
  summary?: string;
  platform: string;
  sourceUrl?: string;
  sourceName?: string;
  sourceAuthor?: string;
  sourceProfileUrl?: string;
  category: string;
  severity: "BAIXA"|"MEDIA"|"ALTA"|"CRITICA";
  status: string;
  factCheckUrl?: string;
  factCheckOrg?: string;
  factCheckSummary?: string;
  debunkText?: string;
  reach?: number;
  engagement?: number;
  views?: number;
  shares?: number;
  likes?: number;
  comments?: number;
  viralityIndex?: number;
  aiRiskScore?: number;
  detectedAt?: number;
  publishedAt?: number;
  aiGeneratedAt?: number;
  aiAnalysis?: string;
  jurisdictionName?: string;
  media?: FNMedia[];
  entities?: FNEntity[];
  candidates?: FNCandidate[];
  history?: FNHistory[];
  producer?: FNProducer | null;
  tags?: string;
}

interface FNProducer {
  id: string;
  fakeNewsId: string;
  // Identificação pessoal
  fullName?: string;
  socialName?: string;
  cpf?: string;
  rg?: string;
  birthDate?: string;
  sex?: string;
  occupation?: string;
  // Documentação eleitoral
  voterTitle?: string;
  voterSection?: string;
  voterZone?: string;
  voterMunicipality?: string;
  voterState?: string;
  // Contato
  email?: string;
  phone?: string;
  alternatePhone?: string;
  // Endereço
  addressStreet?: string;
  addressNumber?: string;
  addressComplement?: string;
  addressNeighborhood?: string;
  addressCity?: string;
  addressState?: string;
  addressZipCode?: string;
  addressCountry?: string;
  // Geolocalização
  geoLat?: number;
  geoLng?: number;
  geoAccuracyMeters?: number;
  geoCity?: string;
  geoState?: string;
  geoCountry?: string;
  geoSource?: string;
  // Rede / Digital
  ipAddress?: string;
  ipAddressAlt?: string;
  ipProvider?: string;
  ipCity?: string;
  ipState?: string;
  ipCountry?: string;
  ipIsVpn?: boolean;
  ipIsProxy?: boolean;
  ipIsTor?: boolean;
  deviceFingerprint?: string;
  deviceType?: string;
  userAgent?: string;
  // Identidade digital
  platformUsername?: string;
  platformUserId?: string;
  platformProfileUrl?: string;
  platformAccountCreatedAt?: string;
  platformFollowers?: number;
  platformVerified?: boolean;
  platformBio?: string;
  platformIsBot?: boolean;
  platformIsSuspended?: boolean;
  platformSuspectedCoordination?: boolean;
  // Status
  identificationStatus?: string;
  confidenceLevel?: string;
  identificationSource?: string;
  legalStatus?: string;
  // Vínculos políticos
  politicalAffiliation?: string;
  notes?: string;
  createdAt?: number;
  updatedAt?: number;
}

interface FNMedia {
  id: string;
  mediaType: "IMAGE"|"VIDEO"|"AUDIO"|"DOCUMENT"|"SCREENSHOT"|"OTHER";
  url: string;
  thumbnailUrl?: string;
  caption?: string;
  duration?: number;
  orderIndex: number;
}

interface FNEntity {
  id: string;
  entityType: string;
  entityName: string;
  entityDescription?: string;
  role: string;
  sentiment: string;
  excerptText?: string;
}

interface FNCandidate {
  id: string;
  candidateName: string;
  partyAcronym?: string;
  partyColorHex?: string;
  role: string;
  evidenceUrl?: string;
  notes?: string;
}

interface FNHistory {
  id: string;
  fromStatus?: string;
  toStatus: string;
  notes?: string;
  createdAt?: number;
}

interface Stats {
  total: number;
  critica: number;
  monitorando: number;
  removido: number;
  topViral: { id: string; title: string; viralityIndex?: number; platform: string; severity: string }[];
  byPlatform: { platform: string; count: number }[];
  bySeverity: { severity: string; count: number }[];
}

// ─── constantes ───────────────────────────────────────────────────────────────

const PLATFORM_ICONS: Record<string, string> = {
  INSTAGRAM:"📷", FACEBOOK:"📘", TELEGRAM:"✈️", WHATSAPP:"💬",
  X_TWITTER:"𝕏", KWAI:"🎵", YOUTUBE:"▶️", LINKEDIN:"💼",
  BLUESKY:"🦋", BLOG:"📝", RADIO:"📻", TV:"📺", JORNAL:"📰", OUTRO:"🌐",
};
const PLATFORM_LABELS: Record<string,string> = {
  INSTAGRAM:"Instagram",FACEBOOK:"Facebook",TELEGRAM:"Telegram",WHATSAPP:"WhatsApp",
  X_TWITTER:"X / Twitter",KWAI:"Kwai",YOUTUBE:"YouTube",LINKEDIN:"LinkedIn",
  BLUESKY:"BlueSky",BLOG:"Blog",RADIO:"Rádio",TV:"TV",JORNAL:"Jornal",OUTRO:"Outro",
};
const SEVERITY_COLORS: Record<string,string> = {
  BAIXA:"#4ade80", MEDIA:"#fbbf24", ALTA:"#f97316", CRITICA:"#dc2626",
};
const STATUS_COLORS: Record<string,string> = {
  MONITORANDO:"#fbbf24", VERIFICADO_FALSO:"#dc2626", VERIFICADO_ENGANOSO:"#f97316",
  VERIFICADO_VERDADEIRO:"#4ade80", VERIFICADO_SATIRA:"#a78bfa",
  REMOVIDO:"#6b7280", ESCALADO:"#60a5fa", ARQUIVADO:"#374151",
};
const ENTITY_ICONS: Record<string,string> = {
  PESSOA:"◉",EMPRESA:"⬠",ORGANIZACAO:"⬡",PARTIDO:"▣",CANDIDATO:"◎",
  LUGAR:"◈",MARCA:"◆",INSTITUICAO:"◇",EVENTO:"◫",OUTRO:"◑",
};
const SENTIMENT_COLORS: Record<string,string> = {
  POSITIVO:"#4ade80",NEUTRO:"#fbbf24",NEGATIVO:"#f97316",DIFAMATORIO:"#dc2626",
};
const ROLE_CANDIDATE_LABELS: Record<string,string> = {
  PUBLICOU:"Publicou",COMPARTILHOU:"Compartilhou",PATROCINOU:"Patrocinou",
  FINANCIOU:"Financiou",FOI_ALVO:"Foi alvo",DESMENTIU:"Desmentiu",OUTRO:"Outro",
};
const CHART_COLORS = ["#dc2626","#f97316","#fbbf24","#4ade80","#60a5fa","#a78bfa","#34d399","#f472b6"];

const viralLabel = (v?: number) => {
  if (!v) return { label:"INATIVO", color:"#6b7280" };
  if (v>=80) return { label:"VIRAL CRÍTICO", color:"#dc2626" };
  if (v>=60) return { label:"ALTO", color:"#f97316" };
  if (v>=30) return { label:"MODERADO", color:"#fbbf24" };
  return { label:"BAIXO", color:"#4ade80" };
};

const fmtNum = (n?: number|null) => n !== undefined && n !== null ? n.toLocaleString("pt-BR") : "—";
function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDate = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleString("pt-BR") : "—"; };

// ─── componente principal ─────────────────────────────────────────────────────

export default function FakeNews() {
  const { refreshInterval } = useRefreshInterval();
  const [items, setItems] = useState<FakeNews[]>([]);
  const [stats, setStats] = useState<Stats|null>(null);
  const [selected, setSelected] = useState<FakeNews|null>(null);
  const [tab, setTab] = useState<"overview"|"identificacao"|"media"|"entidades"|"candidatos"|"ia"|"historico">("overview");

  // filtros
  const [fPlatform, setFPlatform] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fSeverity, setFSeverity] = useState("");
  const [search, setSearch] = useState("");

  // AI
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string|null>(null);
  const [aiGeneratedAt, setAiGeneratedAt] = useState("");

  // modais
  const [showForm, setShowForm] = useState(false);
  const [showMediaForm, setShowMediaForm] = useState(false);
  const [showEntityForm, setShowEntityForm] = useState(false);
  const [showCandForm, setShowCandForm] = useState(false);
  const [showMetricsForm, setShowMetricsForm] = useState(false);
  const [showProducerForm, setShowProducerForm] = useState(false);
  const [producerForm, setProducerForm] = useState<Partial<FNProducer>>({ identificationStatus: "NAO_IDENTIFICADO", confidenceLevel: "BAIXA", legalStatus: "SEM_ACAO", geoSource: "INVESTIGACAO" });
  const [savingProducer, setSavingProducer] = useState(false);
  const [editingItem, setEditingItem] = useState<FakeNews|null>(null);

  const [form, setForm] = useState<Partial<FakeNews>>({ severity:"MEDIA", status:"MONITORANDO", category:"DESINFORMACAO", platform:"WHATSAPP" });
  const [mediaForm, setMediaForm] = useState<Partial<FNMedia>>({ mediaType:"IMAGE", orderIndex:0 });
  const [entityForm, setEntityForm] = useState<Partial<FNEntity>>({ entityType:"PESSOA", role:"MENCIONADO", sentiment:"NEUTRO" });
  const [candForm, setCandForm] = useState<Partial<FNCandidate>>({ role:"PUBLICOU", partyColorHex:"#dc2626" });
  const [metricsForm, setMetricsForm] = useState<Partial<FakeNews>>({});
  const [lastUpdate, setLastUpdate] = useState(new Date());

  // ── fetches ────────────────────────────────────────────────────────────────
  const fetchList = useCallback(async () => {
    const params = new URLSearchParams();
    if (fPlatform) params.set("platform", fPlatform);
    if (fStatus) params.set("status", fStatus);
    if (fSeverity) params.set("severity", fSeverity);
    const [listRes, statsRes] = await Promise.all([
      fetch(`/api/fake-news?${params}`),
      fetch("/api/fake-news/stats"),
    ]);
    setItems(await listRes.json());
    setStats(await statsRes.json());
    setLastUpdate(new Date());
  }, [fPlatform, fStatus, fSeverity]);

  const fetchDetail = useCallback(async (id: string) => {
    const r = await fetch(`/api/fake-news/${id}`);
    const data = await r.json();
    setSelected(data);
    setAiText(data.aiAnalysis ?? "");
    setAiGeneratedAt(data.aiGeneratedAt ? fmtDate(data.aiGeneratedAt) : "");
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    if (refreshInterval === 0) return;
    const t = setInterval(fetchList, refreshInterval);
    return () => clearInterval(t);
  }, [fetchList, refreshInterval]);

  // ── save/delete ────────────────────────────────────────────────────────────
  const saveItem = async () => {
    const method = editingItem ? "PUT" : "POST";
    const url = editingItem ? `/api/fake-news/${editingItem.id}` : "/api/fake-news";
    const res = await fetch(url, { method, headers:{"Content-Type":"application/json"}, body:JSON.stringify(form) });
    const data = await res.json();
    setShowForm(false); setEditingItem(null); setForm({ severity:"MEDIA", status:"MONITORANDO", category:"DESINFORMACAO", platform:"WHATSAPP" });
    await fetchList();
    if (!editingItem && data.id) fetchDetail(data.id);
    else if (editingItem) fetchDetail(editingItem.id);
  };

  const deleteItem = async (id: string) => {
    if (!confirm("Excluir este registro de Fake News?")) return;
    await fetch(`/api/fake-news/${id}`, { method:"DELETE" });
    if (selected?.id === id) setSelected(null);
    fetchList();
  };

  const saveMedia = async () => {
    if (!selected) return;
    await fetch(`/api/fake-news/${selected.id}/media`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(mediaForm) });
    setShowMediaForm(false); setMediaForm({ mediaType:"IMAGE", orderIndex:0 });
    fetchDetail(selected.id);
  };

  const deleteMedia = async (mid: string) => {
    if (!selected || !confirm("Remover mídia?")) return;
    await fetch(`/api/fake-news/${selected.id}/media/${mid}`, { method:"DELETE" });
    fetchDetail(selected.id);
  };

  const saveEntity = async () => {
    if (!selected) return;
    await fetch(`/api/fake-news/${selected.id}/entities`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(entityForm) });
    setShowEntityForm(false); setEntityForm({ entityType:"PESSOA", role:"MENCIONADO", sentiment:"NEUTRO" });
    fetchDetail(selected.id);
  };

  const saveCandidate = async () => {
    if (!selected) return;
    await fetch(`/api/fake-news/${selected.id}/candidates`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(candForm) });
    setShowCandForm(false); setCandForm({ role:"PUBLICOU", partyColorHex:"#dc2626" });
    fetchDetail(selected.id);
  };

  const saveMetrics = async () => {
    if (!selected) return;
    const res = await fetch(`/api/fake-news/${selected.id}/metrics`, { method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify(metricsForm) });
    const { viralityIndex } = await res.json();
    setShowMetricsForm(false);
    fetchDetail(selected.id); fetchList();
  };

  const saveProducer = async () => {
    if (!selected) return;
    setSavingProducer(true);
    await fetch(`/api/fake-news/${selected.id}/producer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(producerForm),
    });
    setSavingProducer(false);
    setShowProducerForm(false);
    fetchDetail(selected.id);
  };

  const deleteProducer = async () => {
    if (!selected || !confirm("Remover todos os dados de identificação do produtor?")) return;
    await fetch(`/api/fake-news/${selected.id}/producer`, { method: "DELETE" });
    fetchDetail(selected.id);
  };

  const openProducerForm = () => {
    const p = selected?.producer;
    setProducerForm(p ? { ...p } : { identificationStatus: "NAO_IDENTIFICADO", confidenceLevel: "BAIXA", legalStatus: "SEM_ACAO", geoSource: "INVESTIGACAO" });
    setShowProducerForm(true);
  };

  // ── AI analysis ────────────────────────────────────────────────────────────
  const runAi = async () => {
    if (!selected) return;
    setAiText(""); setAiLoading(true); setAiError(null);
    setAiGeneratedAt(new Date().toLocaleString("pt-BR"));
    setTab("ia");
    try {
      const res = await fetch(`/api/fake-news/${selected.id}/ai-analysis`, { method:"POST" });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream:true });
        full += chunk; setAiText(t => t + chunk);
      }
      // Extrair risk score do texto gerado
      const scoreMatch = full.match(/(\d{1,3})\/100/);
      const riskScore = scoreMatch ? Math.min(100, parseInt(scoreMatch[1])) : null;
      await fetch(`/api/fake-news/${selected.id}/save-ai`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ aiAnalysis:full, aiRiskScore:riskScore }) });
      fetchDetail(selected.id); fetchList();
    } catch(e) { setAiError(e instanceof Error ? e.message : "Erro"); }
    finally { setAiLoading(false); }
  };

  // ── PDF export ──────────────────────────────────────────────────────────────
  const exportPDF = () => {
    if (!selected) return;
    const win = window.open("", "_blank", "width=1000,height=700");
    if (!win) return;
    const vrl = viralLabel(selected.viralityIndex);
    win.document.write(`<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"/>
<title>POLITIKOS — Fake News: ${selected.title}</title>
<script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@600;700&family=IBM+Plex+Mono:wght@400;500&family=Inter:wght@400;500;600&display=swap');
  *{box-sizing:border-box;margin:0;padding:0} body{font-family:'Inter',sans-serif;font-size:10.5pt;color:#111}
  .cover{background:#080d08;padding:28px 40px 20px;border-bottom:4px solid #dc2626}
  .logo{font-family:'Rajdhani',sans-serif;font-size:24pt;font-weight:700;letter-spacing:.15em;color:#4ade80;margin-bottom:4px}
  .sub{font-family:'IBM Plex Mono',monospace;font-size:7pt;color:#4a7a4a;letter-spacing:.1em;text-transform:uppercase;margin-bottom:16px}
  .alert-title{font-family:'Rajdhani',sans-serif;font-size:15pt;font-weight:700;color:#dc2626;text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px}
  .badges{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  .badge{display:inline-block;border:1px solid;font-family:'IBM Plex Mono',monospace;font-size:7pt;padding:2px 8px}
  .section{padding:18px 40px} .section-title{font-family:'Rajdhani',sans-serif;font-size:11pt;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#dc2626;border-bottom:1px solid #fee2e2;padding-bottom:5px;margin-bottom:10px}
  .metrics-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:14px}
  .metric{border:1px solid #e5e7eb;padding:8px;text-align:center}
  .metric-label{font-size:7pt;color:#9ca3af;text-transform:uppercase}
  .metric-val{font-family:'Rajdhani',sans-serif;font-size:18pt;font-weight:700}
  table{width:100%;border-collapse:collapse;font-size:9.5pt;margin-bottom:12px}
  th{background:#f3f4f6;font-weight:600;padding:6px 10px;text-align:left;border:1px solid #e5e7eb;font-size:8.5pt}
  td{padding:5px 10px;border:1px solid #e5e7eb;font-size:9pt}
  .content-box{background:#f9fafb;border:1px solid #e5e7eb;padding:12px 16px;font-size:10pt;line-height:1.6;margin-bottom:12px}
  hr.div{border:none;border-top:1px solid #e5e7eb;margin:0 40px}
  .ai-section{padding:18px 40px 26px}
  .ai-md h1,h2,h3{font-family:'Rajdhani',sans-serif;font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-top:14px;margin-bottom:4px;padding-left:8px}
  .ai-md h1{font-size:13pt;color:#dc2626;border-left:3px solid #dc2626}
  .ai-md h2{font-size:11pt;color:#d97706;border-left:3px solid #d97706}
  .ai-md h3{font-size:10pt;color:#1d4ed8;border-left:3px solid #1d4ed8}
  .ai-md p{font-size:10pt;color:#1f2937;line-height:1.65;margin-bottom:7px}
  .ai-md ul,.ai-md ol{padding-left:18px;margin-bottom:8px}
  .ai-md li{font-size:10pt;color:#1f2937;line-height:1.6;margin-bottom:2px}
  .ai-md strong{color:#111;font-weight:600}
  .ai-md blockquote{border-left:3px solid #dc2626;background:#fef2f2;padding:7px 12px;margin:8px 0;color:#991b1b}
  .ai-md hr{border:none;border-top:1px solid #e5e7eb;margin:10px 0}
  .disclaimer{background:#fff7ed;border-top:2px solid #fbbf24;padding:10px 40px;font-family:'IBM Plex Mono',monospace;font-size:7.5pt;color:#92400e}
  .footer{background:#080d08;padding:10px 40px;display:flex;justify-content:space-between;font-family:'IBM Plex Mono',monospace;font-size:7pt;color:#2d5a2d}
  @page{size:A4;margin:0} @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="cover">
  <div class="logo">POLITIKOS</div>
  <div class="sub">Sistema de Monitoramento Eleitoral — Módulo Fake News</div>
  <div class="alert-title">⚠ ALERTA DE DESINFORMAÇÃO</div>
  <div style="font-family:'Inter',sans-serif;font-size:13pt;font-weight:600;color:#f87171;margin-top:6px">${selected.title}</div>
  <div class="badges">
    <span class="badge" style="color:${SEVERITY_COLORS[selected.severity]};border-color:${SEVERITY_COLORS[selected.severity]}">SEVERIDADE: ${selected.severity}</span>
    <span class="badge" style="color:${STATUS_COLORS[selected.status]??'#6b7280'};border-color:${STATUS_COLORS[selected.status]??'#6b7280'}">${selected.status}</span>
    <span class="badge" style="color:#60a5fa;border-color:#1d4ed8">${PLATFORM_ICONS[selected.platform]} ${PLATFORM_LABELS[selected.platform]??selected.platform}</span>
    <span class="badge" style="color:${vrl.color};border-color:${vrl.color}">VIRAL: ${selected.viralityIndex?.toFixed(1)??0}/100 — ${vrl.label}</span>
    <span class="badge" style="color:#fbbf24;border-color:#d97706">DETECTADO: ${fmtDate(selected.detectedAt)}</span>
  </div>
</div>

<div class="section">
  <div class="section-title">Métricas de Alcance e Engajamento</div>
  <div class="metrics-grid">
    <div class="metric"><div class="metric-label">Alcance</div><div class="metric-val" style="color:#4ade80">${fmtNum(selected.reach)}</div></div>
    <div class="metric"><div class="metric-label">Visualizações</div><div class="metric-val" style="color:#60a5fa">${fmtNum(selected.views)}</div></div>
    <div class="metric"><div class="metric-label">Compartilhamentos</div><div class="metric-val" style="color:#f97316">${fmtNum(selected.shares)}</div></div>
    <div class="metric"><div class="metric-label">Engajamento</div><div class="metric-val" style="color:#a78bfa">${fmtNum(selected.engagement)}</div></div>
    <div class="metric"><div class="metric-label">Curtidas</div><div class="metric-val" style="color:#f472b6">${fmtNum(selected.likes)}</div></div>
    <div class="metric"><div class="metric-label">Índice Viral</div><div class="metric-val" style="color:${vrl.color}">${selected.viralityIndex?.toFixed(1)??0}</div></div>
  </div>
</div>

<div class="section" style="padding-top:0">
  <div class="section-title">Conteúdo Analisado</div>
  <div class="content-box">${selected.content}</div>
  ${selected.factCheckSummary ? `<div style="background:#fef2f2;border:1px solid #fca5a5;padding:10px 14px;font-size:9.5pt;color:#991b1b"><strong>✓ FACT-CHECK (${selected.factCheckOrg??'—'}):</strong> ${selected.factCheckSummary}</div>` : ""}
</div>

${(selected.entities??[]).length > 0 ? `
<div class="section" style="padding-top:0">
  <div class="section-title">Entidades Citadas</div>
  <table><thead><tr><th>Tipo</th><th>Entidade</th><th>Papel</th><th>Sentimento</th><th>Trecho</th></tr></thead>
  <tbody>${(selected.entities??[]).map(e=>`<tr><td>${e.entityType}</td><td><strong>${e.entityName}</strong></td><td>${e.role}</td><td>${e.sentiment}</td><td style="font-size:8.5pt;color:#6b7280">${e.excerptText??'—'}</td></tr>`).join("")}</tbody></table>
</div>` : ""}

${(selected.candidates??[]).length > 0 ? `
<div class="section" style="padding-top:0">
  <div class="section-title">Candidatos Vinculados</div>
  <table><thead><tr><th>Candidato</th><th>Partido</th><th>Papel</th><th>Notas</th></tr></thead>
  <tbody>${(selected.candidates??[]).map(c=>`<tr><td><strong>${c.candidateName}</strong></td><td>${c.partyAcronym??'—'}</td><td>${ROLE_CANDIDATE_LABELS[c.role]??c.role}</td><td style="font-size:8.5pt;color:#6b7280">${c.notes??'—'}</td></tr>`).join("")}</tbody></table>
</div>` : ""}

${aiText ? `<hr class="div"/>
<div class="ai-section">
  <div class="section-title" style="color:#dc2626">Análise de Inteligência por IA — ${aiGeneratedAt}</div>
  <div class="ai-md" id="aimd"></div>
</div>` : ""}

<div class="disclaimer"><strong>⚠ AVISO:</strong> Este relatório foi gerado pelo sistema POLITIKOS. A análise por IA é auxiliar e não substitui verificação humana especializada. Uso interno restrito.</div>
<div class="footer"><span>POLITIKOS — MÓDULO FAKE NEWS</span><span>${selected.id}</span><span>${new Date().toLocaleString("pt-BR")}</span></div>

<script>
  const md=document.getElementById('aimd');
  if(md) md.innerHTML=marked.parse(${JSON.stringify(aiText)});
  setTimeout(()=>window.print(), 800);
</script></body></html>`);
    win.document.close();
  };

  // ── derived ────────────────────────────────────────────────────────────────
  const filtered = items.filter(i =>
    !search || i.title.toLowerCase().includes(search.toLowerCase()) ||
    i.sourceName?.toLowerCase().includes(search.toLowerCase()) ||
    i.sourceAuthor?.toLowerCase().includes(search.toLowerCase())
  );

  const pieData = stats ? [
    { name:"Crítica", value:stats.critica, color:"#dc2626" },
    { name:"Moniton.", value:stats.monitorando, color:"#fbbf24" },
    { name:"Removido", value:stats.removido, color:"#6b7280" },
    { name:"Outros", value:Math.max(0, stats.total - stats.critica - stats.monitorando - stats.removido), color:"#4ade80" },
  ].filter(d => d.value > 0) : [];

  // ─── render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-4 h-full overflow-hidden">

      {/* HEADER */}
      <div className="flex items-center justify-between flex-shrink-0 flex-wrap gap-2">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-red-400 flex items-center gap-2">
            ⚠ MONITORAMENTO DE FAKE NEWS
            {stats && stats.critica > 0 && (
              <span className="rank-badge text-[10px] text-red-300 border-red-600 mil-pulse">{stats.critica} CRÍTICO{stats.critica>1?"S":""}</span>
            )}
          </h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            DESINFORMAÇÃO ELEITORAL — ATZ: {lastUpdate.toLocaleTimeString("pt-BR")} — AUTO-REFRESH 60s
          </p>
        </div>
        <button onClick={() => { setEditingItem(null); setForm({ severity:"MEDIA", status:"MONITORANDO", category:"DESINFORMACAO", platform:"WHATSAPP" }); setShowForm(true); }} className="mil-btn border-red-700 text-red-400 hover:bg-red-900/20">
          + REGISTRAR FAKE NEWS
        </button>
      </div>

      {/* STATS CARDS */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2 flex-shrink-0">
          <div className="mil-card p-3 col-span-2">
            <div className="font-mono-mil text-[9px] text-green-800">TOTAL REGISTRADO</div>
            <div className="font-rajdhani font-bold text-4xl text-green-300">{stats.total}</div>
          </div>
          {[
            { label:"Casos Críticos", val:stats.critica, color:"#dc2626" },
            { label:"Monitorando", val:stats.monitorando, color:"#fbbf24" },
            { label:"Removidos", val:stats.removido, color:"#6b7280" },
          ].map(s => (
            <div key={s.label} className="mil-card p-3">
              <div className="font-mono-mil text-[9px] text-green-800">{s.label}</div>
              <div className="font-rajdhani font-bold text-3xl" style={{ color:s.color }}>{s.val}</div>
            </div>
          ))}
          <div className="mil-card p-3">
            <div className="font-mono-mil text-[9px] text-green-800 mb-1">TOP VIRAL</div>
            {stats.topViral[0] && (
              <div>
                <div className="font-mono-mil text-[9px] text-red-400 truncate">{stats.topViral[0].title.slice(0,40)}...</div>
                <div className="font-rajdhani font-bold text-lg text-red-400">{stats.topViral[0].viralityIndex?.toFixed(1)}/100</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MAIN LAYOUT */}
      <div className="flex gap-3 flex-1 min-h-0 overflow-hidden">

        {/* ── LISTA ── */}
        <div className="w-64 flex-shrink-0 flex flex-col gap-2 overflow-hidden">
          {/* Filtros */}
          <div className="flex flex-col gap-1.5 flex-shrink-0">
            <input className="mil-input text-xs" placeholder="BUSCAR..." value={search} onChange={e => setSearch(e.target.value)} />
            <select className="mil-input text-xs" value={fPlatform} onChange={e => setFPlatform(e.target.value)}>
              <option value="">PLATAFORMA: TODAS</option>
              {Object.entries(PLATFORM_LABELS).map(([k,v]) => <option key={k} value={k}>{PLATFORM_ICONS[k]} {v}</option>)}
            </select>
            <div className="flex gap-1.5">
              <select className="mil-input text-xs flex-1" value={fSeverity} onChange={e => setFSeverity(e.target.value)}>
                <option value="">SEVERIDADE</option>
                {["BAIXA","MEDIA","ALTA","CRITICA"].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select className="mil-input text-xs flex-1" value={fStatus} onChange={e => setFStatus(e.target.value)}>
                <option value="">STATUS</option>
                {["MONITORANDO","VERIFICADO_FALSO","VERIFICADO_ENGANOSO","REMOVIDO","ESCALADO"].map(s => <option key={s} value={s}>{s.replace("_"," ")}</option>)}
              </select>
            </div>
            <span className="font-mono-mil text-[9px] text-green-700">{filtered.length} registros</span>
          </div>

          {/* Items */}
          <div className="overflow-y-auto flex flex-col gap-1.5 flex-1">
            {filtered.map(item => {
              const vrl = viralLabel(item.viralityIndex);
              return (
                <div
                  key={item.id}
                  onClick={() => { fetchDetail(item.id); setTab("overview"); }}
                  className={`mil-card p-2.5 cursor-pointer transition-all ${selected?.id === item.id ? "border-red-500 glow-red" : "hover:border-red-900/50"}`}
                  style={{ borderLeftWidth: 3, borderLeftColor: SEVERITY_COLORS[item.severity] ?? "#4ade80" }}
                >
                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <span className="font-mono-mil text-[9px]">{PLATFORM_ICONS[item.platform]}</span>
                    <span className="rank-badge text-[7px]" style={{ color:SEVERITY_COLORS[item.severity], borderColor:SEVERITY_COLORS[item.severity]+"50" }}>{item.severity}</span>
                    <span className="rank-badge text-[7px]" style={{ color:STATUS_COLORS[item.status]??"#6b7280", borderColor:(STATUS_COLORS[item.status]??"#6b7280")+"50" }}>{item.status.replace("_"," ")}</span>
                  </div>
                  <div className="font-rajdhani font-bold text-xs text-red-200 leading-tight mb-1 line-clamp-2">{item.title}</div>
                  <div className="font-mono-mil text-[9px] text-green-700 truncate">{item.sourceName ?? item.sourceAuthor ?? "—"}</div>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="font-mono-mil text-[9px]" style={{ color:vrl.color }}>◉ {item.viralityIndex?.toFixed(1)??0}</span>
                    <span className="font-mono-mil text-[9px] text-green-800">{fmtNum(item.reach)} alc.</span>
                  </div>
                  <div className="flex gap-1 justify-end mt-1">
                    <button onClick={e => { e.stopPropagation(); setEditingItem(item); setForm({...item}); setShowForm(true); }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400">[E]</button>
                    <button onClick={e => { e.stopPropagation(); deleteItem(item.id); }} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400">[X]</button>
                  </div>
                </div>
              );
            })}
            {filtered.length === 0 && (
              <div className="mil-card p-6 text-center"><p className="font-mono-mil text-[10px] text-green-800">SEM REGISTROS</p></div>
            )}
          </div>
        </div>

        {/* ── DETALHE ── */}
        {!selected ? (
          <div className="flex-1 mil-card flex flex-col items-center justify-center gap-4">
            {/* Mini charts */}
            {stats && (
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <div className="font-mono-mil text-[9px] text-green-700 mb-2 text-center">POR PLATAFORMA</div>
                  <div className="h-36">
                    <ResponsiveContainer width={200} height="100%">
                      <BarChart data={stats.byPlatform.slice(0,6)} margin={{ top:0,right:0,left:-30,bottom:0 }}>
                        <XAxis dataKey="platform" tick={{ fill:"#b8d4b8", fontSize:8, fontFamily:"IBM Plex Mono" }} tickFormatter={p => PLATFORM_ICONS[p]??p.slice(0,3)} />
                        <YAxis tick={{ fill:"#4ade80", fontSize:8, fontFamily:"IBM Plex Mono" }} />
                        <Tooltip contentStyle={{ background:"#0d140d", border:"1px solid #1e3a1e", fontFamily:"IBM Plex Mono", fontSize:10 }} labelFormatter={p => PLATFORM_LABELS[p]??p} />
                        <Bar dataKey="count" fill="#dc2626" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div>
                  <div className="font-mono-mil text-[9px] text-green-700 mb-2 text-center">POR STATUS</div>
                  <div className="h-36">
                    <ResponsiveContainer width={180} height="100%">
                      <PieChart>
                        <Pie data={pieData} cx="50%" cy="50%" innerRadius={40} outerRadius={62} paddingAngle={3} dataKey="value">
                          {pieData.map((d,i) => <Cell key={i} fill={d.color} />)}
                        </Pie>
                        <Tooltip contentStyle={{ background:"#0d140d", border:"1px solid #1e3a1e", fontFamily:"IBM Plex Mono", fontSize:10 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}
            <p className="font-mono-mil text-xs text-green-800">SELECIONE UM REGISTRO PARA VER O DETALHE</p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-2 overflow-hidden min-w-0">
            {/* Header do item */}
            <div className="mil-card p-3 flex-shrink-0" style={{ borderLeftWidth:4, borderLeftColor: SEVERITY_COLORS[selected.severity] }}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-mono-mil text-sm">{PLATFORM_ICONS[selected.platform]}</span>
                    <span className="font-mono-mil text-[10px] text-green-500">{PLATFORM_LABELS[selected.platform]}</span>
                    <span className="rank-badge text-[8px]" style={{ color:SEVERITY_COLORS[selected.severity], borderColor:SEVERITY_COLORS[selected.severity]+"50" }}>{selected.severity}</span>
                    <span className="rank-badge text-[8px]" style={{ color:STATUS_COLORS[selected.status]??"#6b7280", borderColor:(STATUS_COLORS[selected.status]??"#6b7280")+"50" }}>{selected.status.replace(/_/g," ")}</span>
                    {selected.aiRiskScore && (
                      <span className="rank-badge text-[8px] text-red-400 border-red-800">RISCO IA: {selected.aiRiskScore}/100</span>
                    )}
                  </div>
                  <h2 className="font-rajdhani font-bold text-sm text-red-200 leading-tight line-clamp-2">{selected.title}</h2>
                  <div className="font-mono-mil text-[9px] text-green-700 mt-0.5">
                    {selected.sourceName && <span>{selected.sourceName}</span>}
                    {selected.sourceAuthor && <span> · {selected.sourceAuthor}</span>}
                    {selected.publishedAt && <span> · {fmtDate(selected.publishedAt)}</span>}
                  </div>
                </div>
                <div className="flex gap-1.5 flex-shrink-0">
                  <button onClick={() => { setMetricsForm({ reach:selected.reach??0, views:selected.views??0, shares:selected.shares??0, likes:selected.likes??0, engagement:selected.engagement??0, comments:selected.comments??0 }); setShowMetricsForm(true); }} className="font-rajdhani text-[9px] font-bold tracking-widest uppercase px-2 py-1 border border-green-800 text-green-600 hover:text-green-400">
                    ↻ MÉTRICAS
                  </button>
                  <button onClick={runAi} disabled={aiLoading} className="mil-btn text-[9px] border-amber-700 text-amber-400 hover:bg-amber-900/20 disabled:opacity-40">
                    {aiLoading ? "⟳ IA..." : "◈ ANÁLISE IA"}
                  </button>
                  <button onClick={exportPDF} className="mil-btn text-[9px] border-blue-800 text-blue-400">⬇ PDF</button>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex gap-1 flex-shrink-0 flex-wrap">
              {(["overview","identificacao","media","entidades","candidatos","ia","historico"] as const).map(t => {
                const hasProducer = !!selected.producer;
                const idStatus = selected.producer?.identificationStatus;
                const idColor = idStatus === "CONFIRMADO" || idStatus === "INDICIADO" ? "#dc2626"
                  : idStatus === "IDENTIFICADO" ? "#fbbf24"
                  : idStatus === "PARCIALMENTE_IDENTIFICADO" ? "#f97316"
                  : "#6b7280";
                return (
                  <button key={t} onClick={() => setTab(t)}
                    className={`font-rajdhani text-[9px] font-bold tracking-widest uppercase px-3 py-1 border transition-all ${tab===t ? "border-red-600 bg-red-900/20 text-red-400" : "border-green-900/40 text-green-800 hover:text-green-600"}`}>
                    {t==="overview" ? "◉ VISÃO GERAL"
                      : t==="identificacao" ? <span className="flex items-center gap-1">◎ IDENTIFICAÇÃO {hasProducer && <span style={{ color: idColor }}>●</span>}</span>
                      : t==="media" ? `▶ MÍDIA (${selected.media?.length??0})`
                      : t==="entidades" ? `⬡ ENTIDADES (${selected.entities?.length??0})`
                      : t==="candidatos" ? `◎ CANDIDATOS (${selected.candidates?.length??0})`
                      : t==="ia" ? <span className="flex items-center gap-1">◈ ANÁLISE IA {selected.aiGeneratedAt && <span className="text-amber-500">●</span>}</span>
                      : "▣ HISTÓRICO"}
                  </button>
                );
              })}
            </div>

            {/* ── TAB: VISÃO GERAL ── */}
            {tab==="overview" && (
              <div className="flex-1 overflow-y-auto space-y-3">
                {/* Métricas */}
                <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                  {[
                    { label:"Alcance", val:selected.reach, color:"#4ade80", icon:"👁" },
                    { label:"Visualizações", val:selected.views, color:"#60a5fa", icon:"▶" },
                    { label:"Compartilhamentos", val:selected.shares, color:"#f97316", icon:"↗" },
                    { label:"Curtidas", val:selected.likes, color:"#f472b6", icon:"♥" },
                    { label:"Engajamento", val:selected.engagement, color:"#a78bfa", icon:"⚡" },
                    { label:"Comentários", val:selected.comments, color:"#34d399", icon:"💬" },
                  ].map(m => (
                    <div key={m.label} className="mil-card p-2 text-center">
                      <div className="font-mono-mil text-[8px] text-green-800">{m.icon} {m.label}</div>
                      <div className="font-rajdhani font-bold text-xl" style={{ color:m.color }}>{fmtNum(m.val)}</div>
                    </div>
                  ))}
                </div>

                {/* Índice de viralização */}
                {(() => {
                  const vrl = viralLabel(selected.viralityIndex);
                  return (
                    <div className="mil-card p-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-rajdhani font-bold text-sm text-red-400">ÍNDICE DE VIRALIZAÇÃO</span>
                        <span className="font-rajdhani font-bold text-2xl" style={{ color:vrl.color }}>{selected.viralityIndex?.toFixed(1)??0}/100</span>
                      </div>
                      <div className="mil-progress h-5">
                        <div className="h-full" style={{ width:`${selected.viralityIndex??0}%`, background:`linear-gradient(90deg, ${vrl.color}40, ${vrl.color})` }} />
                      </div>
                      <div className="font-mono-mil text-[10px] mt-1" style={{ color:vrl.color }}>{vrl.label}</div>
                    </div>
                  );
                })()}

                {/* Conteúdo */}
                <div className="mil-card p-4">
                  <div className="font-rajdhani font-bold text-xs text-red-400 tracking-widest mb-2">CONTEÚDO DA DESINFORMAÇÃO</div>
                  <p className="font-mono-mil text-[11px] text-green-200 leading-relaxed">{selected.content}</p>
                  {selected.summary && (
                    <div className="mt-2 pt-2 border-t border-green-900/20">
                      <div className="font-mono-mil text-[9px] text-green-700 mb-1">RESUMO:</div>
                      <p className="font-mono-mil text-[10px] text-green-400 italic">{selected.summary}</p>
                    </div>
                  )}
                </div>

                {/* Fact-check */}
                {selected.factCheckSummary && (
                  <div className="mil-card p-4 border-l-2 border-l-green-500">
                    <div className="font-rajdhani font-bold text-xs text-green-400 tracking-widest mb-1">✓ FACT-CHECK — {selected.factCheckOrg}</div>
                    <p className="font-mono-mil text-[11px] text-green-200">{selected.factCheckSummary}</p>
                    {selected.factCheckUrl && (
                      <a href={selected.factCheckUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[10px] text-green-600 hover:text-green-400 mt-1 block">
                        🔗 {selected.factCheckUrl}
                      </a>
                    )}
                  </div>
                )}

                {/* Links */}
                {selected.sourceUrl && (
                  <div className="mil-card p-3">
                    <div className="font-mono-mil text-[9px] text-green-700 mb-1">URL ORIGINAL:</div>
                    <a href={selected.sourceUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[10px] text-red-500 hover:text-red-300 break-all">
                      🔗 {selected.sourceUrl}
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* ── TAB: IDENTIFICAÇÃO DO PRODUTOR ── */}
            {tab==="identificacao" && (
              <div className="flex-1 overflow-y-auto space-y-3">
                {/* Header */}
                <div className="mil-card p-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-rajdhani font-bold text-sm text-red-400">◎ IDENTIFICAÇÃO DO PRODUTOR DO CONTEÚDO</h3>
                    <p className="font-mono-mil text-[10px] text-green-700">
                      Dados de identificação, localização e rastreamento digital — uso exclusivo investigativo
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {selected.producer && (
                      <button onClick={deleteProducer} className="font-mono-mil text-[9px] text-red-800 hover:text-red-400 border border-red-900/40 px-2 py-1">✕ LIMPAR</button>
                    )}
                    <button onClick={openProducerForm} className="mil-btn text-[9px] border-red-700 text-red-400 hover:bg-red-900/20">
                      {selected.producer ? "✎ EDITAR" : "+ REGISTRAR"}
                    </button>
                  </div>
                </div>

                {!selected.producer ? (
                  <div className="mil-card p-12 flex flex-col items-center gap-4">
                    <span className="text-3xl text-red-900">◎</span>
                    <p className="font-mono-mil text-xs text-green-800 text-center">NENHUMA INFORMAÇÃO DE IDENTIFICAÇÃO REGISTRADA</p>
                    <button onClick={openProducerForm} className="mil-btn border-red-700 text-red-400 hover:bg-red-900/20">+ REGISTRAR IDENTIFICAÇÃO</button>
                  </div>
                ) : (
                  <ProducerDetail producer={selected.producer} />
                )}
              </div>
            )}

            {/* ── TAB: MÍDIA ── */}
            {tab==="media" && (
              <div className="flex-1 overflow-y-auto space-y-3">
                <div className="flex justify-end">
                  <button onClick={() => setShowMediaForm(true)} className="mil-btn text-xs border-green-700 text-green-400">+ ADICIONAR MÍDIA</button>
                </div>
                {(selected.media??[]).length === 0 && (
                  <div className="mil-card p-12 text-center"><p className="font-mono-mil text-xs text-green-800">NENHUMA MÍDIA REGISTRADA</p></div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {(selected.media??[]).map(m => (
                    <div key={m.id} className="mil-card overflow-hidden">
                      {/* Preview */}
                      <div className="relative bg-[#080d08] h-44 flex items-center justify-center overflow-hidden">
                        {m.mediaType === "IMAGE" || m.mediaType === "SCREENSHOT" ? (
                          <img src={m.url} alt={m.caption??""} className="w-full h-full object-cover" onError={e => { (e.target as HTMLImageElement).src="https://picsum.photos/400/220"; }} />
                        ) : m.mediaType === "VIDEO" ? (
                          <video src={m.url} controls className="w-full h-full object-contain" poster={m.thumbnailUrl}>
                            <img src={m.thumbnailUrl ?? "https://picsum.photos/400/220"} alt="thumbnail" className="w-full h-full object-cover" />
                          </video>
                        ) : m.mediaType === "AUDIO" ? (
                          <div className="text-center p-4 w-full">
                            <div className="text-3xl mb-3">🎵</div>
                            <audio src={m.url} controls className="w-full" />
                          </div>
                        ) : (
                          <div className="text-center">
                            <div className="text-3xl text-green-800 mb-2">📄</div>
                            <a href={m.url} target="_blank" rel="noreferrer" className="font-mono-mil text-[10px] text-green-600">ABRIR DOCUMENTO</a>
                          </div>
                        )}
                        <div className="absolute top-2 left-2">
                          <span className="rank-badge text-[8px] text-amber-400 border-amber-800 bg-[#080d08]">{m.mediaType}</span>
                        </div>
                        <button onClick={() => deleteMedia(m.id)} className="absolute top-2 right-2 bg-red-900/80 text-red-300 font-mono-mil text-[9px] px-1.5 py-0.5 hover:bg-red-900">✕</button>
                      </div>
                      <div className="p-2">
                        {m.caption && <p className="font-mono-mil text-[10px] text-green-300">{m.caption}</p>}
                        {m.duration && <p className="font-mono-mil text-[9px] text-green-700">Duração: {Math.floor(m.duration/60)}:{String(m.duration%60).padStart(2,"0")}</p>}
                        <a href={m.url} target="_blank" rel="noreferrer" className="font-mono-mil text-[9px] text-green-700 hover:text-green-400 truncate block mt-1">🔗 {m.url.slice(0,60)}{m.url.length>60?"...":""}</a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── TAB: ENTIDADES ── */}
            {tab==="entidades" && (
              <div className="flex-1 overflow-y-auto space-y-3">
                <div className="flex justify-end">
                  <button onClick={() => setShowEntityForm(true)} className="mil-btn text-xs border-green-700 text-green-400">+ ADICIONAR ENTIDADE</button>
                </div>
                {(selected.entities??[]).length === 0 && (
                  <div className="mil-card p-12 text-center"><p className="font-mono-mil text-xs text-green-800">NENHUMA ENTIDADE REGISTRADA</p></div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(selected.entities??[]).map(e => (
                    <div key={e.id} className="mil-card p-3 border-l-2" style={{ borderLeftColor: SENTIMENT_COLORS[e.sentiment]??"#fbbf24" }}>
                      <div className="flex items-start justify-between mb-1">
                        <div className="flex items-center gap-2">
                          <span className="text-base" style={{ color: SENTIMENT_COLORS[e.sentiment]??"#fbbf24" }}>{ENTITY_ICONS[e.entityType]??"◑"}</span>
                          <span className="rank-badge text-[8px] text-blue-400 border-blue-800">{e.entityType}</span>
                        </div>
                        <span className="rank-badge text-[8px]" style={{ color:SENTIMENT_COLORS[e.sentiment]??"#fbbf24", borderColor:(SENTIMENT_COLORS[e.sentiment]??"#fbbf24")+"50" }}>{e.sentiment}</span>
                      </div>
                      <div className="font-rajdhani font-bold text-sm text-green-300">{e.entityName}</div>
                      <div className="font-mono-mil text-[9px] text-green-600 mt-0.5">Papel: {e.role}</div>
                      {e.excerptText && (
                        <div className="mt-1.5 p-2 border border-green-900/30 bg-green-900/05">
                          <p className="font-mono-mil text-[9px] text-amber-300 italic">"{e.excerptText}"</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── TAB: CANDIDATOS ── */}
            {tab==="candidatos" && (
              <div className="flex-1 overflow-y-auto space-y-3">
                <div className="flex justify-end">
                  <button onClick={() => setShowCandForm(true)} className="mil-btn text-xs border-green-700 text-green-400">+ VINCULAR CANDIDATO</button>
                </div>
                {(selected.candidates??[]).length === 0 && (
                  <div className="mil-card p-12 text-center"><p className="font-mono-mil text-xs text-green-800">NENHUM CANDIDATO VINCULADO</p></div>
                )}
                <div className="mil-card overflow-hidden">
                  <table className="w-full mil-table">
                    <thead>
                      <tr>
                        <th className="text-left">Candidato</th>
                        <th className="text-center">Partido</th>
                        <th className="text-left">Papel na Desinformação</th>
                        <th className="text-left">Evidência</th>
                        <th className="text-left">Observações</th>
                        <th className="text-center">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selected.candidates??[]).map(c => (
                        <tr key={c.id}>
                          <td>
                            <div className="flex items-center gap-1.5">
                              <div className="w-2.5 h-2.5 flex-shrink-0" style={{ background:c.partyColorHex??"#4ade80" }} />
                              <span className="font-rajdhani font-bold text-sm text-green-300">{c.candidateName}</span>
                            </div>
                          </td>
                          <td className="text-center">
                            {c.partyAcronym && <span className="rank-badge text-[8px]" style={{ color:c.partyColorHex??"#4ade80", borderColor:(c.partyColorHex??"#4ade80")+"50" }}>{c.partyAcronym}</span>}
                          </td>
                          <td>
                            <span className={`rank-badge text-[8px] ${
                              c.role==="PUBLICOU"||c.role==="COMPARTILHOU"||c.role==="PATROCINOU"||c.role==="FINANCIOU"
                                ? "text-red-400 border-red-800"
                                : c.role==="FOI_ALVO" ? "text-amber-400 border-amber-800"
                                : "text-green-400 border-green-800"
                            }`}>
                              {ROLE_CANDIDATE_LABELS[c.role]??c.role}
                            </span>
                          </td>
                          <td>
                            {c.evidenceUrl ? (
                              <a href={c.evidenceUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[9px] text-green-600 hover:text-green-400">🔗 ver</a>
                            ) : <span className="text-green-900">—</span>}
                          </td>
                          <td className="font-mono-mil text-[10px] text-green-700 max-w-40 truncate">{c.notes ?? "—"}</td>
                          <td className="text-center">
                            <button onClick={() => fetch(`/api/fake-news/${selected.id}/candidates/${c.id}`,{method:"DELETE"}).then(()=>fetchDetail(selected.id))} className="font-mono-mil text-[9px] text-red-800 hover:text-red-400">[X]</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ── TAB: ANÁLISE IA ── */}
            {tab==="ia" && (
              <div className="flex-1 overflow-y-auto space-y-3">
                <div className="mil-card p-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-rajdhani font-bold text-sm text-amber-400 flex items-center gap-2">
                      ◈ ANÁLISE DE INTELIGÊNCIA
                      {aiLoading && <span className="inline-flex items-center gap-1 font-mono-mil text-[9px] text-amber-600"><span className="inline-block w-2 h-2 border border-amber-500 border-t-transparent rounded-full animate-spin" /> GERANDO...</span>}
                    </h3>
                    <p className="font-mono-mil text-[9px] text-green-700">PROPERO.AI{aiGeneratedAt ? ` · GERADO: ${aiGeneratedAt}` : ""}</p>
                  </div>
                  <div className="flex gap-2">
                    {aiText && !aiLoading && (
                      <button onClick={exportPDF} className="mil-btn text-[9px] border-blue-800 text-blue-400">⬇ PDF</button>
                    )}
                    <button onClick={runAi} disabled={aiLoading} className="mil-btn text-[9px] border-amber-700 text-amber-400 hover:bg-amber-900/20 disabled:opacity-40">
                      {aiLoading ? "⟳ ANALISANDO..." : aiText ? "↻ REANALISAR" : "▶ GERAR"}
                    </button>
                  </div>
                </div>

                {aiError && <div className="border border-red-800/40 bg-red-900/10 p-3"><p className="font-mono-mil text-[10px] text-red-400">⚠ {aiError}</p></div>}

                {!aiText && !aiLoading && !aiError && (
                  <div className="mil-card p-12 flex flex-col items-center gap-4">
                    <span className="text-3xl text-amber-900">◈</span>
                    <p className="font-mono-mil text-xs text-green-800">Clique em "GERAR" para iniciar a análise de inteligência por IA.</p>
                    <button onClick={runAi} className="mil-btn border-amber-700 text-amber-400 hover:bg-amber-900/20">▶ GERAR ANÁLISE DE IA</button>
                  </div>
                )}

                {(aiText || aiLoading) && (
                  <div className="mil-card p-4
                    [&_h1]:font-rajdhani [&_h1]:font-bold [&_h1]:text-red-400 [&_h1]:text-lg [&_h1]:tracking-widest [&_h1]:uppercase [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:pl-3 [&_h1]:border-l-2 [&_h1]:border-red-500
                    [&_h2]:font-rajdhani [&_h2]:font-bold [&_h2]:text-amber-400 [&_h2]:text-base [&_h2]:tracking-widest [&_h2]:uppercase [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:pl-3 [&_h2]:border-l-2 [&_h2]:border-amber-600
                    [&_h3]:font-rajdhani [&_h3]:font-bold [&_h3]:text-green-400 [&_h3]:text-sm [&_h3]:tracking-wider [&_h3]:uppercase [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:pl-2 [&_h3]:border-l [&_h3]:border-green-700
                    [&_p]:font-mono-mil [&_p]:text-[11px] [&_p]:text-green-100 [&_p]:leading-relaxed [&_p]:mb-2
                    [&_strong]:text-green-300 [&_strong]:font-bold
                    [&_em]:text-amber-300
                    [&_ul]:pl-4 [&_ul]:mb-2 [&_ul]:space-y-0.5
                    [&_ol]:pl-5 [&_ol]:mb-2 [&_ol]:space-y-0.5
                    [&_li]:font-mono-mil [&_li]:text-[11px] [&_li]:text-green-200 [&_li]:leading-relaxed [&_li]:marker:text-red-600
                    [&_blockquote]:border-l-2 [&_blockquote]:border-red-600 [&_blockquote]:bg-red-900/10 [&_blockquote]:pl-3 [&_blockquote]:py-1 [&_blockquote]:my-2 [&_blockquote]:text-red-200
                    [&_hr]:border-green-900/30 [&_hr]:my-3
                    [&_table]:w-full [&_table]:text-[10px] [&_table]:my-2
                    [&_th]:font-rajdhani [&_th]:font-bold [&_th]:text-red-400 [&_th]:border [&_th]:border-green-900/40 [&_th]:px-2 [&_th]:py-1 [&_th]:uppercase [&_th]:tracking-widest
                    [&_td]:font-mono-mil [&_td]:text-green-200 [&_td]:border [&_td]:border-green-900/30 [&_td]:px-2 [&_td]:py-1
                  ">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiText}</ReactMarkdown>
                    {aiLoading && <span className="inline-block w-2 h-4 bg-amber-400 ml-0.5 align-middle animate-pulse" />}
                    {aiText && !aiLoading && (
                      <div className="mt-4 pt-3 border-t border-green-900/30 flex items-center justify-between gap-4">
                        <p className="font-mono-mil text-[9px] text-green-900">⚠ Análise gerada por IA. Não substitui verificação humana especializada.</p>
                        <button onClick={exportPDF} className="flex-shrink-0 mil-btn text-[9px] border-blue-800 text-blue-400">⬇ PDF</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── TAB: HISTÓRICO ── */}
            {tab==="historico" && (
              <div className="flex-1 overflow-y-auto">
                <div className="mil-card p-4">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">▣ HISTÓRICO DE STATUS</h3>
                  {(selected.history??[]).length === 0 ? (
                    <p className="font-mono-mil text-xs text-green-800 text-center py-4">SEM HISTÓRICO REGISTRADO</p>
                  ) : (
                    <div className="space-y-2">
                      {(selected.history??[]).map(h => (
                        <div key={h.id} className="flex items-start gap-3 p-2 border border-green-900/20">
                          <div className="flex-shrink-0 font-mono-mil text-[9px] text-green-700 w-32">{fmtDate(h.createdAt)}</div>
                          <div className="flex items-center gap-2 flex-1 flex-wrap">
                            {h.fromStatus && (
                              <>
                                <span className="rank-badge text-[7px]" style={{ color:STATUS_COLORS[h.fromStatus]??"#6b7280", borderColor:(STATUS_COLORS[h.fromStatus]??"#6b7280")+"50" }}>{h.fromStatus.replace(/_/g," ")}</span>
                                <span className="font-mono-mil text-[9px] text-green-700">→</span>
                              </>
                            )}
                            <span className="rank-badge text-[7px]" style={{ color:STATUS_COLORS[h.toStatus]??"#6b7280", borderColor:(STATUS_COLORS[h.toStatus]??"#6b7280")+"50" }}>{h.toStatus.replace(/_/g," ")}</span>
                            {h.notes && <span className="font-mono-mil text-[9px] text-green-600">· {h.notes}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── MODAIS ── */}

      {/* CRUD Fake News */}
      {showForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-2xl angled-card max-h-[92vh] overflow-y-auto">
            <h2 className="font-rajdhani font-bold text-lg text-red-400 mb-4">{editingItem ? "EDITAR FAKE NEWS" : "REGISTRAR FAKE NEWS"}</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Título *</label>
                <input className="mil-input w-full" value={form.title ?? ""} onChange={e => setForm(f => ({...f, title:e.target.value}))} placeholder="Título do conteúdo de desinformação" />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Conteúdo *</label>
                <textarea className="mil-input w-full" rows={4} value={form.content ?? ""} onChange={e => setForm(f => ({...f, content:e.target.value}))} placeholder="Transcrição ou descrição do conteúdo..." />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Resumo</label>
                <input className="mil-input w-full" value={form.summary ?? ""} onChange={e => setForm(f => ({...f, summary:e.target.value}))} placeholder="Resumo em uma linha" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Plataforma *</label>
                  <select className="mil-input w-full" value={form.platform ?? "WHATSAPP"} onChange={e => setForm(f => ({...f, platform:e.target.value}))}>
                    {Object.entries(PLATFORM_LABELS).map(([k,v]) => <option key={k} value={k}>{PLATFORM_ICONS[k]} {v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Categoria</label>
                  <select className="mil-input w-full" value={form.category ?? "DESINFORMACAO"} onChange={e => setForm(f => ({...f, category:e.target.value}))}>
                    {["DESINFORMACAO","MANIPULACAO","SATIRA_MAL_ROTULADA","CONTEUDO_FALSO","CONTEUDO_ENGANOSO","CONTEXTO_ERRADO","IMPERSONACAO","PROPAGANDA","OUTRO"].map(c => <option key={c} value={c}>{c.replace(/_/g," ")}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Severidade</label>
                  <select className="mil-input w-full" value={form.severity ?? "MEDIA"} onChange={e => setForm(f => ({...f, severity:e.target.value as FakeNews["severity"]}))}>
                    {["BAIXA","MEDIA","ALTA","CRITICA"].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                  <select className="mil-input w-full" value={form.status ?? "MONITORANDO"} onChange={e => setForm(f => ({...f, status:e.target.value}))}>
                    {["MONITORANDO","VERIFICADO_FALSO","VERIFICADO_ENGANOSO","VERIFICADO_VERDADEIRO","VERIFICADO_SATIRA","REMOVIDO","ESCALADO","ARQUIVADO"].map(s => <option key={s} value={s}>{s.replace(/_/g," ")}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Fonte / Canal</label>
                  <input className="mil-input w-full" value={form.sourceName ?? ""} onChange={e => setForm(f => ({...f, sourceName:e.target.value}))} placeholder="Nome do canal/perfil/veículo" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Autor</label>
                  <input className="mil-input w-full" value={form.sourceAuthor ?? ""} onChange={e => setForm(f => ({...f, sourceAuthor:e.target.value}))} placeholder="@usuario ou nome" />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">URL Original</label>
                <input type="url" className="mil-input w-full font-mono-mil" value={form.sourceUrl ?? ""} onChange={e => setForm(f => ({...f, sourceUrl:e.target.value}))} placeholder="https://..." />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Organização Fact-Check</label>
                  <input className="mil-input w-full" value={form.factCheckOrg ?? ""} onChange={e => setForm(f => ({...f, factCheckOrg:e.target.value}))} placeholder="Agência Lupa, Aos Fatos..." />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">URL Fact-Check</label>
                  <input type="url" className="mil-input w-full font-mono-mil" value={form.factCheckUrl ?? ""} onChange={e => setForm(f => ({...f, factCheckUrl:e.target.value}))} />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Resumo do Fact-Check</label>
                <textarea className="mil-input w-full" rows={2} value={form.factCheckSummary ?? ""} onChange={e => setForm(f => ({...f, factCheckSummary:e.target.value}))} />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={saveItem} className="mil-btn flex-1 border-red-700 text-red-400 hover:bg-red-900/20">SALVAR</button>
              <button onClick={() => { setShowForm(false); setEditingItem(null); }} className="mil-btn flex-1">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* Métricas */}
      {showMetricsForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">↻ ATUALIZAR MÉTRICAS</h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                { key:"reach", label:"Alcance" }, { key:"views", label:"Visualizações" },
                { key:"shares", label:"Compartilhamentos" }, { key:"likes", label:"Curtidas" },
                { key:"engagement", label:"Engajamento Total" }, { key:"comments", label:"Comentários" },
              ].map(f => (
                <div key={f.key}>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">{f.label}</label>
                  <input type="number" className="mil-input w-full" value={(metricsForm as Record<string,unknown>)[f.key] as number ?? 0} onChange={e => setMetricsForm(prev => ({...prev, [f.key]:Number(e.target.value)}))} />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={saveMetrics} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => setShowMetricsForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* Mídia */}
      {showMediaForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">+ ADICIONAR MÍDIA</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tipo *</label>
                <select className="mil-input w-full" value={mediaForm.mediaType ?? "IMAGE"} onChange={e => setMediaForm(f => ({...f, mediaType:e.target.value as FNMedia["mediaType"]}))}>
                  {["IMAGE","VIDEO","AUDIO","DOCUMENT","SCREENSHOT","OTHER"].map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">URL *</label>
                <input type="url" className="mil-input w-full font-mono-mil" value={mediaForm.url ?? ""} onChange={e => setMediaForm(f => ({...f, url:e.target.value}))} placeholder="https://..." />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Thumbnail URL</label>
                <input type="url" className="mil-input w-full font-mono-mil" value={mediaForm.thumbnailUrl ?? ""} onChange={e => setMediaForm(f => ({...f, thumbnailUrl:e.target.value}))} />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Legenda</label>
                <input className="mil-input w-full" value={mediaForm.caption ?? ""} onChange={e => setMediaForm(f => ({...f, caption:e.target.value}))} />
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={saveMedia} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => setShowMediaForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* Entidade */}
      {showEntityForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">+ ENTIDADE CITADA</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tipo</label>
                  <select className="mil-input w-full" value={entityForm.entityType ?? "PESSOA"} onChange={e => setEntityForm(f => ({...f, entityType:e.target.value}))}>
                    {["PESSOA","EMPRESA","ORGANIZACAO","PARTIDO","CANDIDATO","LUGAR","MARCA","INSTITUICAO","EVENTO","OUTRO"].map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Papel</label>
                  <select className="mil-input w-full" value={entityForm.role ?? "MENCIONADO"} onChange={e => setEntityForm(f => ({...f, role:e.target.value}))}>
                    {["ALVO","MENCIONADO","AUTOR_ATRIBUIDO","CITADO","IMPERSONADO","OUTRO"].map(r => <option key={r} value={r}>{r.replace(/_/g," ")}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome *</label>
                <input className="mil-input w-full" value={entityForm.entityName ?? ""} onChange={e => setEntityForm(f => ({...f, entityName:e.target.value}))} />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Sentimento</label>
                <select className="mil-input w-full" value={entityForm.sentiment ?? "NEUTRO"} onChange={e => setEntityForm(f => ({...f, sentiment:e.target.value}))}>
                  {["POSITIVO","NEUTRO","NEGATIVO","DIFAMATORIO"].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widests uppercase mb-1">Trecho do conteúdo</label>
                <textarea className="mil-input w-full" rows={2} value={entityForm.excerptText ?? ""} onChange={e => setEntityForm(f => ({...f, excerptText:e.target.value}))} placeholder="Parte do texto que cita esta entidade..." />
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={saveEntity} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => setShowEntityForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* Candidato */}
      {showCandForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">+ VINCULAR CANDIDATO</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome do Candidato *</label>
                <input className="mil-input w-full" value={candForm.candidateName ?? ""} onChange={e => setCandForm(f => ({...f, candidateName:e.target.value}))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Partido</label>
                  <input className="mil-input w-full" value={candForm.partyAcronym ?? ""} onChange={e => setCandForm(f => ({...f, partyAcronym:e.target.value}))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cor</label>
                  <input type="color" className="mil-input w-full h-9 p-1" value={candForm.partyColorHex ?? "#dc2626"} onChange={e => setCandForm(f => ({...f, partyColorHex:e.target.value}))} />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Papel *</label>
                <select className="mil-input w-full" value={candForm.role ?? "PUBLICOU"} onChange={e => setCandForm(f => ({...f, role:e.target.value}))}>
                  {Object.entries(ROLE_CANDIDATE_LABELS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">URL de Evidência</label>
                <input type="url" className="mil-input w-full font-mono-mil" value={candForm.evidenceUrl ?? ""} onChange={e => setCandForm(f => ({...f, evidenceUrl:e.target.value}))} placeholder="https://..." />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Observações</label>
                <textarea className="mil-input w-full" rows={2} value={candForm.notes ?? ""} onChange={e => setCandForm(f => ({...f, notes:e.target.value}))} />
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={saveCandidate} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => setShowCandForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: PRODUTOR ── */}
      {showProducerForm && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-4xl angled-card max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between mb-4 flex-shrink-0">
              <div>
                <h2 className="font-rajdhani font-bold text-lg text-red-400">◎ IDENTIFICAÇÃO DO PRODUTOR</h2>
                <p className="font-mono-mil text-[10px] text-green-700">Dados investigativos — acesso restrito</p>
              </div>
              <span className="rank-badge text-[8px] text-red-400 border-red-800">SIGILOSO</span>
            </div>

            <div className="overflow-y-auto flex-1 space-y-5">
              {/* STATUS */}
              <div className="border border-green-900/30 p-4">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">▣ STATUS DA IDENTIFICAÇÃO</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                    <select className="mil-input w-full" value={producerForm.identificationStatus??""} onChange={e=>setProducerForm(f=>({...f,identificationStatus:e.target.value}))}>
                      {["NAO_IDENTIFICADO","PARCIALMENTE_IDENTIFICADO","IDENTIFICADO","CONFIRMADO","INDICIADO"].map(s=><option key={s} value={s}>{s.replace(/_/g," ")}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Confiança</label>
                    <select className="mil-input w-full" value={producerForm.confidenceLevel??""} onChange={e=>setProducerForm(f=>({...f,confidenceLevel:e.target.value}))}>
                      {["BAIXA","MEDIA","ALTA","CONFIRMADA"].map(s=><option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widests uppercase mb-1">Status Legal</label>
                    <select className="mil-input w-full" value={producerForm.legalStatus??""} onChange={e=>setProducerForm(f=>({...f,legalStatus:e.target.value}))}>
                      {["SEM_ACAO","NOTIFICADO","REPRESENTACAO_TSE","ACAO_JUDICIAL","INDICIADO","CONDENADO"].map(s=><option key={s} value={s}>{s.replace(/_/g," ")}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widests uppercase mb-1">Fonte da ID</label>
                    <input className="mil-input w-full" value={producerForm.identificationSource??""} onChange={e=>setProducerForm(f=>({...f,identificationSource:e.target.value}))} placeholder="OSINT, delegacia, TSE..." />
                  </div>
                </div>
              </div>

              {/* DADOS PESSOAIS */}
              <div className="border border-green-900/30 p-4">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">◉ IDENTIFICAÇÃO PESSOAL</div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2"><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome Completo</label><input className="mil-input w-full" value={producerForm.fullName??""} onChange={e=>setProducerForm(f=>({...f,fullName:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome Social</label><input className="mil-input w-full" value={producerForm.socialName??""} onChange={e=>setProducerForm(f=>({...f,socialName:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">CPF</label><input className="mil-input w-full font-mono-mil" value={producerForm.cpf??""} onChange={e=>setProducerForm(f=>({...f,cpf:e.target.value}))} placeholder="00000000000" maxLength={11} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">RG</label><input className="mil-input w-full font-mono-mil" value={producerForm.rg??""} onChange={e=>setProducerForm(f=>({...f,rg:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nascimento</label><input type="date" className="mil-input w-full" value={producerForm.birthDate??""} onChange={e=>setProducerForm(f=>({...f,birthDate:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Sexo</label><select className="mil-input w-full" value={producerForm.sex??""} onChange={e=>setProducerForm(f=>({...f,sex:e.target.value}))}><option value="">—</option>{["M","F","OUTRO","NAO_INFORMADO"].map(s=><option key={s} value={s}>{s}</option>)}</select></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Ocupação</label><input className="mil-input w-full" value={producerForm.occupation??""} onChange={e=>setProducerForm(f=>({...f,occupation:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Filiação Política</label><input className="mil-input w-full" value={producerForm.politicalAffiliation??""} onChange={e=>setProducerForm(f=>({...f,politicalAffiliation:e.target.value}))} placeholder="PT, PL, sem filiação..." /></div>
                </div>
                <div className="grid grid-cols-3 gap-3 mt-3">
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">E-mail</label><input type="email" className="mil-input w-full font-mono-mil" value={producerForm.email??""} onChange={e=>setProducerForm(f=>({...f,email:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Telefone</label><input className="mil-input w-full font-mono-mil" value={producerForm.phone??""} onChange={e=>setProducerForm(f=>({...f,phone:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Telefone Alt.</label><input className="mil-input w-full font-mono-mil" value={producerForm.alternatePhone??""} onChange={e=>setProducerForm(f=>({...f,alternatePhone:e.target.value}))} /></div>
                </div>
              </div>

              {/* TÍTULO DE ELEITOR */}
              <div className="border border-green-900/30 p-4">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">◆ DOCUMENTAÇÃO ELEITORAL</div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="md:col-span-2"><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nº Título de Eleitor</label><input className="mil-input w-full font-mono-mil" value={producerForm.voterTitle??""} onChange={e=>setProducerForm(f=>({...f,voterTitle:e.target.value}))} placeholder="0000 0000 0000" /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Seção</label><input className="mil-input w-full font-mono-mil" value={producerForm.voterSection??""} onChange={e=>setProducerForm(f=>({...f,voterSection:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Zona</label><input className="mil-input w-full font-mono-mil" value={producerForm.voterZone??""} onChange={e=>setProducerForm(f=>({...f,voterZone:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">UF</label><input className="mil-input w-full" value={producerForm.voterState??""} onChange={e=>setProducerForm(f=>({...f,voterState:e.target.value}))} placeholder="SP" maxLength={2} /></div>
                </div>
                <div className="mt-3"><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Município do Domicílio Eleitoral</label><input className="mil-input w-full" value={producerForm.voterMunicipality??""} onChange={e=>setProducerForm(f=>({...f,voterMunicipality:e.target.value}))} /></div>
              </div>

              {/* ENDEREÇO */}
              <div className="border border-green-900/30 p-4">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">◈ ENDEREÇO</div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2"><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Logradouro</label><input className="mil-input w-full" value={producerForm.addressStreet??""} onChange={e=>setProducerForm(f=>({...f,addressStreet:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Número</label><input className="mil-input w-full" value={producerForm.addressNumber??""} onChange={e=>setProducerForm(f=>({...f,addressNumber:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Complemento</label><input className="mil-input w-full" value={producerForm.addressComplement??""} onChange={e=>setProducerForm(f=>({...f,addressComplement:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Bairro</label><input className="mil-input w-full" value={producerForm.addressNeighborhood??""} onChange={e=>setProducerForm(f=>({...f,addressNeighborhood:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">CEP</label><input className="mil-input w-full font-mono-mil" value={producerForm.addressZipCode??""} onChange={e=>setProducerForm(f=>({...f,addressZipCode:e.target.value}))} placeholder="00000-000" /></div>
                  <div className="col-span-2"><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cidade</label><input className="mil-input w-full" value={producerForm.addressCity??""} onChange={e=>setProducerForm(f=>({...f,addressCity:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">UF</label><input className="mil-input w-full" value={producerForm.addressState??""} onChange={e=>setProducerForm(f=>({...f,addressState:e.target.value}))} placeholder="SP" maxLength={2} /></div>
                </div>
              </div>

              {/* IP / DIGITAL */}
              <div className="border border-red-900/30 p-4 bg-red-900/03">
                <div className="font-rajdhani font-bold text-xs text-red-500 tracking-widest mb-3">⬡ RASTREAMENTO DIGITAL E IP</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div><label className="block font-rajdhani text-[10px] text-red-700 tracking-widest uppercase mb-1">Endereço IP</label><input className="mil-input w-full font-mono-mil" value={producerForm.ipAddress??""} onChange={e=>setProducerForm(f=>({...f,ipAddress:e.target.value}))} placeholder="192.168.0.1" /></div>
                  <div><label className="block font-rajdhani text-[10px] text-red-700 tracking-widest uppercase mb-1">IPs Alternativos</label><input className="mil-input w-full font-mono-mil" value={producerForm.ipAddressAlt??""} onChange={e=>setProducerForm(f=>({...f,ipAddressAlt:e.target.value}))} placeholder="IP1, IP2..." /></div>
                  <div><label className="block font-rajdhani text-[10px] text-red-700 tracking-widest uppercase mb-1">Provedor (ISP)</label><input className="mil-input w-full" value={producerForm.ipProvider??""} onChange={e=>setProducerForm(f=>({...f,ipProvider:e.target.value}))} placeholder="Vivo, Claro..." /></div>
                  <div><label className="block font-rajdhani text-[10px] text-red-700 tracking-widest uppercase mb-1">Cidade / UF (IP)</label><input className="mil-input w-full" value={`${producerForm.ipCity??""}`} onChange={e=>setProducerForm(f=>({...f,ipCity:e.target.value}))} placeholder="São Paulo, SP" /></div>
                </div>
                <div className="grid grid-cols-3 gap-4 mt-3">
                  {[
                    { key:"ipIsVpn", label:"VPN Detectada" },
                    { key:"ipIsProxy", label:"Proxy Detectado" },
                    { key:"ipIsTor", label:"Rede Tor" },
                  ].map(f=>(
                    <div key={f.key} className="flex items-center gap-2">
                      <input type="checkbox" id={f.key} checked={(producerForm as Record<string,unknown>)[f.key] as boolean ?? false} onChange={e=>setProducerForm(prev=>({...prev,[f.key]:e.target.checked}))} className="accent-red-500" />
                      <label htmlFor={f.key} className={`font-rajdhani text-[11px] tracking-wider uppercase ${ (producerForm as Record<string,unknown>)[f.key] ? "text-red-400" : "text-green-700" }`}>{f.label}</label>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div><label className="block font-rajdhani text-[10px] text-red-700 tracking-widest uppercase mb-1">Tipo de Dispositivo</label><input className="mil-input w-full" value={producerForm.deviceType??""} onChange={e=>setProducerForm(f=>({...f,deviceType:e.target.value}))} placeholder="mobile, desktop, tablet" /></div>
                  <div><label className="block font-rajdhani text-[10px] text-red-700 tracking-widest uppercase mb-1">Device Fingerprint</label><input className="mil-input w-full font-mono-mil" value={producerForm.deviceFingerprint??""} onChange={e=>setProducerForm(f=>({...f,deviceFingerprint:e.target.value}))} /></div>
                  <div className="col-span-2"><label className="block font-rajdhani text-[10px] text-red-700 tracking-widest uppercase mb-1">User Agent</label><input className="mil-input w-full font-mono-mil text-[10px]" value={producerForm.userAgent??""} onChange={e=>setProducerForm(f=>({...f,userAgent:e.target.value}))} placeholder="Mozilla/5.0..." /></div>
                </div>
              </div>

              {/* GEOLOCALIZAÇÃO */}
              <div className="border border-green-900/30 p-4">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">◇ GEOLOCALIZAÇÃO</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Latitude</label><input type="number" step="0.000001" className="mil-input w-full font-mono-mil" value={producerForm.geoLat??""} onChange={e=>setProducerForm(f=>({...f,geoLat:Number(e.target.value)||undefined}))} placeholder="-23.550520" /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Longitude</label><input type="number" step="0.000001" className="mil-input w-full font-mono-mil" value={producerForm.geoLng??""} onChange={e=>setProducerForm(f=>({...f,geoLng:Number(e.target.value)||undefined}))} placeholder="-46.633308" /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Precisão (m)</label><input type="number" className="mil-input w-full" value={producerForm.geoAccuracyMeters??""} onChange={e=>setProducerForm(f=>({...f,geoAccuracyMeters:Number(e.target.value)||undefined}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Fonte Geo</label><select className="mil-input w-full" value={producerForm.geoSource??""} onChange={e=>setProducerForm(f=>({...f,geoSource:e.target.value}))}>{["IP","PERFIL","DECLARADO","INVESTIGACAO","OUTRO"].map(s=><option key={s} value={s}>{s}</option>)}</select></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cidade (Geo)</label><input className="mil-input w-full" value={producerForm.geoCity??""} onChange={e=>setProducerForm(f=>({...f,geoCity:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Estado (Geo)</label><input className="mil-input w-full" value={producerForm.geoState??""} onChange={e=>setProducerForm(f=>({...f,geoState:e.target.value}))} placeholder="SP" maxLength={2} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">País (Geo)</label><input className="mil-input w-full" value={producerForm.geoCountry??""} onChange={e=>setProducerForm(f=>({...f,geoCountry:e.target.value}))} placeholder="Brasil" /></div>
                </div>
                {producerForm.geoLat && producerForm.geoLng && (
                  <div className="mt-3">
                    <a href={`https://www.google.com/maps?q=${producerForm.geoLat},${producerForm.geoLng}`} target="_blank" rel="noreferrer" className="font-mono-mil text-[10px] text-green-600 hover:text-green-400">
                      🗺️ Ver no Google Maps → {producerForm.geoLat}, {producerForm.geoLng}
                    </a>
                  </div>
                )}
              </div>

              {/* IDENTIDADE DIGITAL */}
              <div className="border border-green-900/30 p-4">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-3">⬠ IDENTIDADE DIGITAL / PLATAFORMA</div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Username</label><input className="mil-input w-full font-mono-mil" value={producerForm.platformUsername??""} onChange={e=>setProducerForm(f=>({...f,platformUsername:e.target.value}))} placeholder="@usuario" /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">User ID (plataforma)</label><input className="mil-input w-full font-mono-mil" value={producerForm.platformUserId??""} onChange={e=>setProducerForm(f=>({...f,platformUserId:e.target.value}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Seguidores</label><input type="number" className="mil-input w-full" value={producerForm.platformFollowers??""} onChange={e=>setProducerForm(f=>({...f,platformFollowers:Number(e.target.value)||undefined}))} /></div>
                  <div><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Criação da conta</label><input type="date" className="mil-input w-full" value={producerForm.platformAccountCreatedAt??""} onChange={e=>setProducerForm(f=>({...f,platformAccountCreatedAt:e.target.value}))} /></div>
                  <div className="col-span-2"><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">URL do Perfil</label><input type="url" className="mil-input w-full font-mono-mil" value={producerForm.platformProfileUrl??""} onChange={e=>setProducerForm(f=>({...f,platformProfileUrl:e.target.value}))} /></div>
                  <div className="col-span-3"><label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Biografia do Perfil</label><textarea className="mil-input w-full" rows={2} value={producerForm.platformBio??""} onChange={e=>setProducerForm(f=>({...f,platformBio:e.target.value}))} /></div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-3">
                  {[
                    { key:"platformVerified", label:"Conta Verificada" },
                    { key:"platformIsBot", label:"Suspeita de Bot" },
                    { key:"platformIsSuspended", label:"Conta Suspensa" },
                    { key:"platformSuspectedCoordination", label:"Coord. Inautêntica" },
                  ].map(f=>(
                    <div key={f.key} className="flex items-center gap-2">
                      <input type="checkbox" id={f.key} checked={(producerForm as Record<string,unknown>)[f.key] as boolean ?? false} onChange={e=>setProducerForm(prev=>({...prev,[f.key]:e.target.checked}))} className="accent-amber-500" />
                      <label htmlFor={f.key} className={`font-rajdhani text-[11px] tracking-wider uppercase ${ (producerForm as Record<string,unknown>)[f.key] ? "text-amber-400" : "text-green-700" }`}>{f.label}</label>
                    </div>
                  ))}
                </div>
              </div>

              {/* OBSERVAÇÕES */}
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Observações / Notas de Investigação</label>
                <textarea className="mil-input w-full" rows={3} value={producerForm.notes??""} onChange={e=>setProducerForm(f=>({...f,notes:e.target.value}))} placeholder="Contexto adicional, fontes, metodologia..." />
              </div>
            </div>

            <div className="flex gap-3 mt-5 flex-shrink-0 pt-4 border-t border-green-900/30">
              <button onClick={saveProducer} disabled={savingProducer} className="mil-btn flex-1 border-red-700 text-red-400 hover:bg-red-900/20 disabled:opacity-40">
                {savingProducer ? "⟳ SALVANDO..." : "SALVAR IDENTIFICAÇÃO"}
              </button>
              <button onClick={()=>setShowProducerForm(false)} className="mil-btn flex-1">CANCELAR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── ProducerDetail — visualização dos dados do produtor ──────────────────────
function ProducerDetail({ producer }: { producer: FNProducer }) {
  const ID_STATUS_COLOR: Record<string, string> = {
    NAO_IDENTIFICADO: "#6b7280",
    PARCIALMENTE_IDENTIFICADO: "#f97316",
    IDENTIFICADO: "#fbbf24",
    CONFIRMADO: "#dc2626",
    INDICIADO: "#dc2626",
  };
  const LEGAL_COLOR: Record<string, string> = {
    SEM_ACAO: "#6b7280",
    NOTIFICADO: "#fbbf24",
    REPRESENTACAO_TSE: "#f97316",
    ACAO_JUDICIAL: "#dc2626",
    INDICIADO: "#dc2626",
    CONDENADO: "#7f1d1d",
  };
  const CONFIDENCE_COLOR: Record<string, string> = {
    BAIXA: "#6b7280", MEDIA: "#fbbf24", ALTA: "#f97316", CONFIRMADA: "#dc2626",
  };

  const Field = ({ label, value, mono = false, color }: { label: string; value?: string | number | boolean | null; mono?: boolean; color?: string }) => {
    if (value === undefined || value === null || value === "" || value === false) return null;
    const display = typeof value === "boolean" ? (value ? "SIM" : "NÃO") : String(value);
    return (
      <div className="border border-green-900/20 p-2">
        <div className="font-mono-mil text-[8px] text-green-800 uppercase tracking-widest mb-0.5">{label}</div>
        <div className={`${mono ? "font-mono-mil text-[10px]" : "font-rajdhani font-semibold text-sm"} truncate`} style={{ color: color ?? "#b8d4b8" }}>
          {display}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* STATUS BANNER */}
      <div className="mil-card p-4 flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="status-dot" style={{ background: ID_STATUS_COLOR[producer.identificationStatus ?? "NAO_IDENTIFICADO"], boxShadow: `0 0 8px ${ID_STATUS_COLOR[producer.identificationStatus ?? "NAO_IDENTIFICADO"]}`, width: 10, height: 10 }} />
          <div>
            <div className="font-rajdhani font-bold text-base" style={{ color: ID_STATUS_COLOR[producer.identificationStatus ?? "NAO_IDENTIFICADO"] }}>
              {(producer.identificationStatus ?? "NAO_IDENTIFICADO").replace(/_/g, " ")}
            </div>
            <div className="font-mono-mil text-[9px] text-green-700">STATUS DE IDENTIFICAÇÃO</div>
          </div>
        </div>
        <div className="h-6 w-px bg-green-900/40" />
        <div>
          <div className="font-rajdhani font-bold text-sm" style={{ color: CONFIDENCE_COLOR[producer.confidenceLevel ?? "BAIXA"] }}>
            CONFIANÇA: {(producer.confidenceLevel ?? "BAIXA")}
          </div>
        </div>
        <div className="h-6 w-px bg-green-900/40" />
        <div>
          <div className="font-rajdhani font-bold text-sm" style={{ color: LEGAL_COLOR[producer.legalStatus ?? "SEM_ACAO"] }}>
            STATUS LEGAL: {(producer.legalStatus ?? "SEM_ACAO").replace(/_/g, " ")}
          </div>
        </div>
        {producer.identificationSource && (
          <>
            <div className="h-6 w-px bg-green-900/40" />
            <div className="font-mono-mil text-[10px] text-green-600">Fonte: {producer.identificationSource}</div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* DADOS PESSOAIS */}
        {(producer.fullName || producer.cpf || producer.rg || producer.birthDate) && (
          <div className="mil-card p-4">
            <div className="font-rajdhani font-bold text-xs text-green-400 tracking-widest mb-3">◉ DADOS PESSOAIS</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Nome Completo" value={producer.fullName} color="#4ade80" />
              <Field label="Nome Social" value={producer.socialName} />
              <Field label="CPF" value={producer.cpf ? producer.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : undefined} mono />
              <Field label="RG" value={producer.rg} mono />
              <Field label="Nascimento" value={producer.birthDate} />
              <Field label="Sexo" value={producer.sex} />
              <Field label="Ocupação" value={producer.occupation} />
              <Field label="Filiação Política" value={producer.politicalAffiliation} color="#fbbf24" />
              <Field label="E-mail" value={producer.email} mono />
              <Field label="Telefone" value={producer.phone} mono />
              {producer.alternatePhone && <Field label="Tel. Alternativo" value={producer.alternatePhone} mono />}
            </div>
          </div>
        )}

        {/* TÍTULO DE ELEITOR */}
        {(producer.voterTitle || producer.voterSection || producer.voterZone) && (
          <div className="mil-card p-4">
            <div className="font-rajdhani font-bold text-xs text-amber-400 tracking-widest mb-3">◆ TÍTULO DE ELEITOR</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2"><Field label="Número do Título" value={producer.voterTitle} mono color="#fbbf24" /></div>
              <Field label="Seção" value={producer.voterSection} mono />
              <Field label="Zona" value={producer.voterZone} mono />
              <Field label="UF do Domicílio" value={producer.voterState} />
              <Field label="Município" value={producer.voterMunicipality} />
            </div>
          </div>
        )}

        {/* ENDEREÇO */}
        {(producer.addressStreet || producer.addressCity) && (
          <div className="mil-card p-4">
            <div className="font-rajdhani font-bold text-xs text-green-400 tracking-widest mb-3">◈ ENDEREÇO</div>
            <div className="grid grid-cols-2 gap-2">
              {producer.addressStreet && (
                <div className="col-span-2 border border-green-900/20 p-2">
                  <div className="font-mono-mil text-[8px] text-green-800 mb-0.5">LOGRADOURO</div>
                  <div className="font-rajdhani font-semibold text-sm text-green-300">
                    {producer.addressStreet}{producer.addressNumber ? `, ${producer.addressNumber}` : ""}{producer.addressComplement ? ` ${producer.addressComplement}` : ""}
                  </div>
                </div>
              )}
              <Field label="Bairro" value={producer.addressNeighborhood} />
              <Field label="CEP" value={producer.addressZipCode} mono />
              <Field label="Cidade" value={producer.addressCity} />
              <Field label="Estado" value={producer.addressState} />
            </div>
          </div>
        )}

        {/* IP / DIGITAL */}
        {(producer.ipAddress || producer.ipProvider) && (
          <div className="mil-card p-4 border-red-900/30">
            <div className="font-rajdhani font-bold text-xs text-red-400 tracking-widest mb-3">⬡ RASTREAMENTO DIGITAL</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Endereço IP Principal" value={producer.ipAddress} mono color="#dc2626" />
              <Field label="IPs Alternativos" value={producer.ipAddressAlt} mono />
              <Field label="Provedor (ISP)" value={producer.ipProvider} />
              <Field label="Localização do IP" value={[producer.ipCity, producer.ipState, producer.ipCountry].filter(Boolean).join(", ")} />
            </div>
            <div className="flex gap-3 mt-3 flex-wrap">
              {producer.ipIsVpn && <span className="rank-badge text-[9px] text-red-400 border-red-700">⚠ VPN</span>}
              {producer.ipIsProxy && <span className="rank-badge text-[9px] text-red-400 border-red-700">⚠ PROXY</span>}
              {producer.ipIsTor && <span className="rank-badge text-[9px] text-red-400 border-red-700">⚠ TOR</span>}
            </div>
            {producer.deviceType && <Field label="Dispositivo" value={producer.deviceType} />}
            {producer.userAgent && (
              <div className="mt-2 border border-green-900/20 p-2">
                <div className="font-mono-mil text-[8px] text-green-800 mb-0.5">USER AGENT</div>
                <div className="font-mono-mil text-[9px] text-green-600 break-all">{producer.userAgent}</div>
              </div>
            )}
          </div>
        )}

        {/* GEOLOCALIZAÇÃO */}
        {(producer.geoLat || producer.geoCity) && (
          <div className="mil-card p-4">
            <div className="font-rajdhani font-bold text-xs text-green-400 tracking-widest mb-3">◇ GEOLOCALIZAÇÃO</div>
            <div className="grid grid-cols-2 gap-2">
              {producer.geoLat && producer.geoLng && (
                <div className="col-span-2 border border-green-900/20 p-2">
                  <div className="font-mono-mil text-[8px] text-green-800 mb-0.5">COORDENADAS</div>
                  <div className="font-mono-mil text-[11px] text-green-300">{producer.geoLat}, {producer.geoLng}</div>
                  {producer.geoAccuracyMeters && <div className="font-mono-mil text-[9px] text-green-700 mt-0.5">Precisão: ±{producer.geoAccuracyMeters}m</div>}
                  <a href={`https://www.google.com/maps?q=${producer.geoLat},${producer.geoLng}`} target="_blank" rel="noreferrer" className="font-mono-mil text-[9px] text-green-600 hover:text-green-400 mt-1 block">🗺️ Ver no mapa</a>
                </div>
              )}
              <Field label="Cidade" value={producer.geoCity} />
              <Field label="Estado" value={producer.geoState} />
              <Field label="País" value={producer.geoCountry} />
              <Field label="Fonte" value={producer.geoSource} />
            </div>
          </div>
        )}

        {/* IDENTIDADE DIGITAL */}
        {(producer.platformUsername || producer.platformUserId) && (
          <div className="mil-card p-4">
            <div className="font-rajdhani font-bold text-xs text-blue-400 tracking-widest mb-3">⬠ PERFIL DIGITAL</div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Username" value={producer.platformUsername} mono color="#60a5fa" />
              <Field label="User ID" value={producer.platformUserId} mono />
              <Field label="Seguidores" value={producer.platformFollowers?.toLocaleString("pt-BR")} />
              <Field label="Conta criada em" value={producer.platformAccountCreatedAt} />
            </div>
            {producer.platformProfileUrl && (
              <a href={producer.platformProfileUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[10px] text-blue-500 hover:text-blue-300 mt-2 block truncate">
                🔗 {producer.platformProfileUrl}
              </a>
            )}
            {producer.platformBio && (
              <div className="mt-2 border border-green-900/20 p-2">
                <div className="font-mono-mil text-[8px] text-green-800 mb-0.5">BIO</div>
                <div className="font-mono-mil text-[10px] text-green-400">{producer.platformBio}</div>
              </div>
            )}
            <div className="flex gap-2 mt-3 flex-wrap">
              {producer.platformVerified && <span className="rank-badge text-[9px] text-blue-400 border-blue-700">✓ VERIFICADO</span>}
              {producer.platformIsBot && <span className="rank-badge text-[9px] text-red-400 border-red-700">⚠ BOT SUSPEITO</span>}
              {producer.platformIsSuspended && <span className="rank-badge text-[9px] text-amber-400 border-amber-700">SUSPENSO</span>}
              {producer.platformSuspectedCoordination && <span className="rank-badge text-[9px] text-red-400 border-red-700">⚠ COORD. INAUTÊNTICA</span>}
            </div>
          </div>
        )}
      </div>

      {/* NOTAS */}
      {producer.notes && (
        <div className="mil-card p-4">
          <div className="font-rajdhani font-bold text-xs text-green-400 tracking-widest mb-2">▣ NOTAS DE INVESTIGAÇÃO</div>
          <p className="font-mono-mil text-[11px] text-green-200 leading-relaxed whitespace-pre-wrap">{producer.notes}</p>
        </div>
      )}
    </div>
  );
}
