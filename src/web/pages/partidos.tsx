import { useEffect, useState } from "react";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";

interface Party {
  id: string;
  name: string;
  acronym: string;
  electoralNumber: string;
  tseRegistrationDate?: string;
  status: "ATIVO" | "SUSPENSO" | "CANCELADO";
  colorHex?: string;
  logoUrl?: string;
  createdAt?: number;
}

const STATUS_COLORS = { ATIVO: "#4ade80", SUSPENSO: "#fbbf24", CANCELADO: "#dc2626" };

export default function Partidos() {
  const [parties, setParties] = useState<Party[]>([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [form, setForm] = useState<Partial<Party>>({ status: "ATIVO", colorHex: "#4ade80" });

  const fetchParties = async () => {
    const r = await fetch("/api/parties");
    setParties(await r.json());
  };

  useEffect(() => { fetchParties(); }, []);

  const handleSave = async () => {
    const method = editing ? "PUT" : "POST";
    const url = editing ? `/api/parties/${editing.id}` : "/api/parties";
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setShowForm(false);
    setEditing(null);
    setForm({ status: "ATIVO", colorHex: "#4ade80" });
    fetchParties();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Excluir partido?")) return;
    await fetch(`/api/parties/${id}`, { method: "DELETE" });
    fetchParties();
  };

  const filtered = parties.filter(p =>
    !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.acronym.toLowerCase().includes(search.toLowerCase())
  );

  const activeParties = parties.filter(p => p.status === "ATIVO");
  const chartData = activeParties.slice(0, 8).map(p => ({
    name: p.acronym,
    value: 1,
    color: p.colorHex ?? "#4ade80",
  }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">⬠ UNIDADES TÁTICAS</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            PARTIDOS POLÍTICOS — {parties.filter(p => p.status === "ATIVO").length} ATIVOS
          </p>
        </div>
        <button onClick={() => { setEditing(null); setForm({ status: "ATIVO", colorHex: "#4ade80" }); setShowForm(true); }} className="mil-btn">
          + CADASTRAR PARTIDO
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Left: list */}
        <div className="xl:col-span-2 space-y-4">
          <input
            className="mil-input w-full max-w-xs"
            placeholder="BUSCAR PARTIDO..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          <div className="mil-card overflow-hidden">
            <table className="w-full mil-table">
              <thead>
                <tr>
                  <th className="text-left">Sigla</th>
                  <th className="text-left">Nome</th>
                  <th className="text-center">Nº</th>
                  <th className="text-left">Reg. TSE</th>
                  <th className="text-center">Status</th>
                  <th className="text-center">Cor</th>
                  <th className="text-center">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(p => (
                  <tr key={p.id}>
                    <td>
                      <span
                        className="font-rajdhani font-bold text-base"
                        style={{ color: p.colorHex ?? "#4ade80" }}
                      >
                        {p.acronym}
                      </span>
                    </td>
                    <td className="font-rajdhani font-semibold text-green-300">{p.name}</td>
                    <td className="text-center font-mono-mil text-amber-400">{p.electoralNumber}</td>
                    <td className="font-mono-mil text-[10px] text-green-700">
                      {p.tseRegistrationDate ?? "—"}
                    </td>
                    <td className="text-center">
                      <span
                        className="rank-badge text-[8px]"
                        style={{ color: STATUS_COLORS[p.status], borderColor: STATUS_COLORS[p.status] }}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="text-center">
                      <div
                        className="w-5 h-5 mx-auto border border-green-900/40"
                        style={{ background: p.colorHex ?? "#4ade80" }}
                      />
                    </td>
                    <td className="text-center">
                      <div className="flex gap-2 justify-center">
                        <button
                          onClick={() => { setEditing(p); setForm({ name: p.name, acronym: p.acronym, electoralNumber: p.electoralNumber, status: p.status, colorHex: p.colorHex, tseRegistrationDate: p.tseRegistrationDate }); setShowForm(true); }}
                          className="font-mono-mil text-[9px] text-green-600 hover:text-green-400"
                        >
                          [EDIT]
                        </button>
                        <button onClick={() => handleDelete(p.id)} className="font-mono-mil text-[9px] text-red-700 hover:text-red-400">[DEL]</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="text-center py-8 text-green-800 font-mono-mil text-xs">NENHUM PARTIDO ENCONTRADO</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: pie chart */}
        <div className="space-y-4">
          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">DISTRIBUIÇÃO DE PARTIDOS</h3>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={70}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {chartData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: "#0d140d", border: "1px solid #1e3a1e", fontFamily: "IBM Plex Mono", fontSize: 11 }}
                    formatter={(_, name) => [name]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-2 gap-1 mt-2">
              {chartData.map((p, i) => (
                <div key={i} className="flex items-center gap-1.5">
                  <div className="w-2.5 h-2.5 flex-shrink-0" style={{ background: p.color }} />
                  <span className="font-mono-mil text-[10px] text-green-600 truncate">{p.name}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Stats */}
          <div className="mil-card p-4 space-y-3">
            <h3 className="font-rajdhani font-bold text-sm text-green-400">ESTADO GERAL</h3>
            {[
              { label: "Ativos", count: parties.filter(p => p.status === "ATIVO").length, color: "#4ade80" },
              { label: "Suspensos", count: parties.filter(p => p.status === "SUSPENSO").length, color: "#fbbf24" },
              { label: "Cancelados", count: parties.filter(p => p.status === "CANCELADO").length, color: "#dc2626" },
            ].map(item => (
              <div key={item.label} className="flex items-center justify-between">
                <span className="font-mono-mil text-[11px] text-green-600">{item.label}</span>
                <span className="font-rajdhani font-bold text-xl" style={{ color: item.color }}>{item.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">
              {editing ? "EDITAR PARTIDO" : "CADASTRAR PARTIDO"}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome *</label>
                <input className="mil-input w-full" value={form.name ?? ""} onChange={e => setForm(f => ({...f, name: e.target.value}))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Sigla *</label>
                  <input className="mil-input w-full" value={form.acronym ?? ""} onChange={e => setForm(f => ({...f, acronym: e.target.value}))} placeholder="PT" />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nº Eleitoral *</label>
                  <input className="mil-input w-full" value={form.electoralNumber ?? ""} onChange={e => setForm(f => ({...f, electoralNumber: e.target.value}))} placeholder="13" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Status</label>
                  <select className="mil-input w-full" value={form.status ?? "ATIVO"} onChange={e => setForm(f => ({...f, status: e.target.value as Party["status"]}))}>
                    <option value="ATIVO">ATIVO</option>
                    <option value="SUSPENSO">SUSPENSO</option>
                    <option value="CANCELADO">CANCELADO</option>
                  </select>
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Cor</label>
                  <input type="color" className="mil-input w-full h-9 p-1" value={form.colorHex ?? "#4ade80"} onChange={e => setForm(f => ({...f, colorHex: e.target.value}))} />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Reg. TSE</label>
                <input type="date" className="mil-input w-full" value={form.tseRegistrationDate ?? ""} onChange={e => setForm(f => ({...f, tseRegistrationDate: e.target.value}))} />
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
