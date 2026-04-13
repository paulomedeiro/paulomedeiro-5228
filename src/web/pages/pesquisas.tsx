import { useEffect, useState, useCallback } from "react";
import { useRefreshInterval } from "../lib/refresh-context";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis, Cell } from "recharts";

// ─── tipos ───────────────────────────────────────────────────────────────────

interface PollResearch {
  id: string;
  registrationCode: string;
  instituteName: string;
  contractorName?: string;
  actualReleaseAt?: number;
  plannedReleaseAt?: number;
  sampleSize?: number;
  marginOfError?: number;
  confidenceLevel?: number;
  methodologySummary?: string;
  status: string;
  roundNumber?: number;
  officeId?: string;
  jurisdictionId?: string;
  electionCycleId?: string;
  officeName?: string;
  officeSphere?: string;
  jurisdictionName?: string;
  jurisdictionUf?: string;
}

interface PollScenario {
  id: string;
  pollResearchId: string;
  name: string;
  scenarioType: "ESPONTANEO" | "ESTIMULADO" | "REJEICAO" | "SEGUNDO_TURNO" | "OUTRO";
  description?: string;
  orderIndex: number;
}

interface ScenarioCandidate {
  id: string;
  candidateName: string;
  partyAcronym?: string;
  partyColorHex?: string;
  orderIndex: number;
  tendency?: "SUBINDO" | "ESTAVEL" | "CAINDO";
}

interface IndicatorValue {
  id: string;
  pollScenarioCandidateId?: string;
  indicatorTypeId: string;
  indicatorCode?: string;
  indicatorLabel?: string;
  indicatorValueType?: string;
  isPerCandidate?: boolean;
  value: number;
  candidateName?: string;
  partyAcronym?: string;
  partyColorHex?: string;
  candidateOrder?: number;
  notes?: string;
}

interface IndicatorType {
  id: string;
  code: string;
  label: string;
  description?: string;
  valueType: string;
  isPerCandidate: boolean;
  displayOrder: number;
  active: boolean;
}

interface Jurisdiction {
  id: string;
  name: string;
  ufCode?: string;
}

interface Office {
  id: string;
  name: string;
  sphere: string;
}

interface Party { id: string; name: string; acronym: string; colorHex?: string; }
interface ElectionCycle { id: string; electionYear: number; electionKind: string; status: string; }

// ─── constantes ──────────────────────────────────────────────────────────────

const SCENARIO_COLORS: Record<string, string> = {
  ESPONTANEO: "#60a5fa",
  ESTIMULADO: "#4ade80",
  REJEICAO: "#dc2626",
  SEGUNDO_TURNO: "#fbbf24",
  OUTRO: "#a78bfa",
};

const TENDENCY_ICON: Record<string, string> = { SUBINDO: "▲", ESTAVEL: "━", CAINDO: "▼" };
const TENDENCY_COLOR: Record<string, string> = { SUBINDO: "#4ade80", ESTAVEL: "#fbbf24", CAINDO: "#dc2626" };
const CHART_COLORS = ["#4ade80", "#dc2626", "#fbbf24", "#60a5fa", "#a78bfa", "#34d399", "#f97316", "#e879f9"];

const INDICATOR_COLOR: Record<string, string> = {
  INTENCAO_VOTO: "#4ade80",
  APROVACAO: "#34d399",
  REJEICAO: "#dc2626",
  BRANCO_NULO: "#6b7280",
  INDECISOS: "#fbbf24",
  CONHECIMENTO: "#60a5fa",
  AVALIACAO_POSITIVA: "#34d399",
  AVALIACAO_NEGATIVA: "#dc2626",
  AVALIACAO_REGULAR: "#fbbf24",
};

// ─── componente principal ─────────────────────────────────────────────────────

