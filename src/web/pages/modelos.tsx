import { useEffect, useState, useRef } from "react";

interface DocumentTemplate {
  id: string;
  title: string;
  category: "FAKE_NEWS" | "MILITANCIA" | "JURIDICO" | "GERAL";
  description?: string | null;
  content: string;
  tags?: string | null;
  isDefault: boolean;
  createdBy?: string | null;
  createdAt?: number;
  updatedAt?: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  FAKE_NEWS: "Fake News",
  MILITANCIA: "Militância",
  JURIDICO: "Jurídico",
  GERAL: "Geral",
};

const CATEGORY_COLORS: Record<string, string> = {
  FAKE_NEWS: "#ef4444",
  MILITANCIA: "#f59e0b",
  JURIDICO: "#60a5fa",
  GERAL: "#4ade80",
};

// Simple Markdown renderer (no external deps)
function renderMarkdown(md: string): string {
  if (!md) return "";
  let html = md
    // Escape HTML
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    // Horizontal rule
    .replace(/^---$/gm, "<hr/>")
    // Headers
    .replace(/^### (.+)$/gm, "<h3>$1</h3>")
    .replace(/^## (.+)$/gm, "<h2>$1</h2>")
    .replace(/^# (.+)$/gm, "<h1>$1</h1>")
    // Bold + italic
    .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    // Inline code
    .replace(/`(.+?)`/g, "<code>$1</code>")
    // Tables — basic
    .replace(/^\|(.+)\|$/gm, (line) => {
      const cells = line.slice(1, -1).split("|").map((c) => `<td>${c.trim()}</td>`).join("");
      return `<tr>${cells}</tr>`;
    })
    .replace(/(<tr>.*<\/tr>\n?)+/g, (block) => `<table>${block}</table>`)
    // Blockquote
    .replace(/^&gt; (.+)$/gm, "<blockquote>$1</blockquote>")
    // Unordered list items
    .replace(/^- (.+)$/gm, "<li>$1</li>")
    .replace(/(<li>.*<\/li>\n?)+/g, (block) => `<ul>${block}</ul>`)
    // Ordered list items
    .replace(/^\d+\. (.+)$/gm, "<li>$1</li>")
    // Placeholders highlight
    .replace(/\{\{([^}]+)\}\}/g, '<span class="md-placeholder">{{$1}}</span>')
    // Paragraphs (double newline)
    .replace(/\n{2,}/g, "</p><p>")
    // Line breaks
    .replace(/\n/g, "<br/>");
  return `<p>${html}</p>`;
}

const EMPTY_FORM: Partial<DocumentTemplate> = {
  title: "",
  category: "GERAL",
  description: "",
  content: "",
  tags: "[]",
};

export default function Modelos() {
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [selected, setSelected] = useState<DocumentTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<DocumentTemplate | null>(null);
  const [form, setForm] = useState<Partial<DocumentTemplate>>(EMPTY_FORM);
  const [previewMode, setPreviewMode] = useState<"edit" | "preview" | "split">("split");
  const [filterCat, setFilterCat] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<DocumentTemplate | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const fetchAll = async () => {
    setLoading(true);
    const r = await fetch("/api/document-templates");
    const data = await r.json();
    setTemplates(data);
    setLoading(false);
  };

  useEffect(() => { fetchAll(); }, []);

  // Auto-select first template
  useEffect(() => {
    if (templates.length > 0 && !selected) setSelected(templates[0]);
  }, [templates]);

  const filtered = templates.filter((t) => {
    if (filterCat !== "ALL" && t.category !== filterCat) return false;
    if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const grouped = Object.entries(
    filtered.reduce<Record<string, DocumentTemplate[]>>((acc, t) => {
      if (!acc[t.category]) acc[t.category] = [];
      acc[t.category].push(t);
      return acc;
    }, {})
  );

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (t: DocumentTemplate) => {
    setEditing(t);
    setForm({
      title: t.title,
      category: t.category,
      description: t.description ?? "",
      content: t.content,
      tags: t.tags ?? "[]",
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.title?.trim()) return;
    setSaving(true);
    let tags: string[] = [];
    try { tags = JSON.parse(form.tags ?? "[]"); } catch { tags = []; }
    const body = { ...form, tags };

    if (editing) {
      await fetch(`/api/document-templates/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } else {
      await fetch("/api/document-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    }
    setSaving(false);
    setShowForm(false);
    await fetchAll();
  };

  const handleDelete = async (t: DocumentTemplate) => {
    if (t.isDefault) return;
    await fetch(`/api/document-templates/${t.id}`, { method: "DELETE" });
    if (selected?.id === t.id) setSelected(null);
    setConfirmDelete(null);
    await fetchAll();
  };

  const handleDuplicate = async (t: DocumentTemplate) => {
    await fetch("/api/document-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${t.title} (cópia)`,
        category: t.category,
        description: t.description,
        content: t.content,
        tags: JSON.parse(t.tags ?? "[]"),
      }),
    });
    await fetchAll();
  };

  // Insert snippet at cursor in textarea
  const insertPlaceholder = (ph: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const val = form.content ?? "";
    const newVal = val.slice(0, start) + `{{${ph}}}` + val.slice(end);
    setForm((f) => ({ ...f, content: newVal }));
    setTimeout(() => {
      ta.selectionStart = ta.selectionEnd = start + ph.length + 4;
      ta.focus();
    }, 0);
  };

  return (
    <div className="h-full flex flex-col bg-[#080d08]">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-green-900/30 bg-[#0a100a]">
        <div>
          <h1 className="font-rajdhani text-xl font-bold text-green-300 tracking-widest">MODELOS DE DOCUMENTOS</h1>
          <p className="font-mono-mil text-[10px] text-green-700 mt-0.5">Templates · {templates.length} modelos cadastrados</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 px-4 py-2 bg-green-900/30 border border-green-700/50 text-green-300 text-xs font-mono-mil hover:bg-green-800/40 hover:border-green-500 transition-all"
        >
          + NOVO MODELO
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar — template list */}
        <div className="w-72 flex-shrink-0 border-r border-green-900/30 flex flex-col bg-[#090e09]">
          {/* Search + filter */}
          <div className="p-3 border-b border-green-900/20 space-y-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar modelo..."
              className="w-full bg-[#0d140d] border border-green-900/40 text-green-300 text-xs px-3 py-2 font-mono-mil placeholder-green-900 focus:outline-none focus:border-green-600"
            />
            <div className="flex gap-1 flex-wrap">
              {["ALL", ...Object.keys(CATEGORY_LABELS)].map((c) => (
                <button
                  key={c}
                  onClick={() => setFilterCat(c)}
                  className={`text-[9px] font-mono-mil px-2 py-1 border transition-all ${filterCat === c ? "border-green-500 bg-green-900/30 text-green-300" : "border-green-900/30 text-green-800 hover:border-green-700 hover:text-green-600"}`}
                >
                  {c === "ALL" ? "TODOS" : CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto py-2">
            {loading ? (
              <div className="text-center text-green-800 text-xs mt-8 font-mono-mil">CARREGANDO...</div>
            ) : grouped.length === 0 ? (
              <div className="text-center text-green-800 text-xs mt-8 font-mono-mil">Nenhum modelo encontrado</div>
            ) : (
              grouped.map(([cat, items]) => (
                <div key={cat} className="mb-3">
                  <div className="flex items-center gap-2 px-3 py-1 mb-1">
                    <span
                      className="text-[8px] font-mono-mil tracking-widest font-bold"
                      style={{ color: CATEGORY_COLORS[cat] ?? "#4ade80" }}
                    >
                      {CATEGORY_LABELS[cat] ?? cat}
                    </span>
                    <span className="text-[8px] text-green-900 font-mono-mil">({items.length})</span>
                  </div>
                  {items.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setSelected(t)}
                      className={`w-full text-left px-3 py-2 border-l-2 transition-all ${
                        selected?.id === t.id
                          ? "border-l-green-400 bg-green-900/20 text-green-200"
                          : "border-l-transparent text-green-700 hover:border-l-green-800 hover:bg-green-900/10 hover:text-green-500"
                      }`}
                    >
                      <div className="text-[11px] font-mono-mil leading-tight">{t.title}</div>
                      {t.isDefault && (
                        <span className="text-[8px] text-green-900 font-mono-mil">PADRÃO</span>
                      )}
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Main area — template viewer */}
        {selected ? (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-2 border-b border-green-900/30 bg-[#0a100a]">
              <div className="flex items-center gap-3">
                <span
                  className="text-[9px] font-mono-mil px-2 py-0.5 border"
                  style={{ color: CATEGORY_COLORS[selected.category], borderColor: CATEGORY_COLORS[selected.category] + "50" }}
                >
                  {CATEGORY_LABELS[selected.category]}
                </span>
                <h2 className="font-mono-mil text-sm text-green-300">{selected.title}</h2>
                {selected.isDefault && (
                  <span className="text-[9px] font-mono-mil text-green-900 border border-green-900/30 px-1.5 py-0.5">PADRÃO DO SISTEMA</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {/* Preview toggle */}
                <div className="flex border border-green-900/40">
                  {(["edit", "split", "preview"] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setPreviewMode(m)}
                      className={`text-[9px] font-mono-mil px-2 py-1 transition-all ${previewMode === m ? "bg-green-900/40 text-green-300" : "text-green-800 hover:text-green-600"}`}
                    >
                      {m === "edit" ? "EDITAR" : m === "preview" ? "PREVIEW" : "SPLIT"}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => openEdit(selected)}
                  className="text-[10px] font-mono-mil px-3 py-1 border border-green-700/40 text-green-500 hover:border-green-500 hover:text-green-300 transition-all"
                >
                  EDITAR
                </button>
                <button
                  onClick={() => handleDuplicate(selected)}
                  className="text-[10px] font-mono-mil px-3 py-1 border border-green-900/40 text-green-700 hover:border-green-700 hover:text-green-500 transition-all"
                >
                  DUPLICAR
                </button>
                {!selected.isDefault && (
                  <button
                    onClick={() => setConfirmDelete(selected)}
                    className="text-[10px] font-mono-mil px-3 py-1 border border-red-900/40 text-red-800 hover:border-red-600 hover:text-red-400 transition-all"
                  >
                    EXCLUIR
                  </button>
                )}
              </div>
            </div>

            {/* Content area */}
            <div className="flex-1 flex overflow-hidden">
              {/* Raw markdown */}
              {(previewMode === "edit" || previewMode === "split") && (
                <div className="flex-1 overflow-auto p-4">
                  <pre className="text-green-400 text-xs font-mono leading-relaxed whitespace-pre-wrap">{selected.content}</pre>
                </div>
              )}
              {previewMode === "split" && (
                <div className="w-px bg-green-900/30 flex-shrink-0" />
              )}
              {/* Preview */}
              {(previewMode === "preview" || previewMode === "split") && (
                <div
                  className="flex-1 overflow-auto p-6 prose-md"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(selected.content) }}
                  style={{
                    color: "#86efac",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono-mil, monospace)",
                    lineHeight: "1.7",
                  }}
                />
              )}
            </div>

            {/* Description + tags footer */}
            {(selected.description || (selected.tags && selected.tags !== "[]")) && (
              <div className="px-4 py-2 border-t border-green-900/20 bg-[#090e09] flex items-center gap-4">
                {selected.description && (
                  <span className="text-[10px] text-green-700 font-mono-mil">{selected.description}</span>
                )}
                {selected.tags && selected.tags !== "[]" && (
                  <div className="flex gap-1 flex-wrap">
                    {JSON.parse(selected.tags).map((tag: string) => (
                      <span key={tag} className="text-[8px] font-mono-mil px-1.5 py-0.5 border border-green-900/40 text-green-800">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center space-y-2">
              <div className="text-4xl text-green-900">◧</div>
              <p className="font-mono-mil text-xs text-green-800">Selecione um modelo para visualizar</p>
            </div>
          </div>
        )}
      </div>

      {/* ── Modal de criação/edição ─────────────────────────────────── */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-[#0a100a] border border-green-800/50 w-[90vw] max-w-5xl max-h-[92vh] flex flex-col shadow-2xl">
            {/* Modal header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-green-900/30">
              <h2 className="font-rajdhani text-lg font-bold text-green-300 tracking-widest">
                {editing ? "EDITAR MODELO" : "NOVO MODELO"}
              </h2>
              <button onClick={() => setShowForm(false)} className="text-green-700 hover:text-green-400 text-xl">✕</button>
            </div>

            {/* Modal body */}
            <div className="flex-1 overflow-hidden flex flex-col p-4 gap-3">
              {/* Row 1: title + category */}
              <div className="flex gap-3">
                <div className="flex-1">
                  <label className="text-[9px] font-mono-mil text-green-700 block mb-1">TÍTULO *</label>
                  <input
                    value={form.title ?? ""}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    className="w-full bg-[#0d140d] border border-green-900/40 text-green-300 text-xs px-3 py-2 font-mono-mil focus:outline-none focus:border-green-600"
                    placeholder="Nome do modelo"
                  />
                </div>
                <div className="w-40">
                  <label className="text-[9px] font-mono-mil text-green-700 block mb-1">CATEGORIA</label>
                  <select
                    value={form.category ?? "GERAL"}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as any }))}
                    className="w-full bg-[#0d140d] border border-green-900/40 text-green-300 text-xs px-3 py-2 font-mono-mil focus:outline-none focus:border-green-600"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: description */}
              <div>
                <label className="text-[9px] font-mono-mil text-green-700 block mb-1">DESCRIÇÃO</label>
                <input
                  value={form.description ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full bg-[#0d140d] border border-green-900/40 text-green-300 text-xs px-3 py-2 font-mono-mil focus:outline-none focus:border-green-600"
                  placeholder="Breve descrição do modelo"
                />
              </div>

              {/* Row 3: content editor + preview */}
              <div className="flex-1 flex gap-3 min-h-0">
                {/* Editor */}
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[9px] font-mono-mil text-green-700">CONTEÚDO (MARKDOWN)</label>
                    <div className="flex gap-1">
                      {["NOME", "DATA", "CARGO", "COMARCA", "TRIBUNAL"].map((ph) => (
                        <button
                          key={ph}
                          onClick={() => insertPlaceholder(ph)}
                          title={`Inserir {{${ph}}}`}
                          className="text-[8px] font-mono-mil px-1.5 py-0.5 border border-green-900/30 text-green-800 hover:border-green-600 hover:text-green-500 transition-all"
                        >
                          {`{{${ph}}}`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    ref={textareaRef}
                    value={form.content ?? ""}
                    onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
                    className="flex-1 bg-[#0d140d] border border-green-900/40 text-green-300 text-xs px-3 py-2 font-mono leading-relaxed resize-none focus:outline-none focus:border-green-600"
                    placeholder="# Título do documento&#10;&#10;Conteúdo em Markdown..."
                  />
                </div>

                {/* Preview */}
                <div className="flex-1 flex flex-col min-h-0">
                  <label className="text-[9px] font-mono-mil text-green-700 mb-1">PREVIEW</label>
                  <div
                    className="flex-1 overflow-auto bg-[#0d140d] border border-green-900/30 p-3"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(form.content ?? "") }}
                    style={{ color: "#86efac", fontSize: "11px", fontFamily: "monospace", lineHeight: "1.6" }}
                  />
                </div>
              </div>

              {/* Row 4: tags */}
              <div>
                <label className="text-[9px] font-mono-mil text-green-700 block mb-1">TAGS (JSON array, ex: ["eleitoral","urgência"])</label>
                <input
                  value={form.tags ?? "[]"}
                  onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
                  className="w-full bg-[#0d140d] border border-green-900/40 text-green-300 text-xs px-3 py-2 font-mono focus:outline-none focus:border-green-600"
                />
              </div>
            </div>

            {/* Modal footer */}
            <div className="flex justify-end gap-3 px-5 py-3 border-t border-green-900/30">
              <button
                onClick={() => setShowForm(false)}
                className="text-xs font-mono-mil px-4 py-2 border border-green-900/40 text-green-700 hover:text-green-500 hover:border-green-700 transition-all"
              >
                CANCELAR
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !form.title?.trim()}
                className="text-xs font-mono-mil px-6 py-2 bg-green-900/40 border border-green-600 text-green-200 hover:bg-green-800/50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
              >
                {saving ? "SALVANDO..." : "SALVAR MODELO"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal de confirmação de exclusão ────────────────────────── */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
          <div className="bg-[#0a100a] border border-red-900/50 p-6 max-w-sm w-full mx-4 shadow-2xl">
            <h3 className="font-mono-mil text-sm text-red-400 mb-2">CONFIRMAR EXCLUSÃO</h3>
            <p className="text-xs text-green-700 font-mono-mil mb-4">
              Excluir o modelo <strong className="text-green-400">"{confirmDelete.title}"</strong>? Esta ação não pode ser desfeita.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setConfirmDelete(null)}
                className="text-xs font-mono-mil px-4 py-2 border border-green-900/40 text-green-700 hover:text-green-500 transition-all"
              >
                CANCELAR
              </button>
              <button
                onClick={() => handleDelete(confirmDelete)}
                className="text-xs font-mono-mil px-4 py-2 border border-red-700 text-red-400 hover:bg-red-900/20 transition-all"
              >
                EXCLUIR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Markdown preview styles */}
      <style>{`
        .md-placeholder { background: #14532d44; color: #fbbf24; padding: 0 3px; border-radius: 2px; font-weight: bold; }
        .prose-md h1 { font-size: 1.1em; font-weight: bold; color: #4ade80; margin: 0.8em 0 0.4em; border-bottom: 1px solid #14532d; padding-bottom: 4px; }
        .prose-md h2 { font-size: 1em; font-weight: bold; color: #86efac; margin: 0.7em 0 0.3em; }
        .prose-md h3 { font-size: 0.95em; font-weight: bold; color: #a3e6b4; margin: 0.6em 0 0.2em; }
        .prose-md strong { color: #bbf7d0; }
        .prose-md em { color: #a3e6b4; font-style: italic; }
        .prose-md code { background: #14532d44; padding: 0 3px; border-radius: 2px; }
        .prose-md hr { border-color: #14532d; margin: 0.8em 0; }
        .prose-md table { width: 100%; border-collapse: collapse; margin: 0.6em 0; }
        .prose-md td { border: 1px solid #14532d; padding: 3px 8px; font-size: 11px; }
        .prose-md ul { padding-left: 1.2em; margin: 0.4em 0; }
        .prose-md li { margin: 0.2em 0; }
        .prose-md blockquote { border-left: 3px solid #14532d; padding-left: 8px; color: #4ade80aa; }
      `}</style>
    </div>
  );
}
