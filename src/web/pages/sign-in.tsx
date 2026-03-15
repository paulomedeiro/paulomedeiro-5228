import { useState } from "react";
import { authClient } from "../lib/auth";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    if (mode === "signin") {
      const { error: err } = await authClient.signIn.email({ email, password });
      if (err) { setError(err.message ?? "Credenciais inválidas"); setLoading(false); return; }
    } else {
      const { error: err } = await authClient.signUp.email({ email, password, name });
      if (err) { setError(err.message ?? "Erro ao criar conta"); setLoading(false); return; }
    }
    // Full reload: garante que a sessão seja buscada do zero, sem race condition
    window.location.href = "/";
  };

  return (
    <div className="min-h-screen bg-[#080d08] mil-grid-bg flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background decorations */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-green-500/30 to-transparent" />
        <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-green-500/30 to-transparent" />
        
        {/* Corner marks */}
        <div className="absolute top-8 left-8 w-16 h-16 border-t border-l border-green-900/60" />
        <div className="absolute top-8 right-8 w-16 h-16 border-t border-r border-green-900/60" />
        <div className="absolute bottom-8 left-8 w-16 h-16 border-b border-l border-green-900/60" />
        <div className="absolute bottom-8 right-8 w-16 h-16 border-b border-r border-green-900/60" />
        
        {/* Radar circle decorations */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] rounded-full border border-green-900/10" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full border border-green-900/06" />
        
        {/* Crosshair lines */}
        <div className="absolute top-1/2 left-0 right-0 h-px bg-green-900/10" />
        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-green-900/10" />
      </div>

      <div className="w-full max-w-sm relative z-10">
        {/* Logo / Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-3 mb-4">
            <div className="relative">
              <div className="w-10 h-10 border-2 border-green-500 flex items-center justify-center">
                <div className="w-5 h-5 bg-green-500/20 border border-green-500 rotate-45" />
              </div>
              <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-green-400 -translate-x-1 -translate-y-1" />
            </div>
            <div>
              <h1 className="font-rajdhani text-3xl font-bold text-green-400 tracking-widest text-glow-green">
                POLITIKOS
              </h1>
              <p className="font-mono-mil text-[10px] text-green-700 tracking-widest">
                SISTEMA DE MONITORAMENTO ELEITORAL
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 justify-center">
            <span className="status-dot online" />
            <span className="font-mono-mil text-[10px] text-green-600 tracking-wider">SISTEMA OPERACIONAL — ELEIÇÕES 2026</span>
          </div>
        </div>

        {/* Auth Card */}
        <div className="mil-card p-6 angled-card relative">
          {/* Top label */}
          <div className="absolute -top-3 left-4 bg-[#080d08] px-3">
            <span className="font-rajdhani text-xs font-bold text-green-600 tracking-widest uppercase">
              {mode === "signin" ? "AUTENTICAÇÃO" : "NOVO OPERADOR"}
            </span>
          </div>

          {/* Mode tabs */}
          <div className="flex mb-6 border border-green-900/40">
            <button
              onClick={() => setMode("signin")}
              className={`flex-1 py-2 font-rajdhani font-600 text-xs tracking-widest uppercase transition-all ${
                mode === "signin"
                  ? "bg-green-900/30 text-green-400"
                  : "text-green-800 hover:text-green-600"
              }`}
            >
              ACESSO
            </button>
            <button
              onClick={() => setMode("signup")}
              className={`flex-1 py-2 font-rajdhani font-600 text-xs tracking-widest uppercase transition-all ${
                mode === "signup"
                  ? "bg-green-900/30 text-green-400"
                  : "text-green-800 hover:text-green-600"
              }`}
            >
              CADASTRO
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="block font-rajdhani text-xs font-bold text-green-600 tracking-widest uppercase mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mil-input w-full"
                  placeholder="IDENTIFICAÇÃO DO OPERADOR"
                  required
                />
              </div>
            )}

            <div>
              <label className="block font-rajdhani text-xs font-bold text-green-600 tracking-widest uppercase mb-1">
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mil-input w-full"
                placeholder="operador@politikos.gov.br"
                required
              />
            </div>

            <div>
              <label className="block font-rajdhani text-xs font-bold text-green-600 tracking-widest uppercase mb-1">
                Senha
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mil-input w-full"
                placeholder="••••••••"
                required
                minLength={8}
              />
            </div>

            {error && (
              <div className="alert-danger bg-red-900/10 border border-red-800/40 p-3">
                <p className="font-mono-mil text-xs text-red-400">⚠ {error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-green-900/20 border border-green-600 text-green-400 font-rajdhani font-bold text-sm tracking-widest uppercase hover:bg-green-900/40 hover:shadow-[0_0_15px_rgba(74,222,128,0.3)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="inline-block w-3 h-3 border border-green-400 border-t-transparent rounded-full animate-spin" />
                  PROCESSANDO...
                </span>
              ) : (
                mode === "signin" ? "AUTORIZAR ACESSO" : "CRIAR CREDENCIAL"
              )}
            </button>
          </form>

          <div className="mt-4 pt-4 border-t border-green-900/30">
            <p className="font-mono-mil text-[10px] text-green-800 text-center">
              POLITIKOS v2.6.0 — CLASSIFICAÇÃO: RESTRITO
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