export default function Pesquisas() {
  const { refreshInterval } = useRefreshInterval();
  // listas
  const [polls, setPolls] = useState<PollResearch[]>([]);
  const [jurisdictions, setJurisdictions] = useState<Jurisdiction[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [electionCycles, setElectionCycles] = useState<ElectionCycle[]>([]);
  const [indicatorTypes, setIndicatorTypes] = useState<IndicatorType[]>([]);

  // filtros
  const [filterJurisdiction, setFilterJurisdiction] = useState("");
  const [filterOffice, setFilterOffice] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [searchText, setSearchText] = useState("");

  // seleção ativa
  const [selectedPoll, setSelectedPoll] = useState<PollResearch | null>(null);
  const [scenarios, setScenarios] = useState<PollScenario[]>([]);
  const [selectedScenario, setSelectedScenario] = useState<PollScenario | null>(null);
  const [candidates, setCandidates] = useState<ScenarioCandidate[]>([]);
  const [indicators, setIndicators] = useState<IndicatorValue[]>([]);

  // modais
  const [showPollForm, setShowPollForm] = useState(false);
  const [showScenarioForm, setShowScenarioForm] = useState(false);
  const [showCandidateForm, setShowCandidateForm] = useState(false);
  const [showIndicatorEditor, setShowIndicatorEditor] = useState(false);
  const [showIndicatorTypesModal, setShowIndicatorTypesModal] = useState(false);
  const [editingPoll, setEditingPoll] = useState<PollResearch | null>(null);
  const [editingScenario, setEditingScenario] = useState<PollScenario | null>(null);

  // forms
  const [pollForm, setPollForm] = useState<Partial<PollResearch>>({ status: "REGISTRADA", roundNumber: 1 });
  const [scenarioForm, setScenarioForm] = useState<Partial<PollScenario>>({ scenarioType: "ESTIMULADO", orderIndex: 0 });
  const [candidateForm, setCandidateForm] = useState<Partial<ScenarioCandidate & { personId?: string; partyId?: string }>>({ orderIndex: 0 });
  const [indicatorEditorValues, setIndicatorEditorValues] = useState<Record<string, Record<string, string>>>({});

  const [lastUpdate, setLastUpdate] = useState(new Date());

  // ─── fetches ────────────────────────────────────────────────────────────────

  const fetchPolls = useCallback(async () => {
    const params = new URLSearchParams();
    if (filterJurisdiction) params.set("jurisdictionId", filterJurisdiction);
    if (filterOffice) params.set("officeId", filterOffice);
    if (filterStatus) params.set("status", filterStatus);
    const r = await fetch(`/api/polls?${params}`);
    setPolls(await r.json());
    setLastUpdate(new Date());
  }, [filterJurisdiction, filterOffice, filterStatus]);

  const fetchScenarios = useCallback(async (pollId: string) => {
    const r = await fetch(`/api/polls/${pollId}/scenarios`);
    const data: PollScenario[] = await r.json();
    setScenarios(data);
    if (data.length > 0) {
      setSelectedScenario(data[0]);
    } else {
      setSelectedScenario(null);
      setCandidates([]);
      setIndicators([]);
    }
  }, []);

  const fetchScenarioData = useCallback(async (scenarioId: string) => {
    const [candRes, indRes] = await Promise.all([
      fetch(`/api/scenarios/${scenarioId}/candidates`),
      fetch(`/api/scenarios/${scenarioId}/indicators`),
    ]);
    const cands: ScenarioCandidate[] = await candRes.json();
    const inds: IndicatorValue[] = await indRes.json();
    setCandidates(cands);
    setIndicators(inds);
  }, []);

  useEffect(() => {
    Promise.all([
      fetch("/api/jurisdictions").then(r => r.json()),
      fetch("/api/offices").then(r => r.json()),
      fetch("/api/parties").then(r => r.json()),
      fetch("/api/poll-indicator-types").then(r => r.json()),
      fetch("/api/election-cycles").then(r => r.json()),
    ]).then(([j, o, p, it, ec]) => {
      setJurisdictions(j);
      setOffices(o);
      setParties(p);
      setIndicatorTypes(it);
      setElectionCycles(ec);
    });
  }, []);

  useEffect(() => {
    fetchPolls();
  }, [fetchPolls]);

  useEffect(() => {
    if (refreshInterval === 0) return;
    const interval = setInterval(fetchPolls, refreshInterval);
    return () => clearInterval(interval);
  }, [fetchPolls, refreshInterval]);

  useEffect(() => {
    if (selectedPoll) fetchScenarios(selectedPoll.id);
  }, [selectedPoll, fetchScenarios]);

  useEffect(() => {
    if (selectedScenario) fetchScenarioData(selectedScenario.id);
  }, [selectedScenario, fetchScenarioData]);

  // ─── mutações ────────────────────────────────────────────────────────────────

  const savePoll = async () => {
    if (!pollForm.registrationCode?.trim()) { alert("Código TSE obrigatório"); return; }
    if (!pollForm.instituteName?.trim()) { alert("Instituto obrigatório"); return; }
    if (!pollForm.jurisdictionId) { alert("Selecione uma região"); return; }
    const method = editingPoll ? "PUT" : "POST";
    const url = editingPoll ? `/api/polls/${editingPoll.id}` : "/api/polls";
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(pollForm) });
    if (!res.ok) { const err = await res.json().catch(() => ({})); alert("Erro ao salvar: " + (err.error ?? res.status)); return; }
    setShowPollForm(false); setEditingPoll(null); setPollForm({ status: "REGISTRADA", roundNumber: 1 });
    fetchPolls();
  };

  const deletePoll = async (id: string) => {
    if (!confirm("Excluir esta pesquisa e todos os seus dados?")) return;
    await fetch(`/api/polls/${id}`, { method: "DELETE" });
    if (selectedPoll?.id === id) { setSelectedPoll(null); setScenarios([]); setCandidates([]); setIndicators([]); }
    fetchPolls();
  };

  const saveScenario = async () => {
    if (!selectedPoll) return;
    const method = editingScenario ? "PUT" : "POST";
    const url = editingScenario
      ? `/api/polls/${selectedPoll.id}/scenarios/${editingScenario.id}`
      : `/api/polls/${selectedPoll.id}/scenarios`;
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(scenarioForm) });
    setShowScenarioForm(false); setEditingScenario(null); setScenarioForm({ scenarioType: "ESTIMULADO", orderIndex: 0 });
    fetchScenarios(selectedPoll.id);
  };

  const deleteScenario = async (scenarioId: string) => {
    if (!selectedPoll || !confirm("Excluir cenário e seus indicadores?")) return;
    await fetch(`/api/polls/${selectedPoll.id}/scenarios/${scenarioId}`, { method: "DELETE" });
    fetchScenarios(selectedPoll.id);
  };

  const saveCandidate = async () => {
    if (!selectedScenario) return;
    await fetch(`/api/scenarios/${selectedScenario.id}/candidates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(candidateForm),
    });
    setShowCandidateForm(false); setCandidateForm({ orderIndex: 0 });
    fetchScenarioData(selectedScenario.id);
  };

  const deleteCandidate = async (candidateId: string) => {
    if (!selectedScenario || !confirm("Remover candidato do cenário?")) return;
    await fetch(`/api/scenarios/${selectedScenario.id}/candidates/${candidateId}`, { method: "DELETE" });
    fetchScenarioData(selectedScenario.id);
  };

  const buildEditorInitial = () => {
    const vals: Record<string, Record<string, string>> = {};
    // per-candidate
    candidates.forEach(c => {
      vals[c.id] = {};
      indicatorTypes.filter(it => it.isPerCandidate && it.active).forEach(it => {
        const existing = indicators.find(
          iv => iv.pollScenarioCandidateId === c.id && iv.indicatorTypeId === it.id
        );
        vals[c.id][it.id] = existing ? String(existing.value) : "";
      });
    });
    // general (no candidate)
    vals["__general__"] = {};
    indicatorTypes.filter(it => !it.isPerCandidate && it.active).forEach(it => {
      const existing = indicators.find(iv => !iv.pollScenarioCandidateId && iv.indicatorTypeId === it.id);
      vals["__general__"][it.id] = existing ? String(existing.value) : "";
    });
    return vals;
  };

  const openIndicatorEditor = () => {
    setIndicatorEditorValues(buildEditorInitial());
    setShowIndicatorEditor(true);
  };

  const saveIndicators = async () => {
    if (!selectedScenario) return;
    const payload: { candidateId?: string; indicatorTypeId: string; value: number; }[] = [];
    Object.entries(indicatorEditorValues).forEach(([candidateKey, byIndicator]) => {
      Object.entries(byIndicator).forEach(([indicatorId, rawVal]) => {
        const val = parseFloat(rawVal);
        if (!isNaN(val)) {
          payload.push({
            candidateId: candidateKey === "__general__" ? undefined : candidateKey,
            indicatorTypeId: indicatorId,
            value: val,
          });
        }
      });
    });
    await fetch(`/api/scenarios/${selectedScenario.id}/indicators/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setShowIndicatorEditor(false);
    fetchScenarioData(selectedScenario.id);
  };

  // ─── derived data para gráficos ──────────────────────────────────────────────

  const filteredPolls = polls.filter(p =>
    !searchText || p.registrationCode.toLowerCase().includes(searchText.toLowerCase()) ||
    p.instituteName.toLowerCase().includes(searchText.toLowerCase()) ||
    p.jurisdictionName?.toLowerCase().includes(searchText.toLowerCase())
  );

  // Intenção de voto do cenário selecionado
  const intentionData = candidates
    .map(c => {
      const ind = indicators.find(iv => iv.pollScenarioCandidateId === c.id && iv.indicatorCode === "INTENCAO_VOTO");
      return { name: c.candidateName, value: ind?.value ?? 0, color: c.partyColorHex ?? "#4ade80" };
    })
    .filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value);

  // Aprovação vs Rejeição
  const approvalRejectionData = candidates.map(c => ({
    name: c.candidateName.split(" ")[0],
    aprovação: indicators.find(iv => iv.pollScenarioCandidateId === c.id && iv.indicatorCode === "APROVACAO")?.value ?? null,
    rejeição: indicators.find(iv => iv.pollScenarioCandidateId === c.id && iv.indicatorCode === "REJEICAO")?.value ?? null,
    color: c.partyColorHex ?? "#4ade80",
  })).filter(d => d.aprovação !== null || d.rejeição !== null);

  const generalIndicators = indicatorTypes
    .filter(it => !it.isPerCandidate && it.active)
    .map(it => ({
      label: it.label,
      value: indicators.find(iv => !iv.pollScenarioCandidateId && iv.indicatorTypeId === it.id)?.value,
      code: it.code,
    }))
    .filter(d => d.value !== undefined);

  // ─── render ───────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Header */}
      <div className="flex items-center justify-between flex-shrink-0">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◈ INTEL DE PESQUISAS</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            MONITORAMENTO EM TEMPO REAL — AUTO-REFRESH 30s — ATZ: {lastUpdate.toLocaleTimeString("pt-BR")}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowIndicatorTypesModal(true)} className="mil-btn border-blue-700 text-blue-400 hover:bg-blue-900/20">
            ⚙ INDICADORES
          </button>
          <button onClick={() => { setEditingPoll(null); setPollForm({ status: "REGISTRADA", roundNumber: 1 }); setShowPollForm(true); }} className="mil-btn">
            + NOVA PESQUISA
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex gap-2 flex-wrap flex-shrink-0">
        <input className="mil-input w-48 text-xs" placeholder="BUSCAR..." value={searchText} onChange={e => setSearchText(e.target.value)} />
        <select className="mil-input text-xs" value={filterJurisdiction} onChange={e => setFilterJurisdiction(e.target.value)}>
          <option value="">REGIÃO: TODAS</option>
          {jurisdictions.map(j => <option key={j.id} value={j.id}>{j.name}{j.ufCode ? ` (${j.ufCode})` : ""}</option>)}
        </select>
        <select className="mil-input text-xs" value={filterOffice} onChange={e => setFilterOffice(e.target.value)}>
          <option value="">CARGO: TODOS</option>
          {offices.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <select className="mil-input text-xs" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">STATUS: TODOS</option>
          {["REGISTRADA","DIVULGADA","IMPUGNADA","SUSPENSA","CANCELADA"].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <span className="font-mono-mil text-[10px] text-green-700 self-center">{filteredPolls.length} pesquisas</span>
      </div>

      {/* Layout em 3 colunas */}
      <div className="flex gap-3 flex-1 min-h-0 overflow-hidden">

        {/* COL 1: lista de pesquisas */}
        <div className="w-56 flex-shrink-0 flex flex-col gap-2 overflow-y-auto pr-1">
          {filteredPolls.map(poll => (
            <div
              key={poll.id}
              onClick={() => { setSelectedPoll(poll); setSelectedScenario(null); setCandidates([]); setIndicators([]); }}
              className={`mil-card p-3 cursor-pointer transition-all flex-shrink-0 ${selectedPoll?.id === poll.id ? "border-green-500 glow-green" : "hover:border-green-800"}`}
            >
              <div className="flex items-start justify-between mb-1">
                <span className="font-mono-mil text-[10px] text-green-500 font-bold truncate">{poll.registrationCode}</span>
                <span className={`rank-badge text-[7px] ml-1 flex-shrink-0 ${poll.status === "DIVULGADA" ? "text-green-400 border-green-800" : poll.status === "IMPUGNADA" ? "text-red-400 border-red-800" : "text-amber-400 border-amber-800"}`}>
                  {poll.status}
                </span>
              </div>
              <div className="font-rajdhani font-bold text-xs text-green-300 leading-tight">{poll.instituteName}</div>
              {poll.jurisdictionName && <div className="font-mono-mil text-[9px] text-green-700">{poll.jurisdictionUf ?? poll.jurisdictionName}</div>}
              {poll.officeName && <div className="font-mono-mil text-[9px] text-green-700">{poll.officeName}</div>}
              <div className="flex gap-2 mt-1.5 font-mono-mil text-[9px] text-green-800">
                {poll.sampleSize && <span>n={poll.sampleSize}</span>}
                {poll.marginOfError && <span>±{poll.marginOfError}%</span>}
              </div>
              <div className="flex gap-2 justify-end mt-1.5">
                <button onClick={e => { e.stopPropagation(); setEditingPoll(poll); setPollForm({ registrationCode: poll.registrationCode, instituteName: poll.instituteName, contractorName: poll.contractorName, jurisdictionId: poll.jurisdictionId, officeId: poll.officeId, electionCycleId: poll.electionCycleId, status: poll.status, sampleSize: poll.sampleSize, marginOfError: poll.marginOfError }); setShowPollForm(true); }} className="font-mono-mil text-[8px] text-green-700 hover:text-green-400">[E]</button>
                <button onClick={e => { e.stopPropagation(); deletePoll(poll.id); }} className="font-mono-mil text-[8px] text-red-800 hover:text-red-400">[X]</button>
              </div>
            </div>
          ))}
          {filteredPolls.length === 0 && (
            <div className="mil-card p-6 text-center">
              <p className="font-mono-mil text-[10px] text-green-800">SEM PESQUISAS</p>
            </div>
          )}
        </div>

        {/* COL 2: cenários + candidatos */}
        <div className="w-56 flex-shrink-0 flex flex-col gap-2 overflow-hidden">
          {selectedPoll ? (
            <>
              <div className="flex items-center justify-between flex-shrink-0">
                <span className="font-mono-mil text-[9px] text-green-700">CENÁRIOS ({scenarios.length})</span>
                <button onClick={() => { setEditingScenario(null); setScenarioForm({ scenarioType: "ESTIMULADO", orderIndex: scenarios.length }); setShowScenarioForm(true); }} className="font-mono-mil text-[9px] text-green-500 hover:text-green-300">+ CENÁRIO</button>
              </div>
              <div className="overflow-y-auto flex flex-col gap-1.5 flex-1">
                {scenarios.map(sc => (
                  <div
                    key={sc.id}
                    onClick={() => setSelectedScenario(sc)}
                    className={`mil-card p-2.5 cursor-pointer transition-all ${selectedScenario?.id === sc.id ? "glow-green" : "hover:border-green-800/50"}`}
                    style={{ borderLeftColor: selectedScenario?.id === sc.id ? SCENARIO_COLORS[sc.scenarioType] : undefined, borderLeftWidth: selectedScenario?.id === sc.id ? 2 : undefined }}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="rank-badge text-[7px]" style={{ color: SCENARIO_COLORS[sc.scenarioType], borderColor: SCENARIO_COLORS[sc.scenarioType] + "60" }}>
                        {sc.scenarioType}
                      </span>
                      <div className="flex gap-1">
                        <button onClick={e => { e.stopPropagation(); setEditingScenario(sc); setScenarioForm({ name: sc.name, scenarioType: sc.scenarioType, description: sc.description, orderIndex: sc.orderIndex }); setShowScenarioForm(true); }} className="font-mono-mil text-[8px] text-green-800 hover:text-green-400">[E]</button>
                        <button onClick={e => { e.stopPropagation(); deleteScenario(sc.id); }} className="font-mono-mil text-[8px] text-red-900 hover:text-red-400">[X]</button>
                      </div>
                    </div>
                    <div className="font-rajdhani font-bold text-xs text-green-300 leading-tight">{sc.name}</div>
                    {sc.description && <div className="font-mono-mil text-[9px] text-green-800 mt-0.5 leading-tight line-clamp-2">{sc.description}</div>}
                  </div>
                ))}
                {scenarios.length === 0 && (
                  <div className="mil-card p-4 text-center">
                    <p className="font-mono-mil text-[9px] text-green-800">SEM CENÁRIOS</p>
                  </div>
                )}
              </div>

              {/* Candidatos do cenário selecionado */}
              {selectedScenario && (
                <div className="border-t border-green-900/30 pt-2 flex flex-col gap-1.5 max-h-52 overflow-y-auto flex-shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-mil text-[9px] text-green-700">CANDIDATOS ({candidates.length})</span>
                    <button onClick={() => setShowCandidateForm(true)} className="font-mono-mil text-[9px] text-green-500 hover:text-green-300">+ CAND.</button>
                  </div>
                  {candidates.map((c, i) => (
                    <div key={c.id} className="flex items-center gap-2 px-2 py-1.5 border border-green-900/20 hover:border-green-800/40">
                      <div className="w-2 h-2 flex-shrink-0" style={{ background: c.partyColorHex ?? CHART_COLORS[i % CHART_COLORS.length] }} />
                      <div className="flex-1 min-w-0">
                        <div className="font-mono-mil text-[10px] text-green-300 truncate">{c.candidateName}</div>
                        {c.partyAcronym && <div className="font-mono-mil text-[9px] text-green-800">{c.partyAcronym}</div>}
                      </div>
                      {c.tendency && <span className="text-xs" style={{ color: TENDENCY_COLOR[c.tendency] }}>{TENDENCY_ICON[c.tendency]}</span>}
                      <button onClick={() => deleteCandidate(c.id)} className="font-mono-mil text-[8px] text-red-900 hover:text-red-400 flex-shrink-0">✕</button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="mil-card p-6 text-center flex-1">
              <p className="font-mono-mil text-[10px] text-green-800">SELECIONE UMA PESQUISA</p>
            </div>
          )}
        </div>

        {/* COL 3: visualização dos indicadores */}
        <div className="flex-1 overflow-y-auto flex flex-col gap-3">
          {selectedScenario ? (
            <>
              {/* Header do cenário */}
              <div className="mil-card p-3 flex items-center justify-between flex-shrink-0">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rank-badge text-[9px]" style={{ color: SCENARIO_COLORS[selectedScenario.scenarioType], borderColor: SCENARIO_COLORS[selectedScenario.scenarioType] + "40" }}>
                      {selectedScenario.scenarioType}
                    </span>
                    <span className="font-rajdhani font-bold text-base text-green-300">{selectedScenario.name}</span>
                  </div>
                  {selectedScenario.description && (
                    <p className="font-mono-mil text-[10px] text-green-700 mt-1">{selectedScenario.description}</p>
                  )}
                </div>
                <button
                  onClick={openIndicatorEditor}
                  className="mil-btn text-xs"
                >
                  ✎ LANÇAR INDICADORES
                </button>
              </div>

              {/* Intenção de voto */}
              {intentionData.length > 0 && (
                <div className="mil-card p-4 flex-shrink-0">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">◈ INTENÇÃO DE VOTO</h3>
                  <div className="space-y-2">
                    {intentionData.map((d, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <div className="w-24 flex-shrink-0">
                          <span className="font-mono-mil text-[11px] text-green-300 truncate block">{d.name}</span>
                        </div>
                        <div className="flex-1 mil-progress">
                          <div className="h-full bar-fill" style={{ width: `${d.value}%`, background: `linear-gradient(90deg, ${d.color}40, ${d.color})` }} />
                        </div>
                        <span className="font-rajdhani font-bold text-xl w-14 text-right" style={{ color: d.color }}>
                          {d.value}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Aprovação x Rejeição */}
              {approvalRejectionData.length > 0 && (
                <div className="mil-card p-4 flex-shrink-0">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">◈ APROVAÇÃO vs REJEIÇÃO</h3>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={approvalRejectionData} margin={{ top: 0, right: 10, left: -25, bottom: 0 }}>
                        <XAxis dataKey="name" tick={{ fill: "#b8d4b8", fontSize: 10, fontFamily: "IBM Plex Mono" }} />
                        <YAxis tick={{ fill: "#4ade80", fontSize: 9, fontFamily: "IBM Plex Mono" }} tickFormatter={v => `${v}%`} />
                        <Tooltip contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 10 }} formatter={(v: number) => [`${v}%`]} />
                        <Bar dataKey="aprovação" fill="#4ade80" radius={0} />
                        <Bar dataKey="rejeição" fill="#dc2626" radius={0} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Indicadores gerais */}
              {generalIndicators.length > 0 && (
                <div className="mil-card p-4 flex-shrink-0">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">◈ INDICADORES GERAIS DO CENÁRIO</h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {generalIndicators.map((ind, i) => (
                      <div key={i} className="border border-green-900/30 p-3">
                        <div className="font-mono-mil text-[9px] text-green-700 mb-1">{ind.label.toUpperCase()}</div>
                        <div className="font-rajdhani font-bold text-3xl leading-none" style={{ color: INDICATOR_COLOR[ind.code] ?? "#4ade80" }}>
                          {ind.value}%
                        </div>
                        <div className="mil-progress mt-2">
                          <div className="h-full" style={{ width: `${ind.value}%`, background: INDICATOR_COLOR[ind.code] ?? "#4ade80", opacity: 0.7 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tabela completa de indicadores por candidato */}
              {candidates.length > 0 && indicators.length > 0 && (
                <div className="mil-card p-4 flex-shrink-0">
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">◈ TABELA COMPLETA DE INDICADORES</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full mil-table text-[10px]">
                      <thead>
                        <tr>
                          <th className="text-left">Candidato</th>
                          <th className="text-center">Partido</th>
                          {indicatorTypes.filter(it => it.isPerCandidate && it.active).map(it => (
                            <th key={it.id} className="text-center whitespace-nowrap">{it.label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {candidates.map((c, ci) => (
                          <tr key={c.id}>
                            <td>
                              <div className="flex items-center gap-1.5">
                                <div className="w-2 h-2 flex-shrink-0" style={{ background: c.partyColorHex ?? CHART_COLORS[ci % CHART_COLORS.length] }} />
                                <span className="font-rajdhani font-semibold text-green-300">{c.candidateName}</span>
                                {c.tendency && <span style={{ color: TENDENCY_COLOR[c.tendency] }}>{TENDENCY_ICON[c.tendency]}</span>}
                              </div>
                            </td>
                            <td className="text-center">
                              {c.partyAcronym && (
                                <span className="rank-badge text-[8px]" style={{ color: c.partyColorHex ?? "#4ade80", borderColor: (c.partyColorHex ?? "#4ade80") + "60" }}>
                                  {c.partyAcronym}
                                </span>
                              )}
                            </td>
                            {indicatorTypes.filter(it => it.isPerCandidate && it.active).map(it => {
                              const val = indicators.find(iv => iv.pollScenarioCandidateId === c.id && iv.indicatorTypeId === it.id);
                              return (
                                <td key={it.id} className="text-center">
                                  {val !== undefined ? (
                                    <span className="font-rajdhani font-bold text-base" style={{ color: INDICATOR_COLOR[it.code] ?? "#4ade80" }}>
                                      {val.value}%
                                    </span>
                                  ) : <span className="text-green-900">—</span>}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {indicators.length === 0 && candidates.length === 0 && (
                <div className="mil-card p-10 text-center">
                  <p className="font-mono-mil text-xs text-green-800">NENHUM DADO PARA ESTE CENÁRIO</p>
                  <button onClick={openIndicatorEditor} className="mil-btn mt-4">+ LANÇAR INDICADORES</button>
                </div>
              )}
            </>
          ) : (
            <div className="mil-card flex-1 flex items-center justify-center">
              <div className="text-center space-y-3">
                <div className="text-4xl text-green-900">◈</div>
                <p className="font-mono-mil text-xs text-green-800">SELECIONE UMA PESQUISA E UM CENÁRIO</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── MODAL: CRUD PESQUISA ── */}
      {showPollForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-xl angled-card max-h-[90vh] overflow-y-auto">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">{editingPoll ? "EDITAR PESQUISA" : "REGISTRAR PESQUISA"}</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Código TSE *</label>
                  <input className="mil-input w-full" value={pollForm.registrationCode ?? ""} onChange={e => setPollForm(f => ({ ...f, registrationCode: e.target.value }))} placeholder="TSE-2026-XXX" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                  <select className="mil-input w-full" value={pollForm.status ?? "REGISTRADA"} onChange={e => setPollForm(f => ({ ...f, status: e.target.value }))}>
                    {["REGISTRADA","DIVULGADA","IMPUGNADA","SUSPENSA","CANCELADA"].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Instituto *</label>
                  <input className="mil-input w-full" value={pollForm.instituteName ?? ""} onChange={e => setPollForm(f => ({ ...f, instituteName: e.target.value }))} placeholder="DataFolha" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Contratante</label>
                  <input className="mil-input w-full" value={pollForm.contractorName ?? ""} onChange={e => setPollForm(f => ({ ...f, contractorName: e.target.value }))} />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Ciclo Eleitoral *</label>
                <select className="mil-input w-full" value={pollForm.electionCycleId ?? ""} onChange={e => setPollForm(f => ({ ...f, electionCycleId: e.target.value }))}>
                  <option value="">AUTO (mais recente)</option>
                  {electionCycles.map(ec => <option key={ec.id} value={ec.id}>{ec.electionYear} — {ec.electionKind} [{ec.status}]</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Região *</label>
                  <select className="mil-input w-full" value={pollForm.jurisdictionId ?? ""} onChange={e => setPollForm(f => ({ ...f, jurisdictionId: e.target.value }))}>
                    <option value="">SELECIONAR</option>
                    {jurisdictions.map(j => <option key={j.id} value={j.id}>{j.name} {j.ufCode ? `(${j.ufCode})` : ""}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cargo</label>
                  <select className="mil-input w-full" value={pollForm.officeId ?? ""} onChange={e => setPollForm(f => ({ ...f, officeId: e.target.value }))}>
                    <option value="">SELECIONAR</option>
                    {offices.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Amostra</label>
                  <input type="number" className="mil-input w-full" value={pollForm.sampleSize ?? ""} onChange={e => setPollForm(f => ({ ...f, sampleSize: Number(e.target.value) || undefined }))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Margem Erro</label>
                  <input type="number" step="0.1" className="mil-input w-full" value={pollForm.marginOfError ?? ""} onChange={e => setPollForm(f => ({ ...f, marginOfError: Number(e.target.value) || undefined }))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Turno</label>
                  <select className="mil-input w-full" value={pollForm.roundNumber ?? 1} onChange={e => setPollForm(f => ({ ...f, roundNumber: Number(e.target.value) }))}>
                    <option value={1}>1° Turno</option>
                    <option value={2}>2° Turno</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Metodologia</label>
                <textarea className="mil-input w-full" rows={2} value={pollForm.methodologySummary ?? ""} onChange={e => setPollForm(f => ({ ...f, methodologySummary: e.target.value }))} placeholder="Entrevistas telefônicas / face a face / online..." />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={savePoll} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => { setShowPollForm(false); setEditingPoll(null); }} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: CRUD CENÁRIO ── */}
      {showScenarioForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">{editingScenario ? "EDITAR CENÁRIO" : "NOVO CENÁRIO"}</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome *</label>
                <input className="mil-input w-full" value={scenarioForm.name ?? ""} onChange={e => setScenarioForm(f => ({ ...f, name: e.target.value }))} placeholder="Ex: Estimulado 1, Espontâneo, Rejeição..." />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tipo *</label>
                <select className="mil-input w-full" value={scenarioForm.scenarioType ?? "ESTIMULADO"} onChange={e => setScenarioForm(f => ({ ...f, scenarioType: e.target.value as PollScenario["scenarioType"] }))}>
                  <option value="ESTIMULADO">ESTIMULADO — candidatos apresentados ao entrevistado</option>
                  <option value="ESPONTANEO">ESPONTÂNEO — sem apresentar nomes</option>
                  <option value="REJEICAO">REJEIÇÃO — em quem definitivamente não votaria</option>
                  <option value="SEGUNDO_TURNO">SEGUNDO TURNO</option>
                  <option value="OUTRO">OUTRO</option>
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Descrição</label>
                <textarea className="mil-input w-full" rows={3} value={scenarioForm.description ?? ""} onChange={e => setScenarioForm(f => ({ ...f, description: e.target.value }))} placeholder="Descreva os candidatos apresentados ou a metodologia deste cenário..." />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Ordem</label>
                <input type="number" className="mil-input w-full" value={scenarioForm.orderIndex ?? 0} onChange={e => setScenarioForm(f => ({ ...f, orderIndex: Number(e.target.value) }))} />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={saveScenario} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => { setShowScenarioForm(false); setEditingScenario(null); }} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: CRUD CANDIDATO DO CENÁRIO ── */}
      {showCandidateForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">ADICIONAR CANDIDATO AO CENÁRIO</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome na Urna / Apelido *</label>
                <input className="mil-input w-full" value={candidateForm.candidateName ?? ""} onChange={e => setCandidateForm(f => ({ ...f, candidateName: e.target.value }))} placeholder="LULA / BOLSONARO / TARCÍSIO..." />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Partido (sigla)</label>
                  <input className="mil-input w-full" value={candidateForm.partyAcronym ?? ""} onChange={e => setCandidateForm(f => ({ ...f, partyAcronym: e.target.value }))} placeholder="PT / PL / MDB" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cor do Partido</label>
                  <input type="color" className="mil-input w-full h-9 p-1" value={candidateForm.partyColorHex ?? "#4ade80"} onChange={e => setCandidateForm(f => ({ ...f, partyColorHex: e.target.value }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tendência</label>
                  <select className="mil-input w-full" value={candidateForm.tendency ?? "ESTAVEL"} onChange={e => setCandidateForm(f => ({ ...f, tendency: e.target.value as ScenarioCandidate["tendency"] }))}>
                    <option value="SUBINDO">▲ SUBINDO</option>
                    <option value="ESTAVEL">━ ESTÁVEL</option>
                    <option value="CAINDO">▼ CAINDO</option>
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Ordem</label>
                  <input type="number" className="mil-input w-full" value={candidateForm.orderIndex ?? 0} onChange={e => setCandidateForm(f => ({ ...f, orderIndex: Number(e.target.value) }))} />
                </div>
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={saveCandidate} className="mil-btn flex-1">ADICIONAR</button>
              <button onClick={() => setShowCandidateForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: LANÇAR INDICADORES ── */}
      {showIndicatorEditor && selectedScenario && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-5 w-full max-w-4xl angled-card max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between mb-4 flex-shrink-0">
              <div>
                <h2 className="font-rajdhani font-bold text-lg text-green-400">✎ LANÇAR INDICADORES</h2>
                <p className="font-mono-mil text-[10px] text-green-700">
                  Cenário: {selectedScenario.name} — {selectedScenario.scenarioType} — {selectedPoll?.registrationCode}
                </p>
              </div>
              <span className="rank-badge text-[9px]" style={{ color: SCENARIO_COLORS[selectedScenario.scenarioType], borderColor: SCENARIO_COLORS[selectedScenario.scenarioType] + "50" }}>
                {selectedScenario.scenarioType}
              </span>
            </div>

            <div className="overflow-y-auto flex-1 space-y-6">
              {/* POR CANDIDATO */}
              {candidates.length > 0 && (
                <div>
                  <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-2 flex items-center gap-2">
                    ◉ INDICADORES POR CANDIDATO
                    <span className="font-mono-mil text-[9px] text-green-700 font-normal">( % por candidato )</span>
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="mil-table w-full text-[10px]">
                      <thead>
                        <tr>
                          <th className="text-left w-40">Candidato</th>
                          {indicatorTypes.filter(it => it.isPerCandidate && it.active).map(it => (
                            <th key={it.id} className="text-center whitespace-nowrap px-2">
                              <span style={{ color: INDICATOR_COLOR[it.code] ?? "#4ade80" }}>{it.label}</span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {candidates.map(c => (
                          <tr key={c.id}>
                            <td>
                              <div className="flex items-center gap-1.5">
                                <div className="w-2 h-2 flex-shrink-0" style={{ background: c.partyColorHex ?? "#4ade80" }} />
                                <span className="font-rajdhani font-semibold text-green-300">{c.candidateName}</span>
                              </div>
                              {c.partyAcronym && <div className="font-mono-mil text-[9px] text-green-800 ml-3.5">{c.partyAcronym}</div>}
                            </td>
                            {indicatorTypes.filter(it => it.isPerCandidate && it.active).map(it => (
                              <td key={it.id} className="text-center px-1">
                                <div className="relative">
                                  <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    max="100"
                                    className="mil-input w-16 text-center text-xs py-1"
                                    style={{ borderBottomColor: INDICATOR_COLOR[it.code] ?? "#4ade80" }}
                                    value={indicatorEditorValues[c.id]?.[it.id] ?? ""}
                                    onChange={e => setIndicatorEditorValues(prev => ({
                                      ...prev,
                                      [c.id]: { ...prev[c.id], [it.id]: e.target.value },
                                    }))}
                                    placeholder="0.0"
                                  />
                                  <span className="absolute right-1 top-1/2 -translate-y-1/2 font-mono-mil text-[9px] text-green-800">%</span>
                                </div>
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* INDICADORES GERAIS */}
              <div>
                <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-2 flex items-center gap-2">
                  ◆ INDICADORES GERAIS DO CENÁRIO
                  <span className="font-mono-mil text-[9px] text-green-700 font-normal">( não atribuídos a candidato específico )</span>
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {indicatorTypes.filter(it => !it.isPerCandidate && it.active).map(it => (
                    <div key={it.id}>
                      <label className="block font-rajdhani text-[10px] tracking-widest uppercase mb-1" style={{ color: INDICATOR_COLOR[it.code] ?? "#4ade80" }}>
                        {it.label}
                      </label>
                      {it.description && <div className="font-mono-mil text-[9px] text-green-800 mb-1">{it.description}</div>}
                      <div className="relative">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          className="mil-input w-full text-right pr-5"
                          style={{ borderBottomColor: INDICATOR_COLOR[it.code] ?? "#4ade80" }}
                          value={indicatorEditorValues["__general__"]?.[it.id] ?? ""}
                          onChange={e => setIndicatorEditorValues(prev => ({
                            ...prev,
                            __general__: { ...prev["__general__"], [it.id]: e.target.value },
                          }))}
                          placeholder="0.0"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 font-mono-mil text-[10px] text-green-700">%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-3 mt-5 flex-shrink-0 pt-4 border-t border-green-900/30">
              <button onClick={saveIndicators} className="mil-btn flex-1">SALVAR INDICADORES</button>
              <button onClick={() => setShowIndicatorEditor(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: CRUD TIPOS DE INDICADORES ── */}
      {showIndicatorTypesModal && (
        <IndicatorTypesModal
          types={indicatorTypes}
          onClose={() => setShowIndicatorTypesModal(false)}
          onRefresh={() => fetch("/api/poll-indicator-types").then(r => r.json()).then(setIndicatorTypes)}
        />
      )}
    </div>
  );
}

// ─── Sub-componente: CRUD de tipos de indicadores ─────────────────────────────

function IndicatorTypesModal({ types, onClose, onRefresh }: { types: IndicatorType[]; onClose: () => void; onRefresh: () => void; }) {
  const [form, setForm] = useState<Partial<IndicatorType>>({ valueType: "PERCENTAGE", isPerCandidate: true, displayOrder: 0, active: true });
  const [editing, setEditing] = useState<IndicatorType | null>(null);
  const [showForm, setShowForm] = useState(false);

  const save = async () => {
    const method = editing ? "PUT" : "POST";
    const url = editing ? `/api/poll-indicator-types/${editing.id}` : "/api/poll-indicator-types";
    await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setShowForm(false); setEditing(null); setForm({ valueType: "PERCENTAGE", isPerCandidate: true, displayOrder: 0, active: true });
    onRefresh();
  };

  const del = async (id: string) => {
    if (!confirm("Excluir este tipo de indicador? Isso afetará todas as pesquisas que o utilizam.")) return;
    await fetch(`/api/poll-indicator-types/${id}`, { method: "DELETE" });
    onRefresh();
  };

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
      <div className="mil-card p-5 w-full max-w-3xl angled-card max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between mb-4 flex-shrink-0">
          <div>
            <h2 className="font-rajdhani font-bold text-lg text-green-400">⚙ TIPOS DE INDICADORES</h2>
            <p className="font-mono-mil text-[10px] text-green-700">CRUD dos indicadores disponíveis nas pesquisas</p>
          </div>
          <button onClick={() => { setEditing(null); setForm({ valueType: "PERCENTAGE", isPerCandidate: true, displayOrder: types.length, active: true }); setShowForm(true); }} className="mil-btn text-xs">+ NOVO</button>
        </div>

        {showForm && (
          <div className="mb-4 p-4 border border-green-800/50 bg-green-900/10 flex-shrink-0">
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Código *</label>
                <input className="mil-input w-full font-mono-mil uppercase" value={form.code ?? ""} onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="INTENCAO_VOTO" />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Rótulo *</label>
                <input className="mil-input w-full" value={form.label ?? ""} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="Intenção de Voto" />
              </div>
            </div>
            <div>
              <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Descrição</label>
              <input className="mil-input w-full" value={form.description ?? ""} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-3 gap-3 mt-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tipo Valor</label>
                <select className="mil-input w-full" value={form.valueType ?? "PERCENTAGE"} onChange={e => setForm(f => ({ ...f, valueType: e.target.value as IndicatorType["valueType"] }))}>
                  <option value="PERCENTAGE">Percentual (%)</option>
                  <option value="COUNT">Contagem</option>
                  <option value="INDEX">Índice</option>
                </select>
              </div>
              <div className="flex items-end gap-2 pb-1">
                <input type="checkbox" id="isPerCand" checked={form.isPerCandidate ?? true} onChange={e => setForm(f => ({ ...f, isPerCandidate: e.target.checked }))} className="accent-green-500" />
                <label htmlFor="isPerCand" className="font-rajdhani text-[11px] text-green-500 tracking-wider">Por candidato</label>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Ordem</label>
                <input type="number" className="mil-input w-full" value={form.displayOrder ?? 0} onChange={e => setForm(f => ({ ...f, displayOrder: Number(e.target.value) }))} />
              </div>
            </div>
            <div className="flex gap-3 mt-3">
              <button onClick={save} className="mil-btn">SALVAR</button>
              <button onClick={() => { setShowForm(false); setEditing(null); }} className="mil-btn border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        )}

        <div className="overflow-y-auto flex-1">
          <table className="w-full mil-table">
            <thead>
              <tr>
                <th className="text-left">Código</th>
                <th className="text-left">Rótulo</th>
                <th className="text-left">Descrição</th>
                <th className="text-center">Tipo</th>
                <th className="text-center">Por Cand.</th>
                <th className="text-center">Ativo</th>
                <th className="text-center">Ord.</th>
                <th className="text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {types.map(t => (
                <tr key={t.id}>
                  <td><span className="font-mono-mil text-[10px] text-green-500">{t.code}</span></td>
                  <td className="font-rajdhani font-semibold text-green-300">{t.label}</td>
                  <td className="font-mono-mil text-[10px] text-green-700 max-w-48 truncate">{t.description ?? "—"}</td>
                  <td className="text-center"><span className="rank-badge text-[8px] text-blue-400 border-blue-800">{t.valueType}</span></td>
                  <td className="text-center"><span className={t.isPerCandidate ? "text-green-400" : "text-green-900"}>{ t.isPerCandidate ? "✓" : "✗"}</span></td>
                  <td className="text-center"><span className={t.active ? "status-dot online" : "status-dot offline"} /></td>
                  <td className="text-center font-mono-mil text-[10px] text-green-700">{t.displayOrder}</td>
                  <td className="text-center">
                    <div className="flex gap-2 justify-center">
                      <button onClick={() => { setEditing(t); setForm({ code: t.code, label: t.label, description: t.description, valueType: t.valueType, isPerCandidate: t.isPerCandidate, displayOrder: t.displayOrder, active: t.active }); setShowForm(true); }} className="font-mono-mil text-[9px] text-green-600 hover:text-green-400">[E]</button>
                      <button onClick={() => del(t.id)} className="font-mono-mil text-[9px] text-red-800 hover:text-red-400">[X]</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 pt-4 border-t border-green-900/30 flex-shrink-0">
          <button onClick={onClose} className="mil-btn w-full">FECHAR</button>
        </div>
      </div>
    </div>
  );
}
