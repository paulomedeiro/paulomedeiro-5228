import { useEffect, useState } from "react";
import { useRefreshInterval } from "../lib/refresh-context";

function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDateTime = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleString("pt-BR") : "—"; };
const fmtTime = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleTimeString("pt-BR") : "—"; };

interface AuditLog {
  id: string;
  userId?: string;
  userEmail?: string;
  action: string;
  entity: string;
  entityId?: string;
  details?: string;
  ipAddress?: string;
  severity: "INFO" | "WARNING" | "CRITICAL" | "ERROR";
  createdAt: number;
}

const SEVERITY_COLORS: Record<string, string> = {
  INFO: "#4ade80",
  WARNING: "#fbbf24",
  CRITICAL: "#dc2626",
  ERROR: "#f87171",
};

const SEVERITY_BG: Record<string, string> = {
  INFO: "rgba(74,222,128,0.05)",
  WARNING: "rgba(251,191,36,0.05)",
  CRITICAL: "rgba(220,38,38,0.08)",
  ERROR: "rgba(248,113,113,0.08)",
};

const ACTION_ICONS: Record<string, string> = {
  CREATE: "▲",
  UPDATE: "◈",
  DELETE: "▼",
  UPDATE_ROLE: "◑",
  TOGGLE_ACTIVE: "◉",
};

