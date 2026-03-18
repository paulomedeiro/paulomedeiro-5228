import { useEffect, useState, useRef, useCallback } from "react";
import {
  ComposableMap, Geographies, Geography, ZoomableGroup,
} from "react-simple-maps";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from "recharts";

// ─── Constantes ───────────────────────────────────────────────────────────────

const STATES_GEO_URL = "https://raw.githubusercontent.com/codeforamerica/click_that_hood/master/public/data/brazil-states.geojson";
const MUN_TOPOJSON_URL = "/br-municipalities.topojson";

// IBGE state numeric code → UF sigla mapping (first 2 digits of municipality IBGE code)
const IBGE_CODE_TO_SIGLA: Record<string, string> = {
  "11":"RO","12":"AC","13":"AM","14":"RR","15":"PA","16":"AP","17":"TO",
  "21":"MA","22":"PI","23":"CE","24":"RN","25":"PB","26":"PE","27":"AL","28":"SE","29":"BA",
  "31":"MG","32":"ES","33":"RJ","35":"SP",
  "41":"PR","42":"SC","43":"RS",
  "50":"MS","51":"MT","52":"GO","53":"DF",
};

// Filter a TopoJSON to only include municipalities from a given state (by numeric IBGE code)
function filterMunsByStateCode(topo: Record<string, unknown>, ibgeStateCode: string): Record<string, unknown> {
  const objects = (topo.objects as Record<string, { type: string; geometries: { properties: { id: string | number } }[] }>);
  const key = Object.keys(objects)[0];
  const filtered = objects[key].geometries.filter(
    g => String(g.properties.id).padStart(7, "0").startsWith(ibgeStateCode.padStart(2, "0"))
  );
  return {
    ...topo,
    objects: {
      [key]: { ...objects[key], geometries: filtered },
    },
  };
}

const SPECTRUM_COLORS: Record<string, string> = {
  EXTREMA_ESQUERDA: "#7f1d1d",
  ESQUERDA: "#dc2626",
  CENTRO_ESQUERDA: "#f97316",
  CENTRO: "#fbbf24",
  CENTRO_DIREITA: "#3b82f6",
  DIREITA: "#1d4ed8",
  EXTREMA_DIREITA: "#1e3a8a",
};

const SPECTRUM_LABELS: Record<string, string> = {
  EXTREMA_ESQUERDA: "Extrema Esquerda",
  ESQUERDA: "Esquerda",
  CENTRO_ESQUERDA: "Centro-Esquerda",
  CENTRO: "Centro",
  CENTRO_DIREITA: "Centro-Direita",
  DIREITA: "Direita",
  EXTREMA_DIREITA: "Extrema Direita",
};

const OFFICE_ICON: Record<string, string> = {
  "Governador": "⬡", "Vice-Governador": "⬡", "Senador": "◈",
  "Deputado Federal": "◉", "Deputado Estadual": "◑", "Prefeito": "◆",
  "Vice-Prefeito": "◆", "Vereador": "▣",
};

const PLATFORM_ICONS: Record<string, string> = {
  INSTAGRAM: "📷", X_TWITTER: "𝕏", FACEBOOK: "📘", YOUTUBE: "▶️",
  TIKTOK: "🎵", LINKEDIN: "💼", THREADS: "◎", BLUESKY: "🦋",
};

const fmtNum = (n?: number | null) => n != null ? n.toLocaleString("pt-BR") : "—";
const fmtPct = (n?: number | null) => n != null ? `${n.toFixed(1)}%` : "—";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface MunProfile {
  ibgeCode: string; ufCode?: string;
  populationEstimate?: number; electorateSize?: number;
  mayorPartyAcronym?: string; mayorPartyColorHex?: string;
  mayorElectedYear?: number; mayorOfficeRunning2026?: string;
  politicalSpectrum?: string;
  presidentialLeadCandidateName?: string;
  presidentialLeadPartyColorHex?: string;
  presidentialLeadPct?: number;
  aiAnalysis?: string; aiGeneratedAt?: number;
  politicians?: Politician[];
}

interface Politician {
  id: string; personId?: string; ibgeCode?: string; ufCode?: string;
  currentOffice?: string; currentOfficeCode?: string;
  currentPartyAcronym?: string; currentPartyColorHex?: string;
  officeRunning2026?: string; politicalSpectrum?: string;
  bio?: string; photoUrl?: string; personName?: string;
  socialMedia?: SocialMedia[];
  electionHistory?: ElectionHistory[];
}

interface SocialMedia {
  id: string; platform: string; username?: string; profileUrl?: string;
  followers?: number; followersGrowth30d?: number; followersGrowthPct?: number;
  engagementRate?: number; avgLikes?: number; avgViews?: number;
  verified?: boolean;
}

