import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { authClient, ROLE_LABELS, ROLE_COLORS } from "../../lib/auth";
import { useRefreshInterval } from "../../lib/refresh-context";

const navGroups = [
  {
    label: "COMANDO",
    items: [
      { path: "/", label: "Central de Operações", icon: "⬡", desc: "Dashboard" },
    ],
  },
  {
    label: "INTELIGÊNCIA",
    items: [
      { path: "/pesquisas", label: "Intel de Pesquisas", icon: "◈", desc: "Pesquisas Eleitorais" },
      { path: "/intel-brasil", label: "Intel Brasil", icon: "⬡", desc: "Intel Brasil — Mapa Político" },
      { path: "/cenarios", label: "Análise de Cenários", icon: "◎", desc: "Cenários Eleitorais" },
      { path: "/simulador", label: "Simulador IA", icon: "⟁", desc: "Simulador Eleitoral IA" },
      { path: "/fakenews", label: "Fake News", icon: "⚠", desc: "Fake News & Desinformação" },
      { path: "/influenciadores", label: "Influenciadores", icon: "◉", desc: "Monitoramento de Influenciadores Digitais" },
      { path: "/rede", label: "Rede de Inteligência", icon: "⬡", desc: "Grafo de Relacionamentos" },
      { path: "/candidatos", label: "Perfis de Campo", icon: "◉", desc: "Candidatos" },
      { path: "/pessoas", label: "Banco de Pessoas", icon: "◑", desc: "Pessoas" },
    ],
  },
  {
    label: "OPERAÇÕES",
    items: [
      { path: "/partidos", label: "Unidades Táticas", icon: "⬠", desc: "Partidos" },
      { path: "/eleicoes", label: "Teatro de Operações", icon: "◇", desc: "Eleições" },
      { path: "/ciclos", label: "Ciclos Eleitorais", icon: "◆", desc: "Ciclos Eleitorais" },
    ],
  },
  {
    label: "CONTROLE",
    items: [
      { path: "/calendario", label: "Cronograma de Missão", icon: "◫", desc: "Calendário 2026" },
      { path: "/juridico", label: "Contencioso Jurídico", icon: "⚖", desc: "Jurídico" },
    ],
  },
  {
    label: "ADMINISTRAÇÃO",
    items: [
      { path: "/configuracoes", label: "Configurações", icon: "⚙", desc: "Configurações" },
      { path: "/modelos", label: "Modelos", icon: "◧", desc: "Modelos de Documentos", adminOnly: true },
      { path: "/usuarios", label: "Gestão de Pessoal", icon: "◑", desc: "Usuários", adminOnly: true },
      { path: "/logs", label: "Registro de Ops.", icon: "▣", desc: "Audit Logs", adminOnly: true },
    ],
  },
];

interface ShellProps {
  children: React.ReactNode;
  user: { name: string; email: string; role?: string } | null;
}

