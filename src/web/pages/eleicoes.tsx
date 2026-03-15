import { useEffect, useState } from "react";

interface Election {
  id: string;
  electionCycleId: string;
  jurisdictionId: string;
  officeId: string;
  roundNumber: number;
  seatsTotal: number;
  electorateTotal?: number;
  validVotesTotal?: number;
  status: string;
  officeName?: string;
  officeSphere?: string;
  jurisdictionName?: string;
}

interface ElectionCycle {
  id: string;
  electionYear: number;
  electionKind: string;
  firstRoundDate: string;
  status: string;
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
  branch: string;
}

const STATUS_COLORS: Record<string, string> = {
  PLANEJADA: "#6b7280",
  REGISTRO: "#60a5fa",
  CAMPANHA: "#fbbf24",
  VOTACAO: "#4ade80",
  APURACAO: "#a78bfa",
  ENCERRADA: "#374151",
};

const SPHERE_COLORS: Record<string, string> = {
  FEDERAL: "#dc2626",
  ESTADUAL: "#2563eb",
  DISTRITAL: "#7c3aed",
  MUNICIPAL: "#059669",
};

export default function Eleicoes() {
  const [elections, setElections] = useState<Election[]>([]);
  const [cycles, setCycles] = useState<ElectionCycle[]>([]);
  const [jurisdictions, setJurisdictions] = useState<Jurisdiction[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Election | null>(null);
  const [form, setForm] = useState<Partial<Election>>({ roundNumber: 1, seatsTotal: 1, status: "PLANEJADA" });
  const [filterSphere, setFilterSphere] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");

  const fetchAll = async () => {
    const [elRes, cycRes, jurRes, offRes] = await Promise.all([
      fetch("/api/elections"),
      fetch("/api/election-cycles"),
      fetch("/api/jurisdictions"),
      fetch("/api/offices"),
    ]);
    setElections(await elRes.json());
    setCycles(await cycRes.json());
    setJurisdictions(await jurRes.json());
    setOffices(await offRes.json());
  };

  useEffect(() => { fetchAll(); }, []);

  const handleSave = async () => {
    const method = editing ? "PUT" : "POST";
    const url = editing ? `/api/elections/${editing.id}` : "/api/elections";
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setShowForm(false);
    setEditing(null);
    setForm({ roundNumber: 1, seatsTotal: 1, status: "PLANEJADA" });
    fetchAll();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Excluir eleição?")) return;
    await fetch(`/api/elections/${id}`, { method: "DELETE" });
    fetchAll();
  };

  const filtered = elections
    .filter(e => filterSphere === "ALL" || e.officeSphere === filterSphere)
    .filter(e => filterStatus === "ALL" || e.status === filterStatus);

  const groupedByStatus = elections.reduce((acc, e) => {
    acc[e.status] = (acc[e.status] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◇ TEATRO DE OPERAÇÕES</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            ELEIÇÕES MAPEADAS — {elections.length} DISPUTAS REGISTRADAS
          </p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ roundNumber: 1, seatsTotal: 1, status: "PLANEJADA" }); setShowForm(true); }} className="mil-btn">
          + NOVA ELEIÇÃO
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
        {Object.entries(STATUS_COLORS).map(([status, color]) => (
          <div key={status} className="mil-card p-3 text-center">
            <div className="font-rajdhani font-bold text-2xl" style={{ color }}>{groupedByStatus[status] ?? 0}</div>
            <div className="font-mono-mil text-[9px] text-green-700">{status}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <div className="flex gap-1.5">
          {["ALL", "FEDERAL", "ESTADUAL", "MUNICIPAL"].map(s => (
            <button key={s} onClick={() => setFilterSphere(s)}
              className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1 border transition-all ${
                filterSphere === s ? "border-green-500 bg-green-900/30 text-green-400" : "border-green-900/40 text-green-800 hover:text-green-600"
              }`}
            >
              {s === "ALL" ? "ESFERA: TODAS" : s}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          {["ALL", "PLANEJADA", "CAMPANHA", "VOTACAO", "ENCERRADA"].map(s => (
            <button key={s} onClick={() => setFilterStatus(s)}
              className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1 border transition-all ${
                filterStatus === s ? "border-amber-500 bg-amber-900/20 text-amber-400" : "border-green-900/40 text-green-800 hover:text-green-600"
              }`}
            >
              {s === "ALL" ? "STATUS: TODOS" : s}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map(e => (
          <div key={e.id} className="mil-card p-4 angled-card">
            <div className="flex items-start justify-between mb-2">
              <div>
                <span
                  className="rank-badge text-[8px]"
                  style={{ color: SPHERE_COLORS[e.officeSphere ?? "FEDERAL"] ?? "#4ade80", borderColor: SPHERE_COLORS[e.officeSphere ?? "FEDERAL"] ?? "#1e3a1e" }}
                >
                  {e.officeSphere ?? "—"}
                </span>
              </div>
              <span
                className="rank-badge text-[8px]"
                style={{ color: STATUS_COLORS[e.status] ?? "#6b7280", borderColor: STATUS_COLORS[e.status] ?? "#374151" }}
              >
                {e.status}
              </span>
            </div>
            <h3 className="font-rajdhani font-bold text-base text-green-300 mt-2">{e.officeName ?? "—"}</h3>
            <p className="font-mono-mil text-[11px] text-green-600">{e.jurisdictionName ?? "—"}</p>
            <div className="grid grid-cols-2 gap-x-4 mt-3 font-mono-mil text-[10px] text-green-700">
              <div>Turno: <span className="text-green-400">{e.roundNumber}</span></div>
              <div>Vagas: <span className="text-amber-400">{e.seatsTotal}</span></div>
              {e.electorateTotal && <div>Eleit.: <span className="text-green-400">{e.electorateTotal.toLocaleString("pt-BR")}</span></div>}
              {e.validVotesTotal && <div>Votos: <span className="text-green-400">{e.validVotesTotal.toLocaleString("pt-BR")}</span></div>}
            </div>
            <div className="flex gap-2 mt-3 justify-end">
              <button
                onClick={() => { setEditing(e); setForm({ electionCycleId: e.electionCycleId, jurisdictionId: e.jurisdictionId, officeId: e.officeId, roundNumber: e.roundNumber, seatsTotal: e.seatsTotal, electorateTotal: e.electorateTotal, validVotesTotal: e.validVotesTotal, status: e.status }); setShowForm(true); }}
                className="font-mono-mil text-[9px] text-green-600 hover:text-green-400"
              >
                [EDIT]
              </button>
              <button onClick={() => handleDelete(e.id)} className="font-mono-mil text-[9px] text-red-700 hover:text-red-400">[DEL]</button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full mil-card p-12 text-center">
            <p className="font-mono-mil text-xs text-green-800">NENHUMA ELEIÇÃO ENCONTRADA</p>
          </div>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-lg angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">{editing ? "EDITAR ELEIÇÃO" : "NOVA ELEIÇÃO"}</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Ciclo Eleitoral *</label>
                <select className="mil-input w-full" value={form.electionCycleId ?? ""} onChange={e => setForm(f => ({...f, electionCycleId: e.target.value}))}>
                  <option value="">SELECIONAR</option>
                  {cycles.map(c => <option key={c.id} value={c.id}>{c.electionYear} — {c.electionKind}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Jurisdição *</label>
                <select className="mil-input w-full" value={form.jurisdictionId ?? ""} onChange={e => setForm(f => ({...f, jurisdictionId: e.target.value}))}>
                  <option value="">SELECIONAR</option>
                  {jurisdictions.map(j => <option key={j.id} value={j.id}>{j.name} {j.ufCode ? `(${j.ufCode})` : ""}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cargo *</label>
                <select className="mil-input w-full" value={form.officeId ?? ""} onChange={e => setForm(f => ({...f, officeId: e.target.value}))}>
                  <option value="">SELECIONAR</option>
                  {offices.map(o => <option key={o.id} value={o.id}>{o.name} ({o.sphere})</option>)}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Turno</label>
                  <input type="number" className="mil-input w-full" value={form.roundNumber ?? 1} onChange={e => setForm(f => ({...f, roundNumber: Number(e.target.value)}))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Vagas</label>
                  <input type="number" className="mil-input w-full" value={form.seatsTotal ?? 1} onChange={e => setForm(f => ({...f, seatsTotal: Number(e.target.value)}))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                  <select className="mil-input w-full" value={form.status ?? "PLANEJADA"} onChange={e => setForm(f => ({...f, status: e.target.value}))}>
                    {["PLANEJADA","REGISTRO","CAMPANHA","VOTACAO","APURACAO","ENCERRADA"].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Eleitorado</label>
                  <input type="number" className="mil-input w-full" value={form.electorateTotal ?? ""} onChange={e => setForm(f => ({...f, electorateTotal: Number(e.target.value) || undefined}))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Votos Válidos</label>
                  <input type="number" className="mil-input w-full" value={form.validVotesTotal ?? ""} onChange={e => setForm(f => ({...f, validVotesTotal: Number(e.target.value) || undefined}))} />
                </div>
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={handleSave} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => { setShowForm(false); setEditing(null); }} className="mil-btn flex-1 border-red-700 text-red-400 hover:bg-red-900/20">CANCELAR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