interface ElectionHistory {
  id: string; electionYear: number; office: string;
  partyAcronym?: string; partyColorHex?: string;
  votes?: number; totalValidVotes?: number; resultPct?: number;
  result?: string;
}

interface ProfileMap { [ibgeCode: string]: MunProfile }

type MapMode = "spectrum" | "candidate";

// ─── Componente Principal ─────────────────────────────────────────────────────

export default function IntelBrasil() {
  const [allProfiles, setAllProfiles] = useState<ProfileMap>({});
  const [allMunTopo, setAllMunTopo] = useState<Record<string, unknown> | null>(null);
  const [dfRaGeo, setDfRaGeo] = useState<unknown>(null);
  const [topoLoading, setTopoLoading] = useState(true);
  const [selectedState, setSelectedState] = useState<{ sigla: string; name: string; ibgeCode: string } | null>(null);
  const [munGeo, setMunGeo] = useState<Record<string, unknown> | null>(null);
  const [isDfMode, setIsDfMode] = useState(false);
  const [selectedMun, setSelectedMun] = useState<{ ibgeCode: string; name: string } | null>(null);
  const [munDetail, setMunDetail] = useState<MunProfile | null>(null);
  const [munDetailLoading, setMunDetailLoading] = useState(false);
  const [mapMode, setMapMode] = useState<MapMode>("spectrum");
  const [consolidation, setConsolidation] = useState<{ candidates: { name: string; partyColorHex?: string; indicators: Record<string, { avg: number }> }[] } | null>(null);
  const [zoom, setZoom] = useState(2);  // zoom inicial 2× — Brasil bem visível; ⊙ volta a zoom=1 (Brasil inteiro)
  const [center, setCenter] = useState<[number, number]>([-52, -15]);
  const [showChart, setShowChart] = useState(false); // gráfico presidencial oculto por padrão

  // AI state for municipality
  const [aiText, setAiText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [showAi, setShowAi] = useState(false);

  // Form
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [profileForm, setProfileForm] = useState<Partial<MunProfile>>({});
  const [showPoliticianForm, setShowPoliticianForm] = useState(false);
  const [politicianForm, setPoliticianForm] = useState<Partial<Politician & { personName?: string }>>({});

  // Fetch profiles for map coloring
  const fetchProfiles = useCallback(async () => {
    const r = await fetch("/api/intel-brasil/profiles");
    if (r.ok) {
      const data: MunProfile[] = await r.json();
      const map: ProfileMap = {};
      data.forEach(p => { if (p.ibgeCode) map[p.ibgeCode] = p; });
      setAllProfiles(map);
    }
  }, []);

  // Fetch presidential consolidation for top chart
  const fetchConsolidation = useCallback(async () => {
    const r = await fetch("/api/dashboard/presidential-consolidation");
    if (r.ok) setConsolidation(await r.json());
  }, []);

  useEffect(() => {
    fetchProfiles();
    fetchConsolidation();
    // Load the bundled municipalities TopoJSON + DF RAs GeoJSON concurrently
    setTopoLoading(true);
    Promise.all([
      fetch(MUN_TOPOJSON_URL).then(r => r.json()),
      fetch("/df-ra.geojson").then(r => r.json()),
    ])
      .then(([topo, dfRa]) => {
        setAllMunTopo(topo);
        setDfRaGeo(dfRa);
        setTopoLoading(false);
      })
      .catch(e => { console.error("Failed to load geo data:", e); setTopoLoading(false); });
  }, [fetchProfiles, fetchConsolidation]);

  // When geo data finishes loading and a state is already selected, filter immediately
  useEffect(() => {
    if (!selectedState) return;
    if (selectedState.sigla === "DF" && dfRaGeo) {
      setMunGeo(dfRaGeo as Record<string, unknown>);
      setIsDfMode(true);
    } else if (allMunTopo && selectedState.ibgeCode) {
      setMunGeo(filterMunsByStateCode(allMunTopo, selectedState.ibgeCode));
      setIsDfMode(false);
    }
  }, [allMunTopo, dfRaGeo, selectedState?.ibgeCode, selectedState?.sigla]);

  const handleStateClick = useCallback((geo: { properties: { sigla: string; name: string; codigo_ibg: string } }) => {
    const { sigla, name, codigo_ibg } = geo.properties;
    const ibgeCode = String(codigo_ibg).padStart(2, "0");
    setSelectedState({ sigla, name, ibgeCode });
    setSelectedMun(null); setMunDetail(null); setAiText(""); setShowAi(false);

    if (sigla === "DF" && dfRaGeo) {
      // DF: show Administrative Regions instead of single municipality
      setMunGeo(dfRaGeo as Record<string, unknown>);
      setIsDfMode(true);
    } else if (allMunTopo) {
      setMunGeo(filterMunsByStateCode(allMunTopo, ibgeCode));
      setIsDfMode(false);
    }
  }, [allMunTopo, dfRaGeo]);

  const handleMunClick = useCallback(async (ibgeCode: string, name: string) => {
    setSelectedMun({ ibgeCode, name });
    setMunDetail(null); setMunDetailLoading(true);
    setAiText(""); setShowAi(false);
    const r = await fetch(`/api/intel-brasil/municipality/${ibgeCode}`);
    setMunDetail(r.ok ? await r.json() : null);
    setMunDetailLoading(false);
  }, []);

  // Map color logic
  const getMunColor = useCallback((ibgeCode: string) => {
    const profile = allProfiles[ibgeCode];
    if (!profile) return "#0f1a0f";
    if (mapMode === "candidate") {
      return profile.presidentialLeadPartyColorHex ?? "#1e3a1e";
    }
    return SPECTRUM_COLORS[profile.politicalSpectrum ?? ""] ?? "#1e3a1e";
  }, [allProfiles, mapMode]);

  // AI analysis
  const runAiAnalysis = async () => {
    if (!selectedMun) return;
    setAiText(""); setAiLoading(true); setAiError(null); setShowAi(true);
    try {
      const res = await fetch(`/api/intel-brasil/municipality/${selectedMun.ibgeCode}/ai-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          municipalityName: selectedMun.name,
          ufCode: selectedState?.sigla,
          profile: munDetail ?? {},
          politicians: munDetail?.politicians ?? [],
        }),
      });
      if (!res.ok) throw new Error("Erro na análise");
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = dec.decode(value, { stream: true });
        full += chunk; setAiText(t => t + chunk);
      }
      await fetch(`/api/intel-brasil/municipality/${selectedMun.ibgeCode}/save-ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiAnalysis: full }),
      });
    } catch (e) { setAiError((e as Error).message); }
    finally { setAiLoading(false); }
  };

  const saveMunProfile = async () => {
    if (!selectedMun) return;
    await fetch(`/api/intel-brasil/municipality/${selectedMun.ibgeCode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...profileForm, ibgeCode: selectedMun.ibgeCode, ufCode: selectedState?.sigla }),
    });
    setShowProfileForm(false);
    handleMunClick(selectedMun.ibgeCode, selectedMun.name);
    fetchProfiles();
  };

  const addPolitician = async () => {
    if (!selectedMun) return;
    await fetch("/api/intel-brasil/politicians", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...politicianForm, ibgeCode: selectedMun.ibgeCode, ufCode: selectedState?.sigla }),
    });
    setShowPoliticianForm(false);
    handleMunClick(selectedMun.ibgeCode, selectedMun.name);
  };

  // Presidential bar chart data
  const chartData = (consolidation?.candidates ?? []).map(c => ({
    name: c.name.split(" ")[0],
    intenção: c.indicators["INTENCAO_VOTO"]?.avg ?? 0,
    aprovação: c.indicators["APROVACAO"]?.avg ?? 0,
    rejeição: c.indicators["REJEICAO"]?.avg ?? 0,
    color: c.partyColorHex ?? "#4ade80",
  }));

  // Spectrum legend
  const spectrumLegend = Object.entries(SPECTRUM_LABELS);

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">
      {/* ── HEADER ── */}
      <div className="flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◈ INTEL BRASIL</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            MAPA POLÍTICO MUNICIPAL — ELEIÇÕES GERAIS 2026
          </p>
        </div>
        {/* Map mode toggle + chart toggle */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono-mil text-[9px] text-green-700">VISUALIZAÇÃO:</span>
          <button onClick={() => setMapMode("spectrum")} className={`font-rajdhani text-[9px] font-bold tracking-widest uppercase px-3 py-1 border transition-all ${mapMode === "spectrum" ? "border-green-500 bg-green-900/30 text-green-400" : "border-green-900/40 text-green-800"}`}>
            ESPECTRO POLÍTICO
          </button>
          <button onClick={() => setMapMode("candidate")} className={`font-rajdhani text-[9px] font-bold tracking-widest uppercase px-3 py-1 border transition-all ${mapMode === "candidate" ? "border-amber-500 bg-amber-900/20 text-amber-400" : "border-green-900/40 text-green-800"}`}>
            CANDIDATOS PRESIDENCIAIS
          </button>
          <div className="h-4 w-px bg-green-900/40" />
          <button
            onClick={() => setShowChart(s => !s)}
            className={`font-rajdhani text-[9px] font-bold tracking-widest uppercase px-3 py-1 border transition-all ${showChart ? "border-amber-600/60 bg-amber-900/10 text-amber-500" : "border-green-900/40 text-green-800 hover:text-green-600"}`}
          >
            {showChart ? "▲ OCULTAR GRÁFICO" : "◈ GRÁFICO PRESIDENCIAL"}
          </button>
        </div>
      </div>

      {/* ── TOP BAR: Gráfico presidencial + legenda (colapsável) ── */}
      {showChart && <div className="mil-card p-3 flex-shrink-0">
        <div className="flex items-center gap-3 mb-2">
          <h2 className="font-rajdhani font-bold text-xs text-green-400 tracking-widest">
            ◈ INTENÇÃO DE VOTO — PRESIDENTE DA REPÚBLICA (CONSOLIDADO)
          </h2>
          <span className="font-mono-mil text-[9px] text-green-700">
            {consolidation?.candidates.length ?? 0} candidatos · média ponderada
          </span>
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
          {/* Bar chart */}
          <div className="xl:col-span-2 h-28">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="rgba(74,222,128,0.06)" />
                <XAxis dataKey="name" tick={{ fill: "#b8d4b8", fontSize: 10, fontFamily: "IBM Plex Mono" }} />
                <YAxis tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} tickFormatter={v => `${v}%`} />
                <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} formatter={(v: number) => [`${v}%`]} />
                <Bar dataKey="intenção" maxBarSize={22}>{chartData.map((d, i) => <Cell key={i} fill={d.color} />)}</Bar>
                <Bar dataKey="aprovação" fill="#34d399" maxBarSize={22} />
                <Bar dataKey="rejeição" fill="#dc2626" maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {/* Legenda do espectro */}
          <div>
            <div className="font-mono-mil text-[9px] text-green-700 mb-1">LEGENDA DO ESPECTRO POLÍTICO</div>
            <div className="space-y-0.5">
              {spectrumLegend.map(([key, label]) => (
                <div key={key} className="flex items-center gap-2">
                  <div className="w-8 h-3 flex-shrink-0" style={{ background: SPECTRUM_COLORS[key] }} />
                  <span className="font-mono-mil text-[9px] text-green-700">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>}

      {/* ── MAIN: Mapa + Drawer ── */}
      <div className="flex flex-1 gap-3 min-h-0 overflow-hidden">

        {/* ── MAPA ── */}
        <div className="flex-1 mil-card overflow-hidden relative">
          {/* Breadcrumb */}
          <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5">
            <button
              onClick={() => { setSelectedState(null); setMunGeo(null); setSelectedMun(null); setMunDetail(null); setIsDfMode(false); setZoom(1); setCenter([-52, -15]); setAiText(""); setShowAi(false); }}
              className="font-mono-mil text-[9px] text-green-700 hover:text-green-400 bg-[#080d08]/80 px-2 py-0.5"
            >
              Brasil
            </button>
            {selectedState && (
              <>
                <span className="font-mono-mil text-[9px] text-green-800">/</span>
                <span className="font-mono-mil text-[9px] text-green-500 bg-[#080d08]/80 px-2 py-0.5">
                  {selectedState.name}
                  {isDfMode && <span className="text-amber-600 ml-1">· Regiões Admin.</span>}
                </span>
              </>
            )}
            {selectedMun && (
              <>
                <span className="font-mono-mil text-[9px] text-green-800">/</span>
                <span className="font-mono-mil text-[9px] text-amber-400 bg-[#080d08]/80 px-2 py-0.5">{selectedMun.name}</span>
              </>
            )}
          </div>

          {/* Zoom controls */}
          <div className="absolute bottom-4 right-4 z-10 flex flex-col gap-1">
            {[
              { label: "+", action: () => setZoom(z => Math.min(z * 1.5, 50)) },
              { label: "−", action: () => setZoom(z => Math.max(z / 1.5, 1)) },
              { label: "⊙", action: () => { setZoom(1); setCenter([-52, -15]); } },
            ].map(b => (
              <button key={b.label} onClick={b.action}
                className="w-7 h-7 bg-[#0d140d] border border-green-900/40 text-green-500 font-bold text-sm flex items-center justify-center hover:border-green-600 transition-all">
                {b.label}
              </button>
            ))}
          </div>

          {topoLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#080d08]/60 z-20">
              <span className="font-mono-mil text-xs text-green-600 flex items-center gap-2">
                <span className="inline-block w-3 h-3 border border-green-500 border-t-transparent rounded-full animate-spin" />
                CARREGANDO DADOS GEOGRÁFICOS...
              </span>
            </div>
          )}

          <ComposableMap
            projection="geoMercator"
            projectionConfig={{ center: [-52, -15], scale: 1400 }}
            style={{ width: "100%", height: "100%", background: "#080d08" }}
          >
            <ZoomableGroup zoom={zoom} center={center} maxZoom={50} onMoveEnd={({ coordinates, zoom: z }) => { setCenter(coordinates as [number,number]); setZoom(z); }}>
              {/* States layer */}
              <Geographies geography={STATES_GEO_URL}>
                {({ geographies }) =>
                  geographies.map(geo => {
                    const sigla = geo.properties.sigla;
                    const isSelected = selectedState?.sigla === sigla;
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        onClick={() => handleStateClick(geo as { properties: { sigla: string; name: string } })}
                        style={{
                          default: {
                            fill: isSelected ? "#0a200a" : "#0d140d",
                            stroke: isSelected ? "#4ade80" : "#1e3a1e",
                            strokeWidth: isSelected ? 1.5 : 0.8,
                            outline: "none",
                          },
                          hover: { fill: "#0f1f0f", stroke: "#4ade80", strokeWidth: 1.2, outline: "none", cursor: "pointer" },
                          pressed: { fill: "#0a1a0a", outline: "none" },
                        }}
                      />
                    );
                  })
                }
              </Geographies>

              {/* Municipalities / DF Administrative Regions layer */}
              {munGeo && (
                <Geographies geography={munGeo as string}>
                  {({ geographies }) =>
                    geographies.map(geo => {
                      // DF mode: use synthetic key "DF-RA-{nn}"
                      const ibge = isDfMode
                        ? `DF-RA-${String(geo.properties.ra_num ?? 0).padStart(2, "0")}`
                        : String(geo.properties.codarea ?? geo.properties.id ?? "").slice(0, 7);

                      const displayName = isDfMode
                        ? (geo.properties.legenda ?? geo.properties.ra ?? ibge)
                        : (geo.properties.nome ?? geo.properties.name ?? ibge);

                      const isSelected = selectedMun?.ibgeCode === ibge;
                      const color = getMunColor(ibge);
                      return (
                        <Geography
                          key={geo.rsmKey}
                          geography={geo}
                          onClick={() => handleMunClick(ibge, displayName)}
                          style={{
                            default: {
                              fill: color,
                              stroke: isSelected ? "#fbbf24" : "#0a100a",
                              strokeWidth: isSelected ? 0.8 : 0.3,
                              outline: "none",
                              opacity: 0.85,
                            },
                            hover: { fill: color, stroke: "#4ade80", strokeWidth: 0.6, outline: "none", cursor: "pointer", opacity: 1 },
                            pressed: { fill: color, stroke: "#fbbf24", strokeWidth: 0.8, outline: "none" },
                          }}
                        />
                      );
                    })
                  }
                </Geographies>
              )}
            </ZoomableGroup>
          </ComposableMap>

          {/* No state selected hint */}
          {!selectedState && !topoLoading && (
            <div className="absolute bottom-12 left-1/2 -translate-x-1/2 pointer-events-none">
              <p className="font-mono-mil text-[9px] text-green-800 bg-[#080d08]/80 px-3 py-1">
                CLIQUE NUM ESTADO PARA VER OS MUNICÍPIOS
              </p>
            </div>
          )}
        </div>

        {/* ── DRAWER: detalhamento do município ── */}
        {selectedMun ? (
          <div className="w-80 flex-shrink-0 flex flex-col gap-2 overflow-y-auto">
            {/* Municipality header */}
            <div className="mil-card p-3">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-rajdhani font-bold text-base text-green-300">{selectedMun.name}</h2>
                  <div className="font-mono-mil text-[9px] text-green-700">
                    {selectedState?.name}
                    {isDfMode
                      ? <span className="ml-1 text-amber-600">· Região Administrativa · Código: {selectedMun.ibgeCode}</span>
                      : <span className="ml-1">· IBGE: {selectedMun.ibgeCode}</span>
                    }
                  </div>
                  {munDetail && (
                    <div className="flex gap-2 mt-1 flex-wrap">
                      {munDetail.politicalSpectrum && (
                        <span className="rank-badge text-[7px]" style={{ color: SPECTRUM_COLORS[munDetail.politicalSpectrum], borderColor: SPECTRUM_COLORS[munDetail.politicalSpectrum] + "50" }}>
                          {SPECTRUM_LABELS[munDetail.politicalSpectrum]}
                        </span>
                      )}
                      {munDetail.electorateSize && (
                        <span className="font-mono-mil text-[9px] text-green-700">{fmtNum(munDetail.electorateSize)} eleitores</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <button onClick={() => { setProfileForm(munDetail ?? {}); setShowProfileForm(true); }} className="font-mono-mil text-[8px] text-green-600 hover:text-green-400 border border-green-900/40 px-1.5 py-0.5">✎</button>
                </div>
              </div>
            </div>

            {munDetailLoading && (
              <div className="mil-card p-6 text-center">
                <span className="font-mono-mil text-xs text-green-700">CARREGANDO DADOS...</span>
              </div>
            )}

            {!munDetailLoading && !munDetail && (
              <div className="mil-card p-4 text-center space-y-2">
                <p className="font-mono-mil text-[10px] text-green-800">Sem perfil cadastrado para este município.</p>
                <button onClick={() => { setProfileForm({ ibgeCode: selectedMun.ibgeCode, ufCode: selectedState?.sigla }); setShowProfileForm(true); }} className="mil-btn text-[9px] w-full">+ CADASTRAR PERFIL</button>
              </div>
            )}

            {munDetail && (
              <>
                {/* Politicians */}
                <div className="mil-card p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-rajdhani font-bold text-xs text-green-400">◉ REPRESENTANTES</h3>
                    <button onClick={() => { setPoliticianForm({}); setShowPoliticianForm(true); }} className="font-mono-mil text-[8px] text-green-600 hover:text-green-400">+ POLÍTICO</button>
                  </div>
                  <div className="space-y-2">
                    {(munDetail.politicians ?? []).length === 0 && (
                      <p className="font-mono-mil text-[9px] text-green-800 text-center py-2">Nenhum político cadastrado</p>
                    )}
                    {(munDetail.politicians ?? []).map(pol => (
                      <PoliticianCard key={pol.id} politician={pol} />
                    ))}
                  </div>
                </div>

                {/* AI Analysis */}
                <div className="mil-card p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-rajdhani font-bold text-xs text-amber-400">◈ ANÁLISE DE IA</h3>
                    <button onClick={runAiAnalysis} disabled={aiLoading}
                      className="font-rajdhani text-[9px] font-bold tracking-widest uppercase px-2 py-0.5 border border-amber-700/50 text-amber-500 hover:bg-amber-900/20 disabled:opacity-40">
                      {aiLoading ? "⟳ GERANDO..." : munDetail.aiAnalysis ? "↻ REGEN." : "▶ GERAR"}
                    </button>
                  </div>

                  {aiError && <p className="font-mono-mil text-[9px] text-red-400">⚠ {aiError}</p>}

                  {!showAi && munDetail.aiAnalysis && !aiText && (
                    <div>
                      <div className="font-mono-mil text-[9px] text-green-700 mb-1">Análise disponível — {munDetail.aiGeneratedAt ? new Date(munDetail.aiGeneratedAt > 1e10 ? munDetail.aiGeneratedAt : munDetail.aiGeneratedAt * 1000).toLocaleDateString("pt-BR") : ""}</div>
                      <button onClick={() => { setAiText(munDetail.aiAnalysis!); setShowAi(true); }} className="font-mono-mil text-[9px] text-green-600 hover:text-green-400">▶ VER ANÁLISE</button>
                    </div>
                  )}

                  {(aiText || aiLoading) && (
                    <div className="max-h-64 overflow-y-auto text-[10px]
                      [&_h1]:font-rajdhani [&_h1]:font-bold [&_h1]:text-amber-400 [&_h1]:text-sm [&_h1]:tracking-widest [&_h1]:uppercase [&_h1]:mt-3 [&_h1]:mb-1 [&_h1]:pl-2 [&_h1]:border-l-2 [&_h1]:border-amber-600
                      [&_h2]:font-rajdhani [&_h2]:font-bold [&_h2]:text-green-400 [&_h2]:text-xs [&_h2]:tracking-widest [&_h2]:uppercase [&_h2]:mt-2 [&_h2]:mb-1 [&_h2]:pl-2 [&_h2]:border-l [&_h2]:border-green-700
                      [&_h3]:font-rajdhani [&_h3]:font-bold [&_h3]:text-blue-400 [&_h3]:text-[11px] [&_h3]:mt-2 [&_h3]:mb-0.5
                      [&_p]:font-mono-mil [&_p]:text-[10px] [&_p]:text-green-200 [&_p]:leading-relaxed [&_p]:mb-1
                      [&_strong]:text-green-300 [&_strong]:font-bold
                      [&_ul]:pl-3 [&_ul]:mb-1 [&_li]:font-mono-mil [&_li]:text-[10px] [&_li]:text-green-200 [&_li]:leading-relaxed
                      [&_hr]:border-green-900/30 [&_hr]:my-2">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiText}</ReactMarkdown>
                      {aiLoading && <span className="inline-block w-1.5 h-3 bg-amber-400 ml-0.5 align-middle animate-pulse" />}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          /* No municipality selected — info panel */
          <div className="w-72 flex-shrink-0 flex flex-col gap-2">
            <div className="mil-card p-4 flex flex-col items-center justify-center gap-3 flex-1">
              <span className="text-3xl text-green-900">◈</span>
              <div className="text-center">
                <p className="font-rajdhani font-bold text-sm text-green-700">{selectedState ? "CLIQUE NUM MUNICÍPIO" : "CLIQUE NUM ESTADO"}</p>
                <p className="font-mono-mil text-[9px] text-green-800 mt-1">
                  {selectedState ? `${selectedState.name} selecionado` : "Para carregar os municípios"}
                </p>
              </div>
            </div>
            {/* Candidate list for legend */}
            {mapMode === "candidate" && (consolidation?.candidates ?? []).length > 0 && (
              <div className="mil-card p-3">
                <div className="font-mono-mil text-[9px] text-green-700 mb-2">LEGENDA — CANDIDATOS</div>
                {(consolidation!.candidates).map(c => (
                  <div key={c.name} className="flex items-center gap-2 mb-1">
                    <div className="w-4 h-3 flex-shrink-0" style={{ background: c.partyColorHex ?? "#4ade80" }} />
                    <span className="font-mono-mil text-[9px] text-green-600">{c.name.split(" ")[0]}</span>
                    <span className="font-mono-mil text-[9px] text-green-800 ml-auto">{c.indicators["INTENCAO_VOTO"]?.avg ?? 0}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── MODAL: Perfil do Município ── */}
      {showProfileForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-lg angled-card max-h-[90vh] overflow-y-auto">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">◆ PERFIL DO MUNICÍPIO</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Eleitorado</label>
                  <input type="number" className="mil-input w-full" value={profileForm.electorateSize ?? ""} onChange={e => setProfileForm(f => ({ ...f, electorateSize: Number(e.target.value) || undefined }))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">População</label>
                  <input type="number" className="mil-input w-full" value={profileForm.populationEstimate ?? ""} onChange={e => setProfileForm(f => ({ ...f, populationEstimate: Number(e.target.value) || undefined }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Partido do Prefeito</label>
                  <input className="mil-input w-full" value={profileForm.mayorPartyAcronym ?? ""} onChange={e => setProfileForm(f => ({ ...f, mayorPartyAcronym: e.target.value }))} placeholder="PT / PL / MDB" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cor do Partido</label>
                  <input type="color" className="mil-input w-full h-9 p-1" value={profileForm.mayorPartyColorHex ?? "#4ade80"} onChange={e => setProfileForm(f => ({ ...f, mayorPartyColorHex: e.target.value }))} />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Espectro Político (Prefeito)</label>
                <select className="mil-input w-full" value={profileForm.politicalSpectrum ?? ""} onChange={e => setProfileForm(f => ({ ...f, politicalSpectrum: e.target.value }))}>
                  <option value="">— selecionar —</option>
                  {Object.entries(SPECTRUM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cargo que o Prefeito pleiteia em 2026</label>
                <input className="mil-input w-full" value={profileForm.mayorOfficeRunning2026 ?? ""} onChange={e => setProfileForm(f => ({ ...f, mayorOfficeRunning2026: e.target.value }))} placeholder="Dep. Federal, Senador..." />
              </div>
              <div className="border border-green-900/30 p-3">
                <div className="font-rajdhani font-bold text-xs text-green-500 tracking-widest mb-2">CANDIDATO PRESIDENCIAL EM VANTAGEM</div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome</label>
                    <input className="mil-input w-full" value={profileForm.presidentialLeadCandidateName ?? ""} onChange={e => setProfileForm(f => ({ ...f, presidentialLeadCandidateName: e.target.value }))} />
                  </div>
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">% Estimado</label>
                    <input type="number" step="0.1" className="mil-input w-full" value={profileForm.presidentialLeadPct ?? ""} onChange={e => setProfileForm(f => ({ ...f, presidentialLeadPct: Number(e.target.value) || undefined }))} />
                  </div>
                  <div className="col-span-3">
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cor do partido</label>
                    <input type="color" className="mil-input w-full h-8 p-1" value={profileForm.presidentialLeadPartyColorHex ?? "#4ade80"} onChange={e => setProfileForm(f => ({ ...f, presidentialLeadPartyColorHex: e.target.value }))} />
                  </div>
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Notas</label>
                <textarea className="mil-input w-full" rows={2} value={profileForm.notes ?? ""} onChange={e => setProfileForm(f => ({ ...f, notes: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={saveMunProfile} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => setShowProfileForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Adicionar Político ── */}
      {showPoliticianForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">◉ NOVO POLÍTICO</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome *</label>
                <input className="mil-input w-full" value={politicianForm.personName ?? ""} onChange={e => setPoliticianForm(f => ({ ...f, personName: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cargo Atual</label>
                  <input className="mil-input w-full" value={politicianForm.currentOffice ?? ""} onChange={e => setPoliticianForm(f => ({ ...f, currentOffice: e.target.value }))} placeholder="Prefeito, Governador..." />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Partido</label>
                  <input className="mil-input w-full" value={politicianForm.currentPartyAcronym ?? ""} onChange={e => setPoliticianForm(f => ({ ...f, currentPartyAcronym: e.target.value }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cargo 2026</label>
                  <input className="mil-input w-full" value={politicianForm.officeRunning2026 ?? ""} onChange={e => setPoliticianForm(f => ({ ...f, officeRunning2026: e.target.value }))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Espectro</label>
                  <select className="mil-input w-full" value={politicianForm.politicalSpectrum ?? ""} onChange={e => setPoliticianForm(f => ({ ...f, politicalSpectrum: e.target.value }))}>
                    <option value="">—</option>
                    {Object.entries(SPECTRUM_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Bio</label>
                <textarea className="mil-input w-full" rows={2} value={politicianForm.bio ?? ""} onChange={e => setPoliticianForm(f => ({ ...f, bio: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={addPolitician} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => setShowPoliticianForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── PoliticianCard ───────────────────────────────────────────────────────────

function PoliticianCard({ politician: pol }: { politician: Politician }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border border-green-900/20 bg-[#080d08]">
      <button className="w-full p-2 text-left flex items-center gap-2" onClick={() => setExpanded(!expanded)}>
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono-mil text-[9px] text-green-600">{OFFICE_ICON[pol.currentOffice ?? ""] ?? "◆"}</span>
            <span className="font-rajdhani font-bold text-xs text-green-300">{pol.personName ?? pol.currentOffice}</span>
            {pol.currentPartyAcronym && (
              <span className="rank-badge text-[7px]" style={{ color: pol.currentPartyColorHex ?? "#4ade80", borderColor: (pol.currentPartyColorHex ?? "#4ade80") + "50" }}>
                {pol.currentPartyAcronym}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className="font-mono-mil text-[9px] text-green-700">{pol.currentOffice}</span>
            {pol.officeRunning2026 && (
              <span className="font-mono-mil text-[8px] text-amber-600">→ 2026: {pol.officeRunning2026}</span>
            )}
            {pol.politicalSpectrum && (
              <span className="font-mono-mil text-[8px]" style={{ color: SPECTRUM_COLORS[pol.politicalSpectrum] }}>
                {SPECTRUM_LABELS[pol.politicalSpectrum]}
              </span>
            )}
          </div>
        </div>
        <span className="ml-auto font-mono-mil text-[9px] text-green-700">{expanded ? "▲" : "▼"}</span>
      </button>

      {expanded && (
        <div className="px-2 pb-2 space-y-2 border-t border-green-900/20">
          {pol.bio && <p className="font-mono-mil text-[9px] text-green-600 leading-relaxed">{pol.bio}</p>}

          {/* Histórico eleitoral */}
          {(pol.electionHistory ?? []).length > 0 && (
            <div>
              <div className="font-mono-mil text-[8px] text-green-800 mb-1">ÚLTIMAS ELEIÇÕES</div>
              <table className="w-full text-[9px]">
                <tbody>
                  {pol.electionHistory!.map(h => (
                    <tr key={h.id}>
                      <td className="font-mono-mil text-green-700 pr-2">{h.electionYear}</td>
                      <td className="font-mono-mil text-green-600 pr-2 truncate max-w-24">{h.office}</td>
                      <td>
                        <span className="rank-badge text-[7px]" style={{ color: h.partyColorHex ?? "#4ade80", borderColor: (h.partyColorHex ?? "#4ade80") + "50" }}>
                          {h.partyAcronym}
                        </span>
                      </td>
                      <td className="font-mono-mil text-green-500 pl-1">{h.votes ? fmtNum(h.votes) : "—"}</td>
                      <td className="font-mono-mil pl-1" style={{ color: h.result === "ELEITO" ? "#4ade80" : "#dc2626" }}>
                        {h.result === "ELEITO" ? "✓" : h.result === "2_TURNO" ? "2T" : "✗"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Redes sociais */}
          {(pol.socialMedia ?? []).length > 0 && (
            <div>
              <div className="font-mono-mil text-[8px] text-green-800 mb-1">REDES SOCIAIS</div>
              <div className="space-y-1">
                {pol.socialMedia!.map(s => (
                  <div key={s.id} className="flex items-center gap-2 text-[9px]">
                    <span>{PLATFORM_ICONS[s.platform] ?? "◈"}</span>
                    <span className="font-mono-mil text-green-600 flex-1 truncate">{s.username}</span>
                    <span className="font-rajdhani font-bold text-green-400">{fmtNum(s.followers)}</span>
                    {s.followersGrowthPct !== undefined && (
                      <span className="font-mono-mil text-[8px]" style={{ color: (s.followersGrowthPct ?? 0) >= 0 ? "#4ade80" : "#dc2626" }}>
                        {(s.followersGrowthPct ?? 0) >= 0 ? "▲" : "▼"}{Math.abs(s.followersGrowthPct ?? 0).toFixed(1)}%
                      </span>
                    )}
                    {s.engagementRate !== undefined && (
                      <span className="font-mono-mil text-[8px] text-amber-600">{fmtPct(s.engagementRate)} eng.</span>
                    )}
                    {s.verified && <span className="text-blue-400 text-[9px]">✓</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
