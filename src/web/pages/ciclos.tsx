import { useEffect, useState } from "react";

const fmtDateStr = (str?: string | null) => {
  if (!str) return "—";
  const d = new Date(str + "T12:00:00");
  return isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
};

interface ElectionCycle {
  id: string;
  electionYear: number;
  electionKind: "GERAL" | "MUNICIPAL" | "SUPLEMENTAR";
  firstRoundDate: string;
  secondRoundDate?: string;
  description?: string;
  officialNormRef?: string;
  status: "PLANEJADO" | "EM_ANDAMENTO" | "ENCERRADO";
  createdAt?: number;
}

const STATUS_COLORS: Record<string, string> = {
  PLANEJADO: "#60a5fa",
  EM_ANDAMENTO: "#4ade80",
  ENCERRADO: "#6b7280",
};

const KIND_COLORS: Record<string, string> = {
  GERAL: "#fbbf24",
  MUNICIPAL: "#34d399",
  SUPLEMENTAR: "#f97316",
};

export default function Ciclos() {
  const [cycles, setCycles] = useState<ElectionCycle[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ElectionCycle | null>(null);
  const [form, setForm] = useState<Partial<ElectionCycle>>({
    status: "PLANEJADO",
    electionKind: "GERAL",
  });

  const fetchCycles = async () => {
    const r = await fetch("/api/election-cycles");
    setCycles(await r.json());
  };

  useEffect(() => { fetchCycles(); }, []);

  const handleSave = async () => {
    const method = editing ? "PUT" : "POST";
    const url = editing ? `/api/election-cycles/${editing.id}` : "/api/election-cycles";
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setShowForm(false);
    setEditing(null);
    setForm({ status: "PLANEJADO", electionKind: "GERAL" });
    fetchCycles();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Excluir ciclo eleitoral?")) return;
    await fetch(`/api/election-cycles/${id}`, { method: "DELETE" });
    fetchCycles();
  };

  const openEdit = (c: ElectionCycle) => {
    setEditing(c);
    setForm({
      electionYear: c.electionYear,
      electionKind: c.electionKind,
      firstRoundDate: c.firstRoundDate,
      secondRoundDate: c.secondRoundDate,
      description: c.description,
      officialNormRef: c.officialNormRef,
      status: c.status,
    });
    setShowForm(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◇ CICLOS ELEITORAIS</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            HISTÓRICO DE PLEITOS — {cycles.length} CICLOS
          </p>
        </div>
        <button
          onClick={() => { setEditing(null); setForm({ status: "PLANEJADO", electionKind: "GERAL" }); setShowForm(true); }}
          className="mil-btn"
        >
          + NOVO CICLO
        </button>
      </div>

      {/* Cycle cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {cycles.map(c => (
          <div
            key={c.id}
            className={`mil-card p-5 angled-card ${c.status === "EM_ANDAMENTO" ? "glow-green" : ""}`}
          >
            <div className="flex items-start justify-between mb-3">
              <span
                className="rank-badge text-[9px]"
                style={{ color: KIND_COLORS[c.electionKind], borderColor: KIND_COLORS[c.electionKind] + "60" }}
              >
                {c.electionKind}
              </span>
              <span
                className="rank-badge text-[9px]"
                style={{ color: STATUS_COLORS[c.status], borderColor: STATUS_COLORS[c.status] + "60" }}
              >
                {c.status}
              </span>
            </div>

            <div className="font-rajdhani font-bold text-5xl text-green-400 mb-2" style={{ color: STATUS_COLORS[c.status] }}>
              {c.electionYear}
            </div>

            {c.description && (
              <p className="font-mono-mil text-[10px] text-green-600 mb-3 leading-relaxed">{c.description}</p>
            )}

            <div className="space-y-1 font-mono-mil text-[10px] text-green-700">
              <div className="flex justify-between">
                <span>1° TURNO</span>
                <span className="text-green-400">
                  {fmtDateStr(c.firstRoundDate)}
                </span>
              </div>
              {c.secondRoundDate && (
                <div className="flex justify-between">
                  <span>2° TURNO</span>
                  <span className="text-amber-400">
                    {fmtDateStr(c.secondRoundDate)}
                  </span>
                </div>
              )}
              {c.officialNormRef && (
                <div className="flex justify-between mt-1 pt-1 border-t border-green-900/30">
                  <span>NORMA</span>
                  <span className="text-green-600 truncate max-w-40">{c.officialNormRef}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2 mt-4 justify-end">
              <button onClick={() => openEdit(c)} className="font-mono-mil text-[9px] text-green-600 hover:text-green-400">[EDIT]</button>
              <button onClick={() => handleDelete(c.id)} className="font-mono-mil text-[9px] text-red-700 hover:text-red-400">[DEL]</button>
            </div>
          </div>
        ))}
        {cycles.length === 0 && (
          <div className="col-span-full mil-card p-12 text-center">
            <p className="font-mono-mil text-xs text-green-800">NENHUM CICLO ELEITORAL CADASTRADO</p>
          </div>
        )}
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-lg angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">
              {editing ? "EDITAR CICLO" : "NOVO CICLO ELEITORAL"}
            </h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Ano *</label>
                  <input type="number" className="mil-input w-full" value={form.electionYear ?? ""} onChange={e => setForm(f => ({ ...f, electionYear: Number(e.target.value) }))} placeholder="2026" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Tipo *</label>
                  <select className="mil-input w-full" value={form.electionKind ?? "GERAL"} onChange={e => setForm(f => ({ ...f, electionKind: e.target.value as ElectionCycle["electionKind"] }))}>
                    <option value="GERAL">GERAL</option>
                    <option value="MUNICIPAL">MUNICIPAL</option>
                    <option value="SUPLEMENTAR">SUPLEMENTAR</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">1° Turno *</label>
                  <input type="date" className="mil-input w-full" value={form.firstRoundDate ?? ""} onChange={e => setForm(f => ({ ...f, firstRoundDate: e.target.value }))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">2° Turno</label>
                  <input type="date" className="mil-input w-full" value={form.secondRoundDate ?? ""} onChange={e => setForm(f => ({ ...f, secondRoundDate: e.target.value || undefined }))} />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Descrição</label>
                <input className="mil-input w-full" value={form.description ?? ""} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Norma Oficial</label>
                <input className="mil-input w-full" value={form.officialNormRef ?? ""} onChange={e => setForm(f => ({ ...f, officialNormRef: e.target.value }))} placeholder="Res. TSE 23.610/2026" />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                <select className="mil-input w-full" value={form.status ?? "PLANEJADO"} onChange={e => setForm(f => ({ ...f, status: e.target.value as ElectionCycle["status"] }))}>
                  <option value="PLANEJADO">PLANEJADO</option>
                  <option value="EM_ANDAMENTO">EM ANDAMENTO</option>
                  <option value="ENCERRADO">ENCERRADO</option>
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
