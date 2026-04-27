import { useEffect, useState, useCallback } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Cell,
} from "recharts";

// ─── tipos ────────────────────────────────────────────────────────────────────

type Platform = "INSTAGRAM" | "TIKTOK" | "YOUTUBE" | "X" | "FACEBOOK" | "KWAI" | "THREADS";
type RiskLevel = "BAIXO" | "MEDIO" | "ALTO" | "CRITICO";
type MonitoringStatus = "ATIVO" | "SUSPENSO" | "ARQUIVADO";
type LegalClassification = "IRREGULAR" | "SUSPEITA" | "REGULAR" | "AGUARDANDO";
type ReviewStatus = "PENDENTE" | "APROVADO" | "REJEITADO" | "ESCALADO";
type ReportType = "REPRESENTACAO_TSE" | "NOTICIA_CRIME" | "RELATORIO_INTERNO";
type ReportStatus = "RASCUNHO" | "FINALIZADO" | "ENVIADO";

interface Influencer {
  id: string;
  name: string;
  username?: string;
  platform: Platform;
  profileUrl?: string;
  profileImageUrl?: string;
  bio?: string;
  followerCount?: number;
  followingCount?: number;
  engagementRate?: number;
  avgViews?: number;
  avgLikes?: number;
  avgComments?: number;
  location?: string;
  verified?: boolean;
  riskScore: number;
  riskLevel: RiskLevel;
  monitoringStatus: MonitoringStatus;
  linkedCandidacyId?: string;
  linkedPartyId?: string;
  notes?: string;
  lastScrapedAt?: number;
  createdAt?: number;
}

interface InfluencerPost {
  id: string;
  influencerId: string;
  platform: Platform;
  postUrl?: string;
  caption?: string;
  publishedAt?: number;
  mediaType?: string;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  reach?: number;
  engagementRate?: number;
  hasPoliticalContent?: boolean;
  politicalContentScore?: number;
  isDisguisedAd?: boolean;
  disguisedAdScore?: number;
  semanticSimilarityScore?: number;
  hasDisclosure?: boolean;
  disclosureText?: string;
  isPreCampaign?: boolean;
  legalClassification: LegalClassification;
  legalBasis?: string;
  legalNotes?: string;
  preservedAt?: number;
  preservedHash?: string;
  preservedSnapshotUrl?: string;
  reviewStatus: ReviewStatus;
  reviewedBy?: string;
  reviewedAt?: number;
  reviewNotes?: string;
  aiAnalysis?: string;
  aiAnalyzedAt?: number;
  createdAt?: number;
}

interface AdLibraryEntry {
  id: string;
  influencerId: string;
  platform: Platform;
  externalAdId?: string;
  adTitle?: string;
  adBody?: string;
  adImageUrl?: string;
  advertiserName?: string;
  sponsorName?: string;
  startDate?: number;
  endDate?: number;
  impressionsLow?: number;
  impressionsHigh?: number;
  spendLow?: number;
  spendHigh?: number;
  currency?: string;
  targetingAgeMin?: number;
  targetingAgeMax?: number;
  targetingGender?: string;
  targetingLocations?: string;
  topics?: string;
  electionRelated?: boolean;
  collectedAt?: number;
}

interface InfluencerReport {
  id: string;
  influencerId: string;
  postId?: string;
  reportType: ReportType;
  reportTitle: string;
  reportBody: string;
  legalBasis?: string;
  evidenceHash?: string;
  status: ReportStatus;
  generatedBy?: string;
  generatedAt?: number;
  createdAt?: number;
}

// ─── constantes ───────────────────────────────────────────────────────────────

const PLATFORM_ICONS: Record<Platform, string> = {
  INSTAGRAM: "📸", TIKTOK: "🎵", YOUTUBE: "▶", X: "✕",
  FACEBOOK: "◼", KWAI: "⬡", THREADS: "⊙",
};

const RISK_CONFIG: Record<RiskLevel, { color: string; bg: string; label: string }> = {
  BAIXO:  { color: "#4ade80", bg: "#052e16", label: "BAIXO" },
  MEDIO:  { color: "#fbbf24", bg: "#2d1b00", label: "MÉDIO" },
  ALTO:   { color: "#f97316", bg: "#2c1100", label: "ALTO" },
  CRITICO:{ color: "#ef4444", bg: "#2c0000", label: "CRÍTICO" },
};

const LEGAL_CONFIG: Record<LegalClassification, { color: string; label: string }> = {
  IRREGULAR:  { color: "#ef4444", label: "⚫ IRREGULAR" },
  SUSPEITA:   { color: "#f97316", label: "⚠ SUSPEITA" },
  REGULAR:    { color: "#4ade80", label: "✓ REGULAR" },
  AGUARDANDO: { color: "#6b7280", label: "◎ AGUARDANDO" },
};

const REVIEW_CONFIG: Record<ReviewStatus, { color: string; label: string }> = {
  PENDENTE:  { color: "#fbbf24", label: "PENDENTE" },
  APROVADO:  { color: "#4ade80", label: "APROVADO" },
  REJEITADO: { color: "#ef4444", label: "REJEITADO" },
  ESCALADO:  { color: "#a78bfa", label: "ESCALADO" },
};

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  REPRESENTACAO_TSE: "Representação TSE",
  NOTICIA_CRIME: "Notícia de Crime",
  RELATORIO_INTERNO: "Relatório Interno",
};

const PLATFORMS: Platform[] = ["INSTAGRAM", "TIKTOK", "YOUTUBE", "X", "FACEBOOK", "KWAI", "THREADS"];

const BASE_URL = "/api";
const HEADERS = { "Content-Type": "application/json" };

const fmt = (n?: number | null) => n !== undefined && n !== null ? n.toLocaleString("pt-BR") : "—";
const safeDate = (val?: unknown): Date | null => {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
};
const fmtDate = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleDateString("pt-BR") : "—"; };
const fmtDatetime = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleString("pt-BR") : "—"; };

// ─── componente principal ─────────────────────────────────────────────────────

