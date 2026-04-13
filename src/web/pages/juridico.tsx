import { useEffect, useState } from "react";

function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDate = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleDateString("pt-BR") : "—"; };

interface LegalCase {
  id: string;
  electionId: string;
  candidacyId?: string;
  partyId?: string;
  caseType: string;
  caseNumber?: string;
  courtName?: string;
  filedAt?: number;
  decidedAt?: number;
  status: string;
  outcome?: string;
  notes?: string;
  createdAt?: number;
}

interface Election {
  id: string;
  officeName?: string;
  jurisdictionName?: string;
}

const STATUS_COLORS: Record<string, string> = {
  ATIVO: "#fbbf24",
  JULGADO: "#4ade80",
  TRANSITADO: "#60a5fa",
  ARQUIVADO: "#6b7280",
};

const TYPE_DESC: Record<string, string> = {
  RRC: "Recurso Contra Expedição de Diploma",
  AIRC: "Ação de Impugnação de Registro de Candidatura",
  AIJE: "Ação de Investigação Judicial Eleitoral",
  AIME: "Ação de Impugnação de Mandato Eletivo",
  REPRESENTACAO: "Representação",
  PRESTACAO_CONTAS: "Prestação de Contas",
  OUTRO: "Outro",
};

export default function Juridico() {
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [elections, setElections] = useState<Election[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<LegalCase | null>(null);
  const [form, setForm] = useState<Partial<LegalCase>>({ status: "ATIVO", caseType: "REPRESENTACAO" });
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [filterType, setFilterType] = useState("ALL");

  const fetchAll = async () => {
    const [cRes, eRes] = await Promise.all([
      fetch("/api/legal-cases"),
      fetch("/api/elections"),
    ]);
    setCases(await cRes.json());
    setElections(await eRes.json());
  };

  useEffect(() => { fetchAll(); }, []);

  const handleSave = async () => {
    const method = editing ? "PUT" : "POST";
    const url = editing ? `/api/legal-cases/${editing.id}` : "/api/legal-cases";
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setShowForm(false);
    setEditing(null);
    setForm({ status: "ATIVO", caseType: "REPRESENTACAO" });
    fetchAll();
  };

  const filtered = cases
    .filter(c => filterStatus === "ALL" || c.status === filterStatus)
    .filter(c => filterType === "ALL" || c.caseType === filterType);

  const groupByStatus = cases.reduce((acc, c) => {
    acc[c.status] = (acc[c.status] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">⚖ CONTENCIOSO JURÍDICO</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            AÇÕES E RECURSOS ELEITORAIS — {cases.length} PROCESSOS
          </p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ status: "ATIVO", caseType: "REPRESENTACAO" }); setShowForm(true); }} className="mil-btn">
          + NOVO PROCESSO
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-3">
        {Object.entries(STATUS_COLORS).map(([status, color]) => (
          <div key={status} className="mil-card p-3">
            <div className="font-rajdhani font-bold text-3xl" style={{ color }}>{groupByStatus[status] ?? 0}</div>
            <div className="font-mono-mil text-[10px] text-green-700">{status}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <div className="flex gap-1.5">
          {["ALL", "ATIVO", "JULGADO", "TRANSITADO", "ARQUIVADO"].map(s => (
            <button key={s} onClick={() => setFilterStatus(s)}
              className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1 border transition-all ${
                filterStatus === s ? "border-green-500 bg-green-900/30 text-green-400" : "border-green-900/40 text-green-800"
              }`}
            >
              {s === "ALL" ? "TODOS" : s}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          {["ALL", "AIRC", "AIJE", "AIME", "REPRESENTACAO"].map(t => (
            <button key={t} onClick={() => setFilterType(t)}
              className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1 border transition-all ${
                filterType === t ? "border-amber-500 bg-amber-900/20 text-amber-400" : "border-green-900/40 text-green-800"
              }`}
            >
              {t === "ALL" ? "TIPO: TODOS" : t}
            </button>
          ))}
        </div>
      </div>

      {/* Cases table */}
      <div className="mil-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full mil-table">
            <thead>
              <tr>
                <th className="text-left">Tipo</th>
                <th className="text-left">Processo</th>
                <th className="text-left">Tribunal</th>
                <th className="text-left">Ajuizamento</th>
                <th className="text-left">Decisão</th>
                <th className="text-left">Status</th>
                <th className="text-left">Resultado</th>
                <th className="text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => (
                <tr key={c.id}>
                  <td>
                    <span className="rank-badge text-[8px] text-amber-400 border-amber-800">{c.caseType}</span>
                    <div className="font-mono-mil text-[9px] text-green-800 mt-0.5 max-w-32 truncate">{TYPE_DESC[c.caseType]}</div>
                  </td>
                  <td className="font-mono-mil text-[10px] text-green-500">{c.caseNumber ?? "—"}</td>
                  <td className="font-mono-mil text-[10px] text-green-300">{c.courtName ?? "—"}</td>
                  <td className="font-mono-mil text-[10px] text-green-700">
                    {fmtDate(c.filedAt)}
                  </td>
                  <td className="font-mono-mil text-[10px] text-green-700">
                    {fmtDate(c.decidedAt)}
                  </td>
                  <td>
                    <span className="rank-badge text-[8px]" style={{ color: STATUS_COLORS[c.status], borderColor: STATUS_COLORS[c.status] + "60" }}>
                      {c.status}
                    </span>
                  </td>
                  <td className="font-mono-mil text-[10px] text-green-300 max-w-32 truncate">{c.outcome ?? "—"}</td>
                  <td className="text-center">
                    <button
                      onClick={() => { setEditing(c); setForm({ electionId: c.electionId, caseType: c.caseType, caseNumber: c.caseNumber, courtName: c.courtName, status: c.status, outcome: c.outcome, notes: c.notes }); setShowForm(true); }}
                      className="font-mono-mil text-[9px] text-green-600 hover:text-green-400"
                    >
                      [EDIT]
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="text-center py-8 text-green-800 font-mono-mil text-xs">NENHUM PROCESSO ENCONTRADO</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Form */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-lg angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">{editing ? "EDITAR PROCESSO" : "NOVO PROCESSO"}</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Eleição *</label>
                <select className="mil-input w-full" value={form.electionId ?? ""} onChange={e => setForm(f => ({...f, electionId: e.target.value}))}>
                  <option value="">SELECIONAR</option>
                  {elections.map(e => <option key={e.id} value={e.id}>{e.officeName} — {e.jurisdictionName}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tipo *</label>
                  <select className="mil-input w-full" value={form.caseType ?? "REPRESENTACAO"} onChange={e => setForm(f => ({...f, caseType: e.target.value}))}>
                    {Object.keys(TYPE_DESC).map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nº do Processo</label>
                  <input className="mil-input w-full" value={form.caseNumber ?? ""} onChange={e => setForm(f => ({...f, caseNumber: e.target.value}))} placeholder="0001234-56.2026.6.00.0000" />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tribunal</label>
                <input className="mil-input w-full" value={form.courtName ?? ""} onChange={e => setForm(f => ({...f, courtName: e.target.value}))} placeholder="TSE / TRE-SP" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                  <select className="mil-input w-full" value={form.status ?? "ATIVO"} onChange={e => setForm(f => ({...f, status: e.target.value}))}>
                    {["ATIVO","JULGADO","TRANSITADO","ARQUIVADO"].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Resultado</label>
                  <input className="mil-input w-full" value={form.outcome ?? ""} onChange={e => setForm(f => ({...f, outcome: e.target.value}))} placeholder="Deferido / Indeferido" />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Observações</label>
                <textarea className="mil-input w-full" rows={2} value={form.notes ?? ""} onChange={e => setForm(f => ({...f, notes: e.target.value}))} />
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={handleSave} className="mil-btn flex-1">SALVAR</button>
              <button onClick={() => { setShowForm(false); setEditing(null); }} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
