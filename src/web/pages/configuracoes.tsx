import { useEffect, useState, useCallback } from "react";
import { authClient } from "../lib/auth";

// ─── tipos API Keys ───────────────────────────────────────────────────────────

interface PublicApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string | string[];
  isActive: boolean;
  expiresAt?: number | null;
  lastUsedAt?: number | null;
  createdAt: number;
}

const SCOPE_COLORS: Record<string, string> = {
  read: "#22c55e",
  write: "#f59e0b",
  admin: "#ef4444",
};

const SCOPE_LABELS: Record<string, string> = {
  read: "Leitura",
  write: "Escrita",
  admin: "Admin",
};

// ─── tipos ────────────────────────────────────────────────────────────────────

interface AiKey {
  id: string;
  provider: ProviderCode;
  apiKeyMasked?: string;
  label?: string;
  isActive: boolean;
  lastTestedAt?: number;
  lastTestStatus?: "OK" | "ERRO" | "NAO_TESTADO";
  lastTestMessage?: string;
  createdAt?: number;
  updatedAt?: number;
}

type ProviderCode = "GEMINI" | "CLAUDE" | "OPENAI" | "OPENROUTER" | "MODELROUTER" | "HIGGSFIELD";

// ─── metadados dos provedores ─────────────────────────────────────────────────

const PROVIDERS: {
  code: ProviderCode;
  name: string;
  icon: string;
  color: string;
  description: string;
  keyFormat: string;
  docsUrl: string;
  keyPrefix?: string;
}[] = [
  {
    code: "OPENAI",
    name: "OpenAI",
    icon: "⬡",
    color: "#10a37f",
    description: "GPT-4o, GPT-4o-mini, o1, o3 e outros modelos da OpenAI.",
    keyFormat: "sk-...xxxx",
    docsUrl: "https://platform.openai.com/api-keys",
    keyPrefix: "sk-",
  },
  {
    code: "CLAUDE",
    name: "Anthropic / Claude",
    icon: "◈",
    color: "#d97706",
    description: "Claude Opus 4, Sonnet 4, Haiku 4 e modelos da Anthropic.",
    keyFormat: "sk-ant-...xxxx",
    docsUrl: "https://console.anthropic.com/settings/keys",
    keyPrefix: "sk-ant-",
  },
  {
    code: "GEMINI",
    name: "Google Gemini",
    icon: "◇",
    color: "#4285f4",
    description: "Gemini 2.5 Pro, Flash, Ultra e modelos do Google AI Studio.",
    keyFormat: "AIza...xxxx",
    docsUrl: "https://aistudio.google.com/app/apikey",
    keyPrefix: "AIza",
  },
  {
    code: "OPENROUTER",
    name: "OpenRouter",
    icon: "◎",
    color: "#a855f7",
    description: "Gateway com acesso a centenas de modelos via API unificada (Llama, Mistral, Claude, GPT...).",
    keyFormat: "sk-or-...xxxx",
    docsUrl: "https://openrouter.ai/settings/keys",
    keyPrefix: "sk-or-",
  },
  {
    code: "MODELROUTER",
    name: "ModelRouter",
    icon: "◉",
    color: "#06b6d4",
    description: "Roteamento inteligente entre modelos com seleção automática por tarefa e custo.",
    keyFormat: "mr-...xxxx",
    docsUrl: "https://modelrouter.ai",
  },
  {
    code: "HIGGSFIELD",
    name: "Higgsfield AI",
    icon: "◆",
    color: "#ec4899",
    description: "Plataforma especializada em geração de vídeo e conteúdo visual com IA.",
    keyFormat: "hf-...xxxx",
    docsUrl: "https://higgsfield.ai",
  },
];

function safeDate(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val === "string") { const d = new Date(val); return isNaN(d.getTime()) ? null : d; }
  if (typeof val === "number") { const ms = val > 1e10 ? val : val * 1000; const d = new Date(ms); return isNaN(d.getTime()) ? null : d; }
  return null;
}
const fmtDate = (val?: unknown) => { const d = safeDate(val); return d ? d.toLocaleString("pt-BR") : "—"; };

