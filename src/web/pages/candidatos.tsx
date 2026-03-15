import { useEffect, useState } from "react";

interface Candidacy {
  id: string;
  ballotName: string;
  ballotNumber?: string;
  status: string;
  candidacyMode: string;
  candidacyRole: string;
  incumbent: boolean;
  totalNominalVotes?: number;
  resultStatus?: string;
  personName?: string;
  partyAcronym?: string;
  partyColorHex?: string;
  officeName?: string;
  electionId: string;
  personId: string;
  partyId: string;
}

interface Person {
  id: string;
  fullName: string;
  socialName?: string;
  cpf?: string;
  birthDate?: string;
  sex?: string;
  email?: string;
  mobilePhone?: string;
}

interface Party {
  id: string;
  name: string;
  acronym: string;
  colorHex?: string;
}

interface Election {
  id: string;
  officeName?: string;
  jurisdictionName?: string;
  status: string;
}

const STATUS_COLORS: Record<string, string> = {
  DEFERIDA: "#4ade80",
  REQUERIDA: "#fbbf24",
  INDEFERIDA: "#dc2626",
  RASCUNHO: "#6b7280",
  RENUNCIOU: "#f97316",
  CASSADA: "#dc2626",
};

const RESULT_COLORS: Record<string, string> = {
  ELEITO: "#4ade80",
  SUPLENTE: "#fbbf24",
  NAO_ELEITO: "#6b7280",
  "2_TURNO": "#60a5fa",
  SUB_JUDICE: "#f97316",
};

