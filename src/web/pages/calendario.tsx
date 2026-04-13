import { useEffect, useState } from "react";

const parseDateStr = (str?: string | null): Date | null => {
  if (!str) return null;
  const d = new Date(str + "T12:00:00");
  return isNaN(d.getTime()) ? null : d;
};
const fmtDateStr = (str?: string | null) => {
  const d = parseDateStr(str);
  return d ? d.toLocaleDateString("pt-BR") : "—";
};

interface CalendarEvent {
  id: string;
  eventDate: string;
  title: string;
  description?: string;
  category: string;
  isDeadline?: boolean;
  legalBasis?: string;
}

const CATEGORY_COLORS: Record<string, string> = {
  CADASTRO: "#60a5fa",
  FILIACAO: "#a78bfa",
  CONVENCAO: "#34d399",
  REGISTRO: "#fbbf24",
  CAMPANHA: "#f97316",
  VOTACAO: "#4ade80",
  APURACAO: "#22d3ee",
  CONTAS: "#fb923c",
  DIPLOMACAO: "#e879f9",
};

const CATEGORY_ICONS: Record<string, string> = {
  CADASTRO: "◉",
  FILIACAO: "◑",
  CONVENCAO: "⬠",
  REGISTRO: "▣",
  CAMPANHA: "◈",
  VOTACAO: "⬡",
  APURACAO: "◇",
  CONTAS: "◫",
  DIPLOMACAO: "★",
};

