import { Route, Switch, Redirect } from "wouter";
import { Provider } from "./components/provider";
import { AgentFeedback } from "@runablehq/website-runtime";
import { Shell } from "./components/layout/Shell";
import { authClient } from "./lib/auth";
import SignIn from "./pages/sign-in";
import Dashboard from "./pages/dashboard";
import Pesquisas from "./pages/pesquisas";
import Candidatos from "./pages/candidatos";
import Pessoas from "./pages/pessoas";
import Cenarios from "./pages/cenarios";
import FakeNewsPage from "./pages/fakenews";
import IntelBrasil from "./pages/intel-brasil";
import Configuracoes from "./pages/configuracoes";
import Partidos from "./pages/partidos";
import Eleicoes from "./pages/eleicoes";
import Ciclos from "./pages/ciclos";
import Calendario from "./pages/calendario";
import Juridico from "./pages/juridico";
import Usuarios from "./pages/usuarios";
import Logs from "./pages/logs";
import Modelos from "./pages/modelos";
import Simulador from "./pages/simulador";
import Rede from "./pages/rede";
import Influenciadores from "./pages/influenciadores";

function ProtectedRoute({
  component: Component,
  user,
}: {
  component: React.ComponentType;
  user: { name: string; email: string; role?: string } | null;
}) {
  if (!user) return <Redirect to="/sign-in" />;
  return (
    <Shell user={user}>
      <Component />
    </Shell>
  );
}

function App() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) {
    return (
      <div className="min-h-screen bg-[#080d08] mil-grid-bg flex items-center justify-center">
        <div className="text-center space-y-4">
          {/* Animated logo */}
          <div className="relative inline-flex items-center justify-center">
            <div className="w-16 h-16 border-2 border-green-800 flex items-center justify-center">
              <div className="w-6 h-6 bg-green-900/50 border border-green-600 rotate-45 mil-pulse" />
            </div>
            <div className="absolute inset-0 border-2 border-green-500/20 animate-ping" />
          </div>
          <div>
            <div className="font-rajdhani text-3xl font-bold text-green-400 tracking-widest text-glow-green">
              POLITIKOS
            </div>
            <div className="font-mono-mil text-[11px] text-green-700 mt-1 flex items-center justify-center gap-2">
              <span className="inline-block w-2 h-2 border border-green-600 border-t-transparent rounded-full animate-spin" />
              AUTENTICANDO...
            </div>
          </div>
        </div>
      </div>
    );
  }

  const user = session?.user
    ? {
        name: session.user.name,
        email: session.user.email,
        role: (session.user as { role?: string }).role,
      }
    : null;

  return (
    <Provider>
      <Switch>
        <Route path="/sign-in" component={SignIn} />
        <Route path="/">
          <ProtectedRoute component={Dashboard} user={user} />
        </Route>
        <Route path="/pesquisas">
          <ProtectedRoute component={Pesquisas} user={user} />
        </Route>
        <Route path="/cenarios">
          <ProtectedRoute component={Cenarios} user={user} />
        </Route>
        <Route path="/fakenews">
          <ProtectedRoute component={FakeNewsPage} user={user} />
        </Route>
        <Route path="/intel-brasil">
          <ProtectedRoute component={IntelBrasil} user={user} />
        </Route>
        <Route path="/configuracoes">
          <ProtectedRoute component={Configuracoes} user={user} />
        </Route>
        <Route path="/candidatos">
          <ProtectedRoute component={Candidatos} user={user} />
        </Route>
        <Route path="/pessoas">
          <ProtectedRoute component={Pessoas} user={user} />
        </Route>
        <Route path="/partidos">
          <ProtectedRoute component={Partidos} user={user} />
        </Route>
        <Route path="/eleicoes">
          <ProtectedRoute component={Eleicoes} user={user} />
        </Route>
        <Route path="/ciclos">
          <ProtectedRoute component={Ciclos} user={user} />
        </Route>
        <Route path="/calendario">
          <ProtectedRoute component={Calendario} user={user} />
        </Route>
        <Route path="/juridico">
          <ProtectedRoute component={Juridico} user={user} />
        </Route>
        <Route path="/usuarios">
          <ProtectedRoute component={Usuarios} user={user} />
        </Route>
        <Route path="/logs">
          <ProtectedRoute component={Logs} user={user} />
        </Route>
        <Route path="/modelos">
          <ProtectedRoute component={Modelos} user={user} />
        </Route>
        <Route path="/simulador">
          <ProtectedRoute component={Simulador} user={user} />
        </Route>
        <Route path="/rede">
          <ProtectedRoute component={Rede} user={user} />
        </Route>
        <Route path="/influenciadores">
          <ProtectedRoute component={Influenciadores} user={user} />
        </Route>
        <Route>
          <Redirect to="/" />
        </Route>
      </Switch>
      {import.meta.env.DEV && <AgentFeedback />}
    </Provider>
  );
}

export default App;
