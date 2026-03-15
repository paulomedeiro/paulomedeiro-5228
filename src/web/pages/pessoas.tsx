import { useEffect, useState } from "react";

interface Person {
  id: string;
  fullName: string;
  socialName?: string;
  cpf?: string;
  birthDate?: string;
  sex?: "M" | "F" | "OUTRO" | "NAO_INFORMADO";
  email?: string;
  mobilePhone?: string;
  photoUrl?: string;
  createdAt?: number;
}

const SEX_LABEL: Record<string, string> = {
  M: "Masculino",
  F: "Feminino",
  OUTRO: "Outro",
  NAO_INFORMADO: "N/I",
};

export default function Pessoas() {
  const [persons, setPersons] = useState<Person[]>([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);
  const [form, setForm] = useState<Partial<Person>>({ sex: "NAO_INFORMADO" });
  const [loading, setLoading] = useState(false);

  const fetchPersons = async () => {
    setLoading(true);
    const url = search ? `/api/persons?q=${encodeURIComponent(search)}` : "/api/persons";
    const r = await fetch(url);
    setPersons(await r.json());
    setLoading(false);
  };

  useEffect(() => { fetchPersons(); }, []);
  useEffect(() => {
    const t = setTimeout(() => fetchPersons(), 400);
    return () => clearTimeout(t);
  }, [search]);

  const handleSave = async () => {
    const method = editing ? "PUT" : "POST";
    const url = editing ? `/api/persons/${editing.id}` : "/api/persons";
    await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setShowForm(false);
    setEditing(null);
    setForm({ sex: "NAO_INFORMADO" });
    fetchPersons();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Confirmar exclusão da pessoa?")) return;
    await fetch(`/api/persons/${id}`, { method: "DELETE" });
    fetchPersons();
  };

  const openEdit = (p: Person) => {
    setEditing(p);
    setForm({
      fullName: p.fullName,
      socialName: p.socialName,
      cpf: p.cpf,
      birthDate: p.birthDate,
      sex: p.sex,
      email: p.email,
      mobilePhone: p.mobilePhone,
    });
    setShowForm(true);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◉ BANCO DE PESSOAS</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            CADASTRO DE PESSOAS FÍSICAS — {persons.length} REGISTROS
          </p>
        </div>
        <button
          onClick={() => { setEditing(null); setForm({ sex: "NAO_INFORMADO" }); setShowForm(true); }}
          className="mil-btn"
        >
          + CADASTRAR PESSOA
        </button>
      </div>

      {/* Search */}
      <div className="flex items-center gap-3">
        <input
          className="mil-input w-full max-w-sm"
          placeholder="BUSCAR POR NOME..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {loading && <span className="font-mono-mil text-[10px] text-green-700">CARREGANDO...</span>}
      </div>

      {/* Table */}
      <div className="mil-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full mil-table">
            <thead>
              <tr>
                <th className="text-left">Nome</th>
                <th className="text-left">Nome Social</th>
                <th className="text-center">Sexo</th>
                <th className="text-left">Nasc.</th>
                <th className="text-left">E-mail</th>
                <th className="text-left">Telefone</th>
                <th className="text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {persons.map(p => (
                <tr key={p.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 border border-green-800 flex items-center justify-center flex-shrink-0">
                        <span className="font-rajdhani font-bold text-xs text-green-600">
                          {p.fullName.charAt(0)}
                        </span>
                      </div>
                      <span className="font-rajdhani font-bold text-sm text-green-300">{p.fullName}</span>
                    </div>
                  </td>
                  <td className="font-mono-mil text-[10px] text-green-600">{p.socialName ?? "—"}</td>
                  <td className="text-center">
                    <span className={`rank-badge text-[8px] ${p.sex === "F" ? "text-pink-400 border-pink-800" : p.sex === "M" ? "text-blue-400 border-blue-800" : "text-gray-500 border-gray-700"}`}>
                      {SEX_LABEL[p.sex ?? "NAO_INFORMADO"]}
                    </span>
                  </td>
                  <td className="font-mono-mil text-[10px] text-green-700">{p.birthDate ?? "—"}</td>
                  <td className="font-mono-mil text-[10px] text-green-500">{p.email ?? "—"}</td>
                  <td className="font-mono-mil text-[10px] text-green-600">{p.mobilePhone ?? "—"}</td>
                  <td className="text-center">
                    <div className="flex gap-2 justify-center">
                      <button onClick={() => openEdit(p)} className="font-mono-mil text-[9px] text-green-600 hover:text-green-400">[EDIT]</button>
                      <button onClick={() => handleDelete(p.id)} className="font-mono-mil text-[9px] text-red-700 hover:text-red-400">[DEL]</button>
                    </div>
                  </td>
                </tr>
              ))}
              {persons.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-green-800 font-mono-mil text-xs">
                    NENHUMA PESSOA ENCONTRADA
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
          <div className="mil-card p-6 w-full max-w-lg angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">
              {editing ? "EDITAR PESSOA" : "CADASTRAR PESSOA"}
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome Completo *</label>
                <input className="mil-input w-full" value={form.fullName ?? ""} onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))} placeholder="NOME COMPLETO" />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nome Social</label>
                <input className="mil-input w-full" value={form.socialName ?? ""} onChange={e => setForm(f => ({ ...f, socialName: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">CPF</label>
                  <input className="mil-input w-full font-mono-mil" value={form.cpf ?? ""} onChange={e => setForm(f => ({ ...f, cpf: e.target.value }))} placeholder="00000000000" maxLength={11} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Sexo</label>
                  <select className="mil-input w-full" value={form.sex ?? "NAO_INFORMADO"} onChange={e => setForm(f => ({ ...f, sex: e.target.value as Person["sex"] }))}>
                    <option value="M">Masculino</option>
                    <option value="F">Feminino</option>
                    <option value="OUTRO">Outro</option>
                    <option value="NAO_INFORMADO">Não Informado</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Nascimento</label>
                  <input type="date" className="mil-input w-full" value={form.birthDate ?? ""} onChange={e => setForm(f => ({ ...f, birthDate: e.target.value }))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Telefone</label>
                  <input className="mil-input w-full font-mono-mil" value={form.mobilePhone ?? ""} onChange={e => setForm(f => ({ ...f, mobilePhone: e.target.value }))} placeholder="+55 11 99999-9999" />
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">E-mail</label>
                <input type="email" className="mil-input w-full font-mono-mil" value={form.email ?? ""} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="contato@email.com" />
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
