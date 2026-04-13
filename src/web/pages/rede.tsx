import { useEffect, useRef, useState, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// ─── tipos ────────────────────────────────────────────────────────────────────

interface GraphNode {
  id: string;
  label: string;
  type: string;
  color: string;
  meta?: Record<string, unknown>;
  // force-graph runtime fields
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

interface GraphEdge {
  source: string | GraphNode;
  target: string | GraphNode;
  label: string;
  color?: string;
}

interface GraphData {
  nodes: GraphNode[];
  links: GraphEdge[];
}

// ─── constantes ───────────────────────────────────────────────────────────────

const NODE_TYPE_LABELS: Record<string, string> = {
  person: "Pessoa",
  party: "Partido",
  candidacy: "Candidatura",
  election: "Eleição",
  fake_news: "Fake News",
  legal_case: "Caso Jurídico",
  coalition: "Coligação",
  federation: "Federação",
  donation: "Doação",
  politician: "Político",
};

const NODE_TYPE_ICONS: Record<string, string> = {
  person: "◉",
  party: "⬠",
  candidacy: "◈",
  election: "◇",
  fake_news: "⚠",
  legal_case: "⚖",
  coalition: "◆",
  federation: "⬡",
  donation: "$",
  politician: "★",
};

const ALL_TYPES = Object.keys(NODE_TYPE_LABELS);

// ─── análise determinística de anomalias ──────────────────────────────────────

interface Alert {
  level: "critical" | "warning" | "info";
  title: string;
  desc: string;
}

function analyzeGraph(nodes: GraphNode[], edges: GraphEdge[]): Alert[] {
  const alerts: Alert[] = [];

  const getNodeId = (n: string | GraphNode) => typeof n === "string" ? n : n.id;
  const getNode = (id: string | GraphNode) => nodes.find(n => n.id === getNodeId(id));

  // Grau de cada nó
  const degree: Record<string, number> = {};
  for (const e of edges) {
    const s = getNodeId(e.source);
    const t = getNodeId(e.target);
    degree[s] = (degree[s] ?? 0) + 1;
    degree[t] = (degree[t] ?? 0) + 1;
  }

  // 1. Hubs de influência (grau > 4)
  for (const node of nodes) {
    if ((degree[node.id] ?? 0) >= 4) {
      alerts.push({
        level: "info",
        title: `Hub de influência: ${node.label.slice(0, 40)}`,
        desc: `${degree[node.id]} conexões — nó central da rede com alto poder de articulação.`,
      });
    }
  }

  // 2. Pessoa envolvida em fake news E caso jurídico
  const personNodes = nodes.filter(n => n.type === "person");
  for (const p of personNodes) {
    const connected = edges
      .filter(e => getNodeId(e.source) === p.id || getNodeId(e.target) === p.id)
      .map(e => getNodeId(e.source) === p.id ? getNode(e.target) : getNode(e.source))
      .filter(Boolean) as GraphNode[];

    const hasFakeNews = connected.some(n => n.type === "fake_news");
    const hasLegal = connected.some(n => n.type === "legal_case");
    if (hasFakeNews && hasLegal) {
      alerts.push({
        level: "critical",
        title: `Conflito de interesse: ${p.label.slice(0, 40)}`,
        desc: "Pessoa simultaneamente envolvida em caso jurídico ativo e em fake news. Risco eleitoral crítico.",
      });
    }
  }

  // 3. Cluster de fake news (≥ 2 nós fake_news no grafo)
  const fakeNewsNodes = nodes.filter(n => n.type === "fake_news");
  if (fakeNewsNodes.length >= 2) {
    alerts.push({
      level: "warning",
      title: `Cluster de desinformação detectado`,
      desc: `${fakeNewsNodes.length} ocorrências de fake news conectadas nesta rede. Possível campanha coordenada.`,
    });
  }

  // 4. Múltiplos casos jurídicos
  const legalNodes = nodes.filter(n => n.type === "legal_case");
  if (legalNodes.length >= 2) {
    alerts.push({
      level: "warning",
      title: `Múltiplos casos jurídicos (${legalNodes.length})`,
      desc: "Rede com alto grau de litigiosidade eleitoral. Risco de inelegibilidade.",
    });
  }

  // 5. Doações múltiplas (≥ 3 nós donation)
  const donationNodes = nodes.filter(n => n.type === "donation");
  if (donationNodes.length >= 3) {
    alerts.push({
      level: "warning",
      title: `Padrão de financiamento complexo`,
      desc: `${donationNodes.length} doações mapeadas. Verificar se há doadores duplicados ou valores acima do limite legal.`,
    });
  }

  // 6. Nó partido isolado (sem pessoa conectada)
  const partyNodes = nodes.filter(n => n.type === "party");
  for (const party of partyNodes) {
    const hasPersonLink = edges.some(e => {
      const s = getNode(e.source);
      const t = getNode(e.target);
      return (s?.id === party.id && t?.type === "person") || (t?.id === party.id && s?.type === "person");
    });
    if (!hasPersonLink && nodes.length > 3) {
      alerts.push({
        level: "info",
        title: `Partido sem candidatos visíveis: ${party.label}`,
        desc: "Partido presente na rede sem candidatos/pessoas associadas neste contexto. Expanda para mais detalhes.",
      });
    }
  }

  return alerts;
}

// ─── componente principal ─────────────────────────────────────────────────────

export default function Rede() {
  const containerRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const graphRef = useRef<any>(null);
  // Pending graph data to apply once force-graph finishes async loading
  const pendingDataRef = useRef<{ nodes: GraphNode[]; links: GraphEdge[] } | null>(null);
  const fgReadyRef = useRef(false);

  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], links: [] });
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<GraphNode[]>([]);
  const [searching, setSearching] = useState(false);
  const [visibleTypes, setVisibleTypes] = useState<Set<string>>(new Set(ALL_TYPES));
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [showSearch, setShowSearch] = useState(true);
  const [expanding, setExpanding] = useState<string | null>(null);
  const [nodeCount, setNodeCount] = useState(0);
  const [edgeCount, setEdgeCount] = useState(0);
  const [debugLog, setDebugLog] = useState<string[]>([]);
  const dbg = (msg: string) => { console.log(msg); setDebugLog(prev => [...prev.slice(-20), msg]); };

  // ─── init force-graph ──────────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    dbg(`[REDE LOG-1] init useEffect disparou. containerRef: ${!!containerRef.current}`);
    if (!containerRef.current) return;

    import("force-graph").then(({ default: ForceGraph }) => {
      dbg(`[REDE LOG-2] force-graph importado. cancelled: ${cancelled} | containerRef: ${!!containerRef.current}`);
      if (cancelled || !containerRef.current) return;

      // Use getBoundingClientRect for reliable dimensions; fallback to window size
      const rect = containerRef.current.getBoundingClientRect();
      const w = rect.width > 0 ? rect.width : window.innerWidth - 260;
      const h = rect.height > 0 ? rect.height : window.innerHeight - 108;
      dbg(`[REDE LOG-3] containerRef dimensões: ${rect.width} x ${rect.height} → usando: ${w} x ${h}`);

      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const FG = ForceGraph as any;
        // Kapsule factory: FG() returns comp, comp(element) attaches to DOM
        const fg: any = FG()(containerRef.current);
        fg.backgroundColor("#080d08")
          .nodeId("id")
          .nodeLabel((n: GraphNode) => `${NODE_TYPE_ICONS[n.type] ?? "●"} ${n.label}\n[${NODE_TYPE_LABELS[n.type] ?? n.type}]`)
          .nodeColor((n: GraphNode) => n.color ?? "#22c55e")
          .nodeVal(4)
          // 'after' mode: force-graph draws circle first, we add label + ring on top.
          .nodeCanvasObjectMode(() => 'after')
          .nodeCanvasObject((node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
            const x = node.x ?? 0;
            const y = node.y ?? 0;

            // Selection ring — drawn over the default circle
            if (selectedNode?.id === node.id) {
              ctx.save();
              ctx.beginPath();
              ctx.arc(x, y, 9, 0, 2 * Math.PI);
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 1.5 / globalScale;
              ctx.stroke();
              ctx.restore();
            }

            // Label — only when zoomed in enough
            if (globalScale >= 0.6) {
              const label = node.label.slice(0, 24);
              const fontSize = Math.max(8, 12 / globalScale);
              ctx.save();
              ctx.font = `${fontSize}px monospace`;
              ctx.fillStyle = "rgba(134,239,172,0.9)";
              ctx.textAlign = "center";
              ctx.textBaseline = "top";
              ctx.fillText(label, x, y + 8);
              ctx.restore();
            }
          })
          .linkColor((e: GraphEdge) => e.color ?? "#2d6a4f")
          .linkLabel((e: GraphEdge) => e.label)
          .linkWidth(1.2)
          .linkDirectionalArrowLength(4)
          .linkDirectionalArrowRelPos(1)
          .linkDirectionalParticles(1)
          .linkDirectionalParticleWidth(1.5)
          .onNodeClick((node: GraphNode, event: MouseEvent) => {
            if (event.detail === 2) {
              expandNode(node);
            } else {
              setSelectedNode(node);
            }
          })
          .onBackgroundClick(() => setSelectedNode(null))
          .width(w)
          .height(h);

        if (cancelled) {
          dbg(`[REDE LOG-4] cancelled after FG init — skipping assignment`);
          return;
        }
        graphRef.current = fg;
        fgReadyRef.current = true;
        dbg(`[REDE LOG-4] ForceGraph criado OK. graphRef: ${!!graphRef.current}`);
        const canvases = containerRef.current?.querySelectorAll("canvas");
        dbg(`[REDE LOG-4b] canvas: ${canvases?.length} | size: ${canvases?.[0]?.width} x ${canvases?.[0]?.height}`);

        // Apply any data that arrived before FG finished loading
        if (pendingDataRef.current) {
          dbg(`[REDE LOG-5] PENDING DATA: aplicando ${pendingDataRef.current.nodes.length} nós`);
          fg.graphData(pendingDataRef.current);
          fg.nodeVal((n: GraphNode) => Math.max(3, ((n as any)._degree ?? 0) * 2 + 3));
          pendingDataRef.current = null;
          setTimeout(() => fg.zoomToFit(400, 80), 800);
        } else {
          dbg(`[REDE LOG-5] Sem pending data — dados chegarão pelo sync effect`);
        }
      } catch (err: any) {
        dbg(`[REDE LOG-ERR] ERRO ao criar ForceGraph: ${err?.message ?? String(err)}`);
        console.error("[REDE] ForceGraph init error:", err);
      }
    });

    return () => {
      cancelled = true;
      dbg(`[REDE LOG-6] CLEANUP — destruindo instância, graphRef.current: ${!!graphRef.current}`);
      try { graphRef.current?._destructor?.(); } catch { /* noop */ }
      graphRef.current = null;
      fgReadyRef.current = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── sync graph data ───────────────────────────────────────────────────────

  useEffect(() => {
    dbg(`[REDE LOG-7] sync effect. graphData.nodes: ${graphData.nodes.length} | graphRef: ${!!graphRef.current}`);

    const filteredNodes = graphData.nodes.filter(n => visibleTypes.has(n.type));
    const visibleIds = new Set(filteredNodes.map(n => n.id));
    const filteredLinks = graphData.links.filter(e => {
      const s = typeof e.source === "string" ? e.source : (e.source as GraphNode).id;
      const t = typeof e.target === "string" ? e.target : (e.target as GraphNode).id;
      return visibleIds.has(s) && visibleIds.has(t);
    });

    dbg(`[REDE LOG-7b] filteredNodes: ${filteredNodes.length} | filteredLinks: ${filteredLinks.length}`);

    // Compute degree for nodeVal
    const degreeMap: Record<string, number> = {};
    for (const e of filteredLinks) {
      const s = typeof e.source === "string" ? e.source : (e.source as GraphNode).id;
      const t = typeof e.target === "string" ? e.target : (e.target as GraphNode).id;
      degreeMap[s] = (degreeMap[s] ?? 0) + 1;
      degreeMap[t] = (degreeMap[t] ?? 0) + 1;
    }
    // Annotate nodes with _degree for nodeVal
    for (const n of filteredNodes) {
      (n as any)._degree = degreeMap[n.id] ?? 0;
    }

    const filtered = { nodes: filteredNodes, links: filteredLinks };

    if (!graphRef.current) {
      dbg(`[REDE LOG-10] graphRef NULL — salvando em pendingDataRef: ${filteredNodes.length} nós`);
      // FG not loaded yet — save for when the import() Promise resolves
      if (filteredNodes.length > 0) pendingDataRef.current = filtered;
      setNodeCount(filteredNodes.length);
      setEdgeCount(filteredLinks.length);
      setAlerts(analyzeGraph(filteredNodes, filteredLinks as GraphEdge[]));
      return;
    }

    dbg(`[REDE LOG-8] Chamando fg.graphData() com ${filteredNodes.length} nós e ${filteredLinks.length} links`);
    graphRef.current.graphData(filtered);
    graphRef.current.nodeVal((n: GraphNode) => Math.max(3, ((n as any)._degree ?? 0) * 2 + 3));
    setTimeout(() => {
      const internal = graphRef.current?.graphData();
      dbg(`[REDE LOG-8b] force-graph internal graphData() retorna: ${internal?.nodes?.length} nós, ${internal?.links?.length} links`);
      const canvases = containerRef.current?.querySelectorAll("canvas");
      dbg(`[REDE LOG-8c] canvas count: ${canvases?.length} | canvas[0] size: ${canvases?.[0]?.width} x ${canvases?.[0]?.height}`);
    }, 200);

    setNodeCount(filteredNodes.length);
    setEdgeCount(filteredLinks.length);

    // Run anomaly detection
    setAlerts(analyzeGraph(filteredNodes, filteredLinks as GraphEdge[]));
  }, [graphData, visibleTypes]);

  // ─── resize ───────────────────────────────────────────────────────────────

  useEffect(() => {
    const handleResize = () => {
      if (graphRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          graphRef.current.width(rect.width).height(rect.height);
        }
      }
    };
    window.addEventListener("resize", handleResize);
    // Also run once after mount to correct any 0-dimension init
    setTimeout(handleResize, 100);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // ─── search ───────────────────────────────────────────────────────────────

  useEffect(() => {
    if (search.length < 2) { setSearchResults([]); return; }
    const timer = setTimeout(async () => {
      setSearching(true);
      const r = await fetch(`/api/graph/search?q=${encodeURIComponent(search)}&types=person,party,candidacy,fake_news`);
      if (r.ok) setSearchResults(await r.json());
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // ─── load initial node ────────────────────────────────────────────────────

  const loadNode = useCallback(async (node: GraphNode) => {
    dbg(`[REDE LOG-9] loadNode clicado: ${node.id} | graphRef: ${!!graphRef.current}`);
    setShowSearch(false);
    setSearch("");
    setSearchResults([]);
    setExpanding(node.id);
    setAiAnalysis("");

    const [entityType, entityId] = node.id.split(":");
    const r = await fetch(`/api/graph/expand/${entityType}/${entityId}`);
    if (!r.ok) { dbg(`[REDE LOG-9] API falhou: ${r.status}`); setExpanding(null); return; }

    const { nodes, edges } = await r.json();
    dbg(`[REDE LOG-9b] API retornou: ${nodes.length} nós, ${edges.length} edges. graphRef: ${!!graphRef.current}`);
    setGraphData({ nodes, links: edges });

    setExpanding(null);

    // Zoom to fit after physics settles — use longer delay to ensure nodes are laid out
    setTimeout(() => {
      if (graphRef.current) graphRef.current.zoomToFit(400, 80);
    }, 800);
  }, []);

  // ─── expand node ──────────────────────────────────────────────────────────

  const expandNode = useCallback(async (node: GraphNode) => {
    if (!node.id.includes(":")) return;
    const [entityType, entityId] = node.id.split(":");
    setExpanding(node.id);

    const r = await fetch(`/api/graph/expand/${entityType}/${entityId}`);
    if (!r.ok) { setExpanding(null); return; }

    const { nodes: newNodes, edges: newEdges } = await r.json();

    setGraphData(prev => {
      const existingIds = new Set(prev.nodes.map(n => n.id));
      const existingEdgeKeys = new Set(prev.links.map(e => {
        const s = typeof e.source === "string" ? e.source : e.source.id;
        const t = typeof e.target === "string" ? e.target : e.target.id;
        return `${s}→${t}→${e.label}`;
      }));

      const addedNodes = (newNodes as GraphNode[]).filter(n => !existingIds.has(n.id));
      const addedEdges = (newEdges as GraphEdge[]).filter(e => {
        const key = `${e.source}→${e.target}→${e.label}`;
        return !existingEdgeKeys.has(key);
      });

      return {
        nodes: [...prev.nodes, ...addedNodes],
        links: [...prev.links, ...addedEdges],
      };
    });

    setExpanding(null);
  }, []);

  // ─── AI analysis ─────────────────────────────────────────────────────────

  const runAiAnalysis = useCallback(async () => {
    if (graphData.nodes.length === 0 || aiLoading) return;
    setAiLoading(true);
    setAiAnalysis("");

    try {
      const r = await fetch("/api/graph/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nodes: graphData.nodes,
          edges: graphData.links,
          focusLabel: selectedNode?.label ?? graphData.nodes[0]?.label,
        }),
      });
      if (!r.ok || !r.body) { setAiLoading(false); return; }

      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        setAiAnalysis(prev => prev + decoder.decode(value, { stream: true }));
      }
    } catch { /* noop */ } finally {
      setAiLoading(false);
    }
  }, [graphData, selectedNode, aiLoading]);

  // ─── controls ────────────────────────────────────────────────────────────

  const toggleType = (type: string) => {
    setVisibleTypes(prev => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });
  };

  const resetGraph = () => {
    setGraphData({ nodes: [], links: [] });
    setSelectedNode(null);
    setAlerts([]);
    setAiAnalysis("");
    setShowSearch(true);
  };

  const centerGraph = () => graphRef.current?.zoomToFit(400, 60);

  // ─── render ───────────────────────────────────────────────────────────────

  return (
    <div className="flex h-[calc(100vh-56px)] overflow-hidden">
      {/* ── Painel esquerdo ──────────────────────────────────── */}
      <div className="w-64 flex-shrink-0 border-r border-green-900/30 flex flex-col bg-[#080d08] overflow-y-auto">
        {/* Header */}
        <div className="px-3 py-2.5 border-b border-green-900/20">
          <div className="font-rajdhani text-[11px] font-bold text-green-600 tracking-widest">⬡ REDE DE INTELIGÊNCIA</div>
          <div className="font-mono-mil text-[10px] text-green-800">
            {nodeCount > 0 ? `${nodeCount} nós · ${edgeCount} arestas` : "Grafo de Relacionamentos"}
          </div>
        </div>

        {/* Busca */}
        <div className="px-3 py-2 border-b border-green-900/20">
          <div className="font-mono-mil text-[10px] text-green-700 mb-1.5">BUSCAR ENTIDADE</div>
          <div className="relative">
            <input
              className="mil-input w-full text-[11px] py-1.5"
              placeholder="Nome, partido, candidato..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onFocus={() => setShowSearch(true)}
            />
            {searching && (
              <span className="absolute right-2 top-1.5 font-mono-mil text-[9px] text-green-700">...</span>
            )}
          </div>

          {searchResults.length > 0 && showSearch && (
            <div className="mt-1 border border-green-900/40 bg-[#0a100a] max-h-48 overflow-y-auto">
              {searchResults.map(r => (
                <button
                  key={r.id}
                  onClick={() => loadNode(r)}
                  className="w-full text-left px-2 py-1.5 hover:bg-green-900/20 transition-colors border-b border-green-900/15 last:border-0"
                >
                  <div className="font-mono-mil text-[10px] text-green-400 flex items-center gap-1.5">
                    <span style={{ color: r.color }}>{NODE_TYPE_ICONS[r.type] ?? "●"}</span>
                    <span className="truncate">{r.label}</span>
                  </div>
                  <div className="font-mono-mil text-[9px] text-green-800">{NODE_TYPE_LABELS[r.type]}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Nó selecionado */}
        {selectedNode && (
          <div className="px-3 py-2 border-b border-green-900/20">
            <div className="font-rajdhani text-[10px] font-bold text-green-600 tracking-widest mb-1.5">NÓ SELECIONADO</div>
            <div className="p-2 border border-green-900/30 bg-green-900/5">
              <div className="flex items-center gap-1.5 mb-1">
                <span style={{ color: selectedNode.color }} className="text-sm">{NODE_TYPE_ICONS[selectedNode.type] ?? "●"}</span>
                <span className="font-mono-mil text-[10px] text-green-300 font-bold truncate">{selectedNode.label}</span>
              </div>
              <div className="font-mono-mil text-[9px] text-green-700 mb-2">{NODE_TYPE_LABELS[selectedNode.type]}</div>

              {selectedNode.meta && Object.entries(selectedNode.meta).filter(([k]) => !["rawId", "photoUrl"].includes(k)).map(([k, v]) => (
                <div key={k} className="font-mono-mil text-[9px] text-green-800 flex gap-1">
                  <span className="text-green-900">{k}:</span>
                  <span className="text-green-700 truncate">{String(v)}</span>
                </div>
              ))}

              <button
                onClick={() => expandNode(selectedNode)}
                disabled={!!expanding}
                className="w-full mt-2 py-1 font-mono-mil text-[10px] border border-green-800/50 text-green-700 hover:border-green-600 hover:text-green-400 transition-all disabled:opacity-40"
              >
                {expanding === selectedNode.id ? "EXPANDINDO..." : "⊕ EXPANDIR NÓ"}
              </button>
            </div>
          </div>
        )}

        {/* Filtros */}
        <div className="px-3 py-2 border-b border-green-900/20">
          <div className="font-rajdhani text-[10px] font-bold text-green-600 tracking-widest mb-1.5">FILTROS</div>
          <div className="space-y-0.5">
            {ALL_TYPES.map(type => (
              <button
                key={type}
                onClick={() => toggleType(type)}
                className={`w-full flex items-center gap-1.5 px-1.5 py-1 text-left transition-all ${visibleTypes.has(type) ? "opacity-100" : "opacity-30"}`}
              >
                <span className="font-mono-mil text-[10px]" style={{ color: type === "party" ? "#f59e0b" : type === "fake_news" ? "#ef4444" : type === "legal_case" ? "#f97316" : type === "election" ? "#a78bfa" : type === "federation" ? "#ec4899" : type === "donation" ? "#14b8a6" : type === "coalition" ? "#8b5cf6" : "#22c55e" }}>
                  {NODE_TYPE_ICONS[type]}
                </span>
                <span className="font-mono-mil text-[9px] text-green-700">{NODE_TYPE_LABELS[type]}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Alertas */}
        {alerts.length > 0 && (
          <div className="px-3 py-2 border-b border-green-900/20">
            <div className="font-rajdhani text-[10px] font-bold text-yellow-600 tracking-widest mb-1.5">
              ⚠ ALERTAS ({alerts.length})
            </div>
            <div className="space-y-1.5">
              {alerts.map((a, i) => (
                <div key={i} className={`p-1.5 border text-left ${a.level === "critical" ? "border-red-800/50 bg-red-900/10" : a.level === "warning" ? "border-yellow-800/50 bg-yellow-900/10" : "border-green-900/30 bg-green-900/5"}`}>
                  <div className={`font-mono-mil text-[10px] font-bold ${a.level === "critical" ? "text-red-400" : a.level === "warning" ? "text-yellow-400" : "text-green-500"}`}>
                    {a.level === "critical" ? "▲" : a.level === "warning" ? "◈" : "◉"} {a.title.slice(0, 35)}
                  </div>
                  <div className="font-mono-mil text-[9px] text-green-800 mt-0.5 leading-relaxed">{a.desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Controles */}
        {graphData.nodes.length > 0 && (
          <div className="px-3 py-2 space-y-1.5 mt-auto border-t border-green-900/20">
            <button onClick={centerGraph} className="w-full py-1 font-mono-mil text-[10px] border border-green-900/40 text-green-700 hover:border-green-700 hover:text-green-400 transition-all">
              ⊙ CENTRALIZAR VISTA
            </button>
            <button onClick={resetGraph} className="w-full py-1 font-mono-mil text-[10px] border border-green-900/30 text-green-900 hover:border-red-800/50 hover:text-red-700 transition-all">
              ✕ LIMPAR GRAFO
            </button>
          </div>
        )}
      </div>

      {/* ── Canvas + painel direito ──────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Canvas */}
        <div className="flex-1 relative overflow-hidden">
          <div ref={containerRef} className="w-full h-full" style={{ position: "absolute", inset: 0 }} />

          {/* Overlay: estado vazio */}
          {graphData.nodes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center space-y-3 max-w-xs">
                <div className="font-rajdhani text-5xl text-green-900/40">⬡</div>
                <div className="font-rajdhani text-xl font-bold text-green-800 tracking-widest">REDE DE INTELIGÊNCIA</div>
                <div className="font-mono-mil text-[11px] text-green-900 leading-relaxed">
                  Busque uma entidade no painel esquerdo para iniciar o mapeamento de relacionamentos.
                </div>
                <div className="font-mono-mil text-[10px] text-green-900/60">
                  Duplo clique em qualquer nó para expandir
                </div>
              </div>
            </div>
          )}

          {/* Debug overlay — remove after diagnosis */}
          {debugLog.length > 0 && (
            <div style={{position:"absolute",top:8,right:8,background:"rgba(0,0,0,0.92)",border:"1px solid #a16207",padding:"8px",maxWidth:"380px",maxHeight:"260px",overflowY:"auto",zIndex:50,fontFamily:"monospace",fontSize:"9px"}}>
              <div style={{color:"#eab308",fontWeight:"bold",marginBottom:4}}>DEBUG LOG ({debugLog.length})</div>
              {debugLog.map((l, i) => (
                <div key={i} style={{color: l.includes("LOG-9") ? "#67e8f9" : l.includes("LOG-8") ? "#86efac" : l.includes("LOG-4") ? "#d8b4fe" : l.includes("CLEANUP") || l.includes("LOG-6") ? "#fca5a5" : "#fef08a", marginBottom:1}}>{l}</div>
              ))}
            </div>
          )}

          {/* Overlay: expandindo */}
          {expanding && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-[#0a100a] border border-green-700/50 px-4 py-2 flex items-center gap-2">
              <span className="inline-block w-3 h-3 border border-green-500 border-t-transparent rounded-full animate-spin" />
              <span className="font-mono-mil text-[10px] text-green-500">EXPANDINDO NÓ...</span>
            </div>
          )}

          {/* Legenda */}
          {graphData.nodes.length > 0 && (
            <div className="absolute bottom-3 right-3 bg-[#080d08]/90 border border-green-900/30 p-2 space-y-0.5">
              <div className="font-mono-mil text-[9px] text-green-800 mb-1">LEGENDA</div>
              {[...new Set(graphData.nodes.map(n => n.type))].map(type => (
                <div key={type} className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: type === "party" ? "#f59e0b" : type === "fake_news" ? "#ef4444" : type === "legal_case" ? "#f97316" : type === "election" ? "#a78bfa" : type === "federation" ? "#ec4899" : type === "donation" ? "#14b8a6" : "#22c55e" }} />
                  <span className="font-mono-mil text-[9px] text-green-800">{NODE_TYPE_LABELS[type]}</span>
                </div>
              ))}
              <div className="font-mono-mil text-[8px] text-green-900 mt-1 pt-1 border-t border-green-900/20">
                Duplo clique = expandir nó
              </div>
            </div>
          )}
        </div>

        {/* ── Painel IA ──────────────────────────────────────── */}
        <div className="border-t border-green-900/30 flex flex-col" style={{ height: aiAnalysis || aiLoading ? "280px" : "52px" }}>
          <div className="flex items-center gap-3 px-4 py-2 border-b border-green-900/20">
            <div className="font-rajdhani text-[11px] font-bold text-green-600 tracking-widest">◈ ANÁLISE IA</div>
            <button
              onClick={runAiAnalysis}
              disabled={aiLoading || graphData.nodes.length === 0}
              className="font-mono-mil text-[10px] px-3 py-0.5 border border-green-700/60 text-green-600 hover:border-green-500 hover:text-green-400 transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              {aiLoading ? (
                <>
                  <span className="inline-block w-2.5 h-2.5 border border-green-500 border-t-transparent rounded-full animate-spin" />
                  ANALISANDO...
                </>
              ) : "▶ ANALISAR REDE"}
            </button>
            {graphData.nodes.length > 0 && (
              <span className="font-mono-mil text-[9px] text-green-900">
                {graphData.nodes.length} nós · {graphData.links.length} relações
              </span>
            )}
            {aiAnalysis && (
              <button onClick={() => setAiAnalysis("")} className="ml-auto font-mono-mil text-[9px] text-green-900 hover:text-red-700">✕</button>
            )}
          </div>

          {(aiAnalysis || aiLoading) && (
            <div className="flex-1 overflow-y-auto px-4 py-3">
              <div className="
                [&_h1]:font-rajdhani [&_h1]:text-sm [&_h1]:font-bold [&_h1]:text-green-400 [&_h1]:mb-2 [&_h1]:tracking-wide
                [&_h2]:font-rajdhani [&_h2]:text-[12px] [&_h2]:font-bold [&_h2]:text-green-400 [&_h2]:mb-1 [&_h2]:mt-2
                [&_h3]:font-mono-mil [&_h3]:text-[11px] [&_h3]:font-bold [&_h3]:text-green-500 [&_h3]:mb-1
                [&_p]:font-mono-mil [&_p]:text-[11px] [&_p]:text-green-300 [&_p]:leading-relaxed [&_p]:mb-1.5
                [&_strong]:text-green-200 [&_strong]:font-bold
                [&_ul]:pl-4 [&_ul]:mb-2 [&_ul]:space-y-0.5
                [&_li]:font-mono-mil [&_li]:text-[11px] [&_li]:text-green-200 [&_li]:leading-relaxed
                [&_li]:marker:text-green-600
                [&_hr]:border-green-900/30 [&_hr]:my-2
              ">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{aiAnalysis}</ReactMarkdown>
                {aiLoading && <span className="inline-block w-2 h-3 bg-green-500 ml-0.5 align-middle animate-pulse" />}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