export function Shell({ children, user }: ShellProps) {
  const [location] = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [time, setTime] = useState(new Date());
  const [alerts, setAlerts] = useState(0);
  const { refreshInterval } = useRefreshInterval();

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    // Carga inicial de alertas — sempre
    fetch("/api/dashboard/stats")
      .then(r => r.json())
      .then(data => setAlerts(data.unreadAlerts ?? 0))
      .catch(() => {});

    // Polling de alertas só quando auto-refresh está ativo (não OFF)
    if (refreshInterval === 0) return;
    const interval = setInterval(() => {
      fetch("/api/dashboard/stats")
        .then(r => r.json())
        .then(data => setAlerts(data.unreadAlerts ?? 0))
        .catch(() => {});
    }, Math.max(30000, refreshInterval));
    return () => clearInterval(interval);
  }, [refreshInterval]);

  const role = user?.role as keyof typeof ROLE_LABELS | undefined;
  const isAdmin = ["SUPERADMIN", "ADMIN"].includes(user?.role ?? "");

  const handleSignOut = async () => {
    await authClient.signOut();
    window.location.href = "/sign-in";
  };

  const currentDesc = navGroups
    .flatMap(g => g.items)
    .find(i => i.path === location)?.desc ?? "OPERAÇÕES";

  return (
    <div className="min-h-screen bg-[#080d08] flex overflow-hidden">
      {/* Sidebar */}
      <aside
        className={`${sidebarOpen ? "w-56" : "w-14"} flex-shrink-0 bg-[#080d08] border-r border-green-900/30 flex flex-col transition-all duration-200 relative z-20`}
        style={{ boxShadow: "2px 0 20px rgba(0,0,0,0.5)" }}
      >
        {/* Logo */}
        <div className="h-14 flex items-center gap-2 px-3 border-b border-green-900/30 bg-[#0a100a]">
          <div className="w-8 h-8 border border-green-600/60 flex items-center justify-center flex-shrink-0 relative">
            <div className="w-3 h-3 bg-green-500/20 border border-green-500 rotate-45 mil-pulse" />
            <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-green-400" />
          </div>
          {sidebarOpen && (
            <div>
              <div className="font-rajdhani font-bold text-lg text-green-400 tracking-widest leading-none text-glow-green">
                POLITIKOS
              </div>
              <div className="font-mono-mil text-[8px] text-green-800 tracking-widest">
                ELEIÇÕES 2026
              </div>
            </div>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="ml-auto text-green-800 hover:text-green-500 text-xs transition-colors"
          >
            {sidebarOpen ? "◀" : "▶"}
          </button>
        </div>

        {/* User info */}
        <div className={`px-3 py-2.5 border-b border-green-900/20 bg-[#0a100a] ${sidebarOpen ? "" : "px-2"}`}>
          {sidebarOpen ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="status-dot online flex-shrink-0" />
                <span className="font-mono-mil text-[10px] text-green-400 truncate">{user?.name}</span>
              </div>
              <div className="flex items-center gap-2">
                {role && (
                  <span className={`rank-badge text-[9px] ${ROLE_COLORS[role]}`}>
                    {ROLE_LABELS[role]}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex justify-center pt-1">
              <span className="status-dot online" />
            </div>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-2 overflow-y-auto">
          {navGroups.map(group => {
            if (group.adminOnly && !isAdmin) return null;
            const visibleItems = group.items.filter(item => !item.adminOnly || isAdmin);
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label} className="mb-2">
                {sidebarOpen && (
                  <div className="px-3 py-1 flex items-center gap-2">
                    <span className="font-mono-mil text-[8px] text-green-900 tracking-widest">{group.label}</span>
                    <div className="flex-1 h-px bg-green-900/30" />
                  </div>
                )}
                {visibleItems.map(item => (
                  <Link key={item.path} href={item.path}>
                    <a
                      className={`nav-item ${location === item.path ? "active" : ""} ${!sidebarOpen ? "justify-center px-0" : ""}`}
                      title={!sidebarOpen ? item.label : undefined}
                    >
                      <span className="text-sm flex-shrink-0">{item.icon}</span>
                      {sidebarOpen && (
                        <span className="truncate text-[11px]">{item.label}</span>
                      )}
                      {sidebarOpen && item.path === "/" && alerts > 0 && (
                        <span className="ml-auto bg-amber-500/90 text-black font-rajdhani font-bold text-[9px] px-1.5 py-0.5">
                          {alerts}
                        </span>
                      )}
                    </a>
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>

        {/* Sign out */}
        <div className="border-t border-green-900/30 p-2 bg-[#080d08]">
          <button
            onClick={handleSignOut}
            className={`w-full nav-item justify-center text-red-800 hover:text-red-400 hover:bg-red-900/10 hover:border-l-red-600 ${!sidebarOpen ? "px-0" : ""}`}
          >
            <span>⏻</span>
            {sidebarOpen && <span className="text-[11px]">DESCONECTAR</span>}
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="h-12 bg-[#0a100a] border-b border-green-900/30 flex items-center px-4 gap-4 flex-shrink-0">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2">
            <span className="font-mono-mil text-[9px] text-green-800">SETOR</span>
            <span className="text-green-800">//</span>
            <span className="font-rajdhani font-bold text-sm text-green-400 uppercase tracking-widest">
              {currentDesc}
            </span>
          </div>

          <div className="flex-1" />

          {/* Real-time clock */}
          <div className="hidden sm:flex items-center gap-2 font-mono-mil text-[11px] text-green-700 tabular-nums">
            <span className="status-dot online" />
            {time.toLocaleDateString("pt-BR")} {time.toLocaleTimeString("pt-BR")}
          </div>

          {/* Alerts indicator */}
          <div className="relative flex items-center gap-1.5">
            <button className={`font-rajdhani text-xs transition-colors ${alerts > 0 ? "text-amber-400 mil-pulse" : "text-green-800"}`}>
              ◉
            </button>
            {alerts > 0 && (
              <span className="font-mono-mil text-[9px] text-amber-400">
                {alerts} ALERTA{alerts > 1 ? "S" : ""}
              </span>
            )}
          </div>

          {/* Separator */}
          <div className="h-4 w-px bg-green-900/40" />

          {/* User badge */}
          <div className="flex items-center gap-1.5">
            {role && (
              <span className={`font-rajdhani font-bold text-[10px] tracking-widest ${ROLE_COLORS[role]}`}>
                {ROLE_LABELS[role]}
              </span>
            )}
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto mil-grid-bg p-4 md:p-5">
          {children}
        </main>

        {/* Status bar */}
        <footer className="h-7 bg-[#080d08] border-t border-green-900/20 flex items-center px-4 gap-4 flex-shrink-0 overflow-hidden">
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="status-dot online" style={{ width: 5, height: 5 }} />
            <span className="font-mono-mil text-[9px] text-green-900 whitespace-nowrap">SISTEMA OPERACIONAL</span>
          </div>
          <span className="font-mono-mil text-[9px] text-green-900 whitespace-nowrap flex-shrink-0">POLITIKOS v2.6.0</span>
          <div className="flex-1" />
          <span className="font-mono-mil text-[9px] text-green-900 whitespace-nowrap flex-shrink-0">1° TURNO: 04.OUT.2026</span>
          <span className="font-mono-mil text-[9px] text-green-900/40 flex-shrink-0">◆</span>
          <span className="font-mono-mil text-[9px] text-green-900 whitespace-nowrap flex-shrink-0">2° TURNO: 25.OUT.2026</span>
        </footer>
      </div>
    </div>
  );
}