export default function Calendario() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Partial<CalendarEvent>>({ category: "VOTACAO", isDeadline: false });
  const [filterCat, setFilterCat] = useState("ALL");
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);

  const fetchEvents = async () => {
    const r = await fetch("/api/calendar");
    setEvents(await r.json());
  };

  useEffect(() => { fetchEvents(); }, []);

  const handleCreate = async () => {
    await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, electionCycleId: "ec2026" }),
    });
    setShowForm(false);
    setForm({ category: "VOTACAO", isDeadline: false });
    fetchEvents();
  };

  const filtered = events
    .filter(e => filterCat === "ALL" || e.category === filterCat)
    .filter(e => selectedMonth === null || ( parseDateStr(e.eventDate)?.getMonth() ?? -2) + 1 === selectedMonth);

  const groupByMonth = (evts: CalendarEvent[]) => {
    const groups: Record<number, CalendarEvent[]> = {};
    evts.forEach(e => {
      const month = ( parseDateStr(e.eventDate)?.getMonth() ?? -2) + 1;
      if (!groups[month]) groups[month] = [];
      groups[month].push(e);
    });
    return Object.entries(groups)
      .map(([month, evts]) => ({ month: Number(month), events: evts }))
      .sort((a, b) => a.month - b.month);
  };

  const monthName = (m: number) => new Date(2026, m - 1, 1).toLocaleString("pt-BR", { month: "long" }).toUpperCase();

  const today = new Date().toISOString().split("T")[0];
  const upcomingDeadlines = events
    .filter(e => e.isDeadline && e.eventDate >= today)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    .slice(0, 5);

  const daysUntil = (dateStr: string) => {
    const diff = new Date(dateStr).getTime() - new Date().getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-rajdhani text-2xl font-bold text-green-400">◫ CRONOGRAMA DE MISSÃO</h1>
          <p className="font-mono-mil text-[11px] text-green-700">
            CALENDÁRIO ELEITORAL 2026 — {events.length} EVENTOS REGISTRADOS
          </p>
        </div>
        <button onClick={() => setShowForm(true)} className="mil-btn">+ NOVO EVENTO</button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        {/* Left sidebar */}
        <div className="space-y-4">
          {/* Upcoming deadlines */}
          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-red-400 mb-3">⚠ PRAZOS CRÍTICOS</h3>
            <div className="space-y-2">
              {upcomingDeadlines.map(e => {
                const days = daysUntil(e.eventDate);
                return (
                  <div key={e.id} className={`p-2 border-l-2 ${days <= 30 ? "border-l-red-500 bg-red-900/10" : "border-l-amber-500 bg-amber-900/10"}`}>
                    <div className="font-mono-mil text-[10px] text-green-400 truncate">{e.title}</div>
                    <div className="flex items-center justify-between mt-1">
                      <span className="font-mono-mil text-[9px] text-green-700">
                        {fmtDateStr(e.eventDate)}
                      </span>
                      <span className={`font-rajdhani font-bold text-xs ${days <= 30 ? "text-red-400" : "text-amber-400"}`}>
                        D-{days}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Category filter */}
          <div className="mil-card p-4">
            <h3 className="font-rajdhani font-bold text-sm text-green-400 mb-3">FILTRAR POR FASE</h3>
            <div className="space-y-1">
              <button
                onClick={() => setFilterCat("ALL")}
                className={`w-full text-left nav-item ${filterCat === "ALL" ? "active" : ""}`}
              >
                <span>◆</span> TODAS
              </button>
              {Object.entries(CATEGORY_COLORS).map(([cat, color]) => (
                <button
                  key={cat}
                  onClick={() => setFilterCat(cat)}
                  className={`w-full text-left nav-item ${filterCat === cat ? "active" : ""}`}
                >
                  <span style={{ color }}>{CATEGORY_ICONS[cat]}</span> {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Timeline */}
        <div className="xl:col-span-3 space-y-4">
          {/* Month selector */}
          <div className="flex gap-1.5 flex-wrap">
            <button
              onClick={() => setSelectedMonth(null)}
              className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1 border transition-all ${
                selectedMonth === null ? "border-green-500 bg-green-900/30 text-green-400" : "border-green-900/40 text-green-800"
              }`}
            >
              TODOS
            </button>
            {[1,2,3,4,5,6,7,8,9,10,11,12].map(m => (
              <button
                key={m}
                onClick={() => setSelectedMonth(m === selectedMonth ? null : m)}
                className={`font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1 border transition-all ${
                  selectedMonth === m ? "border-amber-500 bg-amber-900/20 text-amber-400" : "border-green-900/40 text-green-800"
                }`}
              >
                {monthName(m).slice(0, 3)}
              </button>
            ))}
          </div>

          {groupByMonth(filtered).map(({ month, events: monthEvents }) => (
            <div key={month}>
              <div className="flex items-center gap-3 mb-3">
                <span className="font-rajdhani font-bold text-lg text-amber-400">{monthName(month)}</span>
                <span className="font-mono-mil text-[10px] text-green-700">2026</span>
                <div className="flex-1 h-px bg-green-900/30" />
                <span className="font-mono-mil text-[10px] text-green-700">{monthEvents.length} eventos</span>
              </div>
              <div className="space-y-2 ml-4">
                {monthEvents.map(event => (
                  <div
                    key={event.id}
                    className={`p-3 border ${
                      event.isDeadline
                        ? "border-l-2 border-l-red-500 border-r-0 border-t border-b border-red-900/30 bg-red-900/05"
                        : "border-green-900/20"
                    } relative`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="text-center flex-shrink-0 w-12">
                        <div className="font-rajdhani font-bold text-xl text-amber-400">
                          {(parseDateStr(event.eventDate)?.getDate() ?? 0).toString().padStart(2, "0")}
                        </div>
                        {event.isDeadline && (
                          <span className="font-mono-mil text-[8px] text-red-400">PRAZO</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="rank-badge text-[8px]"
                            style={{ color: CATEGORY_COLORS[event.category], borderColor: CATEGORY_COLORS[event.category] + "60" }}
                          >
                            {CATEGORY_ICONS[event.category]} {event.category}
                          </span>
                          {event.isDeadline && (
                            <span className="rank-badge text-[8px] text-red-400 border-red-700">
                              ⚠ DEADLINE
                            </span>
                          )}
                        </div>
                        <h4 className="font-rajdhani font-bold text-sm text-green-300 mt-1">{event.title}</h4>
                        {event.description && (
                          <p className="font-mono-mil text-[10px] text-green-700 mt-1 leading-relaxed">{event.description}</p>
                        )}
                        {event.legalBasis && (
                          <p className="font-mono-mil text-[9px] text-green-800 mt-1">Base: {event.legalBasis}</p>
                        )}
                      </div>
                      <div className="flex-shrink-0">
                        {event.eventDate >= today && (
                          <span className={`font-rajdhani font-bold text-sm ${daysUntil(event.eventDate) <= 30 ? "text-red-400" : "text-green-600"}`}>
                            D-{daysUntil(event.eventDate)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="mil-card p-12 text-center">
              <p className="font-mono-mil text-xs text-green-800">NENHUM EVENTO ENCONTRADO</p>
            </div>
          )}
        </div>
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-md angled-card">
            <h2 className="font-rajdhani font-bold text-lg text-green-400 mb-4">NOVO EVENTO NO CALENDÁRIO</h2>
            <div className="space-y-3">
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Título *</label>
                <input className="mil-input w-full" value={form.title ?? ""} onChange={e => setForm(f => ({...f, title: e.target.value}))} />
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Descrição</label>
                <textarea className="mil-input w-full" rows={3} value={form.description ?? ""} onChange={e => setForm(f => ({...f, description: e.target.value}))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Data *</label>
                  <input type="date" className="mil-input w-full" value={form.eventDate ?? ""} onChange={e => setForm(f => ({...f, eventDate: e.target.value}))} />
                </div>
                <div>
                  <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Categoria</label>
                  <select className="mil-input w-full" value={form.category ?? "VOTACAO"} onChange={e => setForm(f => ({...f, category: e.target.value}))}>
                    {Object.keys(CATEGORY_COLORS).map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">Base Legal</label>
                <input className="mil-input w-full" value={form.legalBasis ?? ""} onChange={e => setForm(f => ({...f, legalBasis: e.target.value}))} placeholder="Art. 77 CF" />
              </div>
              <div className="flex items-center gap-3">
                <input type="checkbox" id="isDeadline" checked={form.isDeadline ?? false} onChange={e => setForm(f => ({...f, isDeadline: e.target.checked}))} className="accent-green-500" />
                <label htmlFor="isDeadline" className="font-rajdhani text-[11px] text-green-500 tracking-widest uppercase">É um prazo crítico</label>
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={handleCreate} className="mil-btn flex-1">ADICIONAR</button>
              <button onClick={() => setShowForm(false)} className="mil-btn flex-1 border-red-700 text-red-400">CANCELAR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