export default function Candidatos() {
  const [candidacies, setCandidacies] = useState<Candidacy[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [elections, setElections] = useState<Election[]>([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Candidacy | null>(null);
  const [form, setForm] = useState<Partial<Candidacy>>({ status: "RASCUNHO", candidacyMode: "MAJORITARIA", candidacyRole: "TITULAR" });
  const [filterStatus, setFilterStatus] = useState("ALL");

  const fetchAll = async () => {
    const [cRes, pRes, parRes, elRes] = await Promise.all([
      fetch("/api/candidacies"),
      fetch("/api/persons"),
      fetch("/api/parties"),
      fetch("/api/elections"),
    ]);
    setCandidacies(await cRes.json());
    setPersons(await pRes.json());
    setParties(await parRes.json());
    setElections(await elRes.json());
  };

  useEffect(() => { fetchAll(); }, []);

  const handleSave = async () => {
    const method = editing ? "PUT" : "POST";
    const url = editing ? `/api/candidacies/${editing.id}` : "/api/candidacies";
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setShowForm(false);
    setEditing(null);
    setForm({ status: "RASCUNHO", candidacyMode: "MAJORITARIA", candidacyRole: "TITULAR" });
    fetchAll();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Confirmar exclusão da candidatura?")) return;
    await fetch(`/api/candidacies/${id}`, { method: "DELETE" });
    fetchAll();
  };

  const openEdit = (c: Candidacy) => {
    setEditing(c);
    setForm({
      personId: c.personId,
      electionId: c.electionId,
      partyId: c.partyId,
      ballotName: c.ballotName,
      ballotNumber: c.ballotNumber,
      status: c.status,
      candidacyMode: c.candidacyMode,
      candidacyRole: c.candidacyRole,
      totalNominalVotes: c.totalNominalVotes,
      resultStatus: c.resultStatus,
    });
    setShowForm(true);
  };

  const filtered = candidacies
    .filter(c => filterStatus === "ALL" || c.status === filterStatus)
    .filter(c =>
      !search ||
      c.ballotName.toLowerCase().includes(search.toLowerCase()) ||
      c.personName?.toLowerCase().includes(search.toLowerCase()) ||
      c.partyAcronym?.toLowerCase().includes(search.toLowerCase())
    );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◉ PERFIS DE CAMPO</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            CANDIDATURAS — ELEIÇÕES GERAIS 2026 — {filtered.length} OPERATIVOS
          </p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ status: "RASCUNHO", candidacyMode: "MAJORITARIA", candidacyRole: "TITULAR" }); setShowForm(true); }} className="mil-btn">
          + NOVO CANDIDATO
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 items-center">
        <input
          className="mil-input flex-1 max-w-xs"
          placeholder="BUSCAR CANDIDATO..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <div className="flex gap-2">
          {["ALL", "DEFERIDA", "REQUERIDA", "INDEFERIDA", "RASCUNHO"].map(s => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-3 py-1 border transition-all ${
                filterStatus === s
                  ? "border-green-500 bg-green-900/30 text-green-400"
                  : "border-green-900/40 text-green-800 hover:text-green-600"
              }`}
            >
              {s === "ALL" ? "TODOS" : s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="mil-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full mil-table">
            <thead>
              <tr>
                <th className="text-left">Urna</th>
                <th className="text-left">Candidato</th>
                <th className="text-left">Partido</th>
                <th className="text-left">Cargo</th>
                <th className="text-left">Modo</th>
                <th className="text-left">Status</th>
                <th className="text-right">Votos</th>
                <th className="text-left">Resultado</th>
                <th className="text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => (
                <tr key={c.id}>
                  <td>
                    <span className="font-rajdhani font-bold text-amber-400">{c.ballotNumber ?? "—"}</span>
                    {c.incumbent && <span className="ml-1 rank-badge text-[8px] text-blue-400 border-blue-700">INC</span>}
                  </td>
                  <td>
                    <div className="font-rajdhani font-bold text-green-300">{c.ballotName}</div>
                    <div className="font-mono-mil text-[9px] text-green-700">{c.personName}</div>
                  </td>
                  <td>
                    <span
                      className="rank-badge text-[9px] font-bold"
                      style={{ color: c.partyColorHex ?? "#4ade80", borderColor: c.partyColorHex ?? "#1e3a1e" }}
                    >
                      {c.partyAcronym ?? "—"}
                    </span>
                  </td>
                  <td className="font-mono-mil text-[10px] text-green-400">{c.officeName ?? "—"}</td>
                  <td>
                    <span className="rank-badge text-[8px] text-blue-400 border-blue-800">
                      {c.candidacyMode === "MAJORITARIA" ? "MAJ" : "PROP"}
                    </span>
                  </td>
                  <td>
                    <span
                      className="rank-badge text-[8px]"
                      style={{ color: STATUS_COLORS[c.status] ?? "#4ade80", borderColor: STATUS_COLORS[c.status] ?? "#1e3a1e" }}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="text-right font-rajdhani font-bold text-amber-400">
                    {c.totalNominalVotes ? c.totalNominalVotes.toLocaleString("pt-BR") : "—"}
                  </td>
                  <td>
                    {c.resultStatus ? (
                      <span
                        className="rank-badge text-[8px]"
                        style={{ color: RESULT_COLORS[c.resultStatus] ?? "#6b7280", borderColor: RESULT_COLORS[c.resultStatus] ?? "#374151" }}
                      >
                        {c.resultStatus}
                      </span>
                    ) : <span className="text-green-900">—</span>}
                  </td>
                  <td className="text-center">
                    <div className="flex gap-2 justify-center">
                      <button onClick={() => openEdit(c)} className="font-mono-mil text-[9px] text-green-600 hover:text-green-400">[EDIT]</button>
                      <button onClick={() => handleDelete(c.id)} className="font-mono-mil text-[9px] text-red-700 hover:text-red-400">[DEL]</button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-green-800 font-mono-mil text-xs">
                    NENHUM CANDIDATO ENCONTRADO
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-lg angled-card max-h-[90vh] overflow-y-auto">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">
              {editing ? "EDITAR CANDIDATURA" : "NOVA CANDIDATURA"}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Pessoa *</label>
                <select className="mil-input w-full" value={form.personId ?? ""} onChange={e => setForm(f => ({...f, personId: e.target.value}))}>
                  <option value="">SELECIONAR PESSOA</option>
                  {persons.map(p => <option key={p.id} value={p.id}>{p.fullName}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Eleição *</label>
                <select className="mil-input w-full" value={form.electionId ?? ""} onChange={e => setForm(f => ({...f, electionId: e.target.value}))}>
                  <option value="">SELECIONAR ELEIÇÃO</option>
                  {elections.map(e => <option key={e.id} value={e.id}>{e.officeName} — {e.jurisdictionName}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Partido *</label>
                <select className="mil-input w-full" value={form.partyId ?? ""} onChange={e => setForm(f => ({...f, partyId: e.target.value}))}>
                  <option value="">SELECIONAR PARTIDO</option>
                  {parties.map(p => <option key={p.id} value={p.id}>{p.acronym} — {p.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome na Urna *</label>
                  <input className="mil-input w-full" value={form.ballotName ?? ""} onChange={e => setForm(f => ({...f, ballotName: e.target.value}))} placeholder="NOME CANDIDATO" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Número na Urna</label>
                  <input className="mil-input w-full" value={form.ballotNumber ?? ""} onChange={e => setForm(f => ({...f, ballotNumber: e.target.value}))} placeholder="22" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Modo</label>
                  <select className="mil-input w-full" value={form.candidacyMode ?? "MAJORITARIA"} onChange={e => setForm(f => ({...f, candidacyMode: e.target.value as Candidacy["candidacyMode"]}))}>
                    <option value="MAJORITARIA">MAJORITÁRIA</option>
                    <option value="PROPORCIONAL">PROPORCIONAL</option>
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Função</label>
                  <select className="mil-input w-full" value={form.candidacyRole ?? "TITULAR"} onChange={e => setForm(f => ({...f, candidacyRole: e.target.value as Candidacy["candidacyRole"]}))}>
                    <option value="TITULAR">TITULAR</option>
                    <option value="VICE">VICE</option>
                    <option value="SUPLENTE1">SUPLENTE 1</option>
                    <option value="SUPLENTE2">SUPLENTE 2</option>
                    <option value="CANDIDATO_PROPORCIONAL">PROPORCIONAL</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                  <select className="mil-input w-full" value={form.status ?? "RASCUNHO"} onChange={e => setForm(f => ({...f, status: e.target.value}))}>
                    {["RASCUNHO","REQUERIDA","DEFERIDA","INDEFERIDA","RENUNCIOU","CASSADA"].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Votos Totais</label>
                  <input type="number" className="mil-input w-full" value={form.totalNominalVotes ?? ""} onChange={e => setForm(f => ({...f, totalNominalVotes: Number(e.target.value)}))} />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Resultado</label>
                <select className="mil-input w-full" value={form.resultStatus ?? ""} onChange={e => setForm(f => ({...f, resultStatus: e.target.value || undefined}))}>
                  <option value="">—</option>
                  {["ELEITO","SUPLENTE","NAO_ELEITO","2_TURNO","SUB_JUDICE"].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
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