export default function Logs() {
  const { refreshInterval } = useRefreshInterval();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterSeverity, setFilterSeverity] = useState("ALL");
  const [filterAction, setFilterAction] = useState("ALL");
  const [filterEntity, setFilterEntity] = useState("ALL");
  const [search, setSearch] = useState("");
  const [lastUpdate, setLastUpdate] = useState(new Date());

  const fetchLogs = async () => {
    setLoading(true);
    const r = await fetch("/api/audit-logs");
    if (r.ok) {
      setLogs(await r.json());
      setLastUpdate(new Date());
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  useEffect(() => {
    if (refreshInterval === 0) return;
    const interval = setInterval(fetchLogs, refreshInterval);
    return () => clearInterval(interval);
  }, [refreshInterval]);

  const entities = [...new Set(logs.map(l => l.entity))].sort();
  const actions = [...new Set(logs.map(l => l.action))].sort();

  const filtered = logs.filter(l => {
    if (filterSeverity !== "ALL" && l.severity !== filterSeverity) return false;
    if (filterAction !== "ALL" && l.action !== filterAction) return false;
    if (filterEntity !== "ALL" && l.entity !== filterEntity) return false;
    if (search && !l.userEmail?.includes(search) && !l.entity.includes(search) && !l.action.includes(search)) return false;
    return true;
  });

  const stats = {
    total: logs.length,
    info: logs.filter(l => l.severity === "INFO").length,
    warning: logs.filter(l => l.severity === "WARNING").length,
    critical: logs.filter(l => l.severity === "CRITICAL").length,
    error: logs.filter(l => l.severity === "ERROR").length,
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">▣ REGISTRO DE OPERAÇÕES</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            AUDIT LOG — {logs.length} ENTRADAS — ATZ: {lastUpdate.toLocaleTimeString("pt-BR")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={fetchLogs} className="mil-btn">
            ↻ ATUALIZAR
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-5 gap-2">
        {[
          { label: "Total", count: stats.total, color: "#b8d4b8" },
          { label: "Info", count: stats.info, color: "#4ade80" },
          { label: "Warning", count: stats.warning, color: "#fbbf24" },
          { label: "Critical", count: stats.critical, color: "#dc2626" },
          { label: "Error", count: stats.error, color: "#f87171" },
        ].map(s => (
          <div key={s.label} className="mil-card p-3">
            <div className="font-rajdhani font-bold text-2xl" style={{ color: s.color }}>{s.count}</div>
            <div className="font-mono-mil text-[10px] text-green-700">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <input
          className="mil-input max-w-xs"
          placeholder="BUSCAR..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select className="mil-input" value={filterSeverity} onChange={e => setFilterSeverity(e.target.value)}>
          <option value="ALL">SEVERIDADE: TODAS</option>
          {["INFO","WARNING","CRITICAL","ERROR"].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="mil-input" value={filterAction} onChange={e => setFilterAction(e.target.value)}>
          <option value="ALL">AÇÃO: TODAS</option>
          {actions.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <select className="mil-input" value={filterEntity} onChange={e => setFilterEntity(e.target.value)}>
          <option value="ALL">ENTIDADE: TODAS</option>
          {entities.map(e => <option key={e} value={e}>{e}</option>)}
        </select>
        <span className="font-mono-mil text-[10px] text-green-700">
          {filtered.length} / {logs.length} registros
        </span>
      </div>

      {/* Log table */}
      <div className="mil-card overflow-hidden">
        <div className="overflow-x-auto max-h-[calc(100vh-380px)] overflow-y-auto">
          <table className="w-full mil-table">
            <thead className="sticky top-0 bg-[#0a0f0a] z-10">
              <tr>
                <th className="text-left">Timestamp</th>
                <th className="text-center">Sev.</th>
                <th className="text-left">Ação</th>
                <th className="text-left">Entidade</th>
                <th className="text-left">Operativo</th>
                <th className="text-left">IP</th>
                <th className="text-left">Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(log => (
                <tr key={log.id} style={{ background: SEVERITY_BG[log.severity] }}>
                  <td className="font-mono-mil text-[10px] whitespace-nowrap">
                    {fmtDateTime(log.createdAt)}
                  </td>
                  <td className="text-center">
                    <div
                      className="status-dot mx-auto"
                      style={{ background: SEVERITY_COLORS[log.severity], boxShadow: `0 0 5px ${SEVERITY_COLORS[log.severity]}` }}
                    />
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <span style={{ color: SEVERITY_COLORS[log.severity] }}>{ACTION_ICONS[log.action] ?? "◆"}</span>
                      <span className="font-rajdhani font-bold text-xs text-green-300">{log.action}</span>
                    </div>
                  </td>
                  <td>
                    <span className="rank-badge text-[8px] text-blue-400 border-blue-800">{log.entity}</span>
                    {log.entityId && <div className="font-mono-mil text-[9px] text-green-800 mt-0.5 truncate max-w-24">{log.entityId}</div>}
                  </td>
                  <td className="font-mono-mil text-[10px] text-green-500">{log.userEmail ?? "—"}</td>
                  <td className="font-mono-mil text-[10px] text-green-700">{log.ipAddress ?? "—"}</td>
                  <td className="font-mono-mil text-[10px] text-green-700 max-w-48">
                    {log.details ? (
                      <span className="truncate block max-w-44" title={log.details}>{log.details}</span>
                    ) : "—"}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-green-800 font-mono-mil text-xs">
                    {loading ? "CARREGANDO REGISTROS..." : "NENHUM REGISTRO ENCONTRADO"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live feed */}
      <div className="mil-card p-3">
        <div className="flex items-center gap-2 mb-2">
          <span className="status-dot online" />
          <span className="font-rajdhani font-bold text-xs text-green-400 tracking-widest">FEED EM TEMPO REAL</span>
          <span className="font-mono-mil text-[9px] text-green-700">(últimas 5 operações)</span>
        </div>
        <div className="space-y-1">
          {logs.slice(0, 5).map(log => (
            <div key={log.id} className="flex items-center gap-2 font-mono-mil text-[10px]">
              <span className="text-green-800">{fmtTime(log.createdAt)}</span>
              <span style={{ color: SEVERITY_COLORS[log.severity] }}>[{log.severity}]</span>
              <span className="text-green-600">{log.userEmail ?? "sistema"}</span>
              <span className="text-green-800">→</span>
              <span className="text-green-400">{log.action}</span>
              <span className="text-green-700">on</span>
              <span className="text-green-500">{log.entity}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