export default function Influenciadores() {
  const [tab, setTab] = useState<"painel" | "influenciadores" | "posts" | "biblioteca" | "juridico" | "semantico" | "preservacao" | "relatorios" | "revisao">("painel");
  const [influencers, setInfluencers] = useState<Influencer[]>([]);
  const [allPosts, setAllPosts] = useState<InfluencerPost[]>([]);
  const [loading, setLoading] = useState(true);

  // Influencer CRUD
  const [showInfluencerForm, setShowInfluencerForm] = useState(false);
  const [editingInfluencer, setEditingInfluencer] = useState<Influencer | null>(null);
  const [influencerForm, setInfluencerForm] = useState<Partial<Influencer>>({ platform: "INSTAGRAM", monitoringStatus: "ATIVO", riskLevel: "BAIXO", riskScore: 0 });

  // Post CRUD
  const [selectedInfluencerId, setSelectedInfluencerId] = useState<string>("");
  const [showPostForm, setShowPostForm] = useState(false);
  const [postForm, setPostForm] = useState<Partial<InfluencerPost>>({ platform: "INSTAGRAM", legalClassification: "AGUARDANDO", reviewStatus: "PENDENTE", mediaType: "IMAGE" });
  const [filterLegal, setFilterLegal] = useState("ALL");
  const [filterReview, setFilterReview] = useState("ALL");
  const [filterPlatform, setFilterPlatform] = useState("ALL");

  // Ad Library
  const [adLibrary, setAdLibrary] = useState<AdLibraryEntry[]>([]);
  const [showAdForm, setShowAdForm] = useState(false);
  const [adForm, setAdForm] = useState<Partial<AdLibraryEntry>>({ platform: "INSTAGRAM", currency: "BRL", electionRelated: false });
  const [adInfluencerId, setAdInfluencerId] = useState("");

  // Reports
  const [reports, setReports] = useState<InfluencerReport[]>([]);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportForm, setReportForm] = useState<Partial<InfluencerReport>>({ reportType: "REPRESENTACAO_TSE", status: "RASCUNHO", reportBody: "" });
  const [reportInfluencerId, setReportInfluencerId] = useState("");
  const [editingReport, setEditingReport] = useState<InfluencerReport | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);

  // AI analysis
  const [analyzingPostId, setAnalyzingPostId] = useState<string | null>(null);
  const [preservingPostId, setPreservingPostId] = useState<string | null>(null);
  const [reviewingPostId, setReviewingPostId] = useState<string | null>(null);

  // Semantic comparator
  const [semPost1, setSemPost1] = useState<InfluencerPost | null>(null);
  const [semPost2, setSemPost2] = useState<InfluencerPost | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [infRes, postsRes] = await Promise.all([
        fetch(`${BASE_URL}/influencers?limit=200`, { headers: HEADERS }),
        fetch(`${BASE_URL}/influencer-posts?limit=200`, { headers: HEADERS }),
      ]);
      const infData = await infRes.json();
      const postsData = await postsRes.json();
      setInfluencers(infData.data ?? infData);
      setAllPosts(postsData.data ?? postsData);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAdLibrary = useCallback(async () => {
    if (!adInfluencerId) return;
    const res = await fetch(`${BASE_URL}/influencers/${adInfluencerId}/ad-library`, { headers: HEADERS });
    setAdLibrary(await res.json());
  }, [adInfluencerId]);

  const fetchReports = useCallback(async () => {
    if (!reportInfluencerId) return;
    const res = await fetch(`${BASE_URL}/influencers/${reportInfluencerId}/reports`, { headers: HEADERS });
    setReports(await res.json());
  }, [reportInfluencerId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);
  useEffect(() => { fetchAdLibrary(); }, [fetchAdLibrary]);
  useEffect(() => { fetchReports(); }, [fetchReports]);

  // ─── Influencer handlers ────────────────────────────────────────────────────

  const saveInfluencer = async () => {
    const method = editingInfluencer ? "PUT" : "POST";
    const url = editingInfluencer ? `${BASE_URL}/influencers/${editingInfluencer.id}` : `${BASE_URL}/influencers`;
    await fetch(url, { method, headers: HEADERS, body: JSON.stringify(influencerForm) });
    setShowInfluencerForm(false);
    setEditingInfluencer(null);
    setInfluencerForm({ platform: "INSTAGRAM", monitoringStatus: "ATIVO", riskLevel: "BAIXO", riskScore: 0 });
    fetchAll();
  };

  const deleteInfluencer = async (id: string) => {
    if (!confirm("Remover influenciador e todos os dados associados?")) return;
    await fetch(`${BASE_URL}/influencers/${id}`, { method: "DELETE", headers: HEADERS });
    fetchAll();
  };

  // ─── Post handlers ──────────────────────────────────────────────────────────

  const savePost = async () => {
    if (!selectedInfluencerId) return;
    await fetch(`${BASE_URL}/influencers/${selectedInfluencerId}/posts`, {
      method: "POST", headers: HEADERS,
      body: JSON.stringify({ ...postForm, publishedAt: postForm.publishedAt }),
    });
    setShowPostForm(false);
    setPostForm({ platform: "INSTAGRAM", legalClassification: "AGUARDANDO", reviewStatus: "PENDENTE", mediaType: "IMAGE" });
    fetchAll();
  };

  const deletePost = async (influencerId: string, postId: string) => {
    if (!confirm("Remover post?")) return;
    await fetch(`${BASE_URL}/influencers/${influencerId}/posts/${postId}`, { method: "DELETE", headers: HEADERS });
    fetchAll();
  };

  const analyzePost = async (influencerId: string, postId: string) => {
    setAnalyzingPostId(postId);
    try {
      await fetch(`${BASE_URL}/influencers/${influencerId}/posts/${postId}/ai-analyze`, { method: "POST", headers: HEADERS });
      fetchAll();
    } finally {
      setAnalyzingPostId(null);
    }
  };

  const preservePost = async (influencerId: string, postId: string) => {
    setPreservingPostId(postId);
    try {
      await fetch(`${BASE_URL}/influencers/${influencerId}/posts/${postId}/preserve`, { method: "POST", headers: HEADERS });
      fetchAll();
    } finally {
      setPreservingPostId(null);
    }
  };

  const reviewPost = async (influencerId: string, postId: string, status: ReviewStatus, notes?: string) => {
    setReviewingPostId(postId);
    try {
      await fetch(`${BASE_URL}/influencers/${influencerId}/posts/${postId}`, {
        method: "PUT", headers: HEADERS,
        body: JSON.stringify({ reviewStatus: status, reviewNotes: notes ?? null, reviewedAt: Math.floor(Date.now() / 1000) }),
      });
      fetchAll();
    } finally {
      setReviewingPostId(null);
    }
  };

  // ─── Ad library handlers ────────────────────────────────────────────────────

  const saveAd = async () => {
    if (!adInfluencerId) return;
    await fetch(`${BASE_URL}/influencers/${adInfluencerId}/ad-library`, {
      method: "POST", headers: HEADERS, body: JSON.stringify(adForm),
    });
    setShowAdForm(false);
    setAdForm({ platform: "INSTAGRAM", currency: "BRL", electionRelated: false });
    fetchAdLibrary();
  };

  const deleteAd = async (adId: string) => {
    if (!adInfluencerId) return;
    await fetch(`${BASE_URL}/influencers/${adInfluencerId}/ad-library/${adId}`, { method: "DELETE", headers: HEADERS });
    fetchAdLibrary();
  };

  // ─── Report handlers ────────────────────────────────────────────────────────

  const saveReport = async () => {
    if (!reportInfluencerId) return;
    if (editingReport) {
      await fetch(`${BASE_URL}/influencers/${reportInfluencerId}/reports/${editingReport.id}`, {
        method: "PUT", headers: HEADERS, body: JSON.stringify(reportForm),
      });
    } else {
      await fetch(`${BASE_URL}/influencers/${reportInfluencerId}/reports`, {
        method: "POST", headers: HEADERS, body: JSON.stringify(reportForm),
      });
    }
    setShowReportForm(false);
    setEditingReport(null);
    setReportForm({ reportType: "REPRESENTACAO_TSE", status: "RASCUNHO", reportBody: "" });
    fetchReports();
  };

  const generateReportAI = async () => {
    if (!reportInfluencerId) return;
    setGeneratingReport(true);
    try {
      const res = await fetch(`${BASE_URL}/influencers/${reportInfluencerId}/reports`, {
        method: "POST", headers: HEADERS,
        body: JSON.stringify({ ...reportForm, generateAI: true }),
      });
      const data = await res.json();
      // Reload and open the newly created report
      await fetchReports();
      setShowReportForm(false);
    } finally {
      setGeneratingReport(false);
    }
  };

  const deleteReport = async (reportId: string) => {
    if (!confirm("Remover relatório?")) return;
    await fetch(`${BASE_URL}/influencers/${reportInfluencerId}/reports/${reportId}`, { method: "DELETE", headers: HEADERS });
    fetchReports();
  };

  const exportReport = (report: InfluencerReport) => {
    const inf = influencers.find(i => i.id === report.influencerId);
    const content = `REPRESENTAÇÃO ELEITORAL\n${"=".repeat(60)}\n\nTIPO: ${REPORT_TYPE_LABELS[report.reportType]}\nTÍTULO: ${report.reportTitle}\nINFLUENCIADOR: ${inf?.name ?? "?"}\nGERADO EM: ${fmtDate(report.generatedAt)}\nSTATUS: ${report.status}\n\n${"─".repeat(60)}\n\n${report.reportBody}\n\n${"─".repeat(60)}\nFUNDAMENTAÇÃO: ${report.legalBasis ?? "—"}\nHASH DE EVIDÊNCIAS: ${report.evidenceHash ?? "—"}`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `representacao_${inf?.name?.replace(/\s/g, "_") ?? "influencer"}_${Date.now()}.txt`;
    a.click(); URL.revokeObjectURL(url);
  };

  // ─── dados derivados ────────────────────────────────────────────────────────

  const totalMonitored = influencers.filter(i => i.monitoringStatus === "ATIVO").length;
  const suspectPosts = allPosts.filter(p => p.legalClassification === "IRREGULAR" || p.legalClassification === "SUSPEITA").length;
  const preservedPosts = allPosts.filter(p => !!p.preservedAt).length;
  const pendingReview = allPosts.filter(p => p.reviewStatus === "PENDENTE").length;
  const preCampaignPosts = allPosts.filter(p => p.isPreCampaign).length;

  const riskDistData = (["BAIXO", "MEDIO", "ALTO", "CRITICO"] as RiskLevel[]).map(r => ({
    name: r, count: influencers.filter(i => i.riskLevel === r).length, color: RISK_CONFIG[r].color,
  }));

  const filteredPosts = allPosts.filter(p => {
    if (filterLegal !== "ALL" && p.legalClassification !== filterLegal) return false;
    if (filterReview !== "ALL" && p.reviewStatus !== filterReview) return false;
    if (filterPlatform !== "ALL" && p.platform !== filterPlatform) return false;
    return true;
  });

  const pendingReviewPosts = allPosts.filter(p => p.reviewStatus === "PENDENTE");

  const getInfluencerName = (id: string) => influencers.find(i => i.id === id)?.name ?? id.slice(0, 8);

  // ─── render ────────────────────────────────────────────────────────────────

  const tabs: { key: typeof tab; label: string; icon: string }[] = [
    { key: "painel", label: "PAINEL DE RISCO", icon: "◈" },
    { key: "influenciadores", label: "INFLUENCIADORES", icon: "◉" },
    { key: "posts", label: "POSTS", icon: "◎" },
    { key: "biblioteca", label: "BIBLIOTECA DE ANÚNCIOS", icon: "⬡" },
    { key: "juridico", label: "CLASSIFICADOR JURÍDICO", icon: "⚖" },
    { key: "semantico", label: "COMPARADOR SEMÂNTICO", icon: "⟁" },
    { key: "preservacao", label: "PRESERVAÇÃO DE PROVA", icon: "◆" },
    { key: "relatorios", label: "RELATÓRIOS", icon: "◧" },
    { key: "revisao", label: "REVISÃO HUMANA", icon: "◑" },
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◉ INFLUENCIADORES DIGITAIS</h1>
          <p className="font-mono-mil text-[11px] text-green-700">MONITORAMENTO DE INFRAÇÕES ELEITORAIS — RES. TSE 23.755/2026 · LEI 9.504/97</p>
        </div>
        <div className="flex gap-2">
          <span className="font-mono-mil text-[9px] text-green-900 border border-green-900/40 px-2 py-1">
            CAMPANHA: 16/08/2026
          </span>
          {preCampaignPosts > 0 && (
            <span className="font-mono-mil text-[9px] text-red-400 border border-red-900/40 px-2 py-1 animate-pulse">
              ⚠ {preCampaignPosts} POSTS PRÉ-CAMPANHA
            </span>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 flex-wrap">
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`font-mono-mil text-[9px] px-2 py-1 border transition-colors ${tab === t.key ? "border-green-500 text-green-400 bg-green-900/20" : "border-green-900/30 text-green-800 hover:text-green-600"}`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {loading && <div className="font-mono-mil text-xs text-green-700 text-center py-8">CARREGANDO DADOS...</div>}

      {/* ═══ PAINEL DE RISCO ═══════════════════════════════════════════════════ */}
      {!loading && tab === "painel" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: "MONITORADOS", value: totalMonitored, color: "#4ade80" },
              { label: "POSTS SUSPEITOS", value: suspectPosts, color: "#ef4444" },
              { label: "PRESERVADOS", value: preservedPosts, color: "#60a5fa" },
              { label: "REVISÃO PENDENTE", value: pendingReview, color: "#fbbf24" },
              { label: "PRÉ-CAMPANHA", value: preCampaignPosts, color: "#f97316" },
            ].map(kpi => (
              <div key={kpi.label} className="mil-card p-3 text-center">
                <div className="font-rajdhani font-bold text-3xl" style={{ color: kpi.color }}>{kpi.value}</div>
                <div className="font-mono-mil text-[9px] text-green-800 mt-1">{kpi.label}</div>
              </div>
            ))}
          </div>

          {/* Gráfico + Tabela de risco por adversário */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="mil-card p-4">
              <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">DISTRIBUIÇÃO DE RISCO</h3>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={riskDistData} margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 2" stroke="rgba(74,222,128,0.06)" />
                    <XAxis dataKey="name" tick={{ fill: "#b8d4b8", fontSize: 10, fontFamily: "IBM Plex Mono" }} />
                    <YAxis tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} />
                    <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} />
                    <Bar dataKey="count" maxBarSize={28} radius={0}>
                      {riskDistData.map((d, i) => <Cell key={i} fill={d.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="mil-card p-4">
              <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">ALERTA JURÍDICO</h3>
              <div className="space-y-2 text-[10px] font-mono-mil">
                <div className="border border-red-900/40 p-2 text-red-400">
                  <div className="font-bold mb-1">⚫ ART. 36 §3º — LEI 9.504/97</div>
                  <div className="text-red-800">Propaganda eleitoral antes do período = multa 5.000 a 30.000 UFIR</div>
                </div>
                <div className="border border-orange-900/40 p-2 text-orange-400">
                  <div className="font-bold mb-1">⚠ ART. 57-C — LEI 9.504/97</div>
                  <div className="text-orange-800">Só candidatos/partidos podem fazer impulsionamento pago</div>
                </div>
                <div className="border border-yellow-900/40 p-2 text-yellow-600">
                  <div className="font-bold mb-1">◎ RES. TSE 23.755/2026</div>
                  <div className="text-yellow-900">Influenciadores não podem ser contratados/pagos para propaganda</div>
                </div>
                <div className="border border-blue-900/40 p-2 text-blue-400">
                  <div className="font-bold mb-1">◆ ART. 57-H — LEI 9.504/97</div>
                  <div className="text-blue-800">Propaganda irregular na internet: direito de resposta + suspensão</div>
                </div>
              </div>
            </div>
          </div>

          {/* Tabela de risco por adversário */}
          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">PAINEL POR INFLUENCIADOR</h3>
            {influencers.length === 0 ? (
              <p className="font-mono-mil text-xs text-green-800 text-center py-4">NENHUM INFLUENCIADOR CADASTRADO</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full mil-table text-[10px]">
                  <thead>
                    <tr>
                      <th className="text-left">Influenciador</th>
                      <th className="text-center">Plataforma</th>
                      <th className="text-center">Seguidores</th>
                      <th className="text-center">Score Risco</th>
                      <th className="text-center">Nível</th>
                      <th className="text-center">Posts Irregulares</th>
                      <th className="text-center">Preservados</th>
                      <th className="text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...influencers].sort((a, b) => b.riskScore - a.riskScore).map(inf => {
                      const rc = RISK_CONFIG[inf.riskLevel];
                      const infPosts = allPosts.filter(p => p.influencerId === inf.id);
                      const irregulares = infPosts.filter(p => p.legalClassification === "IRREGULAR" || p.legalClassification === "SUSPEITA").length;
                      const preservados = infPosts.filter(p => !!p.preservedAt).length;
                      return (
                        <tr key={inf.id}>
                          <td>
                            <div className="flex items-center gap-2">
                              <span className="text-lg">{PLATFORM_ICONS[inf.platform]}</span>
                              <div>
                                <div className="font-rajdhani font-bold text-green-300">{inf.name}</div>
                                {inf.username && <div className="text-green-800">@{inf.username}</div>}
                              </div>
                            </div>
                          </td>
                          <td className="text-center text-green-600">{inf.platform}</td>
                          <td className="text-center text-amber-400">{inf.followerCount ? fmt(inf.followerCount) : "—"}</td>
                          <td className="text-center">
                            <div className="flex items-center gap-1 justify-center">
                              <div className="w-16 h-1.5 rounded-full bg-green-900/30">
                                <div className="h-full rounded-full" style={{ width: `${inf.riskScore}%`, background: rc.color }} />
                              </div>
                              <span style={{ color: rc.color }}>{inf.riskScore.toFixed(0)}</span>
                            </div>
                          </td>
                          <td className="text-center">
                            <span className="font-mono-mil text-[9px] px-1.5 py-0.5 border" style={{ color: rc.color, borderColor: rc.color + "50", background: rc.bg }}>
                              {rc.label}
                            </span>
                          </td>
                          <td className="text-center" style={{ color: irregulares > 0 ? "#ef4444" : "#6b7280" }}>{irregulares}</td>
                          <td className="text-center text-blue-400">{preservados}</td>
                          <td className="text-center text-green-700">{inf.monitoringStatus}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ INFLUENCIADORES ════════════════════════════════════════════════════ */}
      {!loading && tab === "influenciadores" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="flex justify-between items-center">
            <span className="font-mono-mil text-xs text-green-700">{influencers.length} PERFIS CADASTRADOS</span>
            <button onClick={() => { setEditingInfluencer(null); setInfluencerForm({ platform: "INSTAGRAM", monitoringStatus: "ATIVO", riskLevel: "BAIXO", riskScore: 0 }); setShowInfluencerForm(true); }} className="mil-btn text-[9px] px-2 py-0.5">+ INFLUENCIADOR</button>
          </div>

          {showInfluencerForm && (
            <div className="mil-card p-4 border-green-600/40">
              <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">{editingInfluencer ? "EDITAR" : "NOVO"} INFLUENCIADOR</h3>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 text-[11px]">
                {([
                  { label: "Nome *", key: "name", type: "text" },
                  { label: "Username (@)", key: "username", type: "text" },
                  { label: "URL do Perfil", key: "profileUrl", type: "text" },
                  { label: "Seguidores", key: "followerCount", type: "number" },
                  { label: "Localização", key: "location", type: "text" },
                  { label: "Engajamento (%)", key: "engagementRate", type: "number" },
                ] as const).map(f => (
                  <div key={f.key}>
                    <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">{f.label}</label>
                    <input type={f.type} value={(influencerForm as Record<string, unknown>)[f.key] as string ?? ""} onChange={e => setInfluencerForm(prev => ({ ...prev, [f.key]: f.type === "number" ? Number(e.target.value) || undefined : e.target.value }))}
                      className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600" />
                  </div>
                ))}
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Plataforma</label>
                  <select value={influencerForm.platform} onChange={e => setInfluencerForm(prev => ({ ...prev, platform: e.target.value as Platform }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600">
                    {PLATFORMS.map(p => <option key={p} value={p}>{PLATFORM_ICONS[p]} {p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Status</label>
                  <select value={influencerForm.monitoringStatus} onChange={e => setInfluencerForm(prev => ({ ...prev, monitoringStatus: e.target.value as MonitoringStatus }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600">
                    <option value="ATIVO">ATIVO</option>
                    <option value="SUSPENSO">SUSPENSO</option>
                    <option value="ARQUIVADO">ARQUIVADO</option>
                  </select>
                </div>
                <div className="col-span-2 lg:col-span-3">
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Bio / Observações</label>
                  <textarea value={influencerForm.bio ?? ""} onChange={e => setInfluencerForm(prev => ({ ...prev, bio: e.target.value }))} rows={2}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600 resize-none" />
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <button onClick={saveInfluencer} className="mil-btn text-[9px] px-3 py-1">SALVAR</button>
                <button onClick={() => setShowInfluencerForm(false)} className="font-mono-mil text-[9px] text-green-700 hover:text-green-400">CANCELAR</button>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {influencers.map(inf => {
              const rc = RISK_CONFIG[inf.riskLevel];
              const infPosts = allPosts.filter(p => p.influencerId === inf.id);
              const irregulares = infPosts.filter(p => p.legalClassification === "IRREGULAR" || p.legalClassification === "SUSPEITA").length;
              return (
                <div key={inf.id} className="mil-card p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{PLATFORM_ICONS[inf.platform]}</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-rajdhani font-bold text-lg text-green-300">{inf.name}</span>
                          {inf.verified && <span className="text-blue-400 text-xs">✓</span>}
                          <span className="font-mono-mil text-[9px] px-1.5 py-0.5 border" style={{ color: rc.color, borderColor: rc.color + "50" }}>
                            {rc.label}
                          </span>
                          {irregulares > 0 && (
                            <span className="font-mono-mil text-[9px] px-1.5 py-0.5 border border-red-900/50 text-red-400">⚫ {irregulares} IRREGULAR{irregulares > 1 ? "ES" : ""}</span>
                          )}
                        </div>
                        {inf.username && <div className="font-mono-mil text-[10px] text-green-700">@{inf.username} · {inf.platform}</div>}
                        {inf.location && <div className="font-mono-mil text-[9px] text-green-900">{inf.location}</div>}
                      </div>
                    </div>
                    <div className="flex gap-2 items-center">
                      <div className="text-right">
                        <div className="font-rajdhani font-bold text-lg text-amber-400">{inf.followerCount ? fmt(inf.followerCount) : "—"}</div>
                        <div className="font-mono-mil text-[8px] text-green-800">SEGUIDORES</div>
                      </div>
                      <div className="flex gap-1 ml-4">
                        {inf.profileUrl && (
                          <a href={inf.profileUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[8px] text-blue-700 hover:text-blue-400">[↗]</a>
                        )}
                        <button onClick={() => {
                          setEditingInfluencer(inf);
                          setInfluencerForm({ ...inf });
                          setShowInfluencerForm(true);
                        }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400">[E]</button>
                        <button onClick={() => deleteInfluencer(inf.id)} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400">[X]</button>
                      </div>
                    </div>
                  </div>
                  {inf.bio && <p className="font-mono-mil text-[9px] text-green-800 mt-2 line-clamp-2">{inf.bio}</p>}
                  <div className="mt-2 flex gap-4 text-[9px] font-mono-mil text-green-900">
                    <span>Posts: {infPosts.length}</span>
                    <span>Score: {inf.riskScore.toFixed(0)}/100</span>
                    {inf.engagementRate && <span>Eng: {inf.engagementRate.toFixed(1)}%</span>}
                    {inf.lastScrapedAt && <span>Atualizado: {fmtDate(inf.lastScrapedAt)}</span>}
                  </div>
                  {/* Ação rápida: adicionar post */}
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => {
                      setSelectedInfluencerId(inf.id);
                      setPostForm({ platform: inf.platform, legalClassification: "AGUARDANDO", reviewStatus: "PENDENTE", mediaType: "IMAGE" });
                      setShowPostForm(true);
                      setTab("posts");
                    }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400 border border-green-900/30 px-2 py-0.5">+ POST</button>
                    <button onClick={() => {
                      setAdInfluencerId(inf.id);
                      setTab("biblioteca");
                    }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400 border border-green-900/30 px-2 py-0.5">⬡ ANÚNCIOS</button>
                    <button onClick={() => {
                      setReportInfluencerId(inf.id);
                      setTab("relatorios");
                    }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400 border border-green-900/30 px-2 py-0.5">◧ RELATÓRIO</button>
                  </div>
                </div>
              );
            })}
            {influencers.length === 0 && (
              <div className="mil-card p-8 text-center">
                <p className="font-mono-mil text-xs text-green-800">NENHUM INFLUENCIADOR CADASTRADO</p>
                <p className="font-mono-mil text-[10px] text-green-900 mt-1">Clique em + INFLUENCIADOR para começar o monitoramento</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ POSTS MONITORADOS ══════════════════════════════════════════════════ */}
      {!loading && tab === "posts" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          {/* Filtros */}
          <div className="flex gap-2 flex-wrap items-center">
            <select value={filterLegal} onChange={e => setFilterLegal(e.target.value)}
              className="bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[10px] outline-none">
              <option value="ALL">Classificação: todas</option>
              <option value="IRREGULAR">IRREGULAR</option>
              <option value="SUSPEITA">SUSPEITA</option>
              <option value="REGULAR">REGULAR</option>
              <option value="AGUARDANDO">AGUARDANDO</option>
            </select>
            <select value={filterReview} onChange={e => setFilterReview(e.target.value)}
              className="bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[10px] outline-none">
              <option value="ALL">Revisão: todas</option>
              <option value="PENDENTE">PENDENTE</option>
              <option value="APROVADO">APROVADO</option>
              <option value="REJEITADO">REJEITADO</option>
              <option value="ESCALADO">ESCALADO</option>
            </select>
            <select value={filterPlatform} onChange={e => setFilterPlatform(e.target.value)}
              className="bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[10px] outline-none">
              <option value="ALL">Plataforma: todas</option>
              {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <span className="font-mono-mil text-[9px] text-green-800 ml-auto">{filteredPosts.length} posts</span>
            {selectedInfluencerId && (
              <button onClick={() => { setShowPostForm(true); }} className="mil-btn text-[9px] px-2 py-0.5">+ POST</button>
            )}
            {!selectedInfluencerId && influencers.length > 0 && (
              <div className="flex gap-2 items-center">
                <select value={selectedInfluencerId} onChange={e => setSelectedInfluencerId(e.target.value)}
                  className="bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[10px] outline-none">
                  <option value="">Selecionar influenciador</option>
                  {influencers.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                </select>
                {selectedInfluencerId && <button onClick={() => setShowPostForm(true)} className="mil-btn text-[9px] px-2 py-0.5">+ POST</button>}
              </div>
            )}
          </div>

          {showPostForm && selectedInfluencerId && (
            <div className="mil-card p-4 border-green-600/40">
              <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">NOVO POST — {influencers.find(i => i.id === selectedInfluencerId)?.name}</h3>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 text-[11px]">
                <div className="col-span-2 lg:col-span-3">
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">URL do Post</label>
                  <input type="text" value={postForm.postUrl ?? ""} onChange={e => setPostForm(p => ({ ...p, postUrl: e.target.value }))}
                    placeholder="https://instagram.com/p/..."
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600" />
                </div>
                <div className="col-span-2 lg:col-span-3">
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Legenda / Caption</label>
                  <textarea rows={3} value={postForm.caption ?? ""} onChange={e => setPostForm(p => ({ ...p, caption: e.target.value }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600 resize-none" />
                </div>
                {[
                  { label: "Data de Publicação", key: "publishedAt", type: "date" },
                  { label: "Views", key: "views", type: "number" },
                  { label: "Likes", key: "likes", type: "number" },
                  { label: "Comentários", key: "comments", type: "number" },
                  { label: "Compartilhamentos", key: "shares", type: "number" },
                  { label: "Alcance", key: "reach", type: "number" },
                ].map(f => (
                  <div key={f.key}>
                    <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">{f.label}</label>
                    <input type={f.type}
                      value={f.type === "date" && postForm.publishedAt ? new Date((postForm.publishedAt as number) > 1e10 ? postForm.publishedAt as number : (postForm.publishedAt as number) * 1000).toISOString().split("T")[0] : (postForm as Record<string, unknown>)[f.key] as string ?? ""}
                      onChange={e => {
                        if (f.type === "date") {
                          setPostForm(p => ({ ...p, publishedAt: e.target.value ? new Date(e.target.value).getTime() : undefined }));
                        } else {
                          setPostForm(p => ({ ...p, [f.key]: Number(e.target.value) || undefined }));
                        }
                      }}
                      className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600" />
                  </div>
                ))}
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Plataforma</label>
                  <select value={postForm.platform} onChange={e => setPostForm(p => ({ ...p, platform: e.target.value as Platform }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600">
                    {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Tipo de Mídia</label>
                  <select value={postForm.mediaType} onChange={e => setPostForm(p => ({ ...p, mediaType: e.target.value }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600">
                    {["IMAGE", "VIDEO", "REEL", "STORY", "TWEET", "SHORT"].map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <button onClick={savePost} className="mil-btn text-[9px] px-3 py-1">SALVAR</button>
                <button onClick={() => setShowPostForm(false)} className="font-mono-mil text-[9px] text-green-700 hover:text-green-400">CANCELAR</button>
              </div>
            </div>
          )}

          {/* Lista de posts */}
          <div className="space-y-3">
            {filteredPosts.map(post => {
              const lc = LEGAL_CONFIG[post.legalClassification];
              const rc = REVIEW_CONFIG[post.reviewStatus];
              const inf = influencers.find(i => i.id === post.influencerId);
              return (
                <div key={post.id} className="mil-card p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        <span className="font-rajdhani font-bold text-green-300 text-sm">{inf?.name ?? getInfluencerName(post.influencerId)}</span>
                        <span className="font-mono-mil text-[9px] text-green-700">{PLATFORM_ICONS[post.platform]} {post.platform}</span>
                        <span className="font-mono-mil text-[9px] text-green-700">{post.mediaType}</span>
                        {post.isPreCampaign && <span className="font-mono-mil text-[9px] text-orange-400 border border-orange-900/40 px-1">PRÉ-CAMPANHA</span>}
                        <span className="font-mono-mil text-[9px] px-1 py-0.5 border" style={{ color: lc.color, borderColor: lc.color + "40" }}>{lc.label}</span>
                        <span className="font-mono-mil text-[9px] px-1 py-0.5 border" style={{ color: rc.color, borderColor: rc.color + "40" }}>{rc.label}</span>
                        {post.preservedAt && <span className="font-mono-mil text-[9px] text-blue-400 border border-blue-900/40 px-1">◆ PRESERVADO</span>}
                      </div>
                      {post.caption && <p className="font-mono-mil text-[10px] text-green-700 line-clamp-2 mb-2">{post.caption}</p>}
                      <div className="flex gap-4 text-[9px] font-mono-mil text-green-900">
                        {post.publishedAt && <span>📅 {fmtDate(post.publishedAt)}</span>}
                        {post.views && <span>👁 {fmt(post.views)}</span>}
                        {post.likes && <span>❤ {fmt(post.likes)}</span>}
                        {post.comments && <span>💬 {fmt(post.comments)}</span>}
                        {post.politicalContentScore !== undefined && post.politicalContentScore > 0 && (
                          <span style={{ color: post.politicalContentScore > 60 ? "#ef4444" : "#fbbf24" }}>
                            ◈ Político: {post.politicalContentScore.toFixed(0)}%
                          </span>
                        )}
                        {post.disguisedAdScore !== undefined && post.disguisedAdScore > 0 && (
                          <span style={{ color: post.disguisedAdScore > 60 ? "#ef4444" : "#f97316" }}>
                            ⚠ Ad Disfarçado: {post.disguisedAdScore.toFixed(0)}%
                          </span>
                        )}
                      </div>
                      {post.legalBasis && <div className="font-mono-mil text-[9px] text-red-800 mt-1">⚖ {post.legalBasis}</div>}
                      {post.aiAnalysis && (
                        <div className="mt-2 border border-green-900/20 p-2 text-[9px] font-mono-mil text-green-800 max-h-16 overflow-y-auto">
                          {post.aiAnalysis.slice(0, 200)}...
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1 flex-shrink-0">
                      {post.postUrl && <a href={post.postUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[8px] text-blue-700 hover:text-blue-400">[↗ VER]</a>}
                      <button
                        onClick={() => analyzePost(post.influencerId, post.id)}
                        disabled={analyzingPostId === post.id}
                        className="font-mono-mil text-[8px] text-green-700 hover:text-green-400 border border-green-900/30 px-1.5 py-0.5 disabled:opacity-40"
                      >
                        {analyzingPostId === post.id ? "IA..." : "[IA]"}
                      </button>
                      <button
                        onClick={() => preservePost(post.influencerId, post.id)}
                        disabled={preservingPostId === post.id || !!post.preservedAt}
                        className="font-mono-mil text-[8px] text-blue-700 hover:text-blue-400 border border-blue-900/30 px-1.5 py-0.5 disabled:opacity-40"
                      >
                        {post.preservedAt ? "◆OK" : (preservingPostId === post.id ? "..." : "[◆]")}
                      </button>
                      <button onClick={() => deletePost(post.influencerId, post.id)} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400">[X]</button>
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredPosts.length === 0 && (
              <div className="mil-card p-8 text-center">
                <p className="font-mono-mil text-xs text-green-800">NENHUM POST ENCONTRADO</p>
                <p className="font-mono-mil text-[10px] text-green-900 mt-1">Selecione um influenciador e adicione posts para monitorar</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ BIBLIOTECA DE ANÚNCIOS ════════════════════════════════════════════ */}
      {!loading && tab === "biblioteca" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="flex gap-3 items-center flex-wrap">
            <div>
              <label className="font-mono-mil text-[9px] text-green-700 mr-2">Influenciador:</label>
              <select value={adInfluencerId} onChange={e => setAdInfluencerId(e.target.value)}
                className="bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[10px] outline-none">
                <option value="">Selecionar...</option>
                {influencers.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </div>
            {adInfluencerId && (
              <>
                <a href="https://www.facebook.com/ads/library" target="_blank" rel="noreferrer"
                  className="font-mono-mil text-[9px] text-blue-600 hover:text-blue-400 border border-blue-900/30 px-2 py-1">
                  ↗ META AD LIBRARY
                </a>
                <a href="https://adstransparency.google.com" target="_blank" rel="noreferrer"
                  className="font-mono-mil text-[9px] text-blue-600 hover:text-blue-400 border border-blue-900/30 px-2 py-1">
                  ↗ GOOGLE TRANSPARENCY
                </a>
                <a href="https://www.tiktok.com/transparency/ads-library" target="_blank" rel="noreferrer"
                  className="font-mono-mil text-[9px] text-blue-600 hover:text-blue-400 border border-blue-900/30 px-2 py-1">
                  ↗ TIKTOK AD LIBRARY
                </a>
                <button onClick={() => setShowAdForm(true)} className="mil-btn text-[9px] px-2 py-0.5 ml-auto">+ ANÚNCIO</button>
              </>
            )}
          </div>

          {!adInfluencerId && (
            <div className="mil-card p-6 text-center">
              <p className="font-mono-mil text-xs text-green-800">SELECIONE UM INFLUENCIADOR PARA VER SUA BIBLIOTECA DE ANÚNCIOS</p>
              <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-3 text-left">
                {[
                  { name: "Meta Ad Library", url: "https://www.facebook.com/ads/library", desc: "Anúncios pagos no Facebook e Instagram. Filtre por 'Questões sociais, eleições ou política'" },
                  { name: "Google Transparency", url: "https://adstransparency.google.com", desc: "Anúncios eleitorais pagos no YouTube, Search e Display Network" },
                  { name: "TikTok Ad Library", url: "https://www.tiktok.com/transparency/ads-library", desc: "Anúncios pagos com rótulo publicitário no TikTok" },
                ].map(lib => (
                  <a key={lib.name} href={lib.url} target="_blank" rel="noreferrer" className="mil-card p-3 hover:border-green-700 transition-colors block">
                    <div className="font-rajdhani font-bold text-green-400 text-sm mb-1">↗ {lib.name}</div>
                    <p className="font-mono-mil text-[9px] text-green-800">{lib.desc}</p>
                  </a>
                ))}
              </div>
            </div>
          )}

          {showAdForm && adInfluencerId && (
            <div className="mil-card p-4 border-green-600/40">
              <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">REGISTRAR ANÚNCIO</h3>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 text-[11px]">
                {[
                  { label: "ID do Anúncio (externo)", key: "externalAdId", type: "text" },
                  { label: "Título", key: "adTitle", type: "text" },
                  { label: "Anunciante", key: "advertiserName", type: "text" },
                  { label: "Patrocinador", key: "sponsorName", type: "text" },
                  { label: "Impressões (mín.)", key: "impressionsLow", type: "number" },
                  { label: "Impressões (máx.)", key: "impressionsHigh", type: "number" },
                  { label: "Gasto mín. (R$)", key: "spendLow", type: "number" },
                  { label: "Gasto máx. (R$)", key: "spendHigh", type: "number" },
                  { label: "Localização-alvo", key: "targetingLocations", type: "text" },
                ].map(f => (
                  <div key={f.key}>
                    <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">{f.label}</label>
                    <input type={f.type} value={(adForm as Record<string, unknown>)[f.key] as string ?? ""}
                      onChange={e => setAdForm(prev => ({ ...prev, [f.key]: f.type === "number" ? Number(e.target.value) || undefined : e.target.value }))}
                      className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600" />
                  </div>
                ))}
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Plataforma</label>
                  <select value={adForm.platform} onChange={e => setAdForm(prev => ({ ...prev, platform: e.target.value as Platform }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none">
                    {PLATFORMS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-2 mt-5">
                  <input type="checkbox" checked={!!adForm.electionRelated} onChange={e => setAdForm(prev => ({ ...prev, electionRelated: e.target.checked }))} id="electionRelated" />
                  <label htmlFor="electionRelated" className="font-mono-mil text-[10px] text-green-400">Relacionado a eleições</label>
                </div>
                <div className="col-span-2 lg:col-span-3">
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Corpo do Anúncio</label>
                  <textarea rows={3} value={adForm.adBody ?? ""} onChange={e => setAdForm(prev => ({ ...prev, adBody: e.target.value }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600 resize-none" />
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <button onClick={saveAd} className="mil-btn text-[9px] px-3 py-1">SALVAR</button>
                <button onClick={() => setShowAdForm(false)} className="font-mono-mil text-[9px] text-green-700 hover:text-green-400">CANCELAR</button>
              </div>
            </div>
          )}

          {adInfluencerId && (
            <div className="space-y-3">
              {adLibrary.map(ad => (
                <div key={ad.id} className="mil-card p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-rajdhani font-bold text-green-300">{ad.adTitle ?? ad.advertiserName ?? "Anúncio sem título"}</span>
                        <span className="font-mono-mil text-[9px] text-green-700">{PLATFORM_ICONS[ad.platform]} {ad.platform}</span>
                        {ad.electionRelated && <span className="font-mono-mil text-[9px] text-red-400 border border-red-900/40 px-1">⚫ ELEITORAL</span>}
                      </div>
                      {ad.adBody && <p className="font-mono-mil text-[10px] text-green-700 line-clamp-2 mb-2">{ad.adBody}</p>}
                      <div className="flex gap-4 text-[9px] font-mono-mil text-green-900 flex-wrap">
                        {ad.advertiserName && <span>Anunciante: {ad.advertiserName}</span>}
                        {ad.sponsorName && <span>Patrocinador: {ad.sponsorName}</span>}
                        {(ad.impressionsLow || ad.impressionsHigh) && <span>Impressões: {fmt(ad.impressionsLow)}–{fmt(ad.impressionsHigh)}</span>}
                        {(ad.spendLow || ad.spendHigh) && <span>Gasto: R${ad.spendLow?.toFixed(2) ?? "?"}–R${ad.spendHigh?.toFixed(2) ?? "?"}</span>}
                        {ad.targetingLocations && <span>Local-alvo: {ad.targetingLocations}</span>}
                        <span>Coletado: {fmtDate(ad.collectedAt)}</span>
                      </div>
                    </div>
                    <button onClick={() => deleteAd(ad.id)} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400 ml-2">[X]</button>
                  </div>
                </div>
              ))}
              {adLibrary.length === 0 && (
                <div className="mil-card p-6 text-center">
                  <p className="font-mono-mil text-xs text-green-800">NENHUM ANÚNCIO REGISTRADO</p>
                  <p className="font-mono-mil text-[10px] text-green-900 mt-1">Consulte as bibliotecas oficiais acima e registre os anúncios encontrados</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══ CLASSIFICADOR JURÍDICO ════════════════════════════════════════════ */}
      {!loading && tab === "juridico" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="mil-card p-4 border-yellow-900/30">
            <h3 className="font-rajdhani font-bold text-sm text-yellow-500 mb-3">⚖ BASE LEGAL — ELEIÇÕES 2026</h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[10px] font-mono-mil">
              {[
                { art: "Art. 36 §3º — Lei 9.504/97", desc: "Propaganda eleitoral antes do período legal é proibida. Multa: 5.000 a 30.000 UFIR por veiculação. Aplica-se a quem contrata e a quem veicula.", color: "#ef4444" },
                { art: "Art. 57-C — Lei 9.504/97", desc: "Impulsionamento de conteúdo eleitoral somente por candidatos, partidos, federações ou coligações. Influenciador que recebe para impulsionar responde solidariamente.", color: "#f97316" },
                { art: "Art. 57-H — Lei 9.504/97", desc: "Propaganda eleitoral na internet que violar a lei pode ser removida por ordem judicial, com direito de resposta ao prejudicado.", color: "#fbbf24" },
                { art: "Res. TSE 23.755/2026", desc: "Influenciadores digitais não podem ser contratados nem remunerados, direta ou indiretamente, para veicular propaganda eleitoral.", color: "#60a5fa" },
                { art: "Art. 22 LC 64/90 (AIJE)", desc: "Uso de meios indevidos para influenciar o eleitorado configura abuso de poder econômico, sujeito à cassação do registro/diploma.", color: "#a78bfa" },
                { art: "Res. TSE 23.610/2019 (atualizada)", desc: "Define propaganda eleitoral, vedações na internet, responsabilidade de provedores e regras de transparência para conteúdo patrocinado.", color: "#34d399" },
              ].map(item => (
                <div key={item.art} className="border p-3" style={{ borderColor: item.color + "40" }}>
                  <div className="font-bold mb-1" style={{ color: item.color }}>{item.art}</div>
                  <div className="text-green-800">{item.desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">POSTS COM CLASSIFICAÇÃO JURÍDICA</h3>
            {allPosts.filter(p => p.legalClassification !== "AGUARDANDO").length === 0 ? (
              <p className="font-mono-mil text-xs text-green-800 text-center py-4">NENHUM POST CLASSIFICADO — USE A ANÁLISE DE IA NA ABA POSTS</p>
            ) : (
              <div className="space-y-3">
                {allPosts.filter(p => p.legalClassification !== "AGUARDANDO").sort((a, b) => {
                  const order = { IRREGULAR: 0, SUSPEITA: 1, REGULAR: 2 };
                  return (order[a.legalClassification as keyof typeof order] ?? 3) - (order[b.legalClassification as keyof typeof order] ?? 3);
                }).map(post => {
                  const lc = LEGAL_CONFIG[post.legalClassification];
                  const inf = influencers.find(i => i.id === post.influencerId);
                  return (
                    <div key={post.id} className="border p-3" style={{ borderColor: lc.color + "30" }}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="font-rajdhani font-bold text-green-300">{inf?.name ?? "?"}</span>
                            <span style={{ color: lc.color }} className="font-mono-mil text-[9px]">{lc.label}</span>
                            {post.isPreCampaign && <span className="font-mono-mil text-[9px] text-orange-400">⚠ PRÉ-CAMPANHA</span>}
                            <span className="font-mono-mil text-[9px] text-green-800">{fmtDate(post.publishedAt)}</span>
                          </div>
                          {post.caption && <p className="font-mono-mil text-[9px] text-green-700 line-clamp-1 mb-1">{post.caption}</p>}
                          {post.legalBasis && <div className="font-mono-mil text-[9px] text-red-700">⚖ {post.legalBasis}</div>}
                          {post.legalNotes && <p className="font-mono-mil text-[9px] text-green-800 mt-1 line-clamp-3">{post.legalNotes}</p>}
                        </div>
                        <div className="flex flex-col gap-1">
                          {post.postUrl && <a href={post.postUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[8px] text-blue-700 hover:text-blue-400">[↗]</a>}
                          {post.legalClassification === "IRREGULAR" && (
                            <button onClick={() => {
                              setReportInfluencerId(post.influencerId);
                              setReportForm({ reportType: "REPRESENTACAO_TSE", status: "RASCUNHO", reportTitle: `Representação — ${inf?.name ?? "Influenciador"} — ${fmtDate(post.publishedAt)}`, legalBasis: post.legalBasis ?? "Art. 36 §3º Lei 9.504/97; Res. TSE 23.755/2026", postId: post.id });
                              setTab("relatorios");
                              setShowReportForm(true);
                            }} className="font-mono-mil text-[8px] text-red-600 hover:text-red-400 border border-red-900/30 px-1.5 py-0.5">
                              [◧ REP]
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ COMPARADOR SEMÂNTICO ══════════════════════════════════════════════ */}
      {!loading && tab === "semantico" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-2">⟁ COMPARADOR SEMÂNTICO DE POSTS</h3>
            <p className="font-mono-mil text-[10px] text-green-700 mb-4">
              Compare dois posts para detectar similaridade de narrativa — possível coordenação entre influenciadores ou reprodução de material de campanha.
            </p>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[
                { label: "POST 1", value: semPost1, setter: setSemPost1 },
                { label: "POST 2", value: semPost2, setter: setSemPost2 },
              ].map(({ label, value, setter }) => (
                <div key={label}>
                  <div className="font-mono-mil text-[9px] text-green-700 mb-2">{label}</div>
                  <select
                    value={value?.id ?? ""}
                    onChange={e => setter(allPosts.find(p => p.id === e.target.value) ?? null)}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[10px] outline-none mb-2"
                  >
                    <option value="">Selecionar post...</option>
                    {allPosts.map(p => {
                      const inf = influencers.find(i => i.id === p.influencerId);
                      return <option key={p.id} value={p.id}>{inf?.name ?? "?"} — {p.caption?.slice(0, 40) ?? p.postUrl ?? p.id.slice(0, 8)} ({fmtDate(p.publishedAt)})</option>;
                    })}
                  </select>
                  {value && (
                    <div className="border border-green-900/20 p-3 text-[9px] font-mono-mil">
                      <div className="text-green-400 font-bold mb-1">{influencers.find(i => i.id === value.influencerId)?.name ?? "?"}</div>
                      <div className="text-green-700 mb-1">{value.platform} · {fmtDate(value.publishedAt)}</div>
                      {value.caption && <div className="text-green-800">{value.caption}</div>}
                      {value.postUrl && <a href={value.postUrl} target="_blank" rel="noreferrer" className="text-blue-700 hover:text-blue-400 mt-1 block">↗ VER POST</a>}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {semPost1 && semPost2 && (
              <div className="mt-4 border border-green-900/30 p-4">
                <div className="font-rajdhani font-bold text-sm text-green-400 mb-3">ANÁLISE DE SIMILARIDADE</div>
                {(() => {
                  const t1 = (semPost1.caption ?? "").toLowerCase().split(/\s+/).filter(Boolean);
                  const t2 = (semPost2.caption ?? "").toLowerCase().split(/\s+/).filter(Boolean);
                  const s1 = new Set(t1);
                  const s2 = new Set(t2);
                  const intersection = [...s1].filter(w => s2.has(w)).length;
                  const union = new Set([...s1, ...s2]).size;
                  const jaccard = union > 0 ? (intersection / union) * 100 : 0;
                  const samePlatform = semPost1.platform === semPost2.platform;
                  const daysDiff = semPost1.publishedAt && semPost2.publishedAt ? Math.abs((semPost1.publishedAt - semPost2.publishedAt) / 86400000) : null;
                  const risk = jaccard >= 60 ? "ALTO" : jaccard >= 30 ? "MÉDIO" : "BAIXO";
                  const riskColor = risk === "ALTO" ? "#ef4444" : risk === "MÉDIO" ? "#fbbf24" : "#4ade80";
                  return (
                    <div className="space-y-3">
                      <div className="flex items-center gap-4">
                        <div>
                          <div className="font-mono-mil text-[9px] text-green-700 mb-1">SIMILARIDADE TEXTUAL (Jaccard)</div>
                          <div className="flex items-center gap-2">
                            <div className="w-48 h-3 bg-green-900/30">
                              <div className="h-full" style={{ width: `${jaccard}%`, background: riskColor }} />
                            </div>
                            <span className="font-rajdhani font-bold text-xl" style={{ color: riskColor }}>{jaccard.toFixed(0)}%</span>
                          </div>
                        </div>
                        <div className="border px-3 py-2" style={{ borderColor: riskColor + "50" }}>
                          <div className="font-mono-mil text-[9px]" style={{ color: riskColor }}>RISCO DE COORDENAÇÃO: {risk}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-[9px] font-mono-mil">
                        <div className="border border-green-900/20 p-2">
                          <div className="text-green-700 mb-1">MESMA PLATAFORMA</div>
                          <div style={{ color: samePlatform ? "#ef4444" : "#4ade80" }}>{samePlatform ? "SIM ⚠" : "NÃO"}</div>
                        </div>
                        <div className="border border-green-900/20 p-2">
                          <div className="text-green-700 mb-1">DIFERENÇA TEMPORAL</div>
                          <div className="text-green-300">{daysDiff !== null ? `${daysDiff.toFixed(0)} dias` : "—"}</div>
                        </div>
                        <div className="border border-green-900/20 p-2">
                          <div className="text-green-700 mb-1">PALAVRAS COMUNS</div>
                          <div className="text-amber-400">{intersection}</div>
                        </div>
                      </div>
                      {jaccard >= 30 && (
                        <div className="border border-orange-900/40 p-3 text-[9px] font-mono-mil text-orange-400">
                          ⚠ PALAVRAS COINCIDENTES: {[...s1].filter(w => s2.has(w) && w.length > 4).slice(0, 10).join(", ")}
                        </div>
                      )}
                      {jaccard >= 50 && (
                        <div className="border border-red-900/40 p-3 text-[9px] font-mono-mil">
                          <div className="text-red-400 font-bold mb-1">⚫ ATENÇÃO — POSSÍVEL COORDENAÇÃO</div>
                          <div className="text-red-800">Alta similaridade textual sugere uso de roteiro/briefing comum. Recomenda-se investigar origem do conteúdo e verificar relação financeira entre os influenciadores e candidatos.</div>
                          <div className="text-red-900 mt-1">Base legal: Art. 22 LC 64/90 (abuso de poder econômico) + Art. 36 §3º Lei 9.504/97</div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {(!semPost1 || !semPost2) && (
              <div className="mt-4 text-center font-mono-mil text-[10px] text-green-900 py-4">
                Selecione dois posts acima para iniciar a comparação semântica
              </div>
            )}
          </div>

          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">POSTS COM MAIOR SIMILARIDADE</h3>
            <p className="font-mono-mil text-[9px] text-green-800 mb-3">Posts com score de similaridade semântica registrado pela IA</p>
            {allPosts.filter(p => (p.semanticSimilarityScore ?? 0) > 0).length === 0 ? (
              <p className="font-mono-mil text-xs text-green-800 text-center py-3">NENHUM SCORE REGISTRADO — EXECUTE A ANÁLISE DE IA NOS POSTS</p>
            ) : (
              <div className="space-y-2">
                {[...allPosts].filter(p => (p.semanticSimilarityScore ?? 0) > 0).sort((a, b) => (b.semanticSimilarityScore ?? 0) - (a.semanticSimilarityScore ?? 0)).slice(0, 10).map(post => {
                  const inf = influencers.find(i => i.id === post.influencerId);
                  const score = post.semanticSimilarityScore ?? 0;
                  const color = score >= 70 ? "#ef4444" : score >= 40 ? "#fbbf24" : "#4ade80";
                  return (
                    <div key={post.id} className="flex items-center gap-3 text-[10px] font-mono-mil border border-green-900/20 p-2">
                      <div className="flex-1">
                        <span className="text-green-300 font-bold">{inf?.name ?? "?"}</span>
                        <span className="text-green-800 ml-2">{post.caption?.slice(0, 60) ?? "—"}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div className="w-24 h-1.5 bg-green-900/30">
                          <div className="h-full" style={{ width: `${score}%`, background: color }} />
                        </div>
                        <span style={{ color }}>{score.toFixed(0)}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ PRESERVAÇÃO DE PROVA ══════════════════════════════════════════════ */}
      {!loading && tab === "preservacao" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="mil-card p-4 border-blue-900/30">
            <h3 className="font-rajdhani font-bold text-sm text-blue-400 mb-2">◆ CADEIA DE CUSTÓDIA DIGITAL</h3>
            <p className="font-mono-mil text-[9px] text-green-800 mb-3">
              Cada prova preservada recebe hash SHA-256 e timestamp imutável. Link para Wayback Machine (web.archive.org) registra o conteúdo no momento da captura.
            </p>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="border border-blue-900/30 p-3">
                <div className="font-rajdhani font-bold text-2xl text-blue-400">{preservedPosts}</div>
                <div className="font-mono-mil text-[9px] text-blue-800">PRESERVADOS</div>
              </div>
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-2xl text-green-400">{allPosts.filter(p => !p.preservedAt && (p.legalClassification === "IRREGULAR" || p.legalClassification === "SUSPEITA")).length}</div>
                <div className="font-mono-mil text-[9px] text-green-800">IRREGULARES SEM PRESERVAÇÃO</div>
              </div>
              <div className="border border-gray-900/30 p-3">
                <div className="font-rajdhani font-bold text-2xl text-gray-400">{allPosts.filter(p => !p.preservedAt).length}</div>
                <div className="font-mono-mil text-[9px] text-gray-600">NÃO PRESERVADOS</div>
              </div>
            </div>
          </div>

          {allPosts.filter(p => !!p.preservedAt).length > 0 && (
            <div className="mil-card p-4">
              <h3 className="font-rajdhani font-bold text-sm text-blue-400 mb-3">EVIDÊNCIAS PRESERVADAS</h3>
              <div className="space-y-3">
                {allPosts.filter(p => !!p.preservedAt).map(post => {
                  const inf = influencers.find(i => i.id === post.influencerId);
                  const lc = LEGAL_CONFIG[post.legalClassification];
                  return (
                    <div key={post.id} className="border border-blue-900/20 p-3">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="font-rajdhani font-bold text-blue-300">{inf?.name ?? "?"}</span>
                            <span style={{ color: lc.color }} className="font-mono-mil text-[9px]">{lc.label}</span>
                            <span className="font-mono-mil text-[9px] text-blue-400">◆ {fmtDatetime(post.preservedAt)}</span>
                          </div>
                          {post.caption && <p className="font-mono-mil text-[9px] text-green-700 line-clamp-1 mb-1">{post.caption}</p>}
                          <div className="font-mono-mil text-[8px] text-blue-900 break-all">
                            SHA-256: {post.preservedHash ?? "—"}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1 ml-3 flex-shrink-0">
                          {post.postUrl && (
                            <a href={post.postUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[8px] text-blue-700 hover:text-blue-400">[↗ ORIG]</a>
                          )}
                          {post.preservedSnapshotUrl && (
                            <a href={post.preservedSnapshotUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[8px] text-blue-600 hover:text-blue-400">[↗ WBM]</a>
                          )}
                          <button onClick={() => {
                            const data = JSON.stringify({
                              influencer: inf?.name,
                              platform: post.platform,
                              postUrl: post.postUrl,
                              caption: post.caption,
                              publishedAt: fmtDate(post.publishedAt),
                              preservedAt: fmtDatetime(post.preservedAt),
                              preservedHash: post.preservedHash,
                              snapshotUrl: post.preservedSnapshotUrl,
                              legalClassification: post.legalClassification,
                              legalBasis: post.legalBasis,
                            }, null, 2);
                            const blob = new Blob([data], { type: "application/json" });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = `evidencia_${inf?.name?.replace(/\s/g, "_") ?? "post"}_${post.id.slice(0, 8)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400 border border-green-900/30 px-1.5 py-0.5">[↓]</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-orange-400 mb-3">⚠ IRREGULARES SEM PRESERVAÇÃO</h3>
            {allPosts.filter(p => !p.preservedAt && (p.legalClassification === "IRREGULAR" || p.legalClassification === "SUSPEITA")).length === 0 ? (
              <p className="font-mono-mil text-xs text-green-800 text-center py-4">TODAS AS EVIDÊNCIAS IRREGULARES JÁ ESTÃO PRESERVADAS</p>
            ) : (
              <div className="space-y-2">
                {allPosts.filter(p => !p.preservedAt && (p.legalClassification === "IRREGULAR" || p.legalClassification === "SUSPEITA")).map(post => {
                  const inf = influencers.find(i => i.id === post.influencerId);
                  const lc = LEGAL_CONFIG[post.legalClassification];
                  return (
                    <div key={post.id} className="flex items-center gap-3 border border-orange-900/20 p-2">
                      <div className="flex-1 min-w-0">
                        <span className="font-rajdhani font-bold text-orange-300 text-sm">{inf?.name ?? "?"}</span>
                        <span style={{ color: lc.color }} className="font-mono-mil text-[9px] ml-2">{lc.label}</span>
                        {post.caption && <div className="font-mono-mil text-[9px] text-green-800 truncate">{post.caption}</div>}
                      </div>
                      <button
                        onClick={() => preservePost(post.influencerId, post.id)}
                        disabled={preservingPostId === post.id}
                        className="font-mono-mil text-[9px] text-blue-600 hover:text-blue-400 border border-blue-900/30 px-2 py-0.5 flex-shrink-0 disabled:opacity-40"
                      >
                        {preservingPostId === post.id ? "PRESERVANDO..." : "◆ PRESERVAR"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ RELATÓRIOS ════════════════════════════════════════════════════════ */}
      {!loading && tab === "relatorios" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="flex gap-3 items-center flex-wrap">
            <div>
              <label className="font-mono-mil text-[9px] text-green-700 mr-2">Influenciador:</label>
              <select value={reportInfluencerId} onChange={e => setReportInfluencerId(e.target.value)}
                className="bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[10px] outline-none">
                <option value="">Selecionar...</option>
                {influencers.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </div>
            {reportInfluencerId && (
              <button onClick={() => { setEditingReport(null); setShowReportForm(true); setReportForm({ reportType: "REPRESENTACAO_TSE", status: "RASCUNHO", reportBody: "" }); }} className="mil-btn text-[9px] px-2 py-0.5 ml-auto">+ RELATÓRIO</button>
            )}
          </div>

          {showReportForm && reportInfluencerId && (
            <div className="mil-card p-4 border-green-600/40">
              <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">{editingReport ? "EDITAR" : "NOVO"} RELATÓRIO</h3>
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 text-[11px] mb-3">
                <div className="col-span-2 lg:col-span-3">
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Título *</label>
                  <input type="text" value={reportForm.reportTitle ?? ""} onChange={e => setReportForm(p => ({ ...p, reportTitle: e.target.value }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600" />
                </div>
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Tipo</label>
                  <select value={reportForm.reportType} onChange={e => setReportForm(p => ({ ...p, reportType: e.target.value as ReportType }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none">
                    {Object.entries(REPORT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Status</label>
                  <select value={reportForm.status} onChange={e => setReportForm(p => ({ ...p, status: e.target.value as ReportStatus }))}
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none">
                    <option value="RASCUNHO">RASCUNHO</option>
                    <option value="FINALIZADO">FINALIZADO</option>
                    <option value="ENVIADO">ENVIADO</option>
                  </select>
                </div>
                <div>
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Base Legal</label>
                  <input type="text" value={reportForm.legalBasis ?? ""} onChange={e => setReportForm(p => ({ ...p, legalBasis: e.target.value }))}
                    placeholder="Art. 36 §3º Lei 9.504/97..."
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600" />
                </div>
                <div className="col-span-2 lg:col-span-3">
                  <label className="font-mono-mil text-[9px] text-green-700 mb-1 block">Corpo do Relatório</label>
                  <textarea rows={12} value={reportForm.reportBody ?? ""} onChange={e => setReportForm(p => ({ ...p, reportBody: e.target.value }))}
                    placeholder="Redija aqui a representação ou use o botão GERAR COM IA..."
                    className="w-full bg-black/40 border border-green-900/40 text-green-300 px-2 py-1 font-mono-mil text-[11px] outline-none focus:border-green-600 resize-none" />
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={saveReport} className="mil-btn text-[9px] px-3 py-1">SALVAR</button>
                {!editingReport && (
                  <button onClick={generateReportAI} disabled={generatingReport} className="font-mono-mil text-[9px] text-green-600 hover:text-green-400 border border-green-700/40 px-3 py-1 disabled:opacity-40">
                    {generatingReport ? "GERANDO..." : "⟁ GERAR COM IA"}
                  </button>
                )}
                <button onClick={() => { setShowReportForm(false); setEditingReport(null); }} className="font-mono-mil text-[9px] text-green-700 hover:text-green-400">CANCELAR</button>
              </div>
            </div>
          )}

          {reportInfluencerId && !showReportForm && (
            <div className="space-y-3">
              {reports.map(rep => (
                <div key={rep.id} className="mil-card p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="font-rajdhani font-bold text-green-300">{rep.reportTitle}</span>
                        <span className="font-mono-mil text-[9px] text-green-700">{REPORT_TYPE_LABELS[rep.reportType]}</span>
                        <span className={`font-mono-mil text-[9px] px-1 py-0.5 border ${rep.status === "ENVIADO" ? "border-green-600/40 text-green-400" : rep.status === "FINALIZADO" ? "border-blue-600/40 text-blue-400" : "border-yellow-900/40 text-yellow-600"}`}>
                          {rep.status}
                        </span>
                      </div>
                      {rep.legalBasis && <div className="font-mono-mil text-[9px] text-red-800 mb-1">⚖ {rep.legalBasis}</div>}
                      <div className="font-mono-mil text-[9px] text-green-900 mb-2">Gerado: {fmtDate(rep.generatedAt)}</div>
                      {rep.reportBody && (
                        <div className="border border-green-900/20 p-2 font-mono-mil text-[9px] text-green-800 max-h-24 overflow-y-auto whitespace-pre-wrap">
                          {rep.reportBody.slice(0, 500)}{rep.reportBody.length > 500 ? "..." : ""}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1 ml-3 flex-shrink-0">
                      <button onClick={() => { setEditingReport(rep); setReportForm({ ...rep }); setShowReportForm(true); }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400">[E]</button>
                      <button onClick={() => exportReport(rep)} className="font-mono-mil text-[8px] text-blue-700 hover:text-blue-400">[↓]</button>
                      <button onClick={() => deleteReport(rep.id)} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400">[X]</button>
                    </div>
                  </div>
                </div>
              ))}
              {reports.length === 0 && (
                <div className="mil-card p-6 text-center">
                  <p className="font-mono-mil text-xs text-green-800">NENHUM RELATÓRIO</p>
                  <p className="font-mono-mil text-[10px] text-green-900 mt-1">Clique em + RELATÓRIO ou acesse o Classificador Jurídico para gerar automaticamente</p>
                </div>
              )}
            </div>
          )}

          {!reportInfluencerId && (
            <div className="mil-card p-6 text-center">
              <p className="font-mono-mil text-xs text-green-800">SELECIONE UM INFLUENCIADOR PARA VER SEUS RELATÓRIOS</p>
            </div>
          )}
        </div>
      )}

      {/* ═══ REVISÃO HUMANA ════════════════════════════════════════════════════ */}
      {!loading && tab === "revisao" && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-rajdhani font-bold text-sm text-green-400">◑ FILA DE REVISÃO HUMANA</h3>
              <p className="font-mono-mil text-[9px] text-green-700">{pendingReviewPosts.length} posts aguardando revisão — toda classificação de IA requer confirmação humana</p>
            </div>
            <div className="font-mono-mil text-[9px] text-yellow-600 border border-yellow-900/30 px-2 py-1">
              {pendingReviewPosts.length} PENDENTES
            </div>
          </div>

          {pendingReviewPosts.length === 0 ? (
            <div className="mil-card p-8 text-center">
              <div className="font-rajdhani font-bold text-2xl text-green-400 mb-2">✓</div>
              <p className="font-mono-mil text-sm text-green-600">FILA LIMPA</p>
              <p className="font-mono-mil text-[10px] text-green-800 mt-1">Todos os posts foram revisados</p>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingReviewPosts.map(post => {
                const inf = influencers.find(i => i.id === post.influencerId);
                const lc = LEGAL_CONFIG[post.legalClassification];
                return (
                  <div key={post.id} className="mil-card p-4 border-yellow-900/20">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                          <span className="font-rajdhani font-bold text-green-300">{inf?.name ?? "?"}</span>
                          <span className="font-mono-mil text-[9px] text-green-700">{PLATFORM_ICONS[post.platform]} {post.platform}</span>
                          <span style={{ color: lc.color }} className="font-mono-mil text-[9px]">{lc.label}</span>
                          {post.isPreCampaign && <span className="font-mono-mil text-[9px] text-orange-400">⚠ PRÉ-CAMPANHA</span>}
                          <span className="font-mono-mil text-[9px] text-green-800">{fmtDate(post.publishedAt)}</span>
                        </div>

                        {post.caption && <p className="font-mono-mil text-[10px] text-green-700 mb-2">{post.caption}</p>}

                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-[9px] font-mono-mil mb-2">
                          {post.politicalContentScore !== undefined && (
                            <div className="border border-green-900/20 p-1.5">
                              <div className="text-green-800">Conteúdo Político</div>
                              <div style={{ color: (post.politicalContentScore ?? 0) > 60 ? "#ef4444" : "#fbbf24" }} className="font-bold">{post.politicalContentScore?.toFixed(0) ?? "0"}%</div>
                            </div>
                          )}
                          {post.disguisedAdScore !== undefined && (
                            <div className="border border-green-900/20 p-1.5">
                              <div className="text-green-800">Ad Disfarçado</div>
                              <div style={{ color: (post.disguisedAdScore ?? 0) > 60 ? "#ef4444" : "#f97316" }} className="font-bold">{post.disguisedAdScore?.toFixed(0) ?? "0"}%</div>
                            </div>
                          )}
                          <div className="border border-green-900/20 p-1.5">
                            <div className="text-green-800">Views</div>
                            <div className="text-amber-400 font-bold">{fmt(post.views)}</div>
                          </div>
                          <div className="border border-green-900/20 p-1.5">
                            <div className="text-green-800">Preservado</div>
                            <div style={{ color: post.preservedAt ? "#60a5fa" : "#6b7280" }}>{post.preservedAt ? "◆ SIM" : "NÃO"}</div>
                          </div>
                        </div>

                        {post.legalBasis && <div className="font-mono-mil text-[9px] text-red-800 mb-1">⚖ {post.legalBasis}</div>}

                        {post.aiAnalysis && (
                          <details className="mt-2">
                            <summary className="font-mono-mil text-[9px] text-green-700 cursor-pointer">▶ Ver análise da IA</summary>
                            <div className="mt-2 border border-green-900/20 p-2 font-mono-mil text-[9px] text-green-800 max-h-32 overflow-y-auto whitespace-pre-wrap">
                              {post.aiAnalysis}
                            </div>
                          </details>
                        )}
                      </div>

                      <div className="flex flex-col gap-2 flex-shrink-0">
                        {post.postUrl && <a href={post.postUrl} target="_blank" rel="noreferrer" className="font-mono-mil text-[8px] text-blue-700 hover:text-blue-400 text-center">[↗]</a>}
                        {!post.aiAnalysis && (
                          <button onClick={() => analyzePost(post.influencerId, post.id)} disabled={analyzingPostId === post.id}
                            className="font-mono-mil text-[8px] text-green-600 hover:text-green-400 border border-green-700/30 px-2 py-0.5 disabled:opacity-40">
                            {analyzingPostId === post.id ? "..." : "[IA]"}
                          </button>
                        )}
                        <button
                          onClick={() => reviewPost(post.influencerId, post.id, "APROVADO")}
                          disabled={reviewingPostId === post.id}
                          className="font-mono-mil text-[9px] text-green-500 hover:text-green-300 border border-green-700/40 px-2 py-1 disabled:opacity-40"
                        >
                          ✓ APROVAR
                        </button>
                        <button
                          onClick={() => reviewPost(post.influencerId, post.id, "REJEITADO")}
                          disabled={reviewingPostId === post.id}
                          className="font-mono-mil text-[9px] text-red-500 hover:text-red-300 border border-red-800/40 px-2 py-1 disabled:opacity-40"
                        >
                          ✕ REJEITAR
                        </button>
                        <button
                          onClick={() => reviewPost(post.influencerId, post.id, "ESCALADO", "Requer análise jurídica especializada")}
                          disabled={reviewingPostId === post.id}
                          className="font-mono-mil text-[9px] text-purple-400 hover:text-purple-300 border border-purple-900/40 px-2 py-1 disabled:opacity-40"
                        >
                          ↑ ESCALAR
                        </button>
                        {!post.preservedAt && (
                          <button onClick={() => preservePost(post.influencerId, post.id)} disabled={preservingPostId === post.id}
                            className="font-mono-mil text-[9px] text-blue-600 hover:text-blue-400 border border-blue-900/30 px-2 py-1 disabled:opacity-40">
                            {preservingPostId === post.id ? "..." : "◆ PRESERVAR"}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Revisados recentemente */}
          {allPosts.filter(p => p.reviewStatus !== "PENDENTE" && p.reviewedAt).length > 0 && (
            <div className="mil-card p-4">
              <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">REVISADOS RECENTEMENTE</h3>
              <div className="space-y-2">
                {allPosts.filter(p => p.reviewStatus !== "PENDENTE" && p.reviewedAt).slice(0, 5).map(post => {
                  const inf = influencers.find(i => i.id === post.influencerId);
                  const rc = REVIEW_CONFIG[post.reviewStatus];
                  return (
                    <div key={post.id} className="flex items-center gap-3 text-[9px] font-mono-mil border border-green-900/10 p-2">
                      <span className="text-green-300 font-bold">{inf?.name ?? "?"}</span>
                      <span style={{ color: rc.color }}>{rc.label}</span>
                      {post.reviewNotes && <span className="text-green-800 truncate flex-1">{post.reviewNotes}</span>}
                      <span className="text-green-900 flex-shrink-0">{fmtDate(post.reviewedAt)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