// ─── componente principal ─────────────────────────────────────────────────────

export default function Configuracoes() {
  const { data: session } = authClient.useSession();
  const [keys, setKeys] = useState<AiKey[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState<ProviderCode | null>(null);
  const [formKey, setFormKey] = useState("");
  const [formLabel, setFormLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<Record<string, { status: "OK" | "ERRO"; message: string }>>({});
  const [showKey, setShowKey] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<ProviderCode | null>(null);

  // ── Public API Keys state ─────────────────────────────────────────────────
  const [apiKeys, setApiKeys] = useState<PublicApiKey[]>([]);
  const [apiKeysLoading, setApiKeysLoading] = useState(false);
  const [showCreateKeyModal, setShowCreateKeyModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>(["read"]);
  const [newKeyExpiry, setNewKeyExpiry] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [createdKeyValue, setCreatedKeyValue] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    const r = await fetch("/api/settings/ai-keys");
    if (r.ok) setKeys(await r.json());
    setLoading(false);
  }, []);

  useEffect(() => { fetchKeys(); }, [fetchKeys]);

  const openForm = (code: ProviderCode) => {
    const existing = keys.find(k => k.provider === code);
    setFormKey("");
    setFormLabel(existing?.label ?? "");
    setShowKey(false);
    setShowForm(code);
  };

  const saveKey = async () => {
    if (!showForm || !formKey.trim()) return;
    setSaving(true);
    const res = await fetch("/api/settings/ai-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: showForm, apiKey: formKey.trim(), label: formLabel.trim() || undefined }),
    });
    if (res.ok) {
      setSaveSuccess(showForm);
      setTimeout(() => setSaveSuccess(null), 3000);
      setShowForm(null);
      setFormKey("");
      setFormLabel("");
      fetchKeys();
    }
    setSaving(false);
  };

  const deleteKey = async (id: string) => {
    if (!confirm("Remover esta chave de API?")) return;
    await fetch(`/api/settings/ai-keys/${id}`, { method: "DELETE" });
    fetchKeys();
  };

  const toggleKey = async (id: string) => {
    await fetch(`/api/settings/ai-keys/${id}/toggle`, { method: "PUT" });
    fetchKeys();
  };

  const testKey = async (id: string, provider: ProviderCode) => {
    setTesting(id);
    const res = await fetch(`/api/settings/ai-keys/${id}/test`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setTestResult(prev => ({ ...prev, [id]: data }));
      fetchKeys();
    }
    setTesting(null);
  };

  // ── Public API Keys helpers ───────────────────────────────────────────────
  const fetchApiKeys = useCallback(async () => {
    // We need a valid session-based API key to call /api/v1/api-keys
    // We use our internal /api/settings/api-keys proxy instead
    setApiKeysLoading(true);
    try {
      const r = await fetch("/api/settings/api-keys");
      if (r.ok) {
        const d = await r.json();
        setApiKeys(Array.isArray(d) ? d : (d.data ?? []));
      }
    } catch { /* ignore */ }
    setApiKeysLoading(false);
  }, []);

  useEffect(() => { fetchApiKeys(); }, [fetchApiKeys]);

  const createApiKey = async () => {
    if (!newKeyName.trim()) return;
    setCreatingKey(true);
    try {
      const r = await fetch("/api/settings/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newKeyName.trim(),
          scopes: newKeyScopes,
          expiresAt: newKeyExpiry || null,
        }),
      });
      if (r.ok) {
        const d = await r.json();
        setCreatedKeyValue(d.key);
        setNewKeyName("");
        setNewKeyScopes(["read"]);
        setNewKeyExpiry("");
        fetchApiKeys();
      }
    } catch { /* ignore */ }
    setCreatingKey(false);
  };

  const toggleApiKey = async (id: string, currentActive: boolean) => {
    await fetch(`/api/settings/api-keys/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !currentActive }),
    });
    fetchApiKeys();
  };

  const deleteApiKey = async (id: string) => {
    if (!confirm("Revogar e excluir esta API Key permanentemente?")) return;
    await fetch(`/api/settings/api-keys/${id}`, { method: "DELETE" });
    fetchApiKeys();
  };

  const getScopes = (s: string | string[]): string[] => {
    if (Array.isArray(s)) return s;
    try { return JSON.parse(s); } catch { return [s]; }
  };

  // Agrupar: chaves cadastradas + provedores sem chave
  const providerMap = Object.fromEntries(keys.map(k => [k.provider, k]));

  return (
    <div className="space-y-6 max-w-4xl">
      {/* ── HEADER ── */}
      <div>
        <h1 className="font-rajdhani text-2xl font-bold text-green-400">⚙ CONFIGURAÇÕES</h1>
        <p className="font-mono-mil text-[11px] text-green-700">
          PREFERÊNCIAS DO SISTEMA — OPERATIVO: {session?.user?.name ?? "—"}
        </p>
      </div>

      {/* ── SEÇÃO: PROVEDORES DE IA ── */}
      <section>
        <div className="flex items-center gap-3 mb-4">
          <div className="h-px flex-1 bg-green-900/30" />
          <span className="font-rajdhani font-bold text-sm text-green-400 tracking-widest uppercase">
            ◈ PROVEDORES DE INTELIGÊNCIA ARTIFICIAL
          </span>
          <div className="h-px flex-1 bg-green-900/30" />
        </div>
        <p className="font-mono-mil text-[11px] text-green-700 mb-5">
          Configure as chaves de API dos seus provedores de IA. As chaves são armazenadas de forma segura e associadas
          à sua conta. Elas são utilizadas nas análises geradas pelo sistema.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PROVIDERS.map(prov => {
            const existing = providerMap[prov.code];
            const tr = existing ? testResult[existing.id] ?? null : null;
            const currentStatus = tr?.status ?? existing?.lastTestStatus;
            const currentMsg = tr?.message ?? existing?.lastTestMessage;

            return (
              <div
                key={prov.code}
                className={`mil-card p-4 transition-all ${existing?.isActive ? "" : "opacity-60"}`}
                style={{ borderLeftWidth: 3, borderLeftColor: existing ? prov.color : "#1e3a1e" }}
              >
                {/* Header do provider */}
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-lg" style={{ color: prov.color }}>{prov.icon}</span>
                    <div>
                      <div className="font-rajdhani font-bold text-sm text-green-300">{prov.name}</div>
                      <div className="font-mono-mil text-[9px] text-green-800">{prov.keyFormat}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {existing ? (
                      <>
                        {/* Status do teste */}
                        {currentStatus === "OK" && (
                          <span className="rank-badge text-[7px] text-green-400 border-green-800">✓ OK</span>
                        )}
                        {currentStatus === "ERRO" && (
                          <span className="rank-badge text-[7px] text-red-400 border-red-800">✗ ERRO</span>
                        )}
                        {/* Toggle ativo */}
                        <button
                          onClick={() => toggleKey(existing.id)}
                          className={`font-mono-mil text-[9px] px-1.5 py-0.5 border transition-all ${
                            existing.isActive
                              ? "border-green-700 text-green-500 hover:bg-green-900/20"
                              : "border-green-900/40 text-green-800 hover:text-green-600"
                          }`}
                          title={existing.isActive ? "Desativar" : "Ativar"}
                        >
                          {existing.isActive ? "ON" : "OFF"}
                        </button>
                      </>
                    ) : (
                      <span className="rank-badge text-[7px] text-green-900 border-green-900/40">NÃO CONFIG.</span>
                    )}
                  </div>
                </div>

                {/* Descrição */}
                <p className="font-mono-mil text-[10px] text-green-700 leading-relaxed mb-3">
                  {prov.description}
                </p>

                {/* Chave cadastrada */}
                {existing ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 p-2 bg-green-900/10 border border-green-900/30">
                      <span className="font-mono-mil text-[10px] text-green-400 flex-1 truncate">
                        {existing.apiKeyMasked ?? "••••••••••••••••"}
                      </span>
                      {existing.label && (
                        <span className="font-mono-mil text-[9px] text-green-700 italic truncate max-w-24">
                          {existing.label}
                        </span>
                      )}
                    </div>
                    {/* Status de teste detalhado */}
                    {currentMsg && (
                      <div className={`font-mono-mil text-[9px] leading-relaxed p-1.5 border-l-2 ${
                        currentStatus === "OK"
                          ? "text-green-500 border-l-green-600 bg-green-900/05"
                          : "text-red-400 border-l-red-700 bg-red-900/05"
                      }`}>
                        {currentMsg}
                      </div>
                    )}
                    {existing.lastTestedAt && (
                      <div className="font-mono-mil text-[9px] text-green-800">
                        Último teste: {fmtDate(existing.lastTestedAt)}
                      </div>
                    )}
                    {/* Ações */}
                    <div className="flex gap-2">
                      <button
                        onClick={() => testKey(existing.id, prov.code)}
                        disabled={testing === existing.id}
                        className="flex-1 font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1.5 border border-green-700/50 text-green-500 hover:bg-green-900/20 transition-all disabled:opacity-40"
                      >
                        {testing === existing.id ? "⟳ TESTANDO..." : "◎ TESTAR"}
                      </button>
                      <button
                        onClick={() => openForm(prov.code)}
                        className="flex-1 font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1.5 border border-green-800/50 text-green-600 hover:bg-green-900/20 transition-all"
                      >
                        ✎ ALTERAR
                      </button>
                      <button
                        onClick={() => deleteKey(existing.id)}
                        className="font-rajdhani text-[10px] font-bold tracking-widest uppercase px-2 py-1.5 border border-red-900/40 text-red-700 hover:bg-red-900/20 transition-all"
                        title="Remover chave"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      onClick={() => openForm(prov.code)}
                      className="w-full font-rajdhani text-[10px] font-bold tracking-widest uppercase px-3 py-2 border border-dashed transition-all"
                      style={{ borderColor: prov.color + "40", color: prov.color + "cc" }}
                      onMouseEnter={e => { (e.target as HTMLElement).style.backgroundColor = prov.color + "10"; }}
                      onMouseLeave={e => { (e.target as HTMLElement).style.backgroundColor = "transparent"; }}
                    >
                      + CONFIGURAR CHAVE
                    </button>
                    <a
                      href={prov.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block font-mono-mil text-[9px] text-green-800 hover:text-green-600 text-center transition-colors"
                    >
                      🔗 Obter chave em {prov.docsUrl.replace("https://", "").split("/")[0]}
                    </a>
                  </div>
                )}

                {/* Feedback de save */}
                {saveSuccess === prov.code && (
                  <div className="mt-2 font-mono-mil text-[10px] text-green-400 text-center">
                    ✓ Chave salva com sucesso!
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ── SEÇÃO: INFORMAÇÕES DA CONTA ── */}
      <section>
        <div className="flex items-center gap-3 mb-4">
          <div className="h-px flex-1 bg-green-900/30" />
          <span className="font-rajdhani font-bold text-sm text-green-400 tracking-widest uppercase">
            ◉ INFORMAÇÕES DA CONTA
          </span>
          <div className="h-px flex-1 bg-green-900/30" />
        </div>
        <div className="mil-card p-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="font-mono-mil text-[9px] text-green-700 mb-1">NOME</div>
              <div className="font-rajdhani font-bold text-base text-green-300">{session?.user?.name ?? "—"}</div>
            </div>
            <div>
              <div className="font-mono-mil text-[9px] text-green-700 mb-1">E-MAIL</div>
              <div className="font-mono-mil text-[11px] text-green-400">{session?.user?.email ?? "—"}</div>
            </div>
            <div>
              <div className="font-mono-mil text-[9px] text-green-700 mb-1">PATENTE</div>
              <div className="font-rajdhani font-bold text-sm text-amber-400">
                {{ SUPERADMIN: "General", ADMIN: "Coronel", ANALISTA: "Major", OPERADOR: "Sargento", VISUALIZADOR: "Cabo" }[
                  (session?.user as { role?: string })?.role ?? "VISUALIZADOR"
                ] ?? "—"}
              </div>
            </div>
            <div>
              <div className="font-mono-mil text-[9px] text-green-700 mb-1">CHAVES IA CONFIGURADAS</div>
              <div className="font-rajdhani font-bold text-xl text-green-400">
                {keys.filter(k => k.isActive).length} / {PROVIDERS.length}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── SEÇÃO: CHAVES DE API PÚBLICA ── */}
      <section>
        <div className="flex items-center gap-3 mb-4">
          <div className="h-px flex-1 bg-green-900/30" />
          <span className="font-rajdhani font-bold text-sm text-green-400 tracking-widest uppercase">
            ◉ CHAVES DE API PÚBLICA
          </span>
          <div className="h-px flex-1 bg-green-900/30" />
        </div>
        <p className="font-mono-mil text-[10px] text-green-700 mb-4">
          Gere chaves para integrar sistemas externos via <span className="text-green-400">/api/v1/</span>.
          {" "}Use o header <span className="text-green-400">X-API-Key: pk_live_...</span> em cada requisição.
          {" "}<a href="/api/docs" target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300">📖 Ver documentação Swagger →</a>
        </p>

        <div className="mil-card p-4 mb-3">
          <div className="flex items-center justify-between mb-3">
            <div className="font-mono-mil text-[10px] text-green-700">
              {apiKeysLoading ? "⟳ CARREGANDO..." : `${apiKeys.length} CHAVE${apiKeys.length !== 1 ? "S" : ""} CADASTRADA${apiKeys.length !== 1 ? "S" : ""}`}
            </div>
            <button
              onClick={() => { setShowCreateKeyModal(true); setCreatedKeyValue(null); }}
              className="mil-btn text-xs px-3 py-1"
            >
              + NOVA CHAVE
            </button>
          </div>

          {apiKeys.length === 0 && !apiKeysLoading && (
            <p className="font-mono-mil text-[10px] text-green-800 text-center py-4">
              Nenhuma chave cadastrada. Crie sua primeira chave de API.
            </p>
          )}

          <div className="space-y-2">
            {apiKeys.map(ak => {
              const scopes = getScopes(ak.scopes);
              return (
                <div key={ak.id} className={`border p-3 flex flex-col gap-2 ${ak.isActive ? "border-green-900/40 bg-green-900/5" : "border-red-900/30 bg-red-900/5 opacity-60"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-rajdhani font-bold text-sm text-green-300">{ak.name}</span>
                        {!ak.isActive && (
                          <span className="font-mono-mil text-[8px] text-red-400 border border-red-700 px-1">REVOGADA</span>
                        )}
                      </div>
                      <div className="font-mono-mil text-[9px] text-green-700 mt-0.5">
                        {ak.keyPrefix}••••••••••••••••••
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {scopes.map(s => (
                        <span key={s} className="font-mono-mil text-[8px] px-1 border" style={{ color: SCOPE_COLORS[s] ?? "#22c55e", borderColor: SCOPE_COLORS[s] ?? "#22c55e" }}>
                          {SCOPE_LABELS[s] ?? s}
                        </span>
                      ))}
                      <button
                        onClick={() => toggleApiKey(ak.id, ak.isActive)}
                        className={`font-mono-mil text-[9px] px-2 py-0.5 border transition-colors ${ak.isActive ? "border-amber-700 text-amber-400 hover:bg-amber-900/20" : "border-green-700 text-green-400 hover:bg-green-900/20"}`}
                      >
                        {ak.isActive ? "REVOGAR" : "ATIVAR"}
                      </button>
                      <button
                        onClick={() => deleteApiKey(ak.id)}
                        className="font-mono-mil text-[9px] px-2 py-0.5 border border-red-900 text-red-600 hover:text-red-400 hover:bg-red-900/20 transition-colors"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 font-mono-mil text-[9px] text-green-800">
                    <span>CRIADA: {fmtDate(ak.createdAt)}</span>
                    {ak.lastUsedAt && <span>ÚLTIMO USO: {fmtDate(ak.lastUsedAt)}</span>}
                    {ak.expiresAt && <span className={(safeDate(ak.expiresAt)?.getTime() ?? Infinity) < Date.now() ? "text-red-500" : "text-amber-600"}>EXPIRA: {fmtDate(ak.expiresAt)}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── MODAL: CRIAR NOVA API KEY ── */}
      {showCreateKeyModal && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-md angled-card">
            {createdKeyValue ? (
              /* Exibe chave criada — apenas uma vez */
              <>
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-green-400 text-xl">🔑</span>
                  <h2 className="font-rajdhani font-bold text-lg text-green-400">CHAVE CRIADA COM SUCESSO</h2>
                </div>
                <div className="mb-3 p-3 bg-amber-900/10 border border-amber-700/50">
                  <p className="font-mono-mil text-[10px] text-amber-400 mb-2">
                    ⚠ COPIE AGORA — esta chave não será exibida novamente.
                  </p>
                  <div className="font-mono-mil text-[11px] text-green-300 break-all select-all bg-black/40 p-2">
                    {createdKeyValue}
                  </div>
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(createdKeyValue);
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 2000);
                  }}
                  className="mil-btn w-full mb-3"
                >
                  {copiedKey ? "✓ COPIADO!" : "📋 COPIAR CHAVE"}
                </button>
                <div className="font-mono-mil text-[9px] text-green-800 mb-4 space-y-1">
                  <p>Use no header da requisição:</p>
                  <p className="text-green-600 select-all">X-API-Key: {createdKeyValue}</p>
                  <p>Ou via Authorization:</p>
                  <p className="text-green-600 select-all">Authorization: Bearer {createdKeyValue}</p>
                </div>
                <button
                  onClick={() => { setShowCreateKeyModal(false); setCreatedKeyValue(null); setCopiedKey(false); }}
                  className="mil-btn w-full border-green-700 text-green-400"
                >
                  FECHAR
                </button>
              </>
            ) : (
              /* Formulário de criação */
              <>
                <div className="flex items-center gap-2 mb-5">
                  <span className="text-green-400 text-xl">🔑</span>
                  <h2 className="font-rajdhani font-bold text-lg text-green-400">NOVA CHAVE DE API</h2>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">
                      Nome / Descrição *
                    </label>
                    <input
                      type="text"
                      className="mil-input w-full"
                      value={newKeyName}
                      onChange={e => setNewKeyName(e.target.value)}
                      placeholder="Ex: Integração Power BI, Dashboard Externo..."
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-2">
                      Escopos
                    </label>
                    <div className="flex gap-2">
                      {(["read", "write", "admin"] as const).map(scope => (
                        <label key={scope} className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newKeyScopes.includes(scope)}
                            onChange={e => setNewKeyScopes(prev => e.target.checked ? [...prev, scope] : prev.filter(s => s !== scope))}
                            className="accent-green-500"
                          />
                          <span className="font-mono-mil text-[10px]" style={{ color: SCOPE_COLORS[scope] }}>
                            {SCOPE_LABELS[scope]}
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="font-mono-mil text-[9px] text-green-800 mt-1">
                      read = GET • write = POST/PUT • admin = DELETE + audit logs
                    </p>
                  </div>
                  <div>
                    <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">
                      Expiração (opcional)
                    </label>
                    <input
                      type="date"
                      className="mil-input w-full"
                      value={newKeyExpiry}
                      onChange={e => setNewKeyExpiry(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex gap-3 mt-5">
                  <button
                    onClick={createApiKey}
                    disabled={creatingKey || !newKeyName.trim() || newKeyScopes.length === 0}
                    className="mil-btn flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {creatingKey ? "⟳ GERANDO..." : "GERAR CHAVE"}
                  </button>
                  <button
                    onClick={() => { setShowCreateKeyModal(false); setCreatedKeyValue(null); }}
                    className="mil-btn flex-1 border-red-700 text-red-400 hover:bg-red-900/20"
                  >
                    CANCELAR
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── MODAL: INSERIR CHAVE ── */}
      {showForm && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="mil-card p-6 w-full max-w-lg angled-card">
            {(() => {
              const prov = PROVIDERS.find(p => p.code === showForm)!;
              const existing = providerMap[showForm];
              return (
                <>
                  <div className="flex items-center gap-3 mb-5">
                    <span className="text-2xl" style={{ color: prov.color }}>{prov.icon}</span>
                    <div>
                      <h2 className="font-rajdhani font-bold text-lg text-green-400">
                        {existing ? "ALTERAR" : "CONFIGURAR"} — {prov.name.toUpperCase()}
                      </h2>
                      <p className="font-mono-mil text-[10px] text-green-700">
                        Formato esperado: <span className="text-green-400">{prov.keyFormat}</span>
                      </p>
                    </div>
                  </div>

                  {existing && (
                    <div className="mb-4 p-3 bg-amber-900/10 border border-amber-900/30">
                      <p className="font-mono-mil text-[10px] text-amber-400">
                        ⚠ Já existe uma chave cadastrada para este provedor. Ao salvar, ela será substituída.
                      </p>
                      <p className="font-mono-mil text-[9px] text-amber-700 mt-1">
                        Atual: {existing.apiKeyMasked}
                      </p>
                    </div>
                  )}

                  <div className="space-y-4">
                    <div>
                      <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">
                        Chave de API *
                      </label>
                      <div className="relative">
                        <input
                          type={showKey ? "text" : "password"}
                          className="mil-input w-full font-mono-mil pr-16"
                          value={formKey}
                          onChange={e => setFormKey(e.target.value)}
                          placeholder={prov.keyPrefix ? `${prov.keyPrefix}...` : "Cole sua API Key aqui"}
                          autoFocus
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey(s => !s)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 font-mono-mil text-[9px] text-green-600 hover:text-green-400"
                        >
                          {showKey ? "OCULTAR" : "EXIBIR"}
                        </button>
                      </div>
                      <p className="font-mono-mil text-[9px] text-green-800 mt-1">
                        A chave é armazenada de forma segura e nunca exibida em texto completo após salvar.
                      </p>
                    </div>

                    <div>
                      <label className="block font-rajdhani text-[10px] text-green-700 tracking-widest uppercase mb-1">
                        Apelido (opcional)
                      </label>
                      <input
                        type="text"
                        className="mil-input w-full"
                        value={formLabel}
                        onChange={e => setFormLabel(e.target.value)}
                        placeholder={`Ex: Produção ${prov.name}`}
                      />
                    </div>
                  </div>

                  <a
                    href={prov.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block mt-3 font-mono-mil text-[10px] text-green-700 hover:text-green-400 transition-colors"
                  >
                    🔗 Obter chave: {prov.docsUrl}
                  </a>

                  <div className="flex gap-3 mt-5">
                    <button
                      onClick={saveKey}
                      disabled={saving || !formKey.trim()}
                      className="mil-btn flex-1 disabled:opacity-40 disabled:cursor-not-allowed"
                      style={{ borderColor: prov.color, color: prov.color }}
                    >
                      {saving ? "⟳ SALVANDO..." : "SALVAR CHAVE"}
                    </button>
                    <button
                      onClick={() => { setShowForm(null); setFormKey(""); setFormLabel(""); }}
                      className="mil-btn flex-1 border-red-700 text-red-400 hover:bg-red-900/20"
                    >
                      CANCELAR
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
