import { useEffect, useState } from "react";
import { ROLE_LABELS, ROLE_COLORS, type UserRole } from "../lib/auth";
import { authClient } from "../lib/auth";

function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDate = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleDateString("pt-BR") : "—"; };

interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: number;
  lastLoginAt?: number;
}

const ROLE_DESC: Record<UserRole, string> = {
  SUPERADMIN: "Acesso total ao sistema, incluindo gestão de usuários e configurações críticas",
  ADMIN: "Acesso a CRUDs principais, logs e dashboards. Sem gestão de usuários.",
  ANALISTA: "Acesso a pesquisas eleitorais e dashboards. Leitura de candidatos e partidos.",
  OPERADOR: "Acesso operacional: candidatos, pessoas, partidos. Sem acesso a logs.",
  VISUALIZADOR: "Acesso somente leitura a dashboards e pesquisas.",
};

export default function Usuarios() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const { data: session } = authClient.useSession();

  const fetchUsers = async () => {
    setLoading(true);
    const r = await fetch("/api/users");
    if (r.ok) setUsers(await r.json());
    setLoading(false);
  };

  useEffect(() => { fetchUsers(); }, []);

  const handleRoleChange = async (userId: string, role: UserRole) => {
    await fetch(`/api/users/${userId}/role`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    fetchUsers();
  };

  const handleToggleActive = async (userId: string, active: boolean) => {
    await fetch(`/api/users/${userId}/toggle-active`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    });
    fetchUsers();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-rajdhani text-2xl font-bold text-green-400">◑ GESTÃO DE PESSOAL</h1>
        <p className="font-mono-mil text-[11px] text-green-700">
          CONTROLE DE ACESSO — {users.length} OPERATIVOS CADASTRADOS
        </p>
      </div>

      {/* Role descriptions */}
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {(Object.entries(ROLE_LABELS) as [UserRole, string][]).map(([role, label]) => (
          <div key={role} className="mil-card p-3">
            <div className={`font-rajdhani font-bold text-sm ${ROLE_COLORS[role]} mb-1`}>{label}</div>
            <div className="font-mono-mil text-[9px] text-green-700 leading-relaxed">{ROLE_DESC[role]}</div>
            <div className="mt-2 font-mono-mil text-[10px] text-green-600">
              {users.filter(u => u.role === role).length} operativo(s)
            </div>
          </div>
        ))}
      </div>

      {/* Users table */}
      <div className="mil-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full mil-table">
            <thead>
              <tr>
                <th className="text-left">Operativo</th>
                <th className="text-left">E-mail</th>
                <th className="text-left">Patente</th>
                <th className="text-center">Status</th>
                <th className="text-left">Cadastro</th>
                <th className="text-left">Último Acesso</th>
                <th className="text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => {
                const isMe = session?.user?.id === u.id;
                return (
                  <tr key={u.id} className={isMe ? "bg-green-900/10" : ""}>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 border border-green-800 flex items-center justify-center">
                          <span className="font-rajdhani font-bold text-xs text-green-500">
                            {u.name.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <div className="font-rajdhani font-bold text-sm text-green-300">
                            {u.name}
                            {isMe && <span className="ml-2 font-mono-mil text-[9px] text-green-700">[você]</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="font-mono-mil text-[10px] text-green-500">{u.email}</td>
                    <td>
                      {isMe ? (
                        <span className={`rank-badge text-[9px] ${ROLE_COLORS[u.role]}`}>
                          {ROLE_LABELS[u.role]}
                        </span>
                      ) : (
                        <select
                          className="mil-input py-1 text-[10px]"
                          value={u.role}
                          onChange={e => handleRoleChange(u.id, e.target.value as UserRole)}
                        >
                          {(Object.entries(ROLE_LABELS) as [UserRole, string][]).map(([r, l]) => (
                            <option key={r} value={r}>{l}</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="text-center">
                      {isMe ? (
                        <span className="status-dot online" />
                      ) : (
                        <button
                          onClick={() => handleToggleActive(u.id, !u.active)}
                          className="flex items-center gap-1.5 mx-auto"
                        >
                          <div className={`status-dot ${u.active ? "online" : "offline"}`} />
                          <span className={`font-mono-mil text-[9px] ${u.active ? "text-green-500" : "text-gray-600"}`}>
                            {u.active ? "ATIVO" : "INATIVO"}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="font-mono-mil text-[10px] text-green-700">
                      {fmtDate(u.createdAt)}
                    </td>
                    <td className="font-mono-mil text-[10px] text-green-700">
                      {fmtDate(u.lastLoginAt)}
                    </td>
                    <td className="text-center">
                      {!isMe && (
                        <button
                          onClick={() => handleToggleActive(u.id, !u.active)}
                          className={`font-mono-mil text-[9px] ${u.active ? "text-red-700 hover:text-red-400" : "text-green-700 hover:text-green-400"}`}
                        >
                          [{u.active ? "DESATIVAR" : "ATIVAR"}]
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-green-800 font-mono-mil text-xs">
                    {loading ? "CARREGANDO..." : "NENHUM USUÁRIO ENCONTRADO"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Access matrix */}
      <div className="mil-card p-4">
        <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">
          MATRIZ DE ACESSO POR PATENTE
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full mil-table text-[10px]">
            <thead>
              <tr>
                <th className="text-left">Recurso</th>
                {(Object.values(ROLE_LABELS) as string[]).map(l => (
                  <th key={l} className="text-center">{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ["Dashboard", true, true, true, true, true],
                ["Pesquisas (leitura)", true, true, true, true, true],
                ["Pesquisas (escrita)", true, true, true, false, false],
                ["Candidatos (leitura)", true, true, true, true, true],
                ["Candidatos (escrita)", true, true, false, true, false],
                ["Partidos (escrita)", true, true, false, true, false],
                ["Eleições (escrita)", true, true, false, false, false],
                ["Casos Jurídicos", true, true, true, false, false],
                ["Gestão de Usuários", true, false, false, false, false],
                ["Logs de Auditoria", true, true, false, false, false],
                ["Exclusões", true, false, false, false, false],
              ].map(([resource, ...access], i) => (
                <tr key={i}>
                  <td className="font-rajdhani font-semibold text-green-300">{resource as string}</td>
                  {(access as boolean[]).map((a, j) => (
                    <td key={j} className="text-center">
                      <span className={a ? "text-green-400" : "text-green-900"}>{a ? "✓" : "✗"}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
