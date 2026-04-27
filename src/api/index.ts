import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamText, generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./database/schema";
import { createAuth } from "./auth";
import { authMiddleware, authenticatedOnly, rolesRequired } from "./middleware/auth";
import { eq, desc, and, like, sql, count } from "drizzle-orm";
import { nanoid } from "nanoid";
import { swaggerUI } from "@hono/swagger-ui";
import v1 from "./v1/index";
import { openApiSpec } from "./v1/openapi";

type Env = { DB: D1Database; BETTER_AUTH_SECRET: string };
type Variables = { user: schema.User | null; session: schema.Session | null };

const app = new Hono<{ Bindings: Env; Variables: Variables }>().basePath("api");

app.use(cors({
  origin: (origin) => origin || "http://localhost:7135",
  credentials: true,
  allowHeaders: ["Content-Type", "Authorization"],
  allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
}));
app.use("*", authMiddleware);

// =========================================================
// AUTH ROUTES
// =========================================================

// Better Auth direct API approach (avoids path rewrite issues with better-call router)
app.post("/auth/sign-in/email", async (c) => {
  const auth = createAuth(c.env, new URL(c.req.url).origin);
  const body = await c.req.json();
  try {
    const result = await auth.api.signInEmail({ body, headers: c.req.raw.headers, returnHeaders: true }) as unknown as { response: unknown; headers: Headers };
    const r = new Response(JSON.stringify(result.response), { headers: { "content-type": "application/json" } });
    const sc = result.headers?.get("set-cookie");
    if (sc) r.headers.set("set-cookie", sc);
    return r;
  } catch (e: any) {
    return c.json({ message: e?.message ?? "Auth error" }, 400);
  }
});
app.post("/auth/sign-up/email", async (c) => {
  const auth = createAuth(c.env, new URL(c.req.url).origin);
  const body = await c.req.json();
  try {
    const result = await auth.api.signUpEmail({ body, headers: c.req.raw.headers, returnHeaders: true }) as unknown as { response: unknown; headers: Headers };
    const r = new Response(JSON.stringify(result.response), { headers: { "content-type": "application/json" } });
    const sc = result.headers?.get("set-cookie");
    if (sc) r.headers.set("set-cookie", sc);
    return r;
  } catch (e: any) {
    return c.json({ message: e?.message ?? "Auth error" }, 400);
  }
});
app.get("/auth/get-session", async (c) => {
  const auth = createAuth(c.env, new URL(c.req.url).origin);
  const result = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
  return c.json(result);
});
app.post("/auth/sign-out", async (c) => {
  const auth = createAuth(c.env, new URL(c.req.url).origin);
  try {
    const result = await auth.api.signOut({ headers: c.req.raw.headers, returnHeaders: true }) as unknown as { response: unknown; headers: Headers };
    const r = new Response(JSON.stringify(result.response), { headers: { "content-type": "application/json" } });
    const sc = result.headers?.get("set-cookie");
    if (sc) r.headers.set("set-cookie", sc);
    return r;
  } catch (e: any) {
    return c.json({ success: false, message: e?.message }, 400);
  }
});

// =========================================================
// PING
// =========================================================

app.get("/ping", (c) => c.json({ message: `Pong! ${Date.now()}` }));

// =========================================================
// AUDIT LOG HELPER
// =========================================================

async function logAction(
  db: ReturnType<typeof drizzle>,
  params: {
    userId?: string;
    userEmail?: string;
    action: string;
    entity: string;
    entityId?: string;
    details?: string;
    severity?: "INFO" | "WARNING" | "CRITICAL" | "ERROR";
    ipAddress?: string;
  }
) {
  await db.insert(schema.auditLog).values({
    id: nanoid(),
    userId: params.userId,
    userEmail: params.userEmail,
    action: params.action,
    entity: params.entity,
    entityId: params.entityId,
    details: params.details,
    severity: params.severity ?? "INFO",
    ipAddress: params.ipAddress,
    createdAt: new Date(),
  });
}

// =========================================================
// DASHBOARD STATS
// =========================================================

app.get("/dashboard/stats", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [cycles, parties, persons, candidacies, polls, alerts] = await Promise.all([
    db.select({ count: count() }).from(schema.electionCycle),
    db.select({ count: count() }).from(schema.party).where(eq(schema.party.status, "ATIVO")),
    db.select({ count: count() }).from(schema.person),
    db.select({ count: count() }).from(schema.candidacy),
    db.select({ count: count() }).from(schema.pollResearch),
    db.select({ count: count() }).from(schema.alert).where(eq(schema.alert.read, false)),
  ]);
  return c.json({
    electionCycles: cycles[0].count,
    activeParties: parties[0].count,
    persons: persons[0].count,
    candidacies: candidacies[0].count,
    pollResearches: polls[0].count,
    unreadAlerts: alerts[0].count,
  });
});

app.get("/dashboard/poll-trends", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const results = await db
    .select({
      id: schema.pollResearch.id,
      registrationCode: schema.pollResearch.registrationCode,
      instituteName: schema.pollResearch.instituteName,
      actualReleaseAt: schema.pollResearch.actualReleaseAt,
      status: schema.pollResearch.status,
    })
    .from(schema.pollResearch)
    .orderBy(desc(schema.pollResearch.actualReleaseAt))
    .limit(10);
  return c.json(results);
});

// ─── CONSOLIDAÇÃO DE PESQUISAS PRESIDENCIAIS ──────────────────────────────────
// Agrega todos os cenários ESTIMULADO das pesquisas de Presidente (officeId=o1)
// calculando médias ponderadas por amostra dos indicadores-chave.
app.get("/dashboard/presidential-consolidation", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });

  // 1. Busca pesquisas do cargo Presidente (code=PRESIDENTE)
  const presidentialPolls = await db
    .select({
      pollId: schema.pollResearch.id,
      registrationCode: schema.pollResearch.registrationCode,
      instituteName: schema.pollResearch.instituteName,
      contractorName: schema.pollResearch.contractorName,
      actualReleaseAt: schema.pollResearch.actualReleaseAt,
      sampleSize: schema.pollResearch.sampleSize,
      marginOfError: schema.pollResearch.marginOfError,
      status: schema.pollResearch.status,
    })
    .from(schema.pollResearch)
    .leftJoin(schema.office, eq(schema.pollResearch.officeId, schema.office.id))
    .where(eq(schema.office.code, "PRESIDENTE"))
    .orderBy(desc(schema.pollResearch.actualReleaseAt))
    .limit(20);

  if (presidentialPolls.length === 0) {
    return c.json({ polls: [], candidates: [], summary: { totalPolls: 0, totalSample: 0, generalIndicators: [] } });
  }

  const pollIds = presidentialPolls.map(p => p.pollId);

  // 2. Busca cenários ESTIMULADO destas pesquisas
  const allScenarios = await db
    .select()
    .from(schema.pollScenario)
    .where(and(
      eq(schema.pollScenario.scenarioType, "ESTIMULADO"),
      sql`${schema.pollScenario.pollResearchId} IN (${sql.join(pollIds.map(id => sql`${id}`), sql`, `)})`
    ));

  if (allScenarios.length === 0) {
    return c.json({ polls: presidentialPolls, candidates: [], summary: { totalPolls: presidentialPolls.length, totalSample: 0, generalIndicators: [] } });
  }

  const scenarioIds = allScenarios.map(s => s.id);

  // 3. Busca candidatos + indicadores de todos os cenários
  const allCandidates = await db
    .select()
    .from(schema.pollScenarioCandidate)
    .where(sql`${schema.pollScenarioCandidate.pollScenarioId} IN (${sql.join(scenarioIds.map(id => sql`${id}`), sql`, `)})`);

  const allIndicatorValues = await db
    .select({
      pollScenarioId: schema.pollIndicatorValue.pollScenarioId,
      pollScenarioCandidateId: schema.pollIndicatorValue.pollScenarioCandidateId,
      value: schema.pollIndicatorValue.value,
      indicatorCode: schema.pollIndicatorType.code,
      indicatorLabel: schema.pollIndicatorType.label,
      isPerCandidate: schema.pollIndicatorType.isPerCandidate,
    })
    .from(schema.pollIndicatorValue)
    .leftJoin(schema.pollIndicatorType, eq(schema.pollIndicatorValue.indicatorTypeId, schema.pollIndicatorType.id))
    .where(sql`${schema.pollIndicatorValue.pollScenarioId} IN (${sql.join(scenarioIds.map(id => sql`${id}`), sql`, `)})`);

  // 4. Agrega por candidato (média ponderada pelo sampleSize da pesquisa)
  const candidateMap: Record<string, {
    name: string;
    partyAcronym?: string | null;
    partyColorHex?: string | null;
    indicators: Record<string, { weightedSum: number; totalWeight: number; values: number[] }>;
    tendency?: string | null;
    pollCount: number;
  }> = {};

  for (const scenario of allScenarios) {
    const poll = presidentialPolls.find(p => p.pollId === scenario.pollResearchId);
    const weight = poll?.sampleSize ?? 1000;
    const scenarioCandidates = allCandidates.filter(c => c.pollScenarioId === scenario.id);

    for (const cand of scenarioCandidates) {
      // Normaliza nome para agrupar (primeiros 8 chars uppercase)
      const key = cand.candidateName.toUpperCase().trim().slice(0, 12);
      if (!candidateMap[key]) {
        candidateMap[key] = {
          name: cand.candidateName,
          partyAcronym: cand.partyAcronym,
          partyColorHex: cand.partyColorHex,
          indicators: {},
          tendency: cand.tendency,
          pollCount: 0,
        };
      }
      candidateMap[key].pollCount++;
      if (cand.tendency) candidateMap[key].tendency = cand.tendency;

      // Agrega indicadores por candidato
      const candIndicators = allIndicatorValues.filter(
        iv => iv.pollScenarioCandidateId === cand.id && iv.isPerCandidate
      );
      for (const iv of candIndicators) {
        const code = iv.indicatorCode ?? "UNKNOWN";
        if (!candidateMap[key].indicators[code]) {
          candidateMap[key].indicators[code] = { weightedSum: 0, totalWeight: 0, values: [] };
        }
        candidateMap[key].indicators[code].weightedSum += iv.value * weight;
        candidateMap[key].indicators[code].totalWeight += weight;
        candidateMap[key].indicators[code].values.push(iv.value);
      }
    }
  }

  // 5. Calcula médias finais
  const candidates = Object.values(candidateMap)
    .filter(c => c.pollCount > 0 && c.indicators["INTENCAO_VOTO"])
    .map(c => ({
      name: c.name,
      partyAcronym: c.partyAcronym,
      partyColorHex: c.partyColorHex,
      tendency: c.tendency,
      pollCount: c.pollCount,
      indicators: Object.fromEntries(
        Object.entries(c.indicators).map(([code, agg]) => [
          code,
          {
            avg: agg.totalWeight > 0 ? Math.round((agg.weightedSum / agg.totalWeight) * 10) / 10 : 0,
            min: Math.min(...agg.values),
            max: Math.max(...agg.values),
            count: agg.values.length,
          },
        ])
      ),
    }))
    .sort((a, b) => (b.indicators["INTENCAO_VOTO"]?.avg ?? 0) - (a.indicators["INTENCAO_VOTO"]?.avg ?? 0));

  // 6. Indicadores gerais (Branco/Nulo, Indecisos)
  const generalMap: Record<string, { weightedSum: number; totalWeight: number; values: number[] }> = {};
  for (const scenario of allScenarios) {
    const poll = presidentialPolls.find(p => p.pollId === scenario.pollResearchId);
    const weight = poll?.sampleSize ?? 1000;
    const generalInds = allIndicatorValues.filter(iv => !iv.pollScenarioCandidateId && iv.pollScenarioId === scenario.id);
    for (const iv of generalInds) {
      const code = iv.indicatorCode ?? "UNKNOWN";
      if (!generalMap[code]) generalMap[code] = { weightedSum: 0, totalWeight: 0, values: [] };
      generalMap[code].weightedSum += iv.value * weight;
      generalMap[code].totalWeight += weight;
      generalMap[code].values.push(iv.value);
    }
  }
  const generalIndicators = Object.entries(generalMap).map(([code, agg]) => ({
    code,
    label: allIndicatorValues.find(iv => iv.indicatorCode === code)?.indicatorLabel ?? code,
    avg: agg.totalWeight > 0 ? Math.round((agg.weightedSum / agg.totalWeight) * 10) / 10 : 0,
    min: Math.min(...agg.values),
    max: Math.max(...agg.values),
  }));

  const totalSample = presidentialPolls.reduce((s, p) => s + (p.sampleSize ?? 0), 0);

  return c.json({
    polls: presidentialPolls,
    candidates,
    summary: {
      totalPolls: presidentialPolls.length,
      totalSample,
      lastUpdate: presidentialPolls[0]?.actualReleaseAt,
      generalIndicators,
    },
  });
});

// ─── ANÁLISE DE IA — STREAMING ────────────────────────────────────────────────
app.post("/dashboard/ai-analysis", authenticatedOnly, async (c) => {
  const { consolidation } = await c.req.json();

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });

  // Monta o prompt com os dados consolidados
  const candidateSummary = (consolidation.candidates as {
    name: string;
    partyAcronym?: string;
    tendency?: string;
    pollCount: number;
    indicators: Record<string, { avg: number; min: number; max: number }>;
  }[])
    .map((c, i) => {
      const intent = c.indicators["INTENCAO_VOTO"]?.avg ?? "—";
      const aprv = c.indicators["APROVACAO"]?.avg ?? "—";
      const rej = c.indicators["REJEICAO"]?.avg ?? "—";
      const tend = c.tendency === "SUBINDO" ? "▲ em alta" : c.tendency === "CAINDO" ? "▼ em queda" : "━ estável";
      return `${i + 1}. ${c.name} (${c.partyAcronym ?? "—"}): intenção=${intent}%, aprovação=${aprv}%, rejeição=${rej}%, tendência=${tend}, aparece em ${c.pollCount} pesquisa(s)`;
    })
    .join("\n");

  const general = (consolidation.summary?.generalIndicators as { code: string; label: string; avg: number }[] ?? [])
    .map(g => `  - ${g.label}: ${g.avg}%`)
    .join("\n");

  const prompt = `Você é um analista político especialista em eleições brasileiras, com amplo conhecimento do contexto eleitoral de 2026.

Abaixo estão os dados consolidados das pesquisas de intenção de voto para Presidente da República, agregados de ${consolidation.summary?.totalPolls ?? 0} pesquisas registradas, com amostra total de ${(consolidation.summary?.totalSample ?? 0).toLocaleString("pt-BR")} eleitores:

INTENÇÃO DE VOTO (média ponderada):
${candidateSummary}

INDICADORES GERAIS:
${general || "  - Dados não disponíveis"}

Com base nesses dados, redija uma análise política objetiva e técnica cobrindo:

1. **LIDERANÇA E VANTAGEM**: Quem está na frente e qual a solidez dessa posição (margem real considerando aprovação vs rejeição)
2. **CONDIÇÕES DE VITÓRIA NO 1° TURNO**: Qual candidato tem maior probabilidade de atingir 50%+1 dos votos válidos e por quê
3. **CENÁRIO DE 2° TURNO**: Como se configuraria o segundo turno; quem tem mais chances e por quê (considere que indecisos e eleitores de branco/nulo tendem a se redistribuir)
4. **RISCOS E VULNERABILIDADES**: O principal risco eleitoral de cada candidato com base em sua taxa de rejeição e tendência
5. **CONCLUSÃO TÁTICA**: Uma avaliação sintética de 3 a 5 linhas sobre o estado atual da disputa

Seja direto, técnico e sem eufemismos. Use dados para sustentar cada afirmação. Escreva em português do Brasil no estilo de um briefing de inteligência eleitoral.`;

  const result = streamText({
    model: openai.chat("anthropic/claude-haiku-4.5"),
    messages: [{ role: "user", content: prompt }],
    maxTokens: 1200,
  });

  return result.toTextStreamResponse();
});

app.get("/dashboard/recent-activity", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const logs = await db
    .select()
    .from(schema.auditLog)
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(20);
  return c.json(logs);
});

// =========================================================
// ELECTION CYCLES CRUD
// =========================================================

app.get("/election-cycles", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const cycles = await db.select().from(schema.electionCycle).orderBy(desc(schema.electionCycle.electionYear));
  return c.json(cycles);
});

app.post("/election-cycles", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.electionCycle).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "election_cycle", entityId: id, details: JSON.stringify(body) });
  return c.json({ id }, 201);
});

app.put("/election-cycles/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.electionCycle).set(body).where(eq(schema.electionCycle.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "election_cycle", entityId: c.req.param("id"), details: JSON.stringify(body) });
  return c.json({ success: true });
});

app.delete("/election-cycles/:id", authenticatedOnly, rolesRequired("SUPERADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.electionCycle).where(eq(schema.electionCycle.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "election_cycle", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// PARTIES CRUD
// =========================================================

app.get("/parties", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const q = c.req.query("q");
  let query = db.select().from(schema.party).$dynamic();
  if (q) query = query.where(like(schema.party.name, `%${q}%`));
  const parties = await query.orderBy(schema.party.acronym);
  return c.json(parties);
});

app.get("/parties/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const p = await db.select().from(schema.party).where(eq(schema.party.id, c.req.param("id")));
  if (!p.length) return c.json({ error: "Não encontrado" }, 404);
  return c.json(p[0]);
});

app.post("/parties", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.party).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "party", entityId: id, details: JSON.stringify(body) });
  return c.json({ id }, 201);
});

app.put("/parties/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.party).set({ ...body, colorHex: body.colorHex }).where(eq(schema.party.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "party", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/parties/:id", authenticatedOnly, rolesRequired("SUPERADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.party).where(eq(schema.party.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "party", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// PERSONS CRUD
// =========================================================

app.get("/persons", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const q = c.req.query("q");
  let query = db.select().from(schema.person).$dynamic();
  if (q) query = query.where(like(schema.person.fullName, `%${q}%`));
  const persons = await query.orderBy(schema.person.fullName).limit(100);
  return c.json(persons);
});

app.get("/persons/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const p = await db.select().from(schema.person).where(eq(schema.person.id, c.req.param("id")));
  if (!p.length) return c.json({ error: "Não encontrado" }, 404);
  return c.json(p[0]);
});

app.post("/persons", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.person).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "person", entityId: id });
  return c.json({ id }, 201);
});

app.put("/persons/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.person).set({ ...body, updatedAt: new Date() }).where(eq(schema.person.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "person", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/persons/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.person).where(eq(schema.person.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "person", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// ELECTIONS CRUD
// =========================================================

app.get("/elections", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const elections = await db
    .select({
      id: schema.election.id,
      electionCycleId: schema.election.electionCycleId,
      jurisdictionId: schema.election.jurisdictionId,
      officeId: schema.election.officeId,
      roundNumber: schema.election.roundNumber,
      seatsTotal: schema.election.seatsTotal,
      electorateTotal: schema.election.electorateTotal,
      validVotesTotal: schema.election.validVotesTotal,
      status: schema.election.status,
      officeName: schema.office.name,
      officeSphere: schema.office.sphere,
      jurisdictionName: schema.jurisdiction.name,
    })
    .from(schema.election)
    .leftJoin(schema.office, eq(schema.election.officeId, schema.office.id))
    .leftJoin(schema.jurisdiction, eq(schema.election.jurisdictionId, schema.jurisdiction.id))
    .orderBy(desc(schema.election.id))
    .limit(200);
  return c.json(elections);
});

app.post("/elections", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.election).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "election", entityId: id });
  return c.json({ id }, 201);
});

app.put("/elections/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.election).set(body).where(eq(schema.election.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "election", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/elections/:id", authenticatedOnly, rolesRequired("SUPERADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.election).where(eq(schema.election.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "election", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// CANDIDACIES CRUD
// =========================================================

app.get("/candidacies", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const candidacies = await db
    .select({
      id: schema.candidacy.id,
      ballotName: schema.candidacy.ballotName,
      ballotNumber: schema.candidacy.ballotNumber,
      status: schema.candidacy.status,
      candidacyMode: schema.candidacy.candidacyMode,
      candidacyRole: schema.candidacy.candidacyRole,
      incumbent: schema.candidacy.incumbent,
      totalNominalVotes: schema.candidacy.totalNominalVotes,
      resultStatus: schema.candidacy.resultStatus,
      personName: schema.person.fullName,
      partyAcronym: schema.party.acronym,
      partyColorHex: schema.party.colorHex,
      officeName: schema.office.name,
      electionId: schema.candidacy.electionId,
      personId: schema.candidacy.personId,
      partyId: schema.candidacy.partyId,
    })
    .from(schema.candidacy)
    .leftJoin(schema.person, eq(schema.candidacy.personId, schema.person.id))
    .leftJoin(schema.party, eq(schema.candidacy.partyId, schema.party.id))
    .leftJoin(schema.election, eq(schema.candidacy.electionId, schema.election.id))
    .leftJoin(schema.office, eq(schema.election.officeId, schema.office.id))
    .orderBy(desc(schema.candidacy.totalNominalVotes))
    .limit(200);
  return c.json(candidacies);
});

app.post("/candidacies", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.candidacy).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "candidacy", entityId: id });
  return c.json({ id }, 201);
});

app.put("/candidacies/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.candidacy).set({ ...body, updatedAt: new Date() }).where(eq(schema.candidacy.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "candidacy", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/candidacies/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.candidacy).where(eq(schema.candidacy.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "candidacy", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// POLL INDICATOR TYPES CRUD
// =========================================================

app.get("/poll-indicator-types", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const types = await db
    .select()
    .from(schema.pollIndicatorType)
    .orderBy(schema.pollIndicatorType.displayOrder, schema.pollIndicatorType.label);
  return c.json(types);
});

app.post("/poll-indicator-types", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.pollIndicatorType).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "poll_indicator_type", entityId: id });
  return c.json({ id }, 201);
});

app.put("/poll-indicator-types/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.pollIndicatorType).set(body).where(eq(schema.pollIndicatorType.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "poll_indicator_type", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/poll-indicator-types/:id", authenticatedOnly, rolesRequired("SUPERADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.pollIndicatorType).where(eq(schema.pollIndicatorType.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "poll_indicator_type", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// POLL RESEARCH CRUD (com filtros avançados)
// =========================================================

app.get("/polls", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const q = c.req.query();
  
  let query = db
    .select({
      id: schema.pollResearch.id,
      registrationCode: schema.pollResearch.registrationCode,
      instituteName: schema.pollResearch.instituteName,
      contractorName: schema.pollResearch.contractorName,
      electionCycleId: schema.pollResearch.electionCycleId,
      jurisdictionId: schema.pollResearch.jurisdictionId,
      officeId: schema.pollResearch.officeId,
      registeredAt: schema.pollResearch.registeredAt,
      plannedReleaseAt: schema.pollResearch.plannedReleaseAt,
      actualReleaseAt: schema.pollResearch.actualReleaseAt,
      sampleSize: schema.pollResearch.sampleSize,
      marginOfError: schema.pollResearch.marginOfError,
      confidenceLevel: schema.pollResearch.confidenceLevel,
      methodologySummary: schema.pollResearch.methodologySummary,
      status: schema.pollResearch.status,
      roundNumber: schema.pollResearch.roundNumber,
      // joins
      jurisdictionName: schema.jurisdiction.name,
      jurisdictionUf: schema.jurisdiction.ufCode,
      officeName: schema.office.name,
      officeSphere: schema.office.sphere,
    })
    .from(schema.pollResearch)
    .leftJoin(schema.jurisdiction, eq(schema.pollResearch.jurisdictionId, schema.jurisdiction.id))
    .leftJoin(schema.office, eq(schema.pollResearch.officeId, schema.office.id))
    .$dynamic();

  const conditions = [];
  if (q.jurisdictionId) conditions.push(eq(schema.pollResearch.jurisdictionId, q.jurisdictionId));
  if (q.officeId) conditions.push(eq(schema.pollResearch.officeId, q.officeId));
  if (q.status) conditions.push(eq(schema.pollResearch.status, q.status as "REGISTRADA" | "DIVULGADA" | "IMPUGNADA" | "SUSPENSA" | "CANCELADA"));
  if (q.electionCycleId) conditions.push(eq(schema.pollResearch.electionCycleId, q.electionCycleId));
  if (conditions.length > 0) query = query.where(and(...conditions));

  const polls = await query
    .orderBy(desc(schema.pollResearch.actualReleaseAt))
    .limit(200);
  return c.json(polls);
});

app.get("/polls/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const poll = await db
    .select({
      id: schema.pollResearch.id,
      registrationCode: schema.pollResearch.registrationCode,
      instituteName: schema.pollResearch.instituteName,
      contractorName: schema.pollResearch.contractorName,
      electionCycleId: schema.pollResearch.electionCycleId,
      jurisdictionId: schema.pollResearch.jurisdictionId,
      officeId: schema.pollResearch.officeId,
      registeredAt: schema.pollResearch.registeredAt,
      plannedReleaseAt: schema.pollResearch.plannedReleaseAt,
      actualReleaseAt: schema.pollResearch.actualReleaseAt,
      sampleSize: schema.pollResearch.sampleSize,
      marginOfError: schema.pollResearch.marginOfError,
      confidenceLevel: schema.pollResearch.confidenceLevel,
      methodologySummary: schema.pollResearch.methodologySummary,
      status: schema.pollResearch.status,
      roundNumber: schema.pollResearch.roundNumber,
      jurisdictionName: schema.jurisdiction.name,
      jurisdictionUf: schema.jurisdiction.ufCode,
      officeName: schema.office.name,
    })
    .from(schema.pollResearch)
    .leftJoin(schema.jurisdiction, eq(schema.pollResearch.jurisdictionId, schema.jurisdiction.id))
    .leftJoin(schema.office, eq(schema.pollResearch.officeId, schema.office.id))
    .where(eq(schema.pollResearch.id, c.req.param("id")));
  if (!poll.length) return c.json({ error: "Não encontrado" }, 404);
  return c.json(poll[0]);
});

app.get("/polls/:id/results", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const results = await db
    .select()
    .from(schema.pollResult)
    .where(eq(schema.pollResult.pollResearchId, c.req.param("id")))
    .orderBy(schema.pollResult.position);
  return c.json(results);
});

// Cenários de uma pesquisa
app.get("/polls/:id/scenarios", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const scenarios = await db
    .select()
    .from(schema.pollScenario)
    .where(eq(schema.pollScenario.pollResearchId, c.req.param("id")))
    .orderBy(schema.pollScenario.orderIndex, schema.pollScenario.scenarioType);
  return c.json(scenarios);
});

app.post("/polls/:id/scenarios", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.pollScenario).values({ id, pollResearchId: c.req.param("id"), ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "poll_scenario", entityId: id });
  return c.json({ id }, 201);
});

app.put("/polls/:pollId/scenarios/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.pollScenario).set(body).where(eq(schema.pollScenario.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "poll_scenario", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/polls/:pollId/scenarios/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  // cascade deletes candidates + values
  const candidates = await db.select({ id: schema.pollScenarioCandidate.id })
    .from(schema.pollScenarioCandidate)
    .where(eq(schema.pollScenarioCandidate.pollScenarioId, c.req.param("id")));
  for (const cand of candidates) {
    await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioCandidateId, cand.id));
  }
  await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioId, c.req.param("id")));
  await db.delete(schema.pollScenarioCandidate).where(eq(schema.pollScenarioCandidate.pollScenarioId, c.req.param("id")));
  await db.delete(schema.pollScenario).where(eq(schema.pollScenario.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "poll_scenario", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// Candidatos de um cenário
app.get("/scenarios/:id/candidates", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const candidates = await db
    .select()
    .from(schema.pollScenarioCandidate)
    .where(eq(schema.pollScenarioCandidate.pollScenarioId, c.req.param("id")))
    .orderBy(schema.pollScenarioCandidate.orderIndex);
  return c.json(candidates);
});

app.post("/scenarios/:id/candidates", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.pollScenarioCandidate).values({ id, pollScenarioId: c.req.param("id"), ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "poll_scenario_candidate", entityId: id });
  return c.json({ id }, 201);
});

app.put("/scenarios/:scenarioId/candidates/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.pollScenarioCandidate).set(body).where(eq(schema.pollScenarioCandidate.id, c.req.param("id")));
  return c.json({ success: true });
});

app.delete("/scenarios/:scenarioId/candidates/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioCandidateId, c.req.param("id")));
  await db.delete(schema.pollScenarioCandidate).where(eq(schema.pollScenarioCandidate.id, c.req.param("id")));
  return c.json({ success: true });
});

// Valores de indicadores de um cenário (leitura completa com joins)
app.get("/scenarios/:id/indicators", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const values = await db
    .select({
      id: schema.pollIndicatorValue.id,
      pollScenarioId: schema.pollIndicatorValue.pollScenarioId,
      pollScenarioCandidateId: schema.pollIndicatorValue.pollScenarioCandidateId,
      indicatorTypeId: schema.pollIndicatorValue.indicatorTypeId,
      value: schema.pollIndicatorValue.value,
      notes: schema.pollIndicatorValue.notes,
      indicatorCode: schema.pollIndicatorType.code,
      indicatorLabel: schema.pollIndicatorType.label,
      indicatorValueType: schema.pollIndicatorType.valueType,
      isPerCandidate: schema.pollIndicatorType.isPerCandidate,
      candidateName: schema.pollScenarioCandidate.candidateName,
      partyAcronym: schema.pollScenarioCandidate.partyAcronym,
      partyColorHex: schema.pollScenarioCandidate.partyColorHex,
      candidateOrder: schema.pollScenarioCandidate.orderIndex,
    })
    .from(schema.pollIndicatorValue)
    .leftJoin(schema.pollIndicatorType, eq(schema.pollIndicatorValue.indicatorTypeId, schema.pollIndicatorType.id))
    .leftJoin(schema.pollScenarioCandidate, eq(schema.pollIndicatorValue.pollScenarioCandidateId, schema.pollScenarioCandidate.id))
    .where(eq(schema.pollIndicatorValue.pollScenarioId, c.req.param("id")))
    .orderBy(schema.pollScenarioCandidate.orderIndex, schema.pollIndicatorType.displayOrder);
  return c.json(values);
});

app.post("/scenarios/:id/indicators", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const rows = Array.isArray(body) ? body : [body];
  const toInsert = rows.map((r: Record<string, unknown>) => ({ id: nanoid(), pollScenarioId: c.req.param("id"), ...r }));
  await db.insert(schema.pollIndicatorValue).values(toInsert);
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "poll_indicator_value", entityId: c.req.param("id") });
  return c.json({ inserted: toInsert.length }, 201);
});

app.put("/scenarios/:scenarioId/indicators/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.pollIndicatorValue).set(body).where(eq(schema.pollIndicatorValue.id, c.req.param("id")));
  return c.json({ success: true });
});

app.delete("/scenarios/:scenarioId/indicators/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.id, c.req.param("id")));
  return c.json({ success: true });
});

// Upsert em lote: salvar todos indicadores de um cenário de uma vez
app.post("/scenarios/:id/indicators/bulk", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body: { candidateId?: string; indicatorTypeId: string; value: number; notes?: string }[] = await c.req.json();
  const u = c.get("user") as schema.User;
  const scenarioId = c.req.param("id");
  
  // Delete existing for this scenario (full replace)
  await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioId, scenarioId));
  
  if (body.length > 0) {
    const toInsert = body.map(r => ({
      id: nanoid(),
      pollScenarioId: scenarioId,
      pollScenarioCandidateId: r.candidateId ?? null,
      indicatorTypeId: r.indicatorTypeId,
      value: r.value,
      notes: r.notes,
    }));
    await db.insert(schema.pollIndicatorValue).values(toInsert);
  }
  
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "BULK_UPDATE", entity: "poll_indicator_value", entityId: scenarioId });
  return c.json({ saved: body.length });
});

app.post("/polls", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();

  // Auto-assign electionCycleId if not provided — pick first active cycle
  let electionCycleId = body.electionCycleId;
  if (!electionCycleId) {
    const cycles = await db.select({ id: schema.electionCycle.id })
      .from(schema.electionCycle)
      .orderBy(desc(schema.electionCycle.electionYear))
      .limit(1);
    if (cycles.length === 0) return c.json({ error: "Nenhum ciclo eleitoral cadastrado" }, 400);
    electionCycleId = cycles[0].id;
  }

  const POLL_FIELDS = ["registrationCode","instituteName","contractorName","jurisdictionId","officeId",
    "electionCycleId","plannedReleaseAt","actualReleaseAt","sampleSize","marginOfError","confidenceLevel",
    "methodologySummary","status","scenarioType","roundNumber"] as const;

  const safe: Record<string, unknown> = { electionCycleId };
  for (const k of POLL_FIELDS) if (body[k] !== undefined && body[k] !== "") safe[k] = body[k];
  // Ensure empty strings for optional FK fields become null
  if (safe.officeId === "") safe.officeId = null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await db.insert(schema.pollResearch).values({ id, ...safe } as any);
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "poll_research", entityId: id });
  return c.json({ id }, 201);
});

app.post("/polls/:id/results", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const rows = Array.isArray(body) ? body : [body];
  const toInsert = rows.map((r: Record<string, unknown>) => ({ id: nanoid(), pollResearchId: c.req.param("id"), ...r }));
  await db.insert(schema.pollResult).values(toInsert);
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "poll_result", entityId: c.req.param("id") });
  return c.json({ inserted: toInsert.length }, 201);
});

app.put("/polls/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;

  const POLL_FIELDS = ["registrationCode","instituteName","contractorName","jurisdictionId","officeId",
    "electionCycleId","plannedReleaseAt","actualReleaseAt","sampleSize","marginOfError","confidenceLevel",
    "methodologySummary","status","scenarioType","roundNumber"] as const;

  const safe: Record<string, unknown> = {};
  for (const k of POLL_FIELDS) if (body[k] !== undefined) safe[k] = body[k] === "" ? null : body[k];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await db.update(schema.pollResearch).set({ ...safe, updatedAt: new Date() } as any).where(eq(schema.pollResearch.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "poll_research", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/polls/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  // cascade manual: indicadores → candidatos → cenários → resultados → pesquisa
  const scenarios = await db.select({ id: schema.pollScenario.id }).from(schema.pollScenario).where(eq(schema.pollScenario.pollResearchId, c.req.param("id")));
  for (const sc of scenarios) {
    await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioId, sc.id));
    await db.delete(schema.pollScenarioCandidate).where(eq(schema.pollScenarioCandidate.pollScenarioId, sc.id));
  }
  await db.delete(schema.pollScenario).where(eq(schema.pollScenario.pollResearchId, c.req.param("id")));
  await db.delete(schema.pollResult).where(eq(schema.pollResult.pollResearchId, c.req.param("id")));
  await db.delete(schema.pollResearch).where(eq(schema.pollResearch.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "poll_research", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// JURISDICTIONS & OFFICES (reference data)
// =========================================================

app.get("/jurisdictions", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const jurisdictions = await db.select().from(schema.jurisdiction).where(eq(schema.jurisdiction.active, true)).limit(500);
  return c.json(jurisdictions);
});

app.post("/jurisdictions", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.jurisdiction).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "jurisdiction", entityId: id });
  return c.json({ id }, 201);
});

app.get("/offices", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const offices = await db.select().from(schema.office).where(eq(schema.office.active, true));
  return c.json(offices);
});

app.post("/offices", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.office).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "office", entityId: id });
  return c.json({ id }, 201);
});

// =========================================================
// ALERTS
// =========================================================

app.get("/alerts", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const alerts = await db
    .select()
    .from(schema.alert)
    .where(eq(schema.alert.userId, u?.id))
    .orderBy(desc(schema.alert.createdAt))
    .limit(50);
  return c.json(alerts);
});

app.post("/alerts", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const id = nanoid();
  await db.insert(schema.alert).values({ id, ...body });
  return c.json({ id }, 201);
});

app.put("/alerts/:id/read", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.alert).set({ read: true }).where(eq(schema.alert.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// AUDIT LOGS
// =========================================================

app.get("/audit-logs", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const logs = await db
    .select()
    .from(schema.auditLog)
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(200);
  return c.json(logs);
});

// =========================================================
// USERS MANAGEMENT
// =========================================================

app.get("/users", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const users = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      role: schema.user.role,
      active: schema.user.active,
      createdAt: schema.user.createdAt,
      lastLoginAt: schema.user.lastLoginAt,
    })
    .from(schema.user)
    .orderBy(schema.user.name);
  return c.json(users);
});

app.put("/users/:id/role", authenticatedOnly, rolesRequired("SUPERADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { role } = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.user).set({ role }).where(eq(schema.user.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE_ROLE", entity: "user", entityId: c.req.param("id"), details: `Role: ${role}`, severity: "WARNING" });
  return c.json({ success: true });
});

app.put("/users/:id/toggle-active", authenticatedOnly, rolesRequired("SUPERADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { active } = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.user).set({ active }).where(eq(schema.user.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "TOGGLE_ACTIVE", entity: "user", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// LEGAL CASES
// =========================================================

app.get("/legal-cases", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const cases = await db.select().from(schema.legalCase).orderBy(desc(schema.legalCase.createdAt)).limit(100);
  return c.json(cases);
});

app.post("/legal-cases", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.legalCase).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "legal_case", entityId: id });
  return c.json({ id }, 201);
});

app.put("/legal-cases/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  await db.update(schema.legalCase).set(body).where(eq(schema.legalCase.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "legal_case", entityId: c.req.param("id") });
  return c.json({ success: true });
});

// =========================================================
// CALENDAR
// =========================================================

app.get("/calendar", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const events = await db
    .select()
    .from(schema.electoralCalendar)
    .orderBy(schema.electoralCalendar.eventDate)
    .limit(100);
  return c.json(events);
});

app.post("/calendar", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  await db.insert(schema.electoralCalendar).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "calendar", entityId: id });
  return c.json({ id }, 201);
});

// =========================================================
// ANÁLISE DE CENÁRIOS — CRUD
// =========================================================

app.get("/scenario-analyses", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const q = c.req.query();
  const analyses = await db
    .select({
      id: schema.scenarioAnalysis.id,
      name: schema.scenarioAnalysis.name,
      description: schema.scenarioAnalysis.description,
      jurisdictionId: schema.scenarioAnalysis.jurisdictionId,
      officeId: schema.scenarioAnalysis.officeId,
      status: schema.scenarioAnalysis.status,
      totalElectorate: schema.scenarioAnalysis.totalElectorate,
      estimatedTurnout: schema.scenarioAnalysis.estimatedTurnout,
      estimatedAbstention: schema.scenarioAnalysis.estimatedAbstention,
      estimatedNullBlank: schema.scenarioAnalysis.estimatedNullBlank,
      aiGeneratedAt: schema.scenarioAnalysis.aiGeneratedAt,
      createdAt: schema.scenarioAnalysis.createdAt,
      updatedAt: schema.scenarioAnalysis.updatedAt,
      jurisdictionName: schema.jurisdiction.name,
      jurisdictionUf: schema.jurisdiction.ufCode,
      officeName: schema.office.name,
      officeSphere: schema.office.sphere,
    })
    .from(schema.scenarioAnalysis)
    .leftJoin(schema.jurisdiction, eq(schema.scenarioAnalysis.jurisdictionId, schema.jurisdiction.id))
    .leftJoin(schema.office, eq(schema.scenarioAnalysis.officeId, schema.office.id))
    .orderBy(desc(schema.scenarioAnalysis.updatedAt))
    .limit(100);
  return c.json(analyses);
});

app.get("/scenario-analyses/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [analysis] = await db
    .select()
    .from(schema.scenarioAnalysis)
    .where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  if (!analysis) return c.json({ error: "Não encontrado" }, 404);

  const candidates = await db
    .select()
    .from(schema.scenarioAnalysisCandidate)
    .where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, c.req.param("id")))
    .orderBy(schema.scenarioAnalysisCandidate.orderIndex);

  const [jurisdiction] = await db.select().from(schema.jurisdiction).where(eq(schema.jurisdiction.id, analysis.jurisdictionId));
  const [office] = await db.select().from(schema.office).where(eq(schema.office.id, analysis.officeId));

  return c.json({ ...analysis, candidates, jurisdictionName: jurisdiction?.name, jurisdictionUf: jurisdiction?.ufCode, officeName: office?.name });
});

app.post("/scenario-analyses", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  const SCENARIO_FIELDS = ["name","description","jurisdictionId","officeId","electionCycleId","status",
    "totalElectorate","estimatedTurnout","estimatedAbstention","estimatedNullBlank","estimatedValidVotes",
    "pctMale","pctFemale","pctYouth","pctElderly",
    "pctFarLeft","pctLeft","pctCenterLeft","pctCenter","pctCenterRight","pctRight","pctFarRight",
    "pctIdeologicalVote","pctCandidateVote","pctPartyVote","seatsTotal"];
  const safe = Object.fromEntries(SCENARIO_FIELDS.filter(k => k in body && body[k] !== undefined).map(k => [k, body[k]]));
  await db.insert(schema.scenarioAnalysis).values({ id, ...safe, createdByUserId: u?.id });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "scenario_analysis", entityId: id });
  return c.json({ id }, 201);
});

app.put("/scenario-analyses/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const SCENARIO_FIELDS = ["name","description","jurisdictionId","officeId","electionCycleId","status",
    "totalElectorate","estimatedTurnout","estimatedAbstention","estimatedNullBlank","estimatedValidVotes",
    "pctMale","pctFemale","pctYouth","pctElderly",
    "pctFarLeft","pctLeft","pctCenterLeft","pctCenter","pctCenterRight","pctRight","pctFarRight",
    "pctIdeologicalVote","pctCandidateVote","pctPartyVote","seatsTotal"];
  const safe = Object.fromEntries(SCENARIO_FIELDS.filter(k => k in body && body[k] !== undefined).map(k => [k, body[k]]));
  await db.update(schema.scenarioAnalysis)
    .set({ ...safe, updatedAt: new Date() })
    .where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "scenario_analysis", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/scenario-analyses/:id", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.scenarioAnalysisCandidate).where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, c.req.param("id")));
  await db.delete(schema.scenarioAnalysis).where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "scenario_analysis", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

app.post("/scenario-analyses/:id/duplicate", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const srcId = c.req.param("id");

  const [src] = await db.select().from(schema.scenarioAnalysis).where(eq(schema.scenarioAnalysis.id, srcId));
  if (!src) return c.json({ error: "Não encontrado" }, 404);

  const candidates = await db.select().from(schema.scenarioAnalysisCandidate)
    .where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, srcId))
    .orderBy(schema.scenarioAnalysisCandidate.orderIndex);

  const newId = nanoid();
  const SCENARIO_COPY_FIELDS = ["description","jurisdictionId","officeId","electionCycleId",
    "totalElectorate","estimatedTurnout","estimatedAbstention","estimatedNullBlank","estimatedValidVotes",
    "pctMale","pctFemale","pctYouth","pctElderly",
    "pctFarLeft","pctLeft","pctCenterLeft","pctCenter","pctCenterRight","pctRight","pctFarRight",
    "pctIdeologicalVote","pctCandidateVote","pctPartyVote"] as const;

  const scenarioCopy: Record<string, unknown> = { id: newId, name: `Cópia de ${src.name}`, status: "RASCUNHO", createdByUserId: u?.id };
  for (const k of SCENARIO_COPY_FIELDS) {
    if (src[k] !== undefined && src[k] !== null) scenarioCopy[k] = src[k];
  }
  await db.insert(schema.scenarioAnalysis).values(scenarioCopy as any);

  for (const cand of candidates) {
    await db.insert(schema.scenarioAnalysisCandidate).values({
      id: nanoid(),
      scenarioAnalysisId: newId,
      personId: cand.personId,
      partyId: cand.partyId,
      candidateName: cand.candidateName,
      partyAcronym: cand.partyAcronym,
      partyColorHex: cand.partyColorHex,
      baseVotingIntention: cand.baseVotingIntention,
      baseApproval: cand.baseApproval,
      baseRejection: cand.baseRejection,
      voterPctMale: cand.voterPctMale,
      voterPctFemale: cand.voterPctFemale,
      voterPctYouth: cand.voterPctYouth,
      voterPctElderly: cand.voterPctElderly,
      voterPctFarLeft: cand.voterPctFarLeft,
      voterPctLeft: cand.voterPctLeft,
      voterPctCenterLeft: cand.voterPctCenterLeft,
      voterPctCenter: cand.voterPctCenter,
      voterPctCenterRight: cand.voterPctCenterRight,
      voterPctRight: cand.voterPctRight,
      voterPctFarRight: cand.voterPctFarRight,
      orderIndex: cand.orderIndex,
      notes: cand.notes,
      // projectedVotes, projectedPct, viabilityScore omitidos — recalcular
    });
  }

  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "scenario_analysis", entityId: newId });
  return c.json({ id: newId }, 201);
});

// ── Candidatos do cenário ─────────────────────────────────────────────────────

app.get("/scenario-analyses/:id/candidates", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const candidates = await db
    .select()
    .from(schema.scenarioAnalysisCandidate)
    .where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, c.req.param("id")))
    .orderBy(schema.scenarioAnalysisCandidate.orderIndex);
  return c.json(candidates);
});

app.post("/scenario-analyses/:id/candidates", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const cid = nanoid();
  await db.insert(schema.scenarioAnalysisCandidate).values({ id: cid, scenarioAnalysisId: c.req.param("id"), ...body });
  return c.json({ id: cid }, 201);
});

app.put("/scenario-analyses/:id/candidates/:cid", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.scenarioAnalysisCandidate).set(body).where(eq(schema.scenarioAnalysisCandidate.id, c.req.param("cid")));
  return c.json({ success: true });
});

app.delete("/scenario-analyses/:id/candidates/:cid", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.scenarioAnalysisCandidate).where(eq(schema.scenarioAnalysisCandidate.id, c.req.param("cid")));
  return c.json({ success: true });
});

// ── Perfil de candidato via IA (Perplexity Sonar — busca web) ─────────────────
app.post("/scenario-analyses/candidate-profile", authenticatedOnly, async (c) => {
  const { candidateName, partyAcronym, jurisdiction, office } = await c.req.json();
  if (!candidateName) return c.json({ error: "candidateName obrigatório" }, 400);

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });

  const context = [
    jurisdiction ? `Estado/região: ${jurisdiction}` : "",
    office ? `Cargo disputado: ${office}` : "",
  ].filter(Boolean).join(" | ");

  const prompt = `Você é um analista político brasileiro especializado em eleições de 2026. Pesquise e resuma em até 300 palavras o perfil político atual de ${candidateName}${partyAcronym ? ` (${partyAcronym})` : ""}${context ? ` — ${context}` : ""}.

Escreva em parágrafos corridos, sem Markdown, sem negrito, sem listas, sem títulos e sem números de referência. Cubra os seguintes aspectos:
- Cargo atual e histórico de mandatos
- Realizações e projetos de destaque
- Escândalos, denúncias ou investigações relevantes
- Imagem pública, pontos fortes e vulnerabilidades eleitorais
- Base eleitoral e posicionamento ideológico

Seja factual e objetivo. Não inclua notas de rodapé, números de referência, colchetes ou citações. Se não encontrar informações confiáveis sobre este candidato, indique isso em texto simples.`;

  const { text } = await generateText({
    model: openai.chat("perplexity/sonar"),
    messages: [{ role: "user", content: prompt }],
    maxTokens: 600,
  });

  // Sanitiza resquícios de Markdown e referências numéricas do Perplexity
  let clean = text;
  // Remove citation numbers: [1], [2][3], [1, 2]
  clean = clean.replace(/\[\d+(?:,\s*\d+)*\]/g, "");
  // Remove markdown bold/italic: **text**, *text*, __text__, _text_
  clean = clean.replace(/\*{1,2}([^*\n]+)\*{1,2}/g, "$1");
  clean = clean.replace(/_{1,2}([^_\n]+)_{1,2}/g, "$1");
  // Remove markdown headings: ## Title → Title
  clean = clean.replace(/^#{1,6}\s+/gm, "");
  // Remove markdown list markers at line start: "1. ", "- ", "* "
  clean = clean.replace(/^\s*\d+\.\s+/gm, "");
  clean = clean.replace(/^\s*[-*]\s+/gm, "");
  // Collapse multiple blank lines
  clean = clean.replace(/\n{3,}/g, "\n\n").trim();

  return c.json({ profile: clean });
});

// ── Cálculo automático de projeções ──────────────────────────────────────────
// POST /scenario-analyses/:id/calculate
// Roda a projeção de votos com base nos parâmetros e salva nos candidatos
app.post("/scenario-analyses/:id/calculate", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");

  const [analysis] = await db.select().from(schema.scenarioAnalysis).where(eq(schema.scenarioAnalysis.id, id));
  if (!analysis) return c.json({ error: "Não encontrado" }, 404);

  // Buscar vagas: 1º usa campo direto do cenário, 2º busca na tabela election, 3º fallback=1
  let seatsTotal = analysis.seatsTotal ?? 0;
  if (!seatsTotal) {
    const electionConditions = [
      eq(schema.election.officeId, analysis.officeId),
      eq(schema.election.jurisdictionId, analysis.jurisdictionId),
    ];
    if (analysis.electionCycleId) electionConditions.push(eq(schema.election.electionCycleId, analysis.electionCycleId));
    const [linkedElection] = await db.select().from(schema.election).where(and(...electionConditions)).limit(1);
    seatsTotal = linkedElection?.seatsTotal ?? 1;
  }

  const candidates = await db
    .select().from(schema.scenarioAnalysisCandidate)
    .where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, id));

  const electorate = analysis.totalElectorate ?? 0;
  const turnoutPct = (analysis.estimatedTurnout ?? 75) / 100;
  const nullBlankPct = (analysis.estimatedNullBlank ?? 8) / 100;
  const totalVoters = Math.round(electorate * turnoutPct);
  const validVotes = Math.round(totalVoters * (1 - nullBlankPct));

  // Etapa 1: calcular projectedPct para todos os candidatos
  const totalIntention = candidates.reduce((s, c) => s + (c.baseVotingIntention ?? 0), 0);
  const withProjection = candidates.map(cand => {
    const intention = cand.baseVotingIntention ?? 0;
    const sharePct = totalIntention > 0 ? intention / totalIntention : 0;
    const projectedVotes = Math.round(validVotes * sharePct);
    const projectedPct = validVotes > 0 ? (projectedVotes / validVotes) * 100 : 0;
    return { ...cand, projectedVotes, projectedPct };
  });

  // Etapa 2: ordenar por projectedPct para determinar posição relativa às vagas
  const sorted = [...withProjection].sort((a, b) => b.projectedPct - a.projectedPct);
  const cutoffPct = sorted[seatsTotal - 1]?.projectedPct ?? 0; // pct do último eleito

  // Etapa 3: calcular viabilityScore baseado na posição em relação às vagas
  const viabilityMap = new Map<string, number>();
  sorted.forEach((cand, idx) => {
    const rank = idx + 1; // 1-indexed
    let score: number;

    if (rank <= seatsTotal) {
      // Dentro das vagas
      const pctAboveCutoff = cand.projectedPct - cutoffPct;
      if (pctAboveCutoff >= 5) {
        // Folga confortável: score entre 80-100 proporcional ao rank
        score = Math.round(100 - (rank - 1) * (20 / Math.max(seatsTotal, 1)));
      } else {
        // Na margem: score entre 45-79
        score = Math.round(70 - (rank - 1) * (25 / Math.max(seatsTotal, 1)));
      }
    } else {
      // Fora das vagas
      const pctBehindCutoff = cutoffPct - cand.projectedPct;
      if (pctBehindCutoff <= 3) {
        score = 30; // BAIXA — fora por margem pequena
      } else {
        score = Math.max(5, Math.round(20 - (pctBehindCutoff - 3) * 2)); // INVIÁVEL
      }
    }

    viabilityMap.set(cand.id, Math.max(0, Math.min(100, score)));
  });

  // Etapa 4: persistir resultados
  for (const cand of withProjection) {
    const viabilityScore = viabilityMap.get(cand.id) ?? 0;
    await db.update(schema.scenarioAnalysisCandidate)
      .set({
        projectedVotes: cand.projectedVotes,
        projectedPct: Math.round(cand.projectedPct * 10) / 10,
        viabilityScore: Math.round(viabilityScore * 10) / 10,
      })
      .where(eq(schema.scenarioAnalysisCandidate.id, cand.id));
  }

  // Atualizar estimativas gerais
  await db.update(schema.scenarioAnalysis)
    .set({ updatedAt: new Date() })
    .where(eq(schema.scenarioAnalysis.id, id));

  return c.json({
    totalElectorate: electorate,
    estimatedVoters: totalVoters,
    estimatedValidVotes: validVotes,
    estimatedNullBlankVotes: totalVoters - validVotes,
    estimatedAbstentions: electorate - totalVoters,
  });
});

// ── Análise de IA para cenário — Streaming ────────────────────────────────────
app.post("/scenario-analyses/:id/ai-analysis", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");

  const body = await c.req.json().catch(() => ({}));
  const contextFromRequest: string = body.additionalContext ?? "";

  const [analysis] = await db.select().from(schema.scenarioAnalysis).where(eq(schema.scenarioAnalysis.id, id));
  if (!analysis) return c.json({ error: "Não encontrado" }, 404);

  const contextToUse = contextFromRequest.trim() || (analysis.additionalContext ?? "").trim();

  const candidates = await db.select().from(schema.scenarioAnalysisCandidate)
    .where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, id))
    .orderBy(schema.scenarioAnalysisCandidate.orderIndex);

  const [jurisdiction] = await db.select().from(schema.jurisdiction).where(eq(schema.jurisdiction.id, analysis.jurisdictionId));
  const [office] = await db.select().from(schema.office).where(eq(schema.office.id, analysis.officeId));
  const [electionCycle] = analysis.electionCycleId
    ? await db.select().from(schema.electionCycle).where(eq(schema.electionCycle.id, analysis.electionCycleId))
    : [];
  const electionYear = electionCycle?.electionYear ?? new Date().getFullYear();
  const electionKind = electionCycle?.electionKind === "MUNICIPAL" ? "MUNICIPAIS" : "GERAIS";

  // Buscar election vinculada para obter seatsTotal
  const electionConditions = [
    eq(schema.election.officeId, analysis.officeId),
    eq(schema.election.jurisdictionId, analysis.jurisdictionId),
  ];
  if (analysis.electionCycleId) electionConditions.push(eq(schema.election.electionCycleId, analysis.electionCycleId));
  const [linkedElection] = await db.select().from(schema.election).where(and(...electionConditions)).limit(1);
  const seatsTotal = linkedElection?.seatsTotal ?? 1;

  // Metadados do sistema eleitoral
  const electoralSystemLabel = office?.electoralSystem === "PROPORCIONAL"
    ? "Proporcional (lista aberta) — eleitos os mais votados até completar as vagas"
    : "Majoritário — eleitos por pluralidade de votos";
  const secondRoundNote = office?.allowsSecondRound
    ? "Prevê 2° turno se nenhum candidato atingir maioria absoluta (50%+1 dos votos válidos)"
    : "NÃO há segundo turno — todos os eleitos são definidos no 1° turno por pluralidade de votos";

  const electorate = analysis.totalElectorate ?? 0;
  const turnout = analysis.estimatedTurnout ?? 75;
  const nullBlank = analysis.estimatedNullBlank ?? 8;
  const abstention = analysis.estimatedAbstention ?? 25;
  const validVotesPct = analysis.estimatedValidVotes ?? (100 - nullBlank);

  const votersExpected = Math.round(electorate * (turnout / 100));
  const validVotesExpected = Math.round(votersExpected * ((100 - nullBlank) / 100));

  const candBlock = candidates.map((c, i) => {
    const proj = c.projectedVotes ? `${c.projectedVotes.toLocaleString("pt-BR")} votos (${c.projectedPct?.toFixed(1)}%)` : "não calculado";
    const viab = c.viabilityScore ? `${c.viabilityScore}/100` : "—";
    const spectrum = [
      c.voterPctFarLeft && `ext.esq=${c.voterPctFarLeft}%`,
      c.voterPctLeft && `esq=${c.voterPctLeft}%`,
      c.voterPctCenterLeft && `c.esq=${c.voterPctCenterLeft}%`,
      c.voterPctCenter && `centro=${c.voterPctCenter}%`,
      c.voterPctCenterRight && `c.dir=${c.voterPctCenterRight}%`,
      c.voterPctRight && `dir=${c.voterPctRight}%`,
      c.voterPctFarRight && `ext.dir=${c.voterPctFarRight}%`,
    ].filter(Boolean).join(", ") || "não informado";

    return `${i + 1}. **${c.candidateName}** (${c.partyAcronym ?? "—"})${c.notes ? ` — ${c.notes}` : ""}
   - Intenção de voto: ${c.baseVotingIntention ?? "—"}% | Aprovação: ${c.baseApproval ?? "—"}% | Rejeição: ${c.baseRejection ?? "—"}%
   - Projeção: ${proj} | Viabilidade: ${viab}
   - Eleitor: ${c.voterPctMale ?? "—"}% M / ${c.voterPctFemale ?? "—"}% F | Jovens (≤29): ${c.voterPctYouth ?? "—"}%
   - Espectro do eleitorado: ${spectrum}`;
  }).join("\n\n");

  const spectrumBlock = [
    analysis.pctFarLeft && `Extrema Esquerda: ${analysis.pctFarLeft}%`,
    analysis.pctLeft && `Esquerda: ${analysis.pctLeft}%`,
    analysis.pctCenterLeft && `Centro-Esquerda: ${analysis.pctCenterLeft}%`,
    analysis.pctCenter && `Centro: ${analysis.pctCenter}%`,
    analysis.pctCenterRight && `Centro-Direita: ${analysis.pctCenterRight}%`,
    analysis.pctRight && `Direita: ${analysis.pctRight}%`,
    analysis.pctFarRight && `Extrema Direita: ${analysis.pctFarRight}%`,
  ].filter(Boolean).join(" | ") || "não informado";

  const prompt = `Você é um cientista político e estrategista eleitoral especialista em eleições brasileiras. Você receberá os dados de um cenário eleitoral específico e deverá elaborar um estudo técnico detalhado sobre a viabilidade de cada candidato.

## DADOS DO CENÁRIO

**Eleição:** ${office?.name ?? "—"} — ${jurisdiction?.name ?? "—"} ${jurisdiction?.ufCode ? `(${jurisdiction.ufCode})` : ""} — ELEIÇÕES ${electionKind} ${electionYear}
**Sistema eleitoral:** ${electoralSystemLabel}
**Vagas em disputa:** ${seatsTotal}
**Segundo turno:** ${secondRoundNote}
**Cenário:** ${analysis.name}
${analysis.description ? `**Descrição:** ${analysis.description}` : ""}

## DADOS DO ELEITORADO

- Eleitorado total: ${electorate.toLocaleString("pt-BR")} eleitores
- Comparecimento estimado: ${turnout}% (~${votersExpected.toLocaleString("pt-BR")} eleitores)
- Abstenção estimada: ${abstention}%
- Votos nulos/brancos estimados: ${nullBlank}%
- Votos válidos estimados: ~${validVotesExpected.toLocaleString("pt-BR")} votos
- Perfil: ${analysis.pctMale ?? "—"}% masculino / ${analysis.pctFemale ?? "—"}% feminino
- Jovens (até 29 anos): ${analysis.pctYouth ?? "—"}%
- Voto ideológico: ${analysis.pctIdeologicalVote ?? "—"}% | Voto no candidato: ${analysis.pctCandidateVote ?? "—"}% | Voto na legenda: ${analysis.pctPartyVote ?? "—"}%
- Espectro político do eleitorado: ${spectrumBlock}

## CANDIDATOS

${candBlock}
${contextToUse ? `\n---\n\n## CONTEXTO ADICIONAL FORNECIDO PELO ANALISTA\n\n${contextToUse}\n` : ""}
---

## INSTRUÇÕES DE ANÁLISE

Elabore um estudo técnico completo de viabilidade eleitoral com os seguintes tópicos:

### 1. CONTEXTO DO PLEITO
Breve contextualização do eleitorado, das características da região e do impacto do espectro político na disputa.

### 2. ANÁLISE DE VIABILIDADE POR CANDIDATO
Para **cada candidato**, analise separadamente:
- **Piso e teto eleitoral**: qual é o mínimo garantido e o máximo alcançável com base em aprovação e rejeição
- **Compatibilidade ideológica**: alinhamento entre o perfil do candidato e o espectro do eleitorado local
- **Perfil demográfico dos eleitores**: como a distribuição de gênero e faixa etária impacta a campanha
- **Risco de rejeição**: quão vulnerável é o candidato à estratégia adversária de rejeição
- **Estratégia recomendada**: o que o candidato precisa fazer para aumentar sua viabilidade

### 3. DINÂMICA DA DISPUTA
- Análise do confronto entre os candidatos
- Quem são os candidatos que disputam o mesmo perfil de eleitor
- Possibilidade de segundo turno e como se configuraria

### 4. VARIÁVEIS CRÍTICAS
- Impacto dos indecisos
- Impacto do voto jovem
- Peso do voto ideológico vs. voto no candidato
- Cenários de risco (o que poderia mudar o resultado)

### 5. CONCLUSÃO E RANKING DE VIABILIDADE
Classifique os candidatos em ordem de viabilidade e atribua uma avaliação qualitativa:
🟢 ALTA | 🟡 MODERADA | 🔴 BAIXA | ⚫ INVIÁVEL

Seja técnico, direto e fundamentado nos dados. Escreva em português do Brasil no estilo de um relatório de inteligência eleitoral.

> **IMPORTANTE**: Use APENAS os dados fornecidos acima. NÃO infira, invente ou suponha cargo atual, histórico eleitoral, afiliações ou qualquer informação que não esteja explicitamente presente nos dados do cenário.`;

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });

  const result = streamText({
    model: openai.chat("anthropic/claude-haiku-4.5"),
    messages: [{ role: "user", content: prompt }],
    maxTokens: 2500,
  });

  return result.toTextStreamResponse();
});

// ── Salvar análise IA no banco ────────────────────────────────────────────────
app.post("/scenario-analyses/:id/save-ai", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { aiAnalysis, additionalContext } = await c.req.json();
  await db.update(schema.scenarioAnalysis)
    .set({
      aiAnalysis,
      ...(additionalContext !== undefined ? { additionalContext } : {}),
      aiGeneratedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  return c.json({ success: true });
});

// ── Salvar contexto adicional ─────────────────────────────────────────────────
app.post("/scenario-analyses/:id/save-context", authenticatedOnly, rolesRequired("SUPERADMIN", "ADMIN", "ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { additionalContext } = await c.req.json();
  await db.update(schema.scenarioAnalysis)
    .set({ additionalContext, updatedAt: new Date() })
    .where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  return c.json({ success: true });
});

// ── Gerar contexto adicional via IA (Perplexity) ──────────────────────────────
app.post("/scenario-analyses/generate-context", authenticatedOnly, async (c) => {
  const { jurisdictionId, officeId, electionYear, candidateNames } = await c.req.json();

  const db = drizzle(c.env.DB, { schema });
  const [jurisdiction] = jurisdictionId
    ? await db.select().from(schema.jurisdiction).where(eq(schema.jurisdiction.id, jurisdictionId))
    : [];
  const [office] = officeId
    ? await db.select().from(schema.office).where(eq(schema.office.id, officeId))
    : [];

  const location = jurisdiction?.name ?? jurisdictionId ?? "Brasil";
  const officeName = office?.name ?? officeId ?? "cargo";
  const year = electionYear ?? new Date().getFullYear();
  const candidates = Array.isArray(candidateNames) && candidateNames.length > 0
    ? `Candidatos em disputa: ${candidateNames.join(", ")}.`
    : "";

  const prompt = `Você é um analista político especializado em eleições brasileiras. Pesquise e resuma em texto corrido (sem Markdown, sem negrito, sem listas, sem referências numéricas) as informações mais relevantes sobre o contexto eleitoral atual para a eleição de ${officeName} em ${location} nas eleições de ${year}.

${candidates}

Inclua: pesquisas eleitorais recentes disponíveis, alianças e coligações regionais relevantes, principais escândalos ou denúncias que possam impactar candidatos, eventos políticos recentes na região, forças e movimentos políticos locais com influência no pleito.

Seja objetivo e factual. Não inclua notas de rodapé, colchetes ou citações numéricas. Se não encontrar informações suficientes, indique isso claramente.`;

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });

  const { text } = await generateText({
    model: openai.chat("perplexity/sonar"),
    messages: [{ role: "user", content: prompt }],
    maxTokens: 800,
  });

  // Sanitizar markdown e referências
  let clean = text;
  clean = clean.replace(/\[\d+(?:,\s*\d+)*\]/g, "");
  clean = clean.replace(/\*{1,2}([^*\n]+)\*{1,2}/g, "$1");
  clean = clean.replace(/_{1,2}([^_\n]+)_{1,2}/g, "$1");
  clean = clean.replace(/^#{1,6}\s+/gm, "");
  clean = clean.replace(/^\s*\d+\.\s+/gm, "");
  clean = clean.replace(/^\s*[-*]\s+/gm, "");
  clean = clean.replace(/\n{3,}/g, "\n\n").trim();

  return c.json({ context: clean });
});

// =========================================================
// FAKE NEWS — CRUD + ANÁLISE IA
// =========================================================

// ── Helpers ──────────────────────────────────────────────
function calcVirality(views: number, shares: number, engagement: number, reach: number): number {
  if (!views && !shares && !engagement) return 0;
  const shareRate = views > 0 ? shares / views : 0;
  const engRate = views > 0 ? engagement / views : 0;
  const reachMult = reach > 100000 ? 1.5 : reach > 10000 ? 1.2 : 1;
  return Math.min(100, Math.round((shareRate * 60 + engRate * 40) * 100 * reachMult) / 10);
}

// ── LIST com filtros ──────────────────────────────────────
app.get("/fake-news", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const q = c.req.query();
  let query = db
    .select({
      id: schema.fakeNews.id,
      title: schema.fakeNews.title,
      summary: schema.fakeNews.summary,
      platform: schema.fakeNews.platform,
      sourceName: schema.fakeNews.sourceName,
      sourceAuthor: schema.fakeNews.sourceAuthor,
      category: schema.fakeNews.category,
      severity: schema.fakeNews.severity,
      status: schema.fakeNews.status,
      reach: schema.fakeNews.reach,
      engagement: schema.fakeNews.engagement,
      views: schema.fakeNews.views,
      shares: schema.fakeNews.shares,
      likes: schema.fakeNews.likes,
      comments: schema.fakeNews.comments,
      viralityIndex: schema.fakeNews.viralityIndex,
      aiRiskScore: schema.fakeNews.aiRiskScore,
      detectedAt: schema.fakeNews.detectedAt,
      publishedAt: schema.fakeNews.publishedAt,
      aiGeneratedAt: schema.fakeNews.aiGeneratedAt,
      jurisdictionName: schema.jurisdiction.name,
    })
    .from(schema.fakeNews)
    .leftJoin(schema.jurisdiction, eq(schema.fakeNews.jurisdictionId, schema.jurisdiction.id))
    .$dynamic();

  const conditions = [];
  if (q.platform) conditions.push(eq(schema.fakeNews.platform, q.platform as typeof schema.fakeNews.platform._.data));
  if (q.status) conditions.push(eq(schema.fakeNews.status, q.status as typeof schema.fakeNews.status._.data));
  if (q.severity) conditions.push(eq(schema.fakeNews.severity, q.severity as typeof schema.fakeNews.severity._.data));
  if (q.category) conditions.push(eq(schema.fakeNews.category, q.category as typeof schema.fakeNews.category._.data));
  if (conditions.length) query = query.where(and(...conditions));

  const items = await query.orderBy(desc(schema.fakeNews.detectedAt)).limit(200);
  return c.json(items);
});

// ── Stats para dashboard de fake news ────────────────────
app.get("/fake-news/stats", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [total, critica, monitorando, removido] = await Promise.all([
    db.select({ count: count() }).from(schema.fakeNews),
    db.select({ count: count() }).from(schema.fakeNews).where(eq(schema.fakeNews.severity, "CRITICA")),
    db.select({ count: count() }).from(schema.fakeNews).where(eq(schema.fakeNews.status, "MONITORANDO")),
    db.select({ count: count() }).from(schema.fakeNews).where(eq(schema.fakeNews.status, "REMOVIDO")),
  ]);
  const topViral = await db.select({
    id: schema.fakeNews.id, title: schema.fakeNews.title,
    viralityIndex: schema.fakeNews.viralityIndex, platform: schema.fakeNews.platform,
    severity: schema.fakeNews.severity,
  }).from(schema.fakeNews).orderBy(desc(schema.fakeNews.viralityIndex)).limit(5);

  const byPlatform = await db.select({
    platform: schema.fakeNews.platform,
    count: count(),
  }).from(schema.fakeNews).groupBy(schema.fakeNews.platform).orderBy(desc(count()));

  const bySeverity = await db.select({
    severity: schema.fakeNews.severity,
    count: count(),
  }).from(schema.fakeNews).groupBy(schema.fakeNews.severity);

  return c.json({
    total: total[0].count,
    critica: critica[0].count,
    monitorando: monitorando[0].count,
    removido: removido[0].count,
    topViral,
    byPlatform,
    bySeverity,
  });
});

// ── GET single (com mídia, entidades, candidatos) ────────
app.get("/fake-news/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [item] = await db.select().from(schema.fakeNews).where(eq(schema.fakeNews.id, c.req.param("id")));
  if (!item) return c.json({ error: "Não encontrado" }, 404);
  const [media, entities, candidates, history, producerArr] = await Promise.all([
    db.select().from(schema.fakeNewsMedia).where(eq(schema.fakeNewsMedia.fakeNewsId, c.req.param("id"))).orderBy(schema.fakeNewsMedia.orderIndex),
    db.select().from(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.fakeNewsId, c.req.param("id"))),
    db.select().from(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.fakeNewsId, c.req.param("id"))),
    db.select().from(schema.fakeNewsStatusHistory).where(eq(schema.fakeNewsStatusHistory.fakeNewsId, c.req.param("id"))).orderBy(desc(schema.fakeNewsStatusHistory.createdAt)),
    db.select().from(schema.fakeNewsProducer).where(eq(schema.fakeNewsProducer.fakeNewsId, c.req.param("id"))),
  ]);
  return c.json({ ...item, media, entities, candidates, history, producer: producerArr[0] ?? null });
});

// ── CREATE ────────────────────────────────────────────────
app.post("/fake-news", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const id = nanoid();
  const views = body.views ?? 0;
  const shares = body.shares ?? 0;
  const engagement = body.engagement ?? 0;
  const reach = body.reach ?? 0;
  const viralityIndex = calcVirality(views, shares, engagement, reach);
  await db.insert(schema.fakeNews).values({
    id, ...body, viralityIndex, reportedByUserId: u?.id,
    detectedAt: new Date(), updatedAt: new Date(),
  });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "fake_news", entityId: id, severity: body.severity === "CRITICA" ? "CRITICAL" : "WARNING" });
  return c.json({ id }, 201);
});

// ── UPDATE ────────────────────────────────────────────────
app.put("/fake-news/:id", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const [current] = await db.select({ status: schema.fakeNews.status }).from(schema.fakeNews).where(eq(schema.fakeNews.id, c.req.param("id")));
  const views = body.views ?? 0, shares = body.shares ?? 0, engagement = body.engagement ?? 0, reach = body.reach ?? 0;
  const viralityIndex = calcVirality(views, shares, engagement, reach);
  await db.update(schema.fakeNews).set({ ...body, viralityIndex, updatedAt: new Date() }).where(eq(schema.fakeNews.id, c.req.param("id")));
  if (body.status && body.status !== current?.status) {
    await db.insert(schema.fakeNewsStatusHistory).values({ id: nanoid(), fakeNewsId: c.req.param("id"), fromStatus: current?.status, toStatus: body.status, changedByUserId: u?.id, notes: body.statusNote });
  }
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "fake_news", entityId: c.req.param("id") });
  return c.json({ success: true });
});

// ── UPDATE METRICS ONLY (para atualização rápida) ────────
app.patch("/fake-news/:id/metrics", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const views = body.views ?? 0, shares = body.shares ?? 0, engagement = body.engagement ?? 0, reach = body.reach ?? 0;
  const viralityIndex = calcVirality(views, shares, engagement, reach);
  await db.update(schema.fakeNews).set({ ...body, viralityIndex, lastUpdatedMetricsAt: new Date(), updatedAt: new Date() }).where(eq(schema.fakeNews.id, c.req.param("id")));
  return c.json({ viralityIndex });
});

// ── DELETE ────────────────────────────────────────────────
app.delete("/fake-news/:id", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const id = c.req.param("id");
  await db.delete(schema.fakeNewsStatusHistory).where(eq(schema.fakeNewsStatusHistory.fakeNewsId, id));
  await db.delete(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.fakeNewsId, id));
  await db.delete(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.fakeNewsId, id));
  await db.delete(schema.fakeNewsMedia).where(eq(schema.fakeNewsMedia.fakeNewsId, id));
  await db.delete(schema.fakeNews).where(eq(schema.fakeNews.id, id));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "fake_news", entityId: id, severity: "WARNING" });
  return c.json({ success: true });
});

// ── MEDIA CRUD ────────────────────────────────────────────
app.get("/fake-news/:id/media", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  return c.json(await db.select().from(schema.fakeNewsMedia).where(eq(schema.fakeNewsMedia.fakeNewsId, c.req.param("id"))).orderBy(schema.fakeNewsMedia.orderIndex));
});
app.post("/fake-news/:id/media", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const mid = nanoid();
  await db.insert(schema.fakeNewsMedia).values({ id: mid, fakeNewsId: c.req.param("id"), ...body });
  return c.json({ id: mid }, 201);
});
app.put("/fake-news/:id/media/:mid", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.fakeNewsMedia).set(await c.req.json()).where(eq(schema.fakeNewsMedia.id, c.req.param("mid")));
  return c.json({ success: true });
});
app.delete("/fake-news/:id/media/:mid", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.fakeNewsMedia).where(eq(schema.fakeNewsMedia.id, c.req.param("mid")));
  return c.json({ success: true });
});

// ── ENTITIES CRUD ─────────────────────────────────────────
app.get("/fake-news/:id/entities", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  return c.json(await db.select().from(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.fakeNewsId, c.req.param("id"))));
});
app.post("/fake-news/:id/entities", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const eid = nanoid();
  await db.insert(schema.fakeNewsEntity).values({ id: eid, fakeNewsId: c.req.param("id"), ...body });
  return c.json({ id: eid }, 201);
});
app.put("/fake-news/:id/entities/:eid", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.fakeNewsEntity).set(await c.req.json()).where(eq(schema.fakeNewsEntity.id, c.req.param("eid")));
  return c.json({ success: true });
});
app.delete("/fake-news/:id/entities/:eid", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.id, c.req.param("eid")));
  return c.json({ success: true });
});

// ── CANDIDATES CRUD ───────────────────────────────────────
app.get("/fake-news/:id/candidates", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  return c.json(await db.select().from(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.fakeNewsId, c.req.param("id"))));
});
app.post("/fake-news/:id/candidates", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const cid = nanoid();
  await db.insert(schema.fakeNewsCandidate).values({ id: cid, fakeNewsId: c.req.param("id"), ...body });
  return c.json({ id: cid }, 201);
});
app.delete("/fake-news/:id/candidates/:cid", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.id, c.req.param("cid")));
  return c.json({ success: true });
});

// ── AI ANALYSIS — streaming ───────────────────────────────
app.post("/fake-news/:id/ai-analysis", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const [item] = await db.select().from(schema.fakeNews).where(eq(schema.fakeNews.id, id));
  if (!item) return c.json({ error: "Não encontrado" }, 404);
  const [entities, candidates, media] = await Promise.all([
    db.select().from(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.fakeNewsId, id)),
    db.select().from(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.fakeNewsId, id)),
    db.select().from(schema.fakeNewsMedia).where(eq(schema.fakeNewsMedia.fakeNewsId, id)),
  ]);

  const entitiesBlock = entities.map(e =>
    `- ${e.entityType}: **${e.entityName}** (papel: ${e.role}, sentimento: ${e.sentiment})${e.excerptText ? ` — trecho: "${e.excerptText}"` : ""}`
  ).join("\n") || "Nenhuma entidade registrada";

  const candidatesBlock = candidates.map(c =>
    `- **${c.candidateName}** (${c.partyAcronym ?? "—"}) — papel: ${c.role}${c.evidenceUrl ? ` — evidência: ${c.evidenceUrl}` : ""}`
  ).join("\n") || "Nenhum candidato vinculado";

  const prompt = `Você é um especialista em combate à desinformação eleitoral no Brasil, com experiência em fact-checking, monitoramento de redes sociais e legislação eleitoral.

## ALERTA DE DESINFORMAÇÃO — ID: ${id}

### Dados do Conteúdo
- **Plataforma:** ${item.platform}
- **Fonte/Autor:** ${item.sourceName ?? "—"} / ${item.sourceAuthor ?? "—"}
- **URL Original:** ${item.sourceUrl ?? "não disponível"}
- **Publicado em:** ${item.publishedAt ? new Date(item.publishedAt).toLocaleString("pt-BR") : "data desconhecida"}
- **Detectado em:** ${new Date(item.detectedAt).toLocaleString("pt-BR")}

### Classificação Atual
- **Categoria:** ${item.category}
- **Severidade:** ${item.severity}
- **Status:** ${item.status}
- **Score de Risco IA:** ${item.aiRiskScore ?? "não calculado"}/100
- **Índice de Viralização:** ${item.viralityIndex?.toFixed(1) ?? "0"}/100

### Métricas de Alcance
- Alcance: ${(item.reach ?? 0).toLocaleString("pt-BR")} pessoas
- Visualizações: ${(item.views ?? 0).toLocaleString("pt-BR")}
- Compartilhamentos: ${(item.shares ?? 0).toLocaleString("pt-BR")}
- Engajamento total: ${(item.engagement ?? 0).toLocaleString("pt-BR")}
- Curtidas: ${(item.likes ?? 0).toLocaleString("pt-BR")}
- Comentários: ${(item.comments ?? 0).toLocaleString("pt-BR")}

### Título
${item.title}

### Conteúdo
${item.content}

### Entidades Citadas
${entitiesBlock}

### Candidatos Vinculados
${candidatesBlock}

### Mídia Anexada
${media.length > 0 ? media.map(m => `- ${m.mediaType}: ${m.url}${m.caption ? ` (${m.caption})` : ""}`).join("\n") : "Nenhuma mídia registrada"}

${item.factCheckSummary ? `### Fact-Check já realizado\n${item.factCheckSummary}` : ""}

---

## INSTRUÇÕES

Elabore uma análise técnica completa de desinformação eleitoral com os seguintes tópicos:

### 1. AVALIAÇÃO DO CONTEÚDO
- Natureza da desinformação: o que está sendo afirmado e por que é falso/enganoso
- Técnicas utilizadas (deep fake, manipulação de contexto, impersonação, edição, etc.)
- Grau de sofisticação da desinformação

### 2. ANÁLISE DE IMPACTO ELEITORAL
- Quais candidatos, partidos ou processos eleitorais são impactados
- Qual o potencial de influência no voto com base no alcance e viralização
- Risco para a integridade do processo eleitoral

### 3. ANÁLISE DE PROPAGAÇÃO
- Avalie o índice de viralização (${item.viralityIndex?.toFixed(1) ?? "0"}/100)
- Risco de expansão para outras plataformas
- Perfil do público-alvo provável

### 4. RESPONSABILIZAÇÃO
- Análise dos candidatos vinculados e seus papéis
- Possível enquadramento legal (Art. 323 do Código Eleitoral, Lei 14.197/2021, LGPD)
- Recomendação: representação ao TSE/TRE, notificação judicial ou monitoramento?

### 5. RECOMENDAÇÕES OPERACIONAIS
- Ações imediatas de contenção
- Ações de fact-checking / desmentido
- Alertas para outras plataformas e equipes

### 6. SCORE DE RISCO E CLASSIFICAÇÃO FINAL
Atribua um score de risco de 0 a 100 e classifique:
🔴 CRÍTICO (80-100) | 🟠 ALTO (60-79) | 🟡 MÉDIO (40-59) | 🟢 BAIXO (0-39)

Seja técnico, preciso e orientado para ação. Escreva em português do Brasil.`;

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });

  const result = streamText({
    model: openai.chat("anthropic/claude-haiku-4.5"),
    messages: [{ role: "user", content: prompt }],
    maxTokens: 2000,
  });
  return result.toTextStreamResponse();
});

// ── Salvar análise IA ─────────────────────────────────────
app.post("/fake-news/:id/save-ai", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { aiAnalysis, aiRiskScore } = await c.req.json();
  await db.update(schema.fakeNews).set({ aiAnalysis, aiRiskScore, aiGeneratedAt: new Date(), updatedAt: new Date() }).where(eq(schema.fakeNews.id, c.req.param("id")));
  return c.json({ success: true });
});

// ── PRODUTOR DO CONTEÚDO (identificação) ─────────────────

app.get("/fake-news/:id/producer", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [producer] = await db
    .select()
    .from(schema.fakeNewsProducer)
    .where(eq(schema.fakeNewsProducer.fakeNewsId, c.req.param("id")));
  return c.json(producer ?? null);
});

app.post("/fake-news/:id/producer", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const body = await c.req.json();
  const fakeNewsId = c.req.param("id");

  // Upsert — só existe 1 produtor por fake news
  const [existing] = await db
    .select({ id: schema.fakeNewsProducer.id })
    .from(schema.fakeNewsProducer)
    .where(eq(schema.fakeNewsProducer.fakeNewsId, fakeNewsId));

  if (existing) {
    await db.update(schema.fakeNewsProducer)
      .set({ ...body, updatedAt: new Date() })
      .where(eq(schema.fakeNewsProducer.id, existing.id));
    await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "fake_news_producer", entityId: existing.id, severity: "WARNING" });
    return c.json({ id: existing.id, updated: true });
  }

  const id = nanoid();
  await db.insert(schema.fakeNewsProducer).values({ id, fakeNewsId, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "fake_news_producer", entityId: id, severity: "WARNING" });
  return c.json({ id, updated: false }, 201);
});

app.delete("/fake-news/:id/producer", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.fakeNewsProducer).where(eq(schema.fakeNewsProducer.fakeNewsId, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "fake_news_producer", entityId: c.req.param("id"), severity: "CRITICAL" });
  return c.json({ success: true });
});

// GET single fake-news now also returns producer
// (already handled via /fake-news/:id returning all sub-relations)

// =========================================================
// CONFIGURAÇÕES — AI PROVIDER KEYS (por usuário)
// =========================================================

// Máscara: mantém prefixo (até 6 chars) e 4 chars finais, resto com *
function maskApiKey(key: string): string {
  if (!key || key.length < 8) return "****";
  const prefix = key.slice(0, Math.min(6, Math.floor(key.length * 0.2)));
  const suffix = key.slice(-4);
  const hidden = "*".repeat(Math.max(4, key.length - prefix.length - 4));
  return `${prefix}${hidden}${suffix}`;
}

// Listar chaves do usuário logado (nunca retorna a chave real)
app.get("/settings/ai-keys", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const keys = await db
    .select({
      id: schema.userAiProviderKey.id,
      provider: schema.userAiProviderKey.provider,
      apiKeyMasked: schema.userAiProviderKey.apiKeyMasked,
      label: schema.userAiProviderKey.label,
      isActive: schema.userAiProviderKey.isActive,
      lastTestedAt: schema.userAiProviderKey.lastTestedAt,
      lastTestStatus: schema.userAiProviderKey.lastTestStatus,
      lastTestMessage: schema.userAiProviderKey.lastTestMessage,
      createdAt: schema.userAiProviderKey.createdAt,
      updatedAt: schema.userAiProviderKey.updatedAt,
    })
    .from(schema.userAiProviderKey)
    .where(eq(schema.userAiProviderKey.userId, u.id))
    .orderBy(schema.userAiProviderKey.provider);
  return c.json(keys);
});

// Criar / atualizar chave (upsert por provider)
app.post("/settings/ai-keys", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const { provider, apiKey, label } = await c.req.json();
  if (!provider || !apiKey) return c.json({ error: "provider e apiKey são obrigatórios" }, 400);

  const masked = maskApiKey(apiKey);
  const id = nanoid();

  // Verificar se já existe para este provider+user → update
  const existing = await db
    .select({ id: schema.userAiProviderKey.id })
    .from(schema.userAiProviderKey)
    .where(and(
      eq(schema.userAiProviderKey.userId, u.id),
      eq(schema.userAiProviderKey.provider, provider),
    ));

  if (existing.length > 0) {
    await db.update(schema.userAiProviderKey)
      .set({ apiKey, apiKeyMasked: masked, label, isActive: true, updatedAt: new Date(), lastTestStatus: "NAO_TESTADO" })
      .where(eq(schema.userAiProviderKey.id, existing[0].id));
    await logAction(db, { userId: u.id, userEmail: u.email, action: "UPDATE", entity: "ai_provider_key", entityId: existing[0].id, details: `Provider: ${provider}`, severity: "INFO" });
    return c.json({ id: existing[0].id, updated: true });
  }

  await db.insert(schema.userAiProviderKey).values({
    id, userId: u.id, provider, apiKey, apiKeyMasked: masked, label,
    isActive: true, lastTestStatus: "NAO_TESTADO",
    createdAt: new Date(), updatedAt: new Date(),
  });
  await logAction(db, { userId: u.id, userEmail: u.email, action: "CREATE", entity: "ai_provider_key", entityId: id, details: `Provider: ${provider}`, severity: "INFO" });
  return c.json({ id, updated: false }, 201);
});

// Toggle ativo/inativo
app.put("/settings/ai-keys/:id/toggle", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const [key] = await db.select().from(schema.userAiProviderKey)
    .where(and(eq(schema.userAiProviderKey.id, c.req.param("id")), eq(schema.userAiProviderKey.userId, u.id)));
  if (!key) return c.json({ error: "Não encontrado" }, 404);
  await db.update(schema.userAiProviderKey)
    .set({ isActive: !key.isActive, updatedAt: new Date() })
    .where(eq(schema.userAiProviderKey.id, c.req.param("id")));
  return c.json({ isActive: !key.isActive });
});

// Excluir chave
app.delete("/settings/ai-keys/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const [key] = await db.select({ id: schema.userAiProviderKey.id, provider: schema.userAiProviderKey.provider })
    .from(schema.userAiProviderKey)
    .where(and(eq(schema.userAiProviderKey.id, c.req.param("id")), eq(schema.userAiProviderKey.userId, u.id)));
  if (!key) return c.json({ error: "Não encontrado" }, 404);
  await db.delete(schema.userAiProviderKey).where(eq(schema.userAiProviderKey.id, c.req.param("id")));
  await logAction(db, { userId: u.id, userEmail: u.email, action: "DELETE", entity: "ai_provider_key", entityId: key.id, details: `Provider: ${key.provider}`, severity: "WARNING" });
  return c.json({ success: true });
});

// Testar conectividade da chave (faz uma chamada mínima ao provedor)
app.post("/settings/ai-keys/:id/test", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const [keyRow] = await db.select()
    .from(schema.userAiProviderKey)
    .where(and(eq(schema.userAiProviderKey.id, c.req.param("id")), eq(schema.userAiProviderKey.userId, u.id)));
  if (!keyRow) return c.json({ error: "Não encontrado" }, 404);

  const { provider, apiKey } = keyRow;
  let status: "OK" | "ERRO" = "ERRO";
  let message = "";

  try {
    // Definir endpoint e modelo de teste por provedor
    const providerConfig: Record<string, { url: string; model: string; authHeader: string }> = {
      OPENAI:      { url: "https://api.openai.com/v1/chat/completions",         model: "gpt-4o-mini",             authHeader: `Bearer ${apiKey}` },
      CLAUDE:      { url: "https://api.anthropic.com/v1/messages",              model: "claude-haiku-4-5",         authHeader: apiKey },
      GEMINI:      { url: `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, model: "", authHeader: "" },
      OPENROUTER:  { url: "https://openrouter.ai/api/v1/chat/completions",      model: "mistralai/mistral-7b-instruct", authHeader: `Bearer ${apiKey}` },
      MODELROUTER: { url: "https://api.modelrouter.ai/v1/chat/completions",     model: "auto",                    authHeader: `Bearer ${apiKey}` },
      HIGGSFIELD:  { url: "https://api.higgsfield.ai/v1/chat/completions",      model: "default",                 authHeader: `Bearer ${apiKey}` },
    };
    const cfg = providerConfig[provider];
    if (!cfg) throw new Error(`Provedor ${provider} não suportado para teste direto`);

    // Payload de teste mínimo
    let body: string;
    let headers: Record<string, string> = { "Content-Type": "application/json" };

    if (provider === "CLAUDE") {
      headers = { ...headers, "x-api-key": apiKey, "anthropic-version": "2023-06-01" };
      body = JSON.stringify({ model: cfg.model, max_tokens: 5, messages: [{ role: "user", content: "hi" }] });
    } else if (provider === "GEMINI") {
      body = JSON.stringify({ contents: [{ parts: [{ text: "hi" }] }], generationConfig: { maxOutputTokens: 5 } });
    } else {
      headers = { ...headers, Authorization: cfg.authHeader };
      body = JSON.stringify({ model: cfg.model, max_tokens: 5, messages: [{ role: "user", content: "hi" }] });
    }

    const res = await fetch(cfg.url, { method: "POST", headers, body, signal: AbortSignal.timeout(8000) });
    if (res.ok || res.status === 400) {
      // 400 can mean the key is valid but the model/params are wrong — still "connected"
      status = "OK";
      message = `Conectado com sucesso (HTTP ${res.status})`;
    } else if (res.status === 401 || res.status === 403) {
      status = "ERRO";
      message = "Chave inválida ou sem permissão (401/403)";
    } else {
      status = "ERRO";
      message = `Resposta inesperada: HTTP ${res.status}`;
    }
  } catch (e: any) {
    status = "ERRO";
    message = e?.message?.slice(0, 120) ?? "Erro de conexão";
  }

  await db.update(schema.userAiProviderKey)
    .set({ lastTestedAt: new Date(), lastTestStatus: status, lastTestMessage: message, updatedAt: new Date() })
    .where(eq(schema.userAiProviderKey.id, c.req.param("id")));

  return c.json({ status, message });
});

// =========================================================
// INTEL BRASIL — API Routes
// =========================================================

// ── Municipality Profile ─────────────────────────────────

app.get("/intel-brasil/municipality/:ibgeCode", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const ibge = c.req.param("ibgeCode");
  const [profile] = await db.select().from(schema.municipalityProfile).where(eq(schema.municipalityProfile.ibgeCode, ibge));
  if (!profile) return c.json(null);

  // Fetch politicians linked to this municipality
  const politicians = await db.select().from(schema.politician).where(eq(schema.politician.ibgeCode, ibge));
  const politicianIds = politicians.map(p => p.id);

  let socialMedia: typeof schema.politicianSocialMedia.$inferSelect[] = [];
  let electionHistory: typeof schema.politicianElectionHistory.$inferSelect[] = [];
  if (politicianIds.length > 0) {
    [socialMedia, electionHistory] = await Promise.all([
      db.select().from(schema.politicianSocialMedia)
        .where(sql`${schema.politicianSocialMedia.politicianId} IN (${sql.join(politicianIds.map(id => sql`${id}`), sql`, `)})`),
      db.select().from(schema.politicianElectionHistory)
        .where(sql`${schema.politicianElectionHistory.politicianId} IN (${sql.join(politicianIds.map(id => sql`${id}`), sql`, `)})`),
    ]);
  }

  // Attach to politicians
  const enriched = politicians.map(pol => ({
    ...pol,
    socialMedia: socialMedia.filter(s => s.politicianId === pol.id),
    electionHistory: electionHistory.filter(h => h.politicianId === pol.id).sort((a,b) => b.electionYear - a.electionYear).slice(0,3),
  }));

  return c.json({ ...profile, politicians: enriched });
});

// List all profiles for map coloring
app.get("/intel-brasil/profiles", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const profiles = await db.select({
    ibgeCode: schema.municipalityProfile.ibgeCode,
    ufCode: schema.municipalityProfile.ufCode,
    politicalSpectrum: schema.municipalityProfile.politicalSpectrum,
    mayorPartyColorHex: schema.municipalityProfile.mayorPartyColorHex,
    presidentialLeadCandidateName: schema.municipalityProfile.presidentialLeadCandidateName,
    presidentialLeadPartyColorHex: schema.municipalityProfile.presidentialLeadPartyColorHex,
    presidentialLeadPct: schema.municipalityProfile.presidentialLeadPct,
  }).from(schema.municipalityProfile);
  return c.json(profiles);
});

app.post("/intel-brasil/municipality/:ibgeCode", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const ibge = c.req.param("ibgeCode");
  const u = c.get("user") as schema.User;
  const body = await c.req.json();

  const [existing] = await db.select({ id: schema.municipalityProfile.id }).from(schema.municipalityProfile).where(eq(schema.municipalityProfile.ibgeCode, ibge));
  if (existing) {
    await db.update(schema.municipalityProfile).set({ ...body, ibgeCode: ibge, updatedAt: new Date() }).where(eq(schema.municipalityProfile.ibgeCode, ibge));
    await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "municipality_profile", entityId: ibge });
    return c.json({ id: existing.id, updated: true });
  }
  const id = nanoid();
  await db.insert(schema.municipalityProfile).values({ id, ibgeCode: ibge, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "municipality_profile", entityId: id });
  return c.json({ id, updated: false }, 201);
});

// ── Politicians CRUD ──────────────────────────────────────

app.get("/intel-brasil/politicians", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const ibge = c.req.query("ibgeCode");
  const uf = c.req.query("ufCode");
  const pols = await db.select({
    id: schema.politician.id,
    personId: schema.politician.personId,
    ibgeCode: schema.politician.ibgeCode,
    ufCode: schema.politician.ufCode,
    currentOffice: schema.politician.currentOffice,
    currentOfficeCode: schema.politician.currentOfficeCode,
    currentPartyAcronym: schema.politician.currentPartyAcronym,
    currentPartyColorHex: schema.politician.currentPartyColorHex,
    officeRunning2026: schema.politician.officeRunning2026,
    politicalSpectrum: schema.politician.politicalSpectrum,
    photoUrl: schema.politician.photoUrl,
    bio: schema.politician.bio,
    personName: schema.person.fullName,
  }).from(schema.politician)
    .leftJoin(schema.person, eq(schema.politician.personId, schema.person.id))
    .where(ibge ? eq(schema.politician.ibgeCode, ibge) : uf ? eq(schema.politician.ufCode, uf) : sql`1=1`)
    .orderBy(schema.politician.currentOffice);
  return c.json(pols);
});

app.get("/intel-brasil/politicians/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [pol] = await db.select().from(schema.politician).where(eq(schema.politician.id, c.req.param("id")));
  if (!pol) return c.json({ error: "Não encontrado" }, 404);
  const [person, socialMedia, electionHistory] = await Promise.all([
    db.select().from(schema.person).where(eq(schema.person.id, pol.personId)),
    db.select().from(schema.politicianSocialMedia).where(eq(schema.politicianSocialMedia.politicianId, pol.id)).orderBy(desc(schema.politicianSocialMedia.followers)),
    db.select().from(schema.politicianElectionHistory).where(eq(schema.politicianElectionHistory.politicianId, pol.id)).orderBy(desc(schema.politicianElectionHistory.electionYear)).limit(3),
  ]);
  return c.json({ ...pol, person: person[0] ?? null, socialMedia, electionHistory });
});

app.post("/intel-brasil/politicians", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const body = await c.req.json();
  const id = nanoid();
  await db.insert(schema.politician).values({ id, ...body });
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "CREATE", entity: "politician", entityId: id });
  return c.json({ id }, 201);
});

app.put("/intel-brasil/politicians/:id", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const body = await c.req.json();
  await db.update(schema.politician).set({ ...body, updatedAt: new Date() }).where(eq(schema.politician.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "UPDATE", entity: "politician", entityId: c.req.param("id") });
  return c.json({ success: true });
});

app.delete("/intel-brasil/politicians/:id", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.politicianSocialMedia).where(eq(schema.politicianSocialMedia.politicianId, c.req.param("id")));
  await db.delete(schema.politicianElectionHistory).where(eq(schema.politicianElectionHistory.politicianId, c.req.param("id")));
  await db.delete(schema.politician).where(eq(schema.politician.id, c.req.param("id")));
  await logAction(db, { userId: u?.id, userEmail: u?.email, action: "DELETE", entity: "politician", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// ── Social Media ──────────────────────────────────────────

app.post("/intel-brasil/politicians/:id/social-media", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user") as schema.User;
  const politicianId = c.req.param("id");
  // Upsert by platform
  const [existing] = await db.select({ id: schema.politicianSocialMedia.id }).from(schema.politicianSocialMedia)
    .where(and(eq(schema.politicianSocialMedia.politicianId, politicianId), eq(schema.politicianSocialMedia.platform, body.platform)));
  if (existing) {
    await db.update(schema.politicianSocialMedia).set({ ...body, lastUpdatedAt: new Date() }).where(eq(schema.politicianSocialMedia.id, existing.id));
    return c.json({ id: existing.id, updated: true });
  }
  const id = nanoid();
  await db.insert(schema.politicianSocialMedia).values({ id, politicianId, ...body });
  return c.json({ id }, 201);
});

app.delete("/intel-brasil/politicians/:pid/social-media/:id", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.politicianSocialMedia).where(eq(schema.politicianSocialMedia.id, c.req.param("id")));
  return c.json({ success: true });
});

// ── Election History ──────────────────────────────────────

app.post("/intel-brasil/politicians/:id/election-history", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA","OPERADOR"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const id = nanoid();
  await db.insert(schema.politicianElectionHistory).values({ id, politicianId: c.req.param("id"), ...body });
  return c.json({ id }, 201);
});

app.delete("/intel-brasil/politicians/:pid/election-history/:id", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.politicianElectionHistory).where(eq(schema.politicianElectionHistory.id, c.req.param("id")));
  return c.json({ success: true });
});

// ── AI Analysis for Municipality ──────────────────────────

app.post("/intel-brasil/municipality/:ibgeCode/ai-analysis", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const ibge = c.req.param("ibgeCode");
  const body = await c.req.json(); // { municipalityName, ufCode, politicians, profile }
  const { municipalityName, ufCode, politicians = [], profile = {} } = body;

  const politiciansBlock = politicians.map((p: Record<string, unknown>) => {
    const history = (p.electionHistory as Record<string,unknown>[] ?? []).slice(0,3)
      .map((h: Record<string,unknown>) => `${h.electionYear}: ${h.office} pelo ${h.partyAcronym} — ${h.votes ? `${Number(h.votes).toLocaleString("pt-BR")} votos (${h.resultPct?.toFixed?.(1) ?? "?"}%)` : "?"} — ${h.result}`)
      .join("; ") || "sem histórico";
    const social = (p.socialMedia as Record<string,unknown>[] ?? [])
      .map((s: Record<string,unknown>) => `${s.platform}: ${Number(s.followers).toLocaleString("pt-BR")} seguidores, engajamento ${s.engagementRate ?? 0}%, crescimento 30d: ${s.followersGrowth30d ?? 0}`)
      .join("; ") || "sem redes sociais";
    return `**${p.personName ?? p.currentOffice}** (${p.currentOffice ?? "—"}, ${p.currentPartyAcronym ?? "—"})\n  Espectro: ${p.politicalSpectrum ?? "—"} | Cargo 2026: ${p.officeRunning2026 ?? "não declarado"}\n  Histórico: ${history}\n  Redes: ${social}`;
  }).join("\n\n") || "Nenhum político cadastrado.";

  const prompt = `Você é um analista político especialista em eleições brasileiras. Analise a situação política e eleitoral do seguinte município para as Eleições Gerais de 2026.

## MUNICÍPIO: ${municipalityName ?? "Não informado"} — ${ufCode ?? "?"}
- Espectro político atual (prefeito): ${profile.politicalSpectrum ?? "não informado"}
- Eleitorado estimado: ${profile.electorateSize ? Number(profile.electorateSize).toLocaleString("pt-BR") : "não informado"}
- Prefeito: ${profile.mayorPartyAcronym ?? "não informado"} | Cargo 2026: ${profile.mayorOfficeRunning2026 ?? "não declarado"}

## POLÍTICOS DO MUNICÍPIO
${politiciansBlock}

## ANÁLISE SOLICITADA

Elabore um briefing político completo cobrindo:

### 1. PERFIL POLÍTICO DO MUNICÍPIO
- Tradição eleitoral (esquerda/direita/centro) e tendências recentes
- Bases eleitorais predominantes e grupos de influência

### 2. SITUAÇÃO PARA 2026
- Para cada político: avaliação da viabilidade, capital político acumulado e riscos
- Quem tem mais chances nas eleições que pretende disputar
- Candidaturas que podem surgir do município

### 3. DINÂMICA DE REDES SOCIAIS
- Quem tem maior força digital e como isso impacta a disputa
- Análise do crescimento e engajamento vs. adversários

### 4. CENÁRIOS ELEITORAIS
- Cenário mais provável para cada cargo em disputa
- Surpresas possíveis

### 5. RECOMENDAÇÕES TÁTICAS
Para um estrategista de campanha que atua neste município

Seja direto, técnico e fundamentado. Português do Brasil, estilo briefing de inteligência política.`;

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });
  const result = streamText({
    model: openai.chat("anthropic/claude-haiku-4.5"),
    messages: [{ role: "user", content: prompt }],
    maxTokens: 2000,
  });
  return result.toTextStreamResponse();
});

app.post("/intel-brasil/municipality/:ibgeCode/save-ai", authenticatedOnly, rolesRequired("SUPERADMIN","ADMIN","ANALISTA"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { aiAnalysis } = await c.req.json();
  await db.update(schema.municipalityProfile)
    .set({ aiAnalysis, aiGeneratedAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.municipalityProfile.ibgeCode, c.req.param("ibgeCode")));
  return c.json({ success: true });
});

// =========================================================
// SEED DATA
// =========================================================
app.post("/seed", async (c) => {
  const db = drizzle(c.env.DB, { schema });

  // Seed jurisdiction types
  const jtypes = [
    { id: "jt1", code: "PAIS", name: "País" },
    { id: "jt2", code: "ESTADO", name: "Estado" },
    { id: "jt3", code: "MUNICIPIO", name: "Município" },
  ];
  for (const jt of jtypes) {
    await db.insert(schema.jurisdictionType).values(jt).onConflictDoNothing();
  }

  // Seed jurisdictions
  const jurisdictions = [
    { id: "j0",  parentId: null, jurisdictionTypeId: "jt1", name: "Brasil",               shortName: "BR", ufCode: null, ibgeCode: null, tseCode: null, active: true },
    // Estados — ordenados alfabeticamente, IDs j1–j5 preservados
    { id: "j24", parentId: "j0", jurisdictionTypeId: "jt2", name: "Acre",                 shortName: "AC", ufCode: "AC", ibgeCode: "12", tseCode: null, active: true },
    { id: "j18", parentId: "j0", jurisdictionTypeId: "jt2", name: "Alagoas",              shortName: "AL", ufCode: "AL", ibgeCode: "27", tseCode: null, active: true },
    { id: "j25", parentId: "j0", jurisdictionTypeId: "jt2", name: "Amapá",                shortName: "AP", ufCode: "AP", ibgeCode: "16", tseCode: null, active: true },
    { id: "j13", parentId: "j0", jurisdictionTypeId: "jt2", name: "Amazonas",             shortName: "AM", ufCode: "AM", ibgeCode: "13", tseCode: null, active: true },
    { id: "j4",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Bahia",                shortName: "BA", ufCode: "BA", ibgeCode: "29", tseCode: null, active: true },
    { id: "j9",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Ceará",                shortName: "CE", ufCode: "CE", ibgeCode: "23", tseCode: null, active: true },
    { id: "j27", parentId: "j0", jurisdictionTypeId: "jt2", name: "Distrito Federal",     shortName: "DF", ufCode: "DF", ibgeCode: "53", tseCode: null, active: true },
    { id: "j14", parentId: "j0", jurisdictionTypeId: "jt2", name: "Espírito Santo",       shortName: "ES", ufCode: "ES", ibgeCode: "32", tseCode: null, active: true },
    { id: "j11", parentId: "j0", jurisdictionTypeId: "jt2", name: "Goiás",                shortName: "GO", ufCode: "GO", ibgeCode: "52", tseCode: null, active: true },
    { id: "j12", parentId: "j0", jurisdictionTypeId: "jt2", name: "Maranhão",             shortName: "MA", ufCode: "MA", ibgeCode: "21", tseCode: null, active: true },
    { id: "j15", parentId: "j0", jurisdictionTypeId: "jt2", name: "Mato Grosso",          shortName: "MT", ufCode: "MT", ibgeCode: "51", tseCode: null, active: true },
    { id: "j16", parentId: "j0", jurisdictionTypeId: "jt2", name: "Mato Grosso do Sul",   shortName: "MS", ufCode: "MS", ibgeCode: "50", tseCode: null, active: true },
    { id: "j3",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Minas Gerais",         shortName: "MG", ufCode: "MG", ibgeCode: "31", tseCode: null, active: true },
    { id: "j10", parentId: "j0", jurisdictionTypeId: "jt2", name: "Pará",                 shortName: "PA", ufCode: "PA", ibgeCode: "15", tseCode: null, active: true },
    { id: "j20", parentId: "j0", jurisdictionTypeId: "jt2", name: "Paraíba",              shortName: "PB", ufCode: "PB", ibgeCode: "25", tseCode: null, active: true },
    { id: "j6",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Paraná",               shortName: "PR", ufCode: "PR", ibgeCode: "41", tseCode: null, active: true },
    { id: "j8",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Pernambuco",           shortName: "PE", ufCode: "PE", ibgeCode: "26", tseCode: null, active: true },
    { id: "j19", parentId: "j0", jurisdictionTypeId: "jt2", name: "Piauí",                shortName: "PI", ufCode: "PI", ibgeCode: "22", tseCode: null, active: true },
    { id: "j2",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Rio de Janeiro",       shortName: "RJ", ufCode: "RJ", ibgeCode: "33", tseCode: null, active: true },
    { id: "j17", parentId: "j0", jurisdictionTypeId: "jt2", name: "Rio Grande do Norte",  shortName: "RN", ufCode: "RN", ibgeCode: "24", tseCode: null, active: true },
    { id: "j5",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Rio Grande do Sul",    shortName: "RS", ufCode: "RS", ibgeCode: "43", tseCode: null, active: true },
    { id: "j22", parentId: "j0", jurisdictionTypeId: "jt2", name: "Rondônia",             shortName: "RO", ufCode: "RO", ibgeCode: "11", tseCode: null, active: true },
    { id: "j26", parentId: "j0", jurisdictionTypeId: "jt2", name: "Roraima",              shortName: "RR", ufCode: "RR", ibgeCode: "14", tseCode: null, active: true },
    { id: "j7",  parentId: "j0", jurisdictionTypeId: "jt2", name: "Santa Catarina",       shortName: "SC", ufCode: "SC", ibgeCode: "42", tseCode: null, active: true },
    { id: "j1",  parentId: "j0", jurisdictionTypeId: "jt2", name: "São Paulo",            shortName: "SP", ufCode: "SP", ibgeCode: "35", tseCode: null, active: true },
    { id: "j21", parentId: "j0", jurisdictionTypeId: "jt2", name: "Sergipe",              shortName: "SE", ufCode: "SE", ibgeCode: "28", tseCode: null, active: true },
    { id: "j23", parentId: "j0", jurisdictionTypeId: "jt2", name: "Tocantins",            shortName: "TO", ufCode: "TO", ibgeCode: "17", tseCode: null, active: true },
  ];
  for (const j of jurisdictions) {
    await db.insert(schema.jurisdiction).values(j).onConflictDoNothing();
  }

  // Seed offices
  const offices = [
    { id: "o1", code: "PRESIDENTE", name: "Presidente da República", branch: "EXECUTIVO" as const, sphere: "FEDERAL" as const, electoralSystem: "MAJORITARIO" as const, requiresTicket: true, ticketModel: "EXECUTIVE_VICE" as const, minAge: 35, allowsSecondRound: true, active: true },
    { id: "o2", code: "GOVERNADOR", name: "Governador", branch: "EXECUTIVO" as const, sphere: "ESTADUAL" as const, electoralSystem: "MAJORITARIO" as const, requiresTicket: true, ticketModel: "EXECUTIVE_VICE" as const, minAge: 30, allowsSecondRound: true, active: true },
    { id: "o3", code: "SENADOR", name: "Senador", branch: "LEGISLATIVO" as const, sphere: "FEDERAL" as const, electoralSystem: "MAJORITARIO" as const, requiresTicket: true, ticketModel: "SENATE_2_SUPLENTES" as const, minAge: 35, allowsSecondRound: false, active: true },
    { id: "o4", code: "DEP_FEDERAL", name: "Deputado Federal", branch: "LEGISLATIVO" as const, sphere: "FEDERAL" as const, electoralSystem: "PROPORCIONAL" as const, requiresTicket: false, ticketModel: "NONE" as const, minAge: 21, allowsSecondRound: false, active: true },
    { id: "o5", code: "DEP_ESTADUAL", name: "Deputado Estadual", branch: "LEGISLATIVO" as const, sphere: "ESTADUAL" as const, electoralSystem: "PROPORCIONAL" as const, requiresTicket: false, ticketModel: "NONE" as const, minAge: 21, allowsSecondRound: false, active: true },
  ];
  for (const o of offices) {
    await db.insert(schema.office).values(o).onConflictDoNothing();
  }

  // Seed election cycle
  await db.insert(schema.electionCycle).values({
    id: "ec2026",
    electionYear: 2026,
    electionKind: "GERAL",
    firstRoundDate: "2026-10-04",
    secondRoundDate: "2026-10-25",
    description: "Eleições Gerais 2026 - Presidente, Governadores, Senadores, Deputados",
    status: "EM_ANDAMENTO",
  }).onConflictDoNothing();

  // Seed elections
  const elections = [
    { id: "el1", electionCycleId: "ec2026", jurisdictionId: "j0",  officeId: "o1", roundNumber: 1, seatsTotal: 1,  status: "CAMPANHA" as const },
    { id: "el2", electionCycleId: "ec2026", jurisdictionId: "j1",  officeId: "o2", roundNumber: 1, seatsTotal: 1,  status: "CAMPANHA" as const },
    { id: "el3", electionCycleId: "ec2026", jurisdictionId: "j2",  officeId: "o2", roundNumber: 1, seatsTotal: 1,  status: "CAMPANHA" as const },
    { id: "el4", electionCycleId: "ec2026", jurisdictionId: "j1",  officeId: "o4", roundNumber: 1, seatsTotal: 70, status: "CAMPANHA" as const },
    // Senado Federal 2026 — vagas de 2/3: cada estado elege 2 senadores
    { id: "el5", electionCycleId: "ec2026", jurisdictionId: "j23", officeId: "o3", roundNumber: 1, seatsTotal: 2,  status: "CAMPANHA" as const },
  ];
  for (const el of elections) {
    await db.insert(schema.election).values(el).onConflictDoNothing();
  }

  // Seed parties
  const parties = [
    { id: "p1", name: "Partido Liberal", acronym: "PL", electoralNumber: "22", status: "ATIVO" as const, colorHex: "#1a56db" },
    { id: "p2", name: "Partido dos Trabalhadores", acronym: "PT", status: "ATIVO" as const, electoralNumber: "13", colorHex: "#dc2626" },
    { id: "p3", name: "União Brasil", acronym: "UNIÃO", electoralNumber: "44", status: "ATIVO" as const, colorHex: "#d97706" },
    { id: "p4", name: "MDB", acronym: "MDB", electoralNumber: "15", status: "ATIVO" as const, colorHex: "#7c3aed" },
    { id: "p5", name: "PSD", acronym: "PSD", electoralNumber: "55", status: "ATIVO" as const, colorHex: "#059669" },
    { id: "p6", name: "Podemos", acronym: "PODE", electoralNumber: "20", status: "ATIVO" as const, colorHex: "#0891b2" },
    { id: "p7", name: "Progressistas", acronym: "PP", electoralNumber: "11", status: "ATIVO" as const, colorHex: "#ea580c" },
    { id: "p8", name: "Republicanos", acronym: "REP", electoralNumber: "10", status: "ATIVO" as const, colorHex: "#be185d" },
  ];
  for (const p of parties) {
    await db.insert(schema.party).values(p).onConflictDoNothing();
  }

  // Seed persons
  const persons = [
    { id: "pe1", fullName: "Jair Messias Bolsonaro", sex: "M" as const },
    { id: "pe2", fullName: "Luiz Inácio Lula da Silva", sex: "M" as const },
    { id: "pe3", fullName: "Ciro Gomes", sex: "M" as const },
    { id: "pe4", fullName: "Marina Silva", sex: "F" as const },
    { id: "pe5", fullName: "Geraldo Alckmin", sex: "M" as const },
    { id: "pe6", fullName: "Tarcísio de Freitas", sex: "M" as const },
    { id: "pe7", fullName: "Eduardo Paes", sex: "M" as const },
    { id: "pe8", fullName: "Ratinho Junior", sex: "M" as const },
  ];
  for (const p of persons) {
    await db.insert(schema.person).values(p).onConflictDoNothing();
  }

  // Seed candidacies
  const candidacies = [
    { id: "c1", personId: "pe2", electionId: "el1", partyId: "p2", candidacyMode: "MAJORITARIA" as const, candidacyRole: "TITULAR" as const, ballotName: "LULA", ballotNumber: "13", status: "DEFERIDA" as const, totalNominalVotes: 52000000 },
    { id: "c2", personId: "pe1", electionId: "el1", partyId: "p1", candidacyMode: "MAJORITARIA" as const, candidacyRole: "TITULAR" as const, ballotName: "BOLSONARO", ballotNumber: "22", status: "DEFERIDA" as const, totalNominalVotes: 49000000 },
    { id: "c3", personId: "pe6", electionId: "el2", partyId: "p1", candidacyMode: "MAJORITARIA" as const, candidacyRole: "TITULAR" as const, ballotName: "TARCÍSIO", ballotNumber: "22", status: "DEFERIDA" as const, totalNominalVotes: 0 },
    { id: "c4", personId: "pe7", electionId: "el3", partyId: "p8", candidacyMode: "MAJORITARIA" as const, candidacyRole: "TITULAR" as const, ballotName: "PAES", ballotNumber: "10", status: "DEFERIDA" as const, totalNominalVotes: 0 },
    { id: "c5", personId: "pe4", electionId: "el1", partyId: "p2", candidacyMode: "MAJORITARIA" as const, candidacyRole: "TITULAR" as const, ballotName: "MARINA", ballotNumber: "13", status: "REQUERIDA" as const, totalNominalVotes: 0 },
  ];
  for (const cand of candidacies) {
    await db.insert(schema.candidacy).values(cand).onConflictDoNothing();
  }

  // Seed indicator types
  const indicatorTypes = [
    { id: "it1", code: "INTENCAO_VOTO", label: "Intenção de Voto", description: "% de intenção de voto no candidato", valueType: "PERCENTAGE" as const, isPerCandidate: true, displayOrder: 1, active: true },
    { id: "it2", code: "APROVACAO", label: "Aprovação", description: "% que aprova o candidato", valueType: "PERCENTAGE" as const, isPerCandidate: true, displayOrder: 2, active: true },
    { id: "it3", code: "REJEICAO", label: "Rejeição", description: "% que rejeita o candidato (não votaria de jeito nenhum)", valueType: "PERCENTAGE" as const, isPerCandidate: true, displayOrder: 3, active: true },
    { id: "it4", code: "BRANCO_NULO", label: "Branco / Nulo / Não vai votar", description: "% que votaria em branco, nulo ou não compareceria", valueType: "PERCENTAGE" as const, isPerCandidate: false, displayOrder: 4, active: true },
    { id: "it5", code: "INDECISOS", label: "Indecisos", description: "% de eleitores indecisos", valueType: "PERCENTAGE" as const, isPerCandidate: false, displayOrder: 5, active: true },
    { id: "it6", code: "OUTROS", label: "Outros / Nenhum", description: "% para outros candidatos ou nenhum", valueType: "PERCENTAGE" as const, isPerCandidate: false, displayOrder: 6, active: true },
    { id: "it7", code: "CONHECIMENTO", label: "Conhecimento (Top of Mind)", description: "% que conhece o candidato espontaneamente", valueType: "PERCENTAGE" as const, isPerCandidate: true, displayOrder: 7, active: true },
    { id: "it8", code: "AVALIACAO_POSITIVA", label: "Avaliação Positiva", description: "% que avalia positivamente o candidato", valueType: "PERCENTAGE" as const, isPerCandidate: true, displayOrder: 8, active: true },
    { id: "it9", code: "AVALIACAO_NEGATIVA", label: "Avaliação Negativa", description: "% que avalia negativamente o candidato", valueType: "PERCENTAGE" as const, isPerCandidate: true, displayOrder: 9, active: true },
    { id: "it10", code: "AVALIACAO_REGULAR", label: "Avaliação Regular", description: "% que avalia regularmente o candidato", valueType: "PERCENTAGE" as const, isPerCandidate: true, displayOrder: 10, active: true },
  ];
  for (const it of indicatorTypes) {
    await db.insert(schema.pollIndicatorType).values(it).onConflictDoNothing();
  }

  // Seed poll researches
  const polls = [
    { id: "pr1", electionCycleId: "ec2026", jurisdictionId: "j0", officeId: "o1", registrationCode: "TSE-2026-001", instituteName: "DataFolha", contractorName: "Folha de S.Paulo", sampleSize: 2073, marginOfError: 2.0, confidenceLevel: 95.0, status: "DIVULGADA" as const, roundNumber: 1, actualReleaseAt: new Date("2026-03-10") },
    { id: "pr2", electionCycleId: "ec2026", jurisdictionId: "j0", officeId: "o1", registrationCode: "TSE-2026-002", instituteName: "Quaest", contractorName: "CNN Brasil", sampleSize: 2000, marginOfError: 2.2, confidenceLevel: 95.0, status: "DIVULGADA" as const, roundNumber: 1, actualReleaseAt: new Date("2026-03-08") },
    { id: "pr3", electionCycleId: "ec2026", jurisdictionId: "j0", officeId: "o1", registrationCode: "TSE-2026-003", instituteName: "IPEC", contractorName: "Globo", sampleSize: 2002, marginOfError: 2.1, confidenceLevel: 95.0, status: "DIVULGADA" as const, roundNumber: 1, actualReleaseAt: new Date("2026-03-05") },
    { id: "pr4", electionCycleId: "ec2026", jurisdictionId: "j1", officeId: "o2", registrationCode: "TSE-2026-004", instituteName: "DataFolha", contractorName: "Folha de S.Paulo", sampleSize: 1500, marginOfError: 2.5, confidenceLevel: 95.0, status: "DIVULGADA" as const, roundNumber: 1, actualReleaseAt: new Date("2026-03-12") },
  ];
  for (const p of polls) {
    await db.insert(schema.pollResearch).values(p).onConflictDoNothing();
  }

  // Seed poll results (legacy - mantido para compatibilidade com dashboard)
  const pollResults = [
    { id: "res1", pollResearchId: "pr1", candidateName: "Lula", personId: "pe2", partyId: "p2", percentage: 41.0, position: 1, tendency: "ESTAVEL" as const },
    { id: "res2", pollResearchId: "pr1", candidateName: "Bolsonaro", personId: "pe1", partyId: "p1", percentage: 37.0, position: 2, tendency: "SUBINDO" as const },
    { id: "res3", pollResearchId: "pr1", candidateName: "Tarcísio", personId: "pe6", partyId: "p1", percentage: 12.0, position: 3, tendency: "SUBINDO" as const },
    { id: "res4", pollResearchId: "pr1", candidateName: "Ciro", personId: "pe3", partyId: "p4", percentage: 5.0, position: 4, tendency: "CAINDO" as const },
    { id: "res5", pollResearchId: "pr1", candidateName: "Branco/Nulo/ND", partyId: null, percentage: 5.0, position: 5, tendency: "ESTAVEL" as const },
    { id: "res6", pollResearchId: "pr2", candidateName: "Lula", personId: "pe2", partyId: "p2", percentage: 39.0, position: 1, tendency: "CAINDO" as const },
    { id: "res7", pollResearchId: "pr2", candidateName: "Bolsonaro", personId: "pe1", partyId: "p1", percentage: 38.0, position: 2, tendency: "SUBINDO" as const },
    { id: "res8", pollResearchId: "pr2", candidateName: "Tarcísio", personId: "pe6", partyId: "p1", percentage: 14.0, position: 3, tendency: "SUBINDO" as const },
    { id: "res9", pollResearchId: "pr2", candidateName: "Ciro", personId: "pe3", partyId: "p4", percentage: 4.0, position: 4, tendency: "CAINDO" as const },
    { id: "res10", pollResearchId: "pr3", candidateName: "Lula", personId: "pe2", partyId: "p2", percentage: 43.0, position: 1, tendency: "SUBINDO" as const },
    { id: "res11", pollResearchId: "pr3", candidateName: "Bolsonaro", personId: "pe1", partyId: "p1", percentage: 35.0, position: 2, tendency: "CAINDO" as const },
    { id: "res12", pollResearchId: "pr3", candidateName: "Tarcísio", personId: "pe6", partyId: "p1", percentage: 11.0, position: 3, tendency: "ESTAVEL" as const },
    { id: "res13", pollResearchId: "pr3", candidateName: "Ciro", personId: "pe3", partyId: "p4", percentage: 6.0, position: 4, tendency: "ESTAVEL" as const },
    { id: "res14", pollResearchId: "pr4", candidateName: "Tarcísio", personId: "pe6", partyId: "p1", percentage: 54.0, position: 1, tendency: "SUBINDO" as const },
    { id: "res15", pollResearchId: "pr4", candidateName: "Guilherme Boulos", partyId: "p2", percentage: 28.0, position: 2, tendency: "CAINDO" as const },
    { id: "res16", pollResearchId: "pr4", candidateName: "Outros", partyId: null, percentage: 18.0, position: 3, tendency: "ESTAVEL" as const },
  ];
  for (const r of pollResults) {
    await db.insert(schema.pollResult).values(r).onConflictDoNothing();
  }

  // Seed cenários da pesquisa pr1 (DataFolha - Presidência Nacional)
  const scenarios = [
    { id: "sc1", pollResearchId: "pr1", name: "Espontâneo", scenarioType: "ESPONTANEO" as const, description: "Candidatos sem apresentação prévia de nomes", orderIndex: 0 },
    { id: "sc2", pollResearchId: "pr1", name: "Estimulado 1", scenarioType: "ESTIMULADO" as const, description: "Cenário com candidatos declarados: Lula, Bolsonaro, Tarcísio, Ciro", orderIndex: 1 },
    { id: "sc3", pollResearchId: "pr1", name: "Estimulado 2 (sem Bolsonaro)", scenarioType: "ESTIMULADO" as const, description: "Cenário alternativo sem Bolsonaro: Lula, Tarcísio, Ciro", orderIndex: 2 },
    { id: "sc4", pollResearchId: "pr1", name: "Rejeição", scenarioType: "REJEICAO" as const, description: "Em quem definitivamente NÃO votaria", orderIndex: 3 },
    // Quaest - pr2
    { id: "sc5", pollResearchId: "pr2", name: "Espontâneo", scenarioType: "ESPONTANEO" as const, description: "Cenário espontâneo", orderIndex: 0 },
    { id: "sc6", pollResearchId: "pr2", name: "Estimulado 1", scenarioType: "ESTIMULADO" as const, description: "Lula, Bolsonaro, Tarcísio, Ciro, Marina", orderIndex: 1 },
    { id: "sc7", pollResearchId: "pr2", name: "Rejeição", scenarioType: "REJEICAO" as const, description: "Rejeição por candidato", orderIndex: 2 },
    // SP Governador - pr4
    { id: "sc8", pollResearchId: "pr4", name: "Estimulado 1", scenarioType: "ESTIMULADO" as const, description: "Tarcísio vs Boulos e outros", orderIndex: 0 },
    { id: "sc9", pollResearchId: "pr4", name: "Rejeição SP", scenarioType: "REJEICAO" as const, description: "Rejeição Governador SP", orderIndex: 1 },
  ];
  for (const s of scenarios) {
    await db.insert(schema.pollScenario).values(s).onConflictDoNothing();
  }

  // Candidatos do cenário Estimulado 1 (sc2 - DataFolha)
  const scenCandidates = [
    { id: "scc1", pollScenarioId: "sc2", personId: "pe2", candidateName: "Lula", partyAcronym: "PT", partyColorHex: "#dc2626", orderIndex: 0, tendency: "ESTAVEL" as const },
    { id: "scc2", pollScenarioId: "sc2", personId: "pe1", candidateName: "Bolsonaro", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 1, tendency: "SUBINDO" as const },
    { id: "scc3", pollScenarioId: "sc2", personId: "pe6", candidateName: "Tarcísio", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 2, tendency: "SUBINDO" as const },
    { id: "scc4", pollScenarioId: "sc2", personId: "pe3", candidateName: "Ciro Gomes", partyAcronym: "PDT", partyColorHex: "#7c3aed", orderIndex: 3, tendency: "CAINDO" as const },
    { id: "scc5", pollScenarioId: "sc2", candidateName: "Branco / Nulo", partyAcronym: null, orderIndex: 4, tendency: "ESTAVEL" as const },
    { id: "scc6", pollScenarioId: "sc2", candidateName: "Indecisos", partyAcronym: null, orderIndex: 5, tendency: "ESTAVEL" as const },
    // Estimulado 2 (sc3 - sem Bolsonaro)
    { id: "scc7", pollScenarioId: "sc3", personId: "pe2", candidateName: "Lula", partyAcronym: "PT", partyColorHex: "#dc2626", orderIndex: 0, tendency: "SUBINDO" as const },
    { id: "scc8", pollScenarioId: "sc3", personId: "pe6", candidateName: "Tarcísio", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 1, tendency: "SUBINDO" as const },
    { id: "scc9", pollScenarioId: "sc3", personId: "pe3", candidateName: "Ciro Gomes", partyAcronym: "PDT", partyColorHex: "#7c3aed", orderIndex: 2, tendency: "CAINDO" as const },
    { id: "scc10", pollScenarioId: "sc3", candidateName: "Branco / Nulo", orderIndex: 3, tendency: "ESTAVEL" as const },
    // Rejeição (sc4)
    { id: "scc11", pollScenarioId: "sc4", personId: "pe1", candidateName: "Bolsonaro", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 0, tendency: "ESTAVEL" as const },
    { id: "scc12", pollScenarioId: "sc4", personId: "pe2", candidateName: "Lula", partyAcronym: "PT", partyColorHex: "#dc2626", orderIndex: 1, tendency: "ESTAVEL" as const },
    { id: "scc13", pollScenarioId: "sc4", personId: "pe6", candidateName: "Tarcísio", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 2, tendency: "CAINDO" as const },
    { id: "scc14", pollScenarioId: "sc4", personId: "pe3", candidateName: "Ciro Gomes", partyAcronym: "PDT", partyColorHex: "#7c3aed", orderIndex: 3, tendency: "ESTAVEL" as const },
    // Quaest Estimulado 1 (sc6)
    { id: "scc15", pollScenarioId: "sc6", personId: "pe2", candidateName: "Lula", partyAcronym: "PT", partyColorHex: "#dc2626", orderIndex: 0, tendency: "CAINDO" as const },
    { id: "scc16", pollScenarioId: "sc6", personId: "pe1", candidateName: "Bolsonaro", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 1, tendency: "SUBINDO" as const },
    { id: "scc17", pollScenarioId: "sc6", personId: "pe6", candidateName: "Tarcísio", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 2, tendency: "SUBINDO" as const },
    { id: "scc18", pollScenarioId: "sc6", personId: "pe3", candidateName: "Ciro Gomes", partyAcronym: "PDT", partyColorHex: "#7c3aed", orderIndex: 3, tendency: "CAINDO" as const },
    { id: "scc19", pollScenarioId: "sc6", personId: "pe4", candidateName: "Marina Silva", partyAcronym: "REDE", partyColorHex: "#059669", orderIndex: 4, tendency: "ESTAVEL" as const },
    // SP Governador (sc8)
    { id: "scc20", pollScenarioId: "sc8", personId: "pe6", candidateName: "Tarcísio", partyAcronym: "PL", partyColorHex: "#1a56db", orderIndex: 0, tendency: "SUBINDO" as const },
    { id: "scc21", pollScenarioId: "sc8", candidateName: "Guilherme Boulos", partyAcronym: "PSOL", partyColorHex: "#dc2626", orderIndex: 1, tendency: "CAINDO" as const },
    { id: "scc22", pollScenarioId: "sc8", candidateName: "Outros", orderIndex: 2, tendency: "ESTAVEL" as const },
  ];
  for (const sc of scenCandidates) {
    await db.insert(schema.pollScenarioCandidate).values(sc).onConflictDoNothing();
  }

  // Valores de indicadores - cenário Estimulado 1 DataFolha (sc2)
  const indicatorValues = [
    // INTENÇÃO DE VOTO por candidato (sc2)
    { id: "iv1", pollScenarioId: "sc2", pollScenarioCandidateId: "scc1", indicatorTypeId: "it1", value: 41.0 },
    { id: "iv2", pollScenarioId: "sc2", pollScenarioCandidateId: "scc2", indicatorTypeId: "it1", value: 37.0 },
    { id: "iv3", pollScenarioId: "sc2", pollScenarioCandidateId: "scc3", indicatorTypeId: "it1", value: 12.0 },
    { id: "iv4", pollScenarioId: "sc2", pollScenarioCandidateId: "scc4", indicatorTypeId: "it1", value: 5.0 },
    // APROVAÇÃO por candidato (sc2)
    { id: "iv5", pollScenarioId: "sc2", pollScenarioCandidateId: "scc1", indicatorTypeId: "it2", value: 52.0 },
    { id: "iv6", pollScenarioId: "sc2", pollScenarioCandidateId: "scc2", indicatorTypeId: "it2", value: 44.0 },
    { id: "iv7", pollScenarioId: "sc2", pollScenarioCandidateId: "scc3", indicatorTypeId: "it2", value: 38.0 },
    { id: "iv8", pollScenarioId: "sc2", pollScenarioCandidateId: "scc4", indicatorTypeId: "it2", value: 22.0 },
    // REJEIÇÃO por candidato (sc2)
    { id: "iv9", pollScenarioId: "sc2", pollScenarioCandidateId: "scc1", indicatorTypeId: "it3", value: 39.0 },
    { id: "iv10", pollScenarioId: "sc2", pollScenarioCandidateId: "scc2", indicatorTypeId: "it3", value: 47.0 },
    { id: "iv11", pollScenarioId: "sc2", pollScenarioCandidateId: "scc3", indicatorTypeId: "it3", value: 18.0 },
    { id: "iv12", pollScenarioId: "sc2", pollScenarioCandidateId: "scc4", indicatorTypeId: "it3", value: 31.0 },
    // BRANCO/NULO e INDECISOS (indicadores gerais - sem candidato)
    { id: "iv13", pollScenarioId: "sc2", pollScenarioCandidateId: null, indicatorTypeId: "it4", value: 5.0 },
    { id: "iv14", pollScenarioId: "sc2", pollScenarioCandidateId: null, indicatorTypeId: "it5", value: 4.0 },
    // Rejeição sc4
    { id: "iv15", pollScenarioId: "sc4", pollScenarioCandidateId: "scc11", indicatorTypeId: "it3", value: 51.0 },
    { id: "iv16", pollScenarioId: "sc4", pollScenarioCandidateId: "scc12", indicatorTypeId: "it3", value: 42.0 },
    { id: "iv17", pollScenarioId: "sc4", pollScenarioCandidateId: "scc13", indicatorTypeId: "it3", value: 16.0 },
    { id: "iv18", pollScenarioId: "sc4", pollScenarioCandidateId: "scc14", indicatorTypeId: "it3", value: 35.0 },
    // Intenção sc6 Quaest
    { id: "iv19", pollScenarioId: "sc6", pollScenarioCandidateId: "scc15", indicatorTypeId: "it1", value: 39.0 },
    { id: "iv20", pollScenarioId: "sc6", pollScenarioCandidateId: "scc16", indicatorTypeId: "it1", value: 38.0 },
    { id: "iv21", pollScenarioId: "sc6", pollScenarioCandidateId: "scc17", indicatorTypeId: "it1", value: 14.0 },
    { id: "iv22", pollScenarioId: "sc6", pollScenarioCandidateId: "scc18", indicatorTypeId: "it1", value: 4.0 },
    { id: "iv23", pollScenarioId: "sc6", pollScenarioCandidateId: "scc19", indicatorTypeId: "it1", value: 3.0 },
    { id: "iv24", pollScenarioId: "sc6", pollScenarioCandidateId: null, indicatorTypeId: "it4", value: 6.0 },
    { id: "iv25", pollScenarioId: "sc6", pollScenarioCandidateId: null, indicatorTypeId: "it5", value: 6.0 },
    // Estimulado 2 sc3
    { id: "iv26", pollScenarioId: "sc3", pollScenarioCandidateId: "scc7", indicatorTypeId: "it1", value: 47.0 },
    { id: "iv27", pollScenarioId: "sc3", pollScenarioCandidateId: "scc8", indicatorTypeId: "it1", value: 28.0 },
    { id: "iv28", pollScenarioId: "sc3", pollScenarioCandidateId: "scc9", indicatorTypeId: "it1", value: 7.0 },
    { id: "iv29", pollScenarioId: "sc3", pollScenarioCandidateId: null, indicatorTypeId: "it4", value: 6.0 },
    { id: "iv30", pollScenarioId: "sc3", pollScenarioCandidateId: null, indicatorTypeId: "it5", value: 12.0 },
    // SP Governador sc8
    { id: "iv31", pollScenarioId: "sc8", pollScenarioCandidateId: "scc20", indicatorTypeId: "it1", value: 54.0 },
    { id: "iv32", pollScenarioId: "sc8", pollScenarioCandidateId: "scc21", indicatorTypeId: "it1", value: 28.0 },
    { id: "iv33", pollScenarioId: "sc8", pollScenarioCandidateId: "scc22", indicatorTypeId: "it1", value: 18.0 },
    { id: "iv34", pollScenarioId: "sc8", pollScenarioCandidateId: "scc20", indicatorTypeId: "it2", value: 61.0 },
    { id: "iv35", pollScenarioId: "sc8", pollScenarioCandidateId: "scc21", indicatorTypeId: "it2", value: 33.0 },
    { id: "iv36", pollScenarioId: "sc8", pollScenarioCandidateId: "scc20", indicatorTypeId: "it3", value: 30.0 },
    { id: "iv37", pollScenarioId: "sc8", pollScenarioCandidateId: "scc21", indicatorTypeId: "it3", value: 52.0 },
    { id: "iv38", pollScenarioId: "sc8", pollScenarioCandidateId: null, indicatorTypeId: "it4", value: 5.0 },
    { id: "iv39", pollScenarioId: "sc8", pollScenarioCandidateId: null, indicatorTypeId: "it5", value: 8.0 },
  ];
  for (const iv of indicatorValues) {
    await db.insert(schema.pollIndicatorValue).values(iv).onConflictDoNothing();
  }

  // Seed electoral calendar 2026
  const calendarEvents = [
    { id: "cal1", electionCycleId: "ec2026", eventDate: "2026-01-01", title: "Início registro de pesquisas eleitorais", description: "Toda pesquisa eleitoral deve ser registrada no TSE a partir desta data", category: "CADASTRO" as const, isDeadline: false, legalBasis: "Resolução TSE 23.610/2019" },
    { id: "cal2", electionCycleId: "ec2026", eventDate: "2026-04-06", title: "Prazo de desincompatibilização (6 meses)", description: "Prazo para afastamento de cargos públicos (hipóteses gerais)", category: "FILIACAO" as const, isDeadline: true, legalBasis: "LC 64/1990" },
    { id: "cal3", electionCycleId: "ec2026", eventDate: "2026-04-06", title: "Prazo para filiação partidária", description: "Último dia para filiação com efeito para as eleições de 2026", category: "FILIACAO" as const, isDeadline: true, legalBasis: "CF art. 14 §3º, V" },
    { id: "cal4", electionCycleId: "ec2026", eventDate: "2026-05-06", title: "Prazo para alistamento eleitoral", description: "Último dia para alistamento, transferência e revisão do cadastro", category: "CADASTRO" as const, isDeadline: true, legalBasis: "TSE - Calendário Eleitoral 2026" },
    { id: "cal5", electionCycleId: "ec2026", eventDate: "2026-07-20", title: "Início das convenções partidárias", description: "Partidos e federações podem iniciar as convenções para escolha de candidatos", category: "CONVENCAO" as const, isDeadline: false, legalBasis: "Código Eleitoral art. 8º" },
    { id: "cal6", electionCycleId: "ec2026", eventDate: "2026-08-05", title: "Fim das convenções partidárias", description: "Último dia para realização das convenções", category: "CONVENCAO" as const, isDeadline: true, legalBasis: "Código Eleitoral art. 8º" },
    { id: "cal7", electionCycleId: "ec2026", eventDate: "2026-08-15", title: "Prazo final para registro de candidaturas", description: "Último dia para pedido de registro de candidatura no TSE/TREs — até 19h", category: "REGISTRO" as const, isDeadline: true, legalBasis: "Lei 9.504/97 art. 11" },
    { id: "cal8", electionCycleId: "ec2026", eventDate: "2026-08-16", title: "Início da campanha eleitoral", description: "Propaganda eleitoral permitida a partir desta data, inclusive na internet", category: "CAMPANHA" as const, isDeadline: false, legalBasis: "Lei 9.504/97 art. 36" },
    { id: "cal9", electionCycleId: "ec2026", eventDate: "2026-08-30", title: "Início do HGPE (1º turno)", description: "Horário Gratuito de Propaganda Eleitoral em rádio e TV — 1º turno", category: "CAMPANHA" as const, isDeadline: false, legalBasis: "Lei 9.504/97 art. 47" },
    { id: "cal10", electionCycleId: "ec2026", eventDate: "2026-09-13", title: "Prazo para prestação parcial de contas", description: "Candidatos devem enviar prestação parcial de contas", category: "CONTAS" as const, isDeadline: true, legalBasis: "Resolução TSE 23.607/2019" },
    { id: "cal11", electionCycleId: "ec2026", eventDate: "2026-10-01", title: "Fim do HGPE — 1º turno", description: "Último dia do horário eleitoral gratuito antes do 1º turno", category: "CAMPANHA" as const, isDeadline: false, legalBasis: "Lei 9.504/97" },
    { id: "cal12", electionCycleId: "ec2026", eventDate: "2026-10-04", title: "1º TURNO DAS ELEIÇÕES", description: "Votação — 1º turno para todos os cargos", category: "VOTACAO" as const, isDeadline: false, legalBasis: "CE art. 1º" },
    { id: "cal13", electionCycleId: "ec2026", eventDate: "2026-10-25", title: "2º TURNO DAS ELEIÇÕES", description: "Votação — 2º turno (Presidente e Governadores)", category: "VOTACAO" as const, isDeadline: false, legalBasis: "CF art. 77" },
    { id: "cal14", electionCycleId: "ec2026", eventDate: "2026-11-03", title: "Prazo para prestação de contas — 1º turno", description: "Prazo para envio das contas do 1º turno", category: "CONTAS" as const, isDeadline: true, legalBasis: "Resolução TSE 23.607/2019" },
    { id: "cal15", electionCycleId: "ec2026", eventDate: "2026-11-14", title: "Prazo para prestação de contas — 2º turno", description: "Prazo consolidado para envio das contas dos dois turnos", category: "CONTAS" as const, isDeadline: true, legalBasis: "Resolução TSE 23.607/2019" },
    { id: "cal16", electionCycleId: "ec2026", eventDate: "2026-12-18", title: "Prazo máximo para diplomação", description: "Último dia para diplomação dos eleitos", category: "DIPLOMACAO" as const, isDeadline: true, legalBasis: "CE art. 215" },
  ];
  for (const e of calendarEvents) {
    await db.insert(schema.electoralCalendar).values(e).onConflictDoNothing();
  }

  // Seed alerts
  const alertsData = [
    { id: "al1", title: "Nova pesquisa registrada", message: "DataFolha registrou nova pesquisa presidencial (TSE-2026-001)", severity: "INFO" as const, category: "PESQUISA" as const, read: false, userId: null },
    { id: "al2", title: "ALERTA: Prazo crítico aproximando", message: "Prazo para filiação partidária se encerra em 6 de abril de 2026", severity: "WARNING" as const, category: "ELEICAO" as const, read: false, userId: null },
    { id: "al3", title: "Candidatura impugnada", message: "Candidatura nº 22 (SP-GOV) está sob recurso no TRE-SP", severity: "CRITICAL" as const, category: "JURIDICO" as const, read: false, userId: null },
  ];
  for (const a of alertsData) {
    await db.insert(schema.alert).values(a).onConflictDoNothing();
  }

  // Seed fake news
  const fakeNewsItems = [
    {
      id: "fn1", title: "FALSO: Candidato X admite fraude em vídeo editado", platform: "WHATSAPP" as const,
      content: "Um vídeo circula no WhatsApp mostrando o candidato admitindo esquemas de corrupção. A gravação foi editada digitalmente — o candidato na verdade falava sobre o combate à corrupção em seu governo.",
      summary: "Vídeo manipulado com corte seletivo de declaração do candidato.", sourceName: "Grupos de WhatsApp", sourceAuthor: "Desconhecido",
      category: "MANIPULACAO" as const, severity: "CRITICA" as const, status: "VERIFICADO_FALSO" as const,
      reach: 850000, views: 1200000, shares: 92000, likes: 45000, engagement: 140000, comments: 3000,
      viralityIndex: 87.3, aiRiskScore: 92.0, detectedAt: new Date("2026-03-10"), publishedAt: new Date("2026-03-09"),
      factCheckOrg: "Agência Lupa", factCheckSummary: "O vídeo foi editado para inverter o sentido da fala. Verificado FALSO.",
    },
    {
      id: "fn2", title: "Candidata teria nascido fora do Brasil — urna seria anulada", platform: "TELEGRAM" as const,
      content: "Mensagem viral afirma que a candidata Y não tem nacionalidade brasileira e que sua candidatura seria nula. Todas as documentações foram verificadas pelo TSE.",
      summary: "Desinformação sobre elegibilidade de candidata para anular votos.", sourceName: "Canal 'Eleições Verdade'", sourceAuthor: "@anonimopatriot",
      category: "CONTEUDO_FALSO" as const, severity: "ALTA" as const, status: "VERIFICADO_FALSO" as const,
      reach: 320000, views: 480000, shares: 28000, likes: 15000, engagement: 46000, comments: 3000,
      viralityIndex: 71.2, aiRiskScore: 78.0, detectedAt: new Date("2026-03-08"), publishedAt: new Date("2026-03-07"),
      factCheckOrg: "Aos Fatos", factCheckSummary: "TSE confirmou que toda documentação está regular. FALSO.",
    },
    {
      id: "fn3", title: "Foto adulterada mostra candidato em reunião com traficantes", platform: "INSTAGRAM" as const,
      content: "Imagem circula nas redes sociais mostrando candidato ao governo estadual em reunião com líderes criminosos. A foto foi manipulada com deepfake.",
      summary: "Imagem sintética (deepfake) posicionando candidato em contexto criminoso.", sourceName: "@denunciabrasil", sourceAuthor: "@denunciabrasil",
      category: "CONTEUDO_FALSO" as const, severity: "CRITICA" as const, status: "MONITORANDO" as const,
      reach: 560000, views: 890000, shares: 67000, likes: 89000, engagement: 161000, comments: 5000,
      viralityIndex: 93.5, aiRiskScore: 95.0, detectedAt: new Date("2026-03-12"), publishedAt: new Date("2026-03-12"),
    },
    {
      id: "fn4", title: "Urnas eletrônicas foram fraudadas — votação já está definida", platform: "X_TWITTER" as const,
      content: "Thread viral afirma que as urnas eletrônicas do TSE foram hackeadas e o resultado já estaria pré-definido. Nenhuma evidência técnica foi apresentada.",
      summary: "Desinformação sistêmica sobre segurança das urnas eletrônicas.", sourceName: "Twitter/X", sourceAuthor: "@verdadeiro_eleitor",
      category: "DESINFORMACAO" as const, severity: "CRITICA" as const, status: "MONITORANDO" as const,
      reach: 2100000, views: 3800000, shares: 240000, likes: 320000, engagement: 580000, comments: 42000,
      viralityIndex: 98.7, aiRiskScore: 99.0, detectedAt: new Date("2026-03-13"), publishedAt: new Date("2026-03-13"),
    },
    {
      id: "fn5", title: "TSE teria proibido candidato de fazer campanha — boato falso", platform: "FACEBOOK" as const,
      content: "Post viral afirma que o TSE teria suspendido a campanha do candidato Z por decisão liminar. Nenhuma decisão do tipo foi proferida.",
      summary: "Boato sobre suspensão judicial de candidatura.", sourceName: "Grupo 'Eleições 2026 Brasil'", sourceAuthor: "Conta anônima",
      category: "CONTEUDO_ENGANOSO" as const, severity: "MEDIA" as const, status: "VERIFICADO_ENGANOSO" as const,
      reach: 95000, views: 142000, shares: 8900, likes: 12000, engagement: 22000, comments: 1100,
      viralityIndex: 48.2, aiRiskScore: 55.0, detectedAt: new Date("2026-03-11"), publishedAt: new Date("2026-03-10"),
      factCheckOrg: "UOL Confere", factCheckSummary: "TSE negou qualquer decisão do tipo. ENGANOSO.",
    },
  ];
  for (const fn of fakeNewsItems) {
    await db.insert(schema.fakeNews).values(fn).onConflictDoNothing();
  }

  // Seed fake news media
  const fnMedia = [
    { id: "fnm1", fakeNewsId: "fn1", mediaType: "VIDEO" as const, url: "https://www.w3schools.com/html/mov_bbb.mp4", thumbnailUrl: "https://picsum.photos/seed/fn1/400/220", caption: "Vídeo original manipulado — duração 0:47", orderIndex: 0 },
    { id: "fnm2", fakeNewsId: "fn1", mediaType: "SCREENSHOT" as const, url: "https://picsum.photos/seed/fn1b/400/300", caption: "Print da mensagem viral no WhatsApp", orderIndex: 1 },
    { id: "fnm3", fakeNewsId: "fn2", mediaType: "IMAGE" as const, url: "https://picsum.photos/seed/fn2/400/300", caption: "Print do post no Telegram", orderIndex: 0 },
    { id: "fnm4", fakeNewsId: "fn3", mediaType: "IMAGE" as const, url: "https://picsum.photos/seed/fn3/400/400", caption: "Foto deepfake gerada por IA", orderIndex: 0 },
    { id: "fnm5", fakeNewsId: "fn4", mediaType: "SCREENSHOT" as const, url: "https://picsum.photos/seed/fn4/400/300", caption: "Thread viral no X/Twitter", orderIndex: 0 },
    { id: "fnm6", fakeNewsId: "fn4", mediaType: "IMAGE" as const, url: "https://picsum.photos/seed/fn4b/600/300", caption: "Infográfico falso circulando", orderIndex: 1 },
  ];
  for (const m of fnMedia) { await db.insert(schema.fakeNewsMedia).values(m).onConflictDoNothing(); }

  // Seed fake news entities
  const fnEntities = [
    { id: "fne1", fakeNewsId: "fn1", entityType: "CANDIDATO" as const, entityName: "Candidato Fictício X", role: "ALVO" as const, sentiment: "NEGATIVO" as const, excerptText: "...admite fraude em vídeo editado..." },
    { id: "fne2", fakeNewsId: "fn1", entityType: "INSTITUICAO" as const, entityName: "TSE — Tribunal Superior Eleitoral", role: "MENCIONADO" as const, sentiment: "NEUTRO" as const },
    { id: "fne3", fakeNewsId: "fn2", entityType: "CANDIDATO" as const, entityName: "Candidata Fictícia Y", role: "ALVO" as const, sentiment: "NEGATIVO" as const, excerptText: "...não teria nascido no Brasil..." },
    { id: "fne4", fakeNewsId: "fn3", entityType: "CANDIDATO" as const, entityName: "Candidato Fictício Gov", role: "ALVO" as const, sentiment: "DIFAMATORIO" as const, excerptText: "...reunião com traficantes..." },
    { id: "fne5", fakeNewsId: "fn3", entityType: "ORGANIZACAO" as const, entityName: "Facção Criminosa (não identificada)", role: "MENCIONADO" as const, sentiment: "NEGATIVO" as const },
    { id: "fne6", fakeNewsId: "fn4", entityType: "INSTITUICAO" as const, entityName: "TSE — Tribunal Superior Eleitoral", role: "ALVO" as const, sentiment: "NEGATIVO" as const, excerptText: "...urnas foram hackeadas..." },
    { id: "fne7", fakeNewsId: "fn4", entityType: "EVENTO" as const, entityName: "Eleições Gerais 2026", role: "MENCIONADO" as const, sentiment: "NEGATIVO" as const },
    { id: "fne8", fakeNewsId: "fn5", entityType: "CANDIDATO" as const, entityName: "Candidato Fictício Z", role: "ALVO" as const, sentiment: "NEGATIVO" as const },
  ];
  for (const e of fnEntities) { await db.insert(schema.fakeNewsEntity).values(e).onConflictDoNothing(); }

  // Seed fake news candidates
  const fnCandidates = [
    { id: "fnc1", fakeNewsId: "fn1", candidateName: "Adversário do Candidato X", partyAcronym: "???", partyColorHex: "#dc2626", role: "PUBLICOU" as const, notes: "Conta suspeita criada 3 dias antes" },
    { id: "fnc2", fakeNewsId: "fn3", candidateName: "Partido Adversário (conta suspeita)", partyAcronym: "—", partyColorHex: "#6b7280", role: "COMPARTILHOU" as const },
    { id: "fnc3", fakeNewsId: "fn1", candidateName: "Candidato Fictício X", partyAcronym: "PT", partyColorHex: "#dc2626", role: "FOI_ALVO" as const, notes: "Vítima da desinformação" },
  ];
  for (const fc of fnCandidates) { await db.insert(schema.fakeNewsCandidate).values(fc).onConflictDoNothing(); }

  // ── Intel Brasil seed ─────────────────────────────────
  const munProfiles = [
    { id: "mp1", ibgeCode: "3550308", ufCode: "SP", populationEstimate: 12325232, electorateSize: 9080087, mayorPartyAcronym: "PT", mayorPartyColorHex: "#dc2626", mayorElectedYear: 2024, mayorOfficeRunning2026: "Deputado Federal", politicalSpectrum: "ESQUERDA" as const, presidentialLeadCandidateName: "Lula", presidentialLeadPartyColorHex: "#dc2626", presidentialLeadPct: 48.2 },
    { id: "mp2", ibgeCode: "3304557", ufCode: "RJ", populationEstimate: 6775561, electorateSize: 5120000, mayorPartyAcronym: "PL", mayorPartyColorHex: "#1a56db", mayorElectedYear: 2024, mayorOfficeRunning2026: "Governador", politicalSpectrum: "DIREITA" as const, presidentialLeadCandidateName: "Bolsonaro", presidentialLeadPartyColorHex: "#1a56db", presidentialLeadPct: 44.1 },
    { id: "mp3", ibgeCode: "3106200", ufCode: "MG", populationEstimate: 2722000, electorateSize: 2100000, mayorPartyAcronym: "PSD", mayorPartyColorHex: "#059669", mayorElectedYear: 2024, mayorOfficeRunning2026: "Senador", politicalSpectrum: "CENTRO" as const, presidentialLeadCandidateName: "Lula", presidentialLeadPartyColorHex: "#dc2626", presidentialLeadPct: 38.5 },
    { id: "mp4", ibgeCode: "5300108", ufCode: "DF", populationEstimate: 3094325, electorateSize: 2450000, mayorPartyAcronym: "MDB", mayorPartyColorHex: "#7c3aed", mayorElectedYear: 2024, mayorOfficeRunning2026: "Governador do DF", politicalSpectrum: "CENTRO_DIREITA" as const, presidentialLeadCandidateName: "Tarcísio", presidentialLeadPartyColorHex: "#1a56db", presidentialLeadPct: 39.0 },
    { id: "mp5", ibgeCode: "4314902", ufCode: "RS", populationEstimate: 1492530, electorateSize: 1200000, mayorPartyAcronym: "PSDB", mayorPartyColorHex: "#2563eb", mayorElectedYear: 2024, mayorOfficeRunning2026: "Deputado Federal", politicalSpectrum: "CENTRO_DIREITA" as const, presidentialLeadCandidateName: "Bolsonaro", presidentialLeadPartyColorHex: "#1a56db", presidentialLeadPct: 41.3 },
    { id: "mp6", ibgeCode: "2927408", ufCode: "BA", populationEstimate: 2902927, electorateSize: 2350000, mayorPartyAcronym: "PT", mayorPartyColorHex: "#dc2626", mayorElectedYear: 2024, mayorOfficeRunning2026: "Senador", politicalSpectrum: "ESQUERDA" as const, presidentialLeadCandidateName: "Lula", presidentialLeadPartyColorHex: "#dc2626", presidentialLeadPct: 61.8 },
  ];
  for (const mp of munProfiles) {
    await db.insert(schema.municipalityProfile).values(mp).onConflictDoNothing();
  }

  // Seed politicians
  const politiciansData = [
    { id: "pol1", personId: "pe6", ibgeCode: "3550308", ufCode: "SP", currentOffice: "Governador", currentOfficeCode: "GOVERNADOR", currentPartyAcronym: "PL", currentPartyColorHex: "#1a56db", officeRunning2026: "Presidente da República", politicalSpectrum: "DIREITA" as const, bio: "Governador de São Paulo desde 2023. Ex-ministro da Infraestrutura." },
    { id: "pol2", personId: "pe2", ibgeCode: "3550308", ufCode: "SP", currentOffice: "Presidente da República", currentOfficeCode: "PRESIDENTE", currentPartyAcronym: "PT", currentPartyColorHex: "#dc2626", officeRunning2026: "Presidente da República", politicalSpectrum: "ESQUERDA" as const, bio: "Presidente da República. Ex-presidente 2003–2010." },
    { id: "pol3", personId: "pe1", ibgeCode: "3304557", ufCode: "RJ", currentOffice: "Ex-Presidente", currentOfficeCode: "PRESIDENTE", currentPartyAcronym: "PL", currentPartyColorHex: "#1a56db", officeRunning2026: "Presidente da República", politicalSpectrum: "EXTREMA_DIREITA" as const, bio: "Ex-Presidente 2019–2022." },
    { id: "pol4", personId: "pe7", ibgeCode: "3304557", ufCode: "RJ", currentOffice: "Prefeito", currentOfficeCode: "PREFEITO", currentPartyAcronym: "PSD", currentPartyColorHex: "#059669", officeRunning2026: "Governador do RJ", politicalSpectrum: "CENTRO" as const, bio: "Prefeito do Rio de Janeiro desde 2021." },
  ];
  for (const pol of politiciansData) {
    await db.insert(schema.politician).values(pol).onConflictDoNothing();
  }

  // Seed social media
  const socialData = [
    { id: "sm1", politicianId: "pol1", platform: "INSTAGRAM" as const, username: "@tarcisiogdf", profileUrl: "https://instagram.com/tarcisiogdf", followers: 4800000, followersGrowth30d: 120000, followersGrowthPct: 2.5, engagementRate: 3.2, avgLikes: 85000, avgComments: 3200, verified: true },
    { id: "sm2", politicianId: "pol1", platform: "X_TWITTER" as const, username: "@tarcisiogdf", profileUrl: "https://twitter.com/tarcisiogdf", followers: 2100000, followersGrowth30d: 45000, followersGrowthPct: 2.1, engagementRate: 1.8, avgLikes: 12000, avgComments: 1800, verified: true },
    { id: "sm3", politicianId: "pol2", platform: "INSTAGRAM" as const, username: "@lulaoficial", profileUrl: "https://instagram.com/lulaoficial", followers: 6200000, followersGrowth30d: 80000, followersGrowthPct: 1.3, engagementRate: 2.1, avgLikes: 95000, avgComments: 8500, verified: true },
    { id: "sm4", politicianId: "pol3", platform: "INSTAGRAM" as const, username: "@jairmessiasbolsonaro", profileUrl: "https://instagram.com/jairmessiasbolsonaro", followers: 17800000, followersGrowth30d: 250000, followersGrowthPct: 1.4, engagementRate: 4.8, avgLikes: 420000, avgComments: 35000, verified: true },
    { id: "sm5", politicianId: "pol3", platform: "X_TWITTER" as const, username: "@jairbolsonaro", profileUrl: "https://twitter.com/jairbolsonaro", followers: 8900000, followersGrowth30d: 95000, followersGrowthPct: 1.1, engagementRate: 2.9, avgLikes: 85000, avgComments: 12000, verified: true },
  ];
  for (const sm of socialData) {
    await db.insert(schema.politicianSocialMedia).values(sm).onConflictDoNothing();
  }

  // Seed election history
  const electionHistData = [
    { id: "eh1", politicianId: "pol1", electionYear: 2022, office: "Governador de SP", jurisdictionName: "São Paulo", partyAcronym: "PL", partyColorHex: "#1a56db", votes: 12301644, totalValidVotes: 23150000, resultPct: 53.1, result: "ELEITO" as const },
    { id: "eh2", politicianId: "pol1", electionYear: 2018, office: "Deputado Federal", jurisdictionName: "Rio de Janeiro", partyAcronym: "PSL", partyColorHex: "#f97316", votes: 325400, totalValidVotes: 4800000, resultPct: 6.8, result: "ELEITO" as const },
    { id: "eh3", politicianId: "pol2", electionYear: 2022, office: "Presidente da República", jurisdictionName: "Brasil", partyAcronym: "PT", partyColorHex: "#dc2626", votes: 60345999, totalValidVotes: 118303482, resultPct: 51.0, result: "ELEITO" as const },
    { id: "eh4", politicianId: "pol2", electionYear: 2018, office: "Presidente da República", jurisdictionName: "Brasil", partyAcronym: "PT", partyColorHex: "#dc2626", votes: 31341671, totalValidVotes: 104808893, resultPct: 44.9, result: "NAO_ELEITO" as const },
    { id: "eh5", politicianId: "pol3", electionYear: 2022, office: "Presidente da República", jurisdictionName: "Brasil", partyAcronym: "PL", partyColorHex: "#1a56db", votes: 58206354, totalValidVotes: 118303482, resultPct: 49.1, result: "NAO_ELEITO" as const },
    { id: "eh6", politicianId: "pol3", electionYear: 2018, office: "Presidente da República", jurisdictionName: "Brasil", partyAcronym: "PSL", partyColorHex: "#f97316", votes: 57797847, totalValidVotes: 104808893, resultPct: 55.1, result: "ELEITO" as const },
    { id: "eh7", politicianId: "pol4", electionYear: 2024, office: "Prefeito do Rio de Janeiro", jurisdictionName: "Rio de Janeiro", partyAcronym: "PSD", partyColorHex: "#059669", votes: 1102396, totalValidVotes: 2850000, resultPct: 59.4, result: "ELEITO" as const },
    { id: "eh8", politicianId: "pol4", electionYear: 2020, office: "Prefeito do Rio de Janeiro", jurisdictionName: "Rio de Janeiro", partyAcronym: "DEM", partyColorHex: "#2563eb", votes: 773450, totalValidVotes: 2600000, resultPct: 64.3, result: "ELEITO" as const },
  ];
  for (const eh of electionHistData) {
    await db.insert(schema.politicianElectionHistory).values(eh).onConflictDoNothing();
  }

  // ── DF Regiões Administrativas seed ─────────────────────────────
  const dfRaProfiles = [
    { id: "df-ra-01", ibgeCode: "DF-RA-01", ufCode: "DF", populationEstimate: 220393, mayorPartyAcronym: "MDB", mayorPartyColorHex: "#7c3aed", mayorOfficeRunning2026: "Deputado Distrital", politicalSpectrum: "CENTRO" as const, presidentialLeadCandidateName: "Lula", presidentialLeadPartyColorHex: "#dc2626", presidentialLeadPct: 38.2 },
    { id: "df-ra-03", ibgeCode: "DF-RA-03", ufCode: "DF", populationEstimate: 240112, mayorPartyAcronym: "PL", mayorPartyColorHex: "#1a56db", mayorOfficeRunning2026: "Deputado Federal", politicalSpectrum: "DIREITA" as const, presidentialLeadCandidateName: "Bolsonaro", presidentialLeadPartyColorHex: "#1a56db", presidentialLeadPct: 47.5 },
    { id: "df-ra-09", ibgeCode: "DF-RA-09", ufCode: "DF", populationEstimate: 489351, mayorPartyAcronym: "PT", mayorPartyColorHex: "#dc2626", mayorOfficeRunning2026: "Senador", politicalSpectrum: "ESQUERDA" as const, presidentialLeadCandidateName: "Lula", presidentialLeadPartyColorHex: "#dc2626", presidentialLeadPct: 52.1 },
    { id: "df-ra-20", ibgeCode: "DF-RA-20", ufCode: "DF", populationEstimate: 145569, mayorPartyAcronym: "PSDB", mayorPartyColorHex: "#2563eb", mayorOfficeRunning2026: "Deputado Distrital", politicalSpectrum: "CENTRO_DIREITA" as const, presidentialLeadCandidateName: "Tarcísio", presidentialLeadPartyColorHex: "#1a56db", presidentialLeadPct: 41.0 },
    { id: "df-ra-16", ibgeCode: "DF-RA-16", ufCode: "DF", populationEstimate: 29152, mayorPartyAcronym: "PL", mayorPartyColorHex: "#1a56db", mayorOfficeRunning2026: "Deputado Distrital", politicalSpectrum: "EXTREMA_DIREITA" as const, presidentialLeadCandidateName: "Bolsonaro", presidentialLeadPartyColorHex: "#1a56db", presidentialLeadPct: 61.3 },
  ];
  for (const ra of dfRaProfiles) {
    await db.insert(schema.municipalityProfile).values(ra).onConflictDoNothing();
  }

  // ── Seed document templates ───────────────────────────────────────────────
  const defaultTemplates = [
    {
      id: "dt1",
      title: "Representação por Propaganda Eleitoral Irregular c/c Tutela de Urgência",
      category: "FAKE_NEWS" as const,
      description: "Representação com pedido de tutela de urgência para remoção de conteúdo de propaganda eleitoral irregular.",
      content: `# Representação por Propaganda Eleitoral Irregular c/c Tutela de Urgência para Remoção de Conteúdo

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL DA COMARCA DE {{COMARCA}}, ESTADO DE {{ESTADO}}**

---

## IDENTIFICAÇÃO DAS PARTES

**Representante:** {{NOME_PARTIDO_OU_CANDIDATO}}, {{QUALIFICACAO}}, inscrito(a) no CNPJ/CPF sob o nº {{CNPJ_CPF}}, com sede/domicílio em {{ENDERECO}}, representado(a) por seu(sua) advogado(a) {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Representado:** {{NOME_REPRESENTADO}}, {{QUALIFICACAO_REPRESENTADO}}.

---

## DOS FATOS

Em {{DATA_DOS_FATOS}}, o(a) representado(a) veiculou, por meio de {{PLATAFORMA}} (URL: {{URL_CONTEUDO}}), propaganda eleitoral irregular consistente em {{DESCRICAO_DO_CONTEUDO}}, em manifesta violação ao disposto nos arts. 36 e 37 da Lei nº 9.504/1997 e art. 242 do Código Eleitoral.

O conteúdo em questão encontra-se disponível para acesso público e continua causando dano ao(à) representante, motivo pelo qual se faz necessária a concessão imediata de tutela de urgência para sua remoção.

---

## DO DIREITO

Nos termos do art. 36, § 3º, da Lei nº 9.504/1997, constitui propaganda eleitoral irregular a veiculação de material sem o devido registro prévio na Justiça Eleitoral. O art. 74 da mesma lei prevê a aplicação de multa e a retirada do material irregular.

O art. 300 do CPC, aplicado subsidiariamente, autoriza a concessão de tutela de urgência quando há elementos que evidenciem a probabilidade do direito e o perigo de dano ou o risco ao resultado útil do processo.

---

## DO PEDIDO

Ante o exposto, requer:

1. A concessão de **tutela de urgência** determinando a remoção imediata do conteúdo disponível em {{URL_CONTEUDO}}, sob pena de multa diária de R$ {{VALOR_MULTA}};
2. A notificação do(a) representado(a) para apresentar defesa no prazo legal;
3. Ao final, a procedência da representação com a aplicação das sanções previstas nos arts. 36 e 37 da Lei nº 9.504/1997.

---

**Dá-se à causa o valor de R$ {{VALOR_CAUSA}}.**

Termos em que,
Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["propaganda","urgência","remoção","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt2",
      title: "Pedido de Direito de Resposta c/c Remoção de Conteúdo Ofensivo",
      category: "FAKE_NEWS" as const,
      description: "Pedido de direito de resposta com cumulação de pedido de remoção de conteúdo ofensivo à honra do candidato.",
      content: `# Pedido de Direito de Resposta c/c Remoção do Conteúdo Ofensivo

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL**

---

## IDENTIFICAÇÃO DAS PARTES

**Requerente:** {{NOME_CANDIDATO}}, candidato(a) ao cargo de {{CARGO}} pelo partido {{PARTIDO}}, representado(a) pelo(a) advogado(a) {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Requerido:** {{NOME_VEICULO_OU_PESSOA}}, responsável pelo conteúdo veiculado em {{PLATAFORMA}}.

---

## DOS FATOS

Em {{DATA}}, o(a) requerido(a) publicou em {{PLATAFORMA}} (URL: {{URL_CONTEUDO}}) conteúdo com as seguintes afirmações: *"{{TRANSCRICAO_DO_CONTEUDO}}"*, as quais são inverídicas e causaram grave dano à honra e imagem do(a) requerente, afetando diretamente sua campanha eleitoral.

---

## DO DIREITO

O direito de resposta está assegurado pelo art. 58 da Lei nº 9.504/1997, que garante ao candidato ofendido em programa eleitoral, inclusive na internet, o direito de resposta proporcional ao agravo sofrido.

A remoção do conteúdo ofensivo é cabível com fundamento no art. 58, § 3º, da Lei nº 9.504/1997 e no art. 19 do Marco Civil da Internet (Lei nº 12.965/2014).

---

## DO PEDIDO

1. A concessão de **direito de resposta** com publicação no mesmo espaço e formato em que veiculada a ofensa, pelo prazo mínimo de {{PRAZO}} horas;
2. A **remoção imediata** do conteúdo ofensivo disponível em {{URL_CONTEUDO}};
3. A notificação do(a) requerido(a) para cumprimento imediato, sob pena de multa diária de R$ {{VALOR_MULTA}}.

**Valor da causa: R$ {{VALOR_CAUSA}}.**

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["direito de resposta","conteúdo ofensivo","honra","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt3",
      title: "Representação por Propaganda Eleitoral Antecipada Negativa",
      category: "FAKE_NEWS" as const,
      description: "Representação por veiculação de propaganda eleitoral negativa fora do período permitido pela legislação.",
      content: `# Representação por Propaganda Eleitoral Antecipada Negativa

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL**

---

## IDENTIFICAÇÃO DAS PARTES

**Representante:** {{NOME_PARTIDO_OU_CANDIDATO}}, representado(a) por {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Representado:** {{NOME_REPRESENTADO}}.

---

## DOS FATOS

No período anterior ao início da propaganda eleitoral permitida ({{DATA_INICIO_PERIODO_LEGAL}}), o(a) representado(a) veiculou, por meio de {{PLATAFORMA}}, material de caráter eleitoral negativo contra o(a) candidato(a) {{NOME_CANDIDATO}}, com o seguinte conteúdo: *"{{DESCRICAO_CONTEUDO}}"*.

A conduta configura propaganda eleitoral antecipada negativa, vedada pelo art. 36-A da Lei nº 9.504/1997, por ter como propósito explícito denegrir a imagem do(a) adversário(a) político(a).

---

## DO DIREITO

O art. 36-A da Lei nº 9.504/1997 veda a realização de propaganda eleitoral antes do período estabelecido, especialmente quando se tratar de propaganda negativa. O § 1º prevê multa no valor de R$ 5.000,00 a R$ 25.000,00 ou equivalente ao custo da propaganda irregular.

---

## DO PEDIDO

1. A procedência da representação com aplicação de multa nos termos do art. 36-A, § 1º, da Lei nº 9.504/1997;
2. A determinação de cessação imediata da propaganda irregular;
3. A remoção do conteúdo veiculado nas plataformas digitais.

**Valor da causa: R$ {{VALOR_CAUSA}}.**

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["propaganda antecipada","negativa","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt4",
      title: "Representação por Desinformação Eleitoral, IA ou Deepfake",
      category: "FAKE_NEWS" as const,
      description: "Representação específica para casos de uso de inteligência artificial ou deepfake para desinformação eleitoral.",
      content: `# Representação por Desinformação Eleitoral com uso de Inteligência Artificial ou Deepfake

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL**

---

## IDENTIFICAÇÃO DAS PARTES

**Representante:** {{NOME_PARTIDO_OU_CANDIDATO}}, representado(a) por {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Representado:** {{NOME_REPRESENTADO}}.

---

## DOS FATOS

Em {{DATA}}, o(a) representado(a) disseminou, por meio de {{PLATAFORMA}}, conteúdo gerado ou manipulado por inteligência artificial (deepfake/áudio/imagem/vídeo sintético) atribuindo falsamente ao(à) candidato(a) {{NOME_CANDIDATO}} as seguintes declarações ou imagens: *"{{DESCRICAO_CONTEUDO}}"*.

O conteúdo foi gerado artificialmente, conforme laudo técnico em anexo (Documento {{NUM_DOCUMENTO}}), e nunca foi produzido pelo(a) representante, configurando grave desinformação eleitoral capaz de comprometer a higidez do processo democrático.

---

## DO DIREITO

A Resolução TSE nº 23.732/2024 disciplina o uso de inteligência artificial na propaganda eleitoral e veda expressamente a utilização de tecnologias de síntese de mídia (deepfake) para criar conteúdo falso atribuído a candidatos. O art. 326-A do Código Eleitoral prevê punição pela divulgação de fatos sabidamente inverídicos.

---

## DO PEDIDO

1. A concessão de tutela de urgência para **remoção imediata** do conteúdo sintético/deepfake disponível em {{URL_CONTEUDO}};
2. A procedência da representação com aplicação das penalidades previstas na Res. TSE nº 23.732/2024 e art. 326-A do CE;
3. O encaminhamento ao Ministério Público Eleitoral para apuração de responsabilidade criminal.

**Valor da causa: R$ {{VALOR_CAUSA}}.**

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["deepfake","IA","desinformação","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt5",
      title: "Pedido de Suspensão Temporária de Perfil ou Conta",
      category: "FAKE_NEWS" as const,
      description: "Pedido de suspensão temporária de perfil ou conta em redes sociais que veicule conteúdo eleitoral irregular.",
      content: `# Pedido de Suspensão Temporária de Perfil ou Conta em Rede Social

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL**

---

## IDENTIFICAÇÃO DAS PARTES

**Requerente:** {{NOME_PARTIDO_OU_CANDIDATO}}, representado(a) por {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Plataforma:** {{NOME_PLATAFORMA}} ({{URL_PLATAFORMA}}).

**Titular da conta:** {{NOME_TITULAR_CONTA}} — perfil: {{URL_PERFIL}}.

---

## DOS FATOS

O perfil identificado como {{URL_PERFIL}} tem sistematicamente veiculado conteúdo eleitoral irregular, incluindo: {{LISTA_DE_CONTEUDOS}}.

A persistência na conduta, mesmo após notificação extrajudicial em {{DATA_NOTIFICACAO}}, demonstra que a simples remoção de posts individuais é medida insuficiente para cessar os danos, sendo necessária a suspensão temporária da conta.

---

## DO DIREITO

O art. 22 da Lei nº 12.965/2014 (Marco Civil da Internet) e o art. 58-B da Lei nº 9.504/1997 autorizam a Justiça Eleitoral a determinar a suspensão de contas ou perfis que reiteradamente descumpram ordens de remoção de conteúdo eleitoral irregular.

---

## DO PEDIDO

1. A **suspensão temporária** do perfil {{URL_PERFIL}} pelo prazo de {{PRAZO_SUSPENSAO}} dias;
2. A notificação da plataforma {{NOME_PLATAFORMA}} para cumprimento em {{PRAZO_CUMPRIMENTO}} horas, sob pena de multa diária de R$ {{VALOR_MULTA}};
3. Subsidiariamente, a remoção de todos os conteúdos identificados no rol em anexo.

**Valor da causa: R$ {{VALOR_CAUSA}}.**

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["suspensão","perfil","rede social","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt6",
      title: "Petições Incidentais — Modelos Úteis no Mesmo Processo",
      category: "FAKE_NEWS" as const,
      description: "Conjunto de petições incidentais para uso em processos eleitorais já em andamento.",
      content: `# Petições Incidentais Úteis no Mesmo Processo

---

## MODELO 1 — Juntada de Novos Documentos

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL**

{{NOME_ADVOGADO}}, nos autos do processo nº {{NUMERO_PROCESSO}}, vem respeitosamente requerer a juntada dos documentos em anexo ({{DESCRICAO_DOCUMENTOS}}), os quais são relevantes para a instrução do feito por {{MOTIVO}}.

Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}

---

## MODELO 2 — Informação sobre Descumprimento de Ordem

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL**

Nos autos do processo nº {{NUMERO_PROCESSO}}, o(a) representante vem informar que, decorrido o prazo fixado na decisão de {{DATA_DECISAO}}, o conteúdo disponível em {{URL_CONTEUDO}} **não foi removido**, permanecendo acessível ao público, conforme print em anexo datado de {{DATA_PRINT}}.

Diante do descumprimento, requer:
1. A aplicação imediata da multa fixada;
2. A majoração da multa diária para R$ {{NOVO_VALOR_MULTA}};
3. Comunicação ao Ministério Público para apuração de crime de desobediência.

Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}

---

## MODELO 3 — Pedido de Extensão da Tutela

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL**

Nos autos do processo nº {{NUMERO_PROCESSO}}, identificou-se que o mesmo conteúdo foi replicado nas seguintes URLs: {{LISTA_URLS}}. Requer-se a extensão da tutela de urgência já deferida a estas novas URLs, pelos mesmos fundamentos.

Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["incidental","juntada","descumprimento","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt7",
      title: "Contrato de Prestação de Serviços — Militância",
      category: "MILITANCIA" as const,
      description: "Contrato padrão de prestação de serviços para coordenadores e militantes de campanha.",
      content: `# Contrato de Prestação de Serviços

**CONTRATANTE:** {{NOME_CONTRATANTE}}, {{QUALIFICACAO_CONTRATANTE}}, inscrito(a) no CPF/CNPJ sob o nº {{CPF_CNPJ_CONTRATANTE}}, com domicílio em {{ENDERECO_CONTRATANTE}}.

**CONTRATADO(A):** {{NOME_CONTRATADO}}, {{NACIONALIDADE}}, {{ESTADO_CIVIL}}, portador(a) do RG nº {{RG}} e CPF nº {{CPF_CONTRATADO}}, residente e domiciliado(a) em {{ENDERECO_CONTRATADO}}.

---

## CLÁUSULA 1ª — DO OBJETO

O(A) CONTRATADO(A) prestará ao CONTRATANTE os seguintes serviços: {{DESCRICAO_SERVICOS}}, no âmbito da campanha eleitoral para o cargo de {{CARGO}} nas eleições de {{ANO_ELEICAO}}.

## CLÁUSULA 2ª — DO PRAZO

O presente contrato terá vigência de {{DATA_INICIO}} a {{DATA_FIM}}, podendo ser prorrogado mediante aditivo escrito.

## CLÁUSULA 3ª — DA REMUNERAÇÃO

Pela prestação dos serviços, o CONTRATANTE pagará ao(à) CONTRATADO(A) o valor mensal de **R$ {{VALOR_MENSAL}}**, a ser depositado até o dia {{DIA_PAGAMENTO}} de cada mês na conta corrente nº {{CONTA}}, agência {{AGENCIA}}, banco {{BANCO}}.

## CLÁUSULA 4ª — DAS OBRIGAÇÕES DO(A) CONTRATADO(A)

- Executar os serviços com dedicação e boa-fé;
- Manter sigilo sobre informações estratégicas da campanha;
- Apresentar relatório quinzenal de atividades;
- Cumprir as normas da legislação eleitoral vigente.

## CLÁUSULA 5ª — DA RESCISÃO

O contrato poderá ser rescindido por qualquer das partes mediante aviso prévio de {{PRAZO_AVISO}} dias, ou imediatamente em caso de justa causa.

## CLÁUSULA 6ª — DO FORO

Fica eleito o foro da comarca de {{COMARCA}} para dirimir eventuais litígios.

E por estarem justos e contratados, assinam o presente instrumento em duas vias.

{{CIDADE}}, {{DATA}}

_____________________________                    _____________________________
CONTRATANTE                                      CONTRATADO(A)
{{NOME_CONTRATANTE}}                             {{NOME_CONTRATADO}}

**Testemunhas:**

_____________________________                    _____________________________
Nome: {{TESTEMUNHA_1}}                           Nome: {{TESTEMUNHA_2}}
CPF: {{CPF_TEST_1}}                              CPF: {{CPF_TEST_2}}
`,
      tags: '["contrato","prestação de serviços","militância","campanha"]',
      isDefault: true,
    },
    {
      id: "dt8",
      title: "Comprovante de Execução Efetiva do Serviço",
      category: "MILITANCIA" as const,
      description: "Formulário de comprovação da execução efetiva de serviços prestados por militantes e coordenadores.",
      content: `# Comprovante de Execução Efetiva do Serviço

**Nº do Comprovante:** {{NUM_COMPROVANTE}}
**Referência:** {{MES_ANO}}

---

## DADOS DO PRESTADOR

| Campo | Valor |
|-------|-------|
| Nome | {{NOME_PRESTADOR}} |
| CPF | {{CPF_PRESTADOR}} |
| Função | {{FUNCAO}} |
| Zona / Bairro | {{ZONA_BAIRRO}} |
| Responsável | {{NOME_COORDENADOR}} |

---

## SERVIÇOS EXECUTADOS NO PERÍODO

| Data | Atividade | Local | Horas | Observações |
|------|-----------|-------|-------|-------------|
| {{DATA_1}} | {{ATIVIDADE_1}} | {{LOCAL_1}} | {{HORAS_1}} | {{OBS_1}} |
| {{DATA_2}} | {{ATIVIDADE_2}} | {{LOCAL_2}} | {{HORAS_2}} | {{OBS_2}} |
| {{DATA_3}} | {{ATIVIDADE_3}} | {{LOCAL_3}} | {{HORAS_3}} | {{OBS_3}} |

**Total de horas no período:** {{TOTAL_HORAS}}

---

## RESULTADOS ALCANÇADOS

{{DESCRICAO_RESULTADOS}}

---

## MATERIAIS UTILIZADOS / DISTRIBUÍDOS

| Item | Quantidade |
|------|-----------|
| {{MATERIAL_1}} | {{QTD_1}} |
| {{MATERIAL_2}} | {{QTD_2}} |

---

## DECLARAÇÃO

Declaro que os serviços acima descritos foram efetivamente prestados no período de {{DATA_INICIO}} a {{DATA_FIM}}, conforme contrato nº {{NUM_CONTRATO}}.

{{CIDADE}}, {{DATA}}

_____________________________                    _____________________________
Prestador(a) de Serviços                         Coordenador(a) Responsável
{{NOME_PRESTADOR}}                               {{NOME_COORDENADOR}}
CPF: {{CPF_PRESTADOR}}                           CPF: {{CPF_COORDENADOR}}
`,
      tags: '["comprovante","execução","serviços","militância"]',
      isDefault: true,
    },
    {
      id: "dt9",
      title: "Ficha de Execução do Serviço",
      category: "MILITANCIA" as const,
      description: "Ficha de registro e acompanhamento da execução de atividades de militância por período.",
      content: `# Ficha de Execução do Serviço

**Campanha:** {{NOME_CANDIDATO}} — {{CARGO}} {{ANO_ELEICAO}}
**Coordenadoria:** {{NOME_COORDENADORIA}}
**Período:** {{DATA_INICIO}} a {{DATA_FIM}}

---

## IDENTIFICAÇÃO DO MILITANTE

**Nome:** {{NOME_MILITANTE}}
**CPF:** {{CPF_MILITANTE}}
**Telefone:** {{TELEFONE}}
**E-mail:** {{EMAIL}}
**Zona Eleitoral:** {{ZONA_ELEITORAL}}
**Seção(ões) de Atuação:** {{SECOES}}
**Bairro(s) de Atuação:** {{BAIRROS}}

---

## ATIVIDADES PROGRAMADAS × EXECUTADAS

| Semana | Atividade Programada | Meta | Realizado | % |
|--------|---------------------|------|-----------|---|
| Sem. 1 | {{ATIVIDADE_SEM_1}} | {{META_SEM_1}} | {{REALIZ_SEM_1}} | {{PCT_SEM_1}} |
| Sem. 2 | {{ATIVIDADE_SEM_2}} | {{META_SEM_2}} | {{REALIZ_SEM_2}} | {{PCT_SEM_2}} |
| Sem. 3 | {{ATIVIDADE_SEM_3}} | {{META_SEM_3}} | {{REALIZ_SEM_3}} | {{PCT_SEM_3}} |
| Sem. 4 | {{ATIVIDADE_SEM_4}} | {{META_SEM_4}} | {{REALIZ_SEM_4}} | {{PCT_SEM_4}} |

---

## INDICADORES DE DESEMPENHO

- **Eleitores abordados:** {{NUM_ELEITORES}}
- **Materiais distribuídos:** {{NUM_MATERIAIS}}
- **Eventos apoiados:** {{NUM_EVENTOS}}
- **Novos apoiadores cadastrados:** {{NUM_APOIADORES}}

---

## OCORRÊNCIAS E OBSERVAÇÕES

{{DESCRICAO_OCORRENCIAS}}

---

## AVALIAÇÃO DO COORDENADOR

**Nota (1-5):** {{NOTA_AVALIACAO}}

**Comentários:** {{COMENTARIOS_COORD}}

---

**Data de preenchimento:** {{DATA_PREENCHIMENTO}}

_____________________________                    _____________________________
Militante                                        Coordenador(a)
{{NOME_MILITANTE}}                               {{NOME_COORDENADOR}}
`,
      tags: '["ficha","execução","militância","acompanhamento"]',
      isDefault: true,
    },
    // ── JURÍDICO ────────────────────────────────────────────────────────────
    {
      id: "dt10",
      title: "AIRC — Petição Inicial de Impugnação de Registro de Candidatura",
      category: "JURIDICO" as const,
      description: "Petição inicial de Ação de Impugnação de Registro de Candidatura com fundamento na LC 64/90 e Lei 9.504/97.",
      content: `# Ação de Impugnação de Registro de Candidatura — AIRC

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL DA COMARCA DE {{COMARCA}}, ESTADO DE {{ESTADO}}**

---

## IDENTIFICAÇÃO DAS PARTES

**Requerente:** {{NOME_REQUERENTE}}, {{QUALIFICACAO_REQUERENTE}}, inscrito(a) no CPF/CNPJ sob o nº {{CPF_CNPJ}}, com domicílio em {{ENDERECO}}, representado(a) por seu(sua) advogado(a) {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}, com escritório em {{ENDERECO_ADVOGADO}}.

**Requerido(a):** {{NOME_CANDIDATO}}, candidato(a) ao cargo de **{{CARGO}}** nas eleições de {{ANO_ELEICAO}}, filiado(a) ao partido {{PARTIDO}}, com domicílio eleitoral em {{MUNICIPIO}}.

---

## DOS FATOS

O(A) requerido(a) requereu, em {{DATA_REQUERIMENTO}}, o registro de sua candidatura ao cargo de {{CARGO}} junto a este r. Juízo. Ocorre que {{DESCRICAO_FATOS}}, circunstância que configura causa de inelegibilidade/irregularidade, conforme se demonstrará.

{{DESCRICAO_DETALHADA_FATOS}}

Os documentos que comprovam as alegações estão acostados aos autos como Documentos {{NUMEROS_DOCUMENTOS}}.

---

## DO DIREITO

### Da Inelegibilidade / Irregularidade

{{FUNDAMENTO_LEGAL_ESPECIFICO}}

Nos termos do art. {{ARTIGO}} da {{DIPLOMA_LEGAL}}, é inelegível o(a) candidato(a) que {{CAUSA_INELEGIBILIDADE}}.

A jurisprudência do Tribunal Superior Eleitoral é pacífica no sentido de que:

> *"{{JURISPRUDENCIA_TSE}}"* (TSE, {{REFERENCIA_ACORDAO}})

### Da Legitimidade Ativa

O(A) requerente possui legitimidade ativa para propor a presente ação com fundamento no art. 3º, caput, da Lei Complementar nº 64/1990, que confere tal prerrogativa a qualquer partido político, coligação, candidato ou Ministério Público Eleitoral.

### Do Prazo

A presente ação é tempestiva, tendo em vista que o prazo de **5 (cinco) dias** após a publicação do edital de candidatos (art. 3º, § 1º, da LC 64/90) tem como termo inicial {{DATA_INICIO_PRAZO}} e final {{DATA_FIM_PRAZO}}, sendo esta petição protocolada em {{DATA_PROTOCOLO}}.

---

## DA TUTELA DE URGÊNCIA (SE APLICÁVEL)

Presentes os requisitos do art. 300 do CPC, requer-se, em caráter de urgência, a **suspensão preventiva** do registro do(a) requerido(a) até o julgamento final da presente ação, ante o risco de dano irreversível consistente em {{RISCO_DANO}}.

---

## DO PEDIDO

Ante o exposto, requer:

1. O **cancelamento/indeferimento do registro** de candidatura do(a) requerido(a) ao cargo de {{CARGO}}, com fundamento no art. {{ARTIGO_PEDIDO}} da {{DIPLOMA_LEGAL_PEDIDO}};
2. A notificação do(a) requerido(a) para apresentar contestação no prazo de 5 (cinco) dias (art. 4º da LC 64/90);
3. A intimação do Ministério Público Eleitoral para atuar como fiscal da lei;
4. Ao final, a **procedência** da presente ação, com o consequente indeferimento do registro de candidatura.

**Dá-se à causa o valor de R$ {{VALOR_CAUSA}}.**

Termos em que,
Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["airc","impugnação","registro","candidatura","juridico","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt11",
      title: "AIJE — Petição Inicial de Investigação Judicial Eleitoral",
      category: "JURIDICO" as const,
      description: "Petição inicial de Ação de Investigação Judicial Eleitoral por abuso de poder econômico ou político (art. 22 da LC 64/90).",
      content: `# Ação de Investigação Judicial Eleitoral — AIJE

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL DA COMARCA DE {{COMARCA}}, ESTADO DE {{ESTADO}}**

---

## IDENTIFICAÇÃO DAS PARTES

**Requerente:** {{NOME_REQUERENTE}}, {{QUALIFICACAO_REQUERENTE}}, representado(a) por {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Requerido(a):** {{NOME_INVESTIGADO}}, candidato(a)/titular do cargo de {{CARGO}}, filiado(a) ao partido {{PARTIDO}}, com domicílio eleitoral em {{MUNICIPIO}}.

*(Incluir demais requeridos, se houver: cabos eleitorais, empresas, partidos)*

---

## DOS FATOS

No período eleitoral compreendido entre {{DATA_INICIO_PERIODO}} e {{DATA_FIM_PERIODO}}, o(a) requerido(a) praticou as seguintes condutas configuradoras de **{{TIPO_ABUSO}}**:

### 1. {{TITULO_FATO_1}}
{{DESCRICAO_FATO_1}}

Prova: {{PROVA_1}}

### 2. {{TITULO_FATO_2}}
{{DESCRICAO_FATO_2}}

Prova: {{PROVA_2}}

### 3. {{TITULO_FATO_3}} *(se houver)*
{{DESCRICAO_FATO_3}}

---

## DO DIREITO

### Do Abuso de Poder

O art. 22 da Lei Complementar nº 64/1990 prevê que qualquer partido político, coligação ou candidato poderá representar à Justiça Eleitoral relativamente à **ocorrência de abuso do poder econômico ou político**, desvio ou abuso do poder de autoridade, em desfavor da liberdade do voto.

O Tribunal Superior Eleitoral consolidou o entendimento de que configura abuso de poder {{JURISPRUDENCIA_ABUSO}}.

*(TSE, Ac. nº {{NUMERO_ACORDAO}}, Rel. Min. {{RELATOR}}, {{DATA_ACORDAO}})*

### Da Gravidade e Potencialidade

As condutas descritas têm **gravidade e potencialidade** de desequilíbrio do pleito, nos termos do art. 22, XVI, da LC 64/90, uma vez que {{JUSTIFICATIVA_GRAVIDADE}}.

### Do Valor Envolvido

Estima-se que o valor dos recursos irregularmente utilizados/desviados seja de aproximadamente **R$ {{VALOR_ESTIMADO}}**, conforme {{FONTE_DO_VALOR}}.

---

## DAS PROVAS

Requer-se a produção das seguintes provas:

- Documental: documentos acostados (Docs. {{LISTA_DOCUMENTOS}});
- Testemunhal: {{NOME_TESTEMUNHA_1}}, {{QUALIFICACAO_TEST_1}}; {{NOME_TESTEMUNHA_2}}, {{QUALIFICACAO_TEST_2}};
- Pericial: {{TIPO_PERICIA}}, para {{FINALIDADE_PERICIA}};
- Diligências: requisição de {{DILIGENCIAS_REQUERIDAS}}.

---

## DO PEDIDO

Ante o exposto, requer:

1. O recebimento e processamento da presente representação, na forma do art. 22 da LC 64/90;
2. A notificação do(a) requerido(a) para apresentar defesa no prazo de 5 (cinco) dias;
3. A oitiva das testemunhas arroladas;
4. A expedição de ofícios para {{ORGAOS_OFFICIOS}};
5. Ao final, a **procedência** da ação, com:
   - a) Cassação do registro ou diploma do(a) requerido(a);
   - b) Declaração de inelegibilidade pelo prazo de 8 (oito) anos, nos termos do art. 22, XIV, da LC 64/90;
   - c) Aplicação de multa no valor de {{VALOR_MULTA}};
   - d) Remessa de cópia ao Ministério Público para apuração de eventuais ilícitos penais.

**Dá-se à causa o valor de R$ {{VALOR_CAUSA}}.**

Termos em que,
Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["aije","investigação","abuso de poder","cassação","juridico","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt12",
      title: "AIME — Petição Inicial de Impugnação de Mandato Eletivo",
      category: "JURIDICO" as const,
      description: "Petição inicial de Ação de Impugnação de Mandato Eletivo com fundamento no art. 14, §10, da CF e art. 262 do Código Eleitoral.",
      content: `# Ação de Impugnação de Mandato Eletivo — AIME

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL DA COMARCA DE {{COMARCA}}, ESTADO DE {{ESTADO}}**

---

## IDENTIFICAÇÃO DAS PARTES

**Requerente:** {{NOME_REQUERENTE}}, {{QUALIFICACAO_REQUERENTE}}, representado(a) por {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Requerido(a):** {{NOME_DIPLOMADO}}, diplomado(a) ao cargo de **{{CARGO}}** nas eleições de {{ANO_ELEICAO}}, filiado(a) ao partido {{PARTIDO}}, atualmente exercendo o mandato eletivo objeto da presente impugnação.

---

## DA TEMPESTIVIDADE

A presente ação é proposta dentro do prazo de **15 (quinze) dias** contados da diplomação do(a) requerido(a), ocorrida em **{{DATA_DIPLOMACAO}}**, sendo o prazo fatal **{{DATA_PRAZO_FINAL}}**, e o protocolo desta petição em **{{DATA_PROTOCOLO}}**. Art. 14, § 10, da Constituição Federal.

---

## DOS FATOS

O(A) requerido(a), após eleito(a) e antes de sua diplomação, praticou os seguintes atos ilícitos que comprometeram a normalidade e a legitimidade do pleito:

### Fato 1 — {{TITULO_FATO_1}}
{{DESCRICAO_FATO_1}}

*Documentos comprobatórios: {{DOCS_FATO_1}}*

### Fato 2 — {{TITULO_FATO_2}}
{{DESCRICAO_FATO_2}}

*Documentos comprobatórios: {{DOCS_FATO_2}}*

### Fato 3 — {{TITULO_FATO_3}} *(se aplicável)*
{{DESCRICAO_FATO_3}}

---

## DO DIREITO

### Do Fundamento Constitucional

O art. 14, § 10, da Constituição Federal estabelece que *"o mandato eletivo poderá ser impugnado ante a Justiça Eleitoral no prazo de quinze dias contados da diplomação, instruída a ação com provas de abuso do poder econômico, corrupção ou fraude"*.

O art. 262 do Código Eleitoral prevê o recurso contra a expedição do diploma nas hipóteses de {{HIPOTESES_LEGAIS}}.

### Da Corrupção Eleitoral / Abuso de Poder

Nos termos do art. 299 do Código Eleitoral, configura corrupção eleitoral a conduta de {{DESCRICAO_JURIDICA_CONDUTA}}.

O TSE firmou o entendimento de que *"{{JURISPRUDENCIA_AIME}}"* (TSE, Ac. {{REFERENCIA_TSE}}).

### Da Gravidade

As condutas narradas têm gravidade e potencialidade suficientes para influir no resultado da eleição, pois {{JUSTIFICATIVA_INFLUENCIA}}, resultando em {{RESULTADO_ESTIMADO}} votos a favor do(a) requerido(a).

---

## DAS PROVAS

- **Documental:** documentos acostados (Docs. {{LISTA_DOCS}});
- **Testemunhal:** rol de testemunhas em anexo;
- **Pericial:** {{TIPO_PERICIA}};
- **Diligências:** requisição de {{DILIGENCIAS}}.

---

## DO PEDIDO

Diante do exposto, requer:

1. O recebimento e processamento da presente ação, com a notificação do(a) requerido(a) para apresentar contestação no prazo legal;
2. A intimação do Ministério Público Eleitoral;
3. A produção de todas as provas requeridas;
4. Ao final, a **procedência** da ação, com:
   - a) **Cassação do mandato eletivo** do(a) requerido(a) ao cargo de {{CARGO}};
   - b) Declaração de inelegibilidade pelo prazo de 8 (oito) anos;
   - c) Comunicação ao Tribunal Regional Eleitoral para providências cabíveis.

**Dá-se à causa o valor de R$ {{VALOR_CAUSA}}.**

Termos em que,
Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["aime","impugnação","mandato","cassação","juridico","eleitoral"]',
      isDefault: true,
    },
    {
      id: "dt13",
      title: "Contestação/Resposta em Ação Eleitoral",
      category: "JURIDICO" as const,
      description: "Modelo genérico de contestação para uso em AIRC, AIJE e AIME, com preliminares e mérito.",
      content: `# Contestação

**EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) ELEITORAL DA {{ZONA_ELEITORAL}} ZONA ELEITORAL**

**Autos nº:** {{NUMERO_PROCESSO}}
**Ação:** {{TIPO_ACAO}} (AIRC / AIJE / AIME)

---

## IDENTIFICAÇÃO DAS PARTES

**Requerido(a)/Contestante:** {{NOME_REQUERIDO}}, já qualificado(a) nos autos, representado(a) por {{NOME_ADVOGADO}}, OAB/{{ESTADO}} nº {{OAB}}.

**Requerente:** {{NOME_REQUERENTE}}, já qualificado(a) nos autos.

---

## TEMPESTIVIDADE

A presente contestação é tempestiva, tendo sido o(a) requerido(a) notificado(a) em **{{DATA_NOTIFICACAO}}** e o prazo legal de {{PRAZO_LEGAL}} dias expirando em **{{DATA_FIM_PRAZO}}**, sendo esta petição protocolada em **{{DATA_PROTOCOLO}}**.

---

## I — DAS PRELIMINARES

### 1.1 Da Ilegitimidade Ativa *(se aplicável)*
O(A) requerente não possui legitimidade ativa para propor a presente ação, pois {{MOTIVO_ILEGITIMIDADE}}, não se enquadrando nas hipóteses do art. {{ARTIGO_LEGITIMIDADE}} da {{DIPLOMA_LEGAL}}.

### 1.2 Da Inépcia da Petição Inicial *(se aplicável)*
A petição inicial é inepta por {{MOTIVO_INEPTIDAO}}, nos termos do art. 330, parágrafo único, do CPC, aplicado subsidiariamente.

### 1.3 Da Prescrição/Decadência *(se aplicável)*
A presente ação foi proposta fora do prazo legal previsto no art. {{ARTIGO_PRAZO}} da {{DIPLOMA_LEGAL_PRAZO}}, tendo decorrido {{TEMPO_DECORRIDO}} entre {{DATA_FATO}} e {{DATA_PROTOCOLO}}.

### 1.4 {{OUTRA_PRELIMINAR}} *(se aplicável)*
{{DESCRICAO_OUTRA_PRELIMINAR}}

---

## II — DO MÉRITO

### 2.1 Negativa Geral dos Fatos
Os fatos narrados na petição inicial **não correspondem à realidade**, sendo improcedentes as alegações do(a) requerente. O(A) requerido(a) nega, categoricamente, {{DESCRICAO_NEGATIVA_FATOS}}.

### 2.2 Dos Fatos Verdadeiros
Em verdade, o que ocorreu foi {{VERSAO_REQUERIDO}}, conforme documentos em anexo (Docs. {{NUMEROS_DOCS}}).

### 2.3 Da Ausência dos Requisitos Legais
Para a procedência da ação seria necessário que {{REQUISITO_AUSENTE}}, o que não se verifica no caso concreto, pois {{JUSTIFICATIVA}}.

### 2.4 Da Jurisprudência Favorável
O TSE já decidiu em hipóteses análogas que *"{{JURISPRUDENCIA_FAVORAVEL}}"* (TSE, Ac. nº {{REFERENCIA_ACORDAO}}).

### 2.5 {{ARGUMENTO_ADICIONAL}} *(se houver)*
{{DESCRICAO_ARGUMENTO_ADICIONAL}}

---

## III — DAS PROVAS

Requer a produção das seguintes provas:

- **Documental:** documentos acostados (Docs. {{LISTA_DOCS}});
- **Testemunhal:** {{NOME_TESTEMUNHA_1}}, {{QUALIFICACAO_TEST_1}}; {{NOME_TESTEMUNHA_2}}, {{QUALIFICACAO_TEST_2}};
- **Pericial:** {{TIPO_PERICIA}};
- Demais provas em direito admitidas.

---

## IV — DO PEDIDO

Ante o exposto, requer:

1. O acolhimento das preliminares arguidas, com a extinção do processo sem resolução do mérito, nos termos do art. 485 do CPC;
2. Subsidiariamente, no mérito, a **total improcedência** da ação, com a manutenção do {{OBJETO_MANUTENCAO}} (registro / diploma / mandato);
3. A condenação do(a) requerente nas custas processuais e honorários advocatícios, nos termos do art. 85 do CPC.

Termos em que,
Pede deferimento.

{{CIDADE}}, {{DATA}}

_____________________________
{{NOME_ADVOGADO}}
OAB/{{ESTADO}} nº {{OAB}}
`,
      tags: '["contestação","resposta","airc","aije","aime","juridico","eleitoral"]',
      isDefault: true,
    },
  ];

  for (const tmpl of defaultTemplates) {
    await db.insert(schema.documentTemplate).values({
      ...tmpl,
      createdAt: new Date(),
      updatedAt: new Date(),
    }).onConflictDoNothing();
  }

  // ── Simulador — Sessões de exemplo ───────────────────────────────────────────
  const simSessions = [
    {
      id: "sim1",
      title: "Eleição Presidencial 2026 — Projeção 1° Turno",
      description: "Análise do cenário eleitoral presidencial com dados das pesquisas mais recentes",
      type: "CENARIO_ELEITORAL" as const,
      status: "DONE" as const,
      customPrompt: null,
      createdByUserId: null,
    },
    {
      id: "sim2",
      title: "Candidato X — Escândalo de Corrupção",
      description: "Gestão de crise após vazamento de áudios comprometedores a 60 dias da eleição",
      type: "GESTAO_CRISE" as const,
      status: "DONE" as const,
      customPrompt: null,
      createdByUserId: null,
    },
    {
      id: "sim3",
      title: "Reação do Eleitorado — Tema Segurança Pública",
      description: "Como diferentes perfis de eleitor respondem ao posicionamento sobre segurança",
      type: "OPINIAO_PUBLICA" as const,
      status: "DONE" as const,
      customPrompt: null,
      createdByUserId: null,
    },
    {
      id: "sim4",
      title: "Estratégia para Virar no 2° Turno",
      description: "Plano de comunicação para candidato que perdeu o 1° turno e precisa virar no 2°",
      type: "COMUNICACAO" as const,
      status: "DRAFT" as const,
      customPrompt: null,
      createdByUserId: null,
    },
  ];

  for (const s of simSessions) {
    await db.insert(schema.simulatorSession).values(s).onConflictDoNothing();
  }

  // Contextos das sessões
  const simContexts = [
    // sim1 — Cenário Eleitoral
    {
      id: "sctx1",
      sessionId: "sim1",
      contextType: "DATA" as const,
      label: "Pesquisa Datafolha — Jan/2026",
      content: "Intenção de voto (espontânea): Candidato A (PT): 36%, Candidato B (PL): 28%, Candidato C (MDB): 14%, Branco/Nulo: 12%, Outros: 10%. Rejeição: A=34%, B=41%, C=21%. Aprovação governo atual: 44%.",
      orderIndex: 0,
    },
    {
      id: "sctx2",
      sessionId: "sim1",
      contextType: "DATA" as const,
      label: "Tendência Dezembro-Janeiro",
      content: "Candidato A oscilou de 33% para 36% (+3pp). Candidato B caiu de 31% para 28% (-3pp). Candidato C subiu de 10% para 14% (+4pp). Margem de erro: ±2pp. Pesquisa estimulada: A=41%, B=33%, C=18%.",
      orderIndex: 1,
    },
    {
      id: "sctx3",
      sessionId: "sim1",
      contextType: "TEXT" as const,
      label: "Contexto Político",
      content: "Eleição presidencial em outubro/2026. Candidato A é o atual presidente buscando reeleição. Candidato B é ex-presidente. Candidato C é governador de estado do centro-oeste e tem perfil moderado. Eleitorado evangélico (~33% do total) está dividido. Região Nordeste concentra ~28% do eleitorado e favorece fortemente o Candidato A.",
      orderIndex: 2,
    },
    // sim2 — Gestão de Crise
    {
      id: "sctx4",
      sessionId: "sim2",
      contextType: "TEXT" as const,
      label: "Descrição da Crise",
      content: "Vazamento de áudios em que o candidato discute com assessores sobre desvio de recursos da campanha anterior. O áudio circula no WhatsApp desde ontem à noite. Mídia nacional já está cobrindo. Eleição é em 60 dias. O candidato está em 2° lugar nas pesquisas, 8 pontos atrás do líder.",
      orderIndex: 0,
    },
    {
      id: "sctx5",
      sessionId: "sim2",
      contextType: "URL" as const,
      label: "Notícia principal (exemplo)",
      content: "https://example.com/noticia-crise-candidato — Título: 'Áudios revelam candidato discutindo desvio de verba'",
      orderIndex: 1,
    },
    {
      id: "sctx6",
      sessionId: "sim2",
      contextType: "DATA" as const,
      label: "Dados antes da crise",
      content: "Pesquisa 3 dias antes: Candidato em crise: 29%. Líder: 37%. Aprovação pessoal: 52%. Rejeição: 31%. Indecisos: 18%.",
      orderIndex: 2,
    },
    // sim3 — Opinião Pública
    {
      id: "sctx7",
      sessionId: "sim3",
      contextType: "TEXT" as const,
      label: "Posicionamento do Candidato",
      content: "O candidato defende: aumento do efetivo policial em 30%, penas mais severas para crimes hediondos, programa de inteligência policial com uso de IA, descriminalização do porte de arma para cidadãos de zonas rurais, e criação de força-tarefa federal para combate ao crime organizado.",
      orderIndex: 0,
    },
    {
      id: "sctx8",
      sessionId: "sim3",
      contextType: "DATA" as const,
      label: "Dados de pesquisa — Segurança",
      content: "73% dos brasileiros consideram segurança pública prioridade máxima. 61% apoiam aumento de penas. 54% são contra descriminalização de armas. 68% acreditam que crime organizado é o maior problema de segurança. Mulheres são 12pp mais contrárias à descriminalização de armas.",
      orderIndex: 1,
    },
  ];

  for (const ctx of simContexts) {
    await db.insert(schema.simulatorContext).values(ctx).onConflictDoNothing();
  }

  // Resultados de exemplo para sim1 (Cenário Eleitoral)
  const simResults = [
    {
      id: "sres1",
      sessionId: "sim1",
      agentRole: "ANALISTA_QUANTITATIVO",
      agentPersona: "Especialista em estatística eleitoral e modelagem de votos.",
      content: "**ANÁLISE QUANTITATIVA — CENÁRIO PRESIDENCIAL 2026**\n\n**Projeção de 1° Turno**\nCom 36% de intenção estimulada para o Candidato A, a projeção matemática indica vitória no 1° turno como improvável, mas não descartável. Para vencer no 1° turno, precisa atingir ~50%+1 dos votos válidos, estimados em ~46-48% considerando brancos e nulos.\n\n**Modelos probabilísticos indicam:**\n- 1° Turno (A): 12% de probabilidade\n- 2° Turno A × B: 67% de vitória para A (rejeição B=41% é determinante)\n- 2° Turno A × C: 58% de vitória para A (C tem menor rejeição, mais competitivo)\n\n**Alerta**: A tendência de C (+4pp em 30 dias) é o movimento mais relevante. Se mantida, C pode ultrapassar B e mudar o cenário do 2° turno.",
      roundIndex: 0,
    },
    {
      id: "sres2",
      sessionId: "sim1",
      agentRole: "ESTRATEGISTA_POLITICO",
      agentPersona: "Consultor político sênior com 20 anos de experiência em campanhas presidenciais.",
      content: "**BRIEFING ESTRATÉGICO**\n\n**Cenário atual**: A lidera, mas não domina. A alta rejeição de B (41%) é o maior ativo de A no 2° turno. O crescimento de C é o maior risco.\n\n**Movimento tático crítico**: A deve ignorar B e concentrar fogo em C. Se C for ao 2° turno com A, o resultado é menos previsível — C tem 21% de rejeição vs 34% de A.\n\n**O eleitor decisivo**: Os 18% de indecisos e os eleitores de C são o campo de batalha. Ambos tendem a ser mais moderados, o que favorece C e desfavorece tanto A quanto B.\n\n**Recomendação**: A deveria buscar agressivamente o eleitorado do centro-oeste e classe média urbana antes que C consolide essa base. O tempo para agir é agora.",
      roundIndex: 0,
    },
    {
      id: "sres3",
      sessionId: "sim1",
      agentRole: "ESPECIALISTA_REGIONAL",
      agentPersona: "Analista de geografia eleitoral com foco nas diferenças regionais do Brasil.",
      content: "**ANÁLISE REGIONAL**\n\n**Nordeste (28% do eleitorado)**: Base sólida de A, deve entregar ~55% de intenção de voto. Determinante para construir vantagem no 1° turno.\n\n**Sul/Sudeste**: Disputado. B ainda lidera no interior do Sul, mas perdeu força. C cresce no interior paulista e em cidades médias do Sudeste — eleitorado conservador mas não radical.\n\n**Centro-Oeste**: Território de C. Candidato domina as capitais e o agronegócio. Com governador na região, deve concentrar 35-40% dos votos locais.\n\n**Norte**: Volátil. Custo de vida e segurança dominam a pauta — favorece discursos de resultados concretos.\n\n**Conclusão regional**: A vitória ou derrota de A no 1° turno passa pelo Nordeste + São Paulo. Qualquer perda de share paulista para C pode ser fatal.",
      roundIndex: 0,
    },
    // Resultados para sim2 (Gestão de Crise)
    {
      id: "sres4",
      sessionId: "sim2",
      agentRole: "ASSESSOR_COMUNICACAO_CRISE",
      agentPersona: "Especialista em gestão de crise de imagem política.",
      content: "**PLANO DE CRISE — PRIMEIRAS 72H**\n\n**Hora 0-4 (agora)**: Silêncio temporário + reunião de gabinete de crise. NÃO negue sem ter a versão completa dos áudios. Negação prematura que depois desmorona é fatal.\n\n**Hora 4-8**: Nota oficial curta — 'Estamos apurando o contexto completo dos áudios. Reafirmamos nosso compromisso com a legalidade e transparência. Mais informações em breve.'\n\n**Hora 8-24**: Entrevista exclusiva em veículo de credibilidade (Jornal Nacional ou similar). Tom: sereno, não defensivo, proativo. Apresente documentação que contextualize.\n\n**Dias 2-3**: Mobilize aliados para declarações públicas de apoio. Antecipe o ataque — processe quem vazou os áudios (independente do mérito, cria narrativa paralela).\n\n**Risco máximo**: Se o candidato perde mais de 5pp nas pesquisas desta semana, a campanha entra em modo de sobrevivência.",
      roundIndex: 0,
    },
    {
      id: "sres5",
      sessionId: "sim2",
      agentRole: "ADVOGADO_ELEITORAL",
      agentPersona: "Advogado especialista em direito eleitoral com 15 anos de atuação no TSE.",
      content: "**ANÁLISE JURÍDICA DA CRISE**\n\n**Risco eleitoral imediato**: Se os áudios configurarem crime eleitoral (abuso de poder econômico), há risco de cassação de registro. Porém, com 60 dias para a eleição, o processo seria improvável de concluir a tempo.\n\n**Ações legais recomendadas**:\n1. Representação no TSE por uso indevido de material obtido ilegalmente\n2. Ação criminal contra os responsáveis pelo vazamento (violação de comunicação privada — Art. 151 CP)\n3. Notificação extrajudicial a veículos que repercutirem sem verificação\n\n**O que NÃO fazer**: Tentar suprimir judicialmente a circulação dos áudios via liminar. Isso gera Streisand Effect e piora a percepção pública.\n\n**Avaliação de risco**: Se os áudios são autênticos e o conteúdo confirmado, o risco jurídico é real mas gerenciável eleitoralmente com boa comunicação.",
      roundIndex: 0,
    },
  ];

  for (const res of simResults) {
    await db.insert(schema.simulatorResult).values(res).onConflictDoNothing();
  }

  return c.json({ message: "Seed executado com sucesso!", entities: { cycles: 1, elections: 4, parties: 8, persons: 8, candidacies: 5, polls: 4, scenarios: 9, scenarioCandidates: 22, indicatorTypes: 10, indicatorValues: 39, calendarEvents: 16, alerts: 3, fakeNews: 5, fnMedia: 6, fnEntities: 8, fnCandidates: 3, munProfiles: 6, dfRaProfiles: 5, politicians: 4, socialMedia: 5, electionHistory: 8, documentTemplates: 13, simSessions: 4, simContexts: 8, simResults: 7 } });
});

// =========================================================
// SETTINGS — PUBLIC API KEYS (session-auth proxy)
// =========================================================

// SHA-256 helper (same as v1/index.ts)
async function sha256Hex(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
}

app.get("/settings/api-keys", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const keys = await db.select({
    id: schema.apiKey.id,
    name: schema.apiKey.name,
    keyPrefix: schema.apiKey.keyPrefix,
    scopes: schema.apiKey.scopes,
    isActive: schema.apiKey.isActive,
    expiresAt: schema.apiKey.expiresAt,
    lastUsedAt: schema.apiKey.lastUsedAt,
    createdAt: schema.apiKey.createdAt,
  }).from(schema.apiKey).where(eq(schema.apiKey.userId, u.id)).orderBy(desc(schema.apiKey.createdAt));
  return c.json({ data: keys });
});

app.post("/settings/api-keys", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const body = await c.req.json();
  const { name, scopes = ["read"], expiresAt } = body;
  if (!name) return c.json({ error: "name é obrigatório" }, 400);

  const rawKey = `pk_live_${nanoid(32)}`;
  const hash = await sha256Hex(rawKey);
  const prefix = rawKey.slice(0, 12);
  const id = nanoid();

  await db.insert(schema.apiKey).values({
    id, name, keyHash: hash, keyPrefix: prefix,
    scopes: JSON.stringify(scopes),
    userId: u.id,
    isActive: true,
    expiresAt: expiresAt ? new Date(expiresAt) : null,
  });

  await logAction(db, { userId: u.id, userEmail: u.email, action: "CREATE", entity: "api_key", entityId: id, details: `name: ${name}, scopes: ${JSON.stringify(scopes)}`, severity: "INFO" });
  return c.json({ id, name, key: rawKey, prefix, scopes, message: "Guarde esta chave — não será exibida novamente." }, 201);
});

app.put("/settings/api-keys/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const body = await c.req.json();
  await db.update(schema.apiKey).set({
    name: body.name,
    scopes: body.scopes ? JSON.stringify(body.scopes) : undefined,
    isActive: body.isActive,
    expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
  }).where(and(eq(schema.apiKey.id, c.req.param("id")), eq(schema.apiKey.userId, u.id)));
  return c.json({ success: true });
});

app.delete("/settings/api-keys/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  await db.delete(schema.apiKey).where(and(eq(schema.apiKey.id, c.req.param("id")), eq(schema.apiKey.userId, u.id)));
  await logAction(db, { userId: u.id, userEmail: u.email, action: "DELETE", entity: "api_key", entityId: c.req.param("id"), severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// MODELOS DE DOCUMENTOS
// =========================================================

app.get("/document-templates", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const category = c.req.query("category");
  const conditions = category ? [eq(schema.documentTemplate.category, category as any)] : [];
  const rows = await db.select().from(schema.documentTemplate).where(conditions.length ? and(...conditions) : undefined).orderBy(schema.documentTemplate.category, schema.documentTemplate.title);
  return c.json(rows);
});

app.get("/document-templates/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const row = await db.select().from(schema.documentTemplate).where(eq(schema.documentTemplate.id, c.req.param("id"))).get();
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json(row);
});

app.post("/document-templates", authenticatedOnly, rolesRequired(["ADMIN", "SUPERADMIN"]), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const body = await c.req.json();
  const id = nanoid();
  await db.insert(schema.documentTemplate).values({
    id,
    title: body.title,
    category: body.category ?? "GERAL",
    description: body.description ?? null,
    content: body.content ?? "",
    tags: body.tags ? JSON.stringify(body.tags) : "[]",
    isDefault: false,
    createdBy: u.id,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await logAction(db, { userId: u.id, userEmail: u.email, action: "CREATE", entity: "document_template", entityId: id, severity: "INFO" });
  return c.json({ id });
});

app.put("/document-templates/:id", authenticatedOnly, rolesRequired(["ADMIN", "SUPERADMIN"]), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const id = c.req.param("id");
  const row = await db.select().from(schema.documentTemplate).where(eq(schema.documentTemplate.id, id)).get();
  if (!row) return c.json({ error: "Not found" }, 404);
  const body = await c.req.json();
  await db.update(schema.documentTemplate).set({
    title: body.title ?? row.title,
    category: body.category ?? row.category,
    description: body.description !== undefined ? body.description : row.description,
    content: body.content !== undefined ? body.content : row.content,
    tags: body.tags ? JSON.stringify(body.tags) : row.tags,
    updatedAt: new Date(),
  }).where(eq(schema.documentTemplate.id, id));
  await logAction(db, { userId: u.id, userEmail: u.email, action: "UPDATE", entity: "document_template", entityId: id, severity: "INFO" });
  return c.json({ success: true });
});

app.delete("/document-templates/:id", authenticatedOnly, rolesRequired(["ADMIN", "SUPERADMIN"]), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User;
  const id = c.req.param("id");
  const row = await db.select().from(schema.documentTemplate).where(eq(schema.documentTemplate.id, id)).get();
  if (!row) return c.json({ error: "Not found" }, 404);
  if (row.isDefault) return c.json({ error: "Não é possível excluir modelos padrão do sistema" }, 403);
  await db.delete(schema.documentTemplate).where(eq(schema.documentTemplate.id, id));
  await logAction(db, { userId: u.id, userEmail: u.email, action: "DELETE", entity: "document_template", entityId: id, severity: "WARNING" });
  return c.json({ success: true });
});

// =========================================================
// SIMULADOR ELEITORAL
// =========================================================

const SIM_TYPES: Record<string, { label: string; agents: Array<{ role: string; persona: string }> }> = {
  CENARIO_ELEITORAL: {
    label: "Cenário Eleitoral",
    agents: [
      { role: "ANALISTA_QUANTITATIVO", persona: "Especialista em estatística eleitoral e modelagem de votos. Analisa números, tendências e projeções matemáticas." },
      { role: "ESTRATEGISTA_POLITICO", persona: "Consultor político sênior com 20 anos de experiência em campanhas presidenciais brasileiras. Foca em dinâmicas de poder e alianças." },
      { role: "ESPECIALISTA_REGIONAL", persona: "Analista de geografia eleitoral com foco nas diferenças regionais do Brasil. Avalia comportamento por estado e região." },
    ],
  },
  OPINIAO_PUBLICA: {
    label: "Opinião Pública",
    agents: [
      { role: "ELEITOR_JOVEM_URBANO", persona: "Jovem de 22 anos, morador de São Paulo, universitário, engajado em redes sociais, preocupado com emprego e meio ambiente." },
      { role: "ELEITOR_IDOSO_RURAL", persona: "Agricultor de 65 anos do interior do Paraná, aposentado, religioso, preocupado com segurança e custo de vida." },
      { role: "ELEITOR_MULHER_CLASSE_MEDIA", persona: "Professora de 42 anos do Rio de Janeiro, mãe de 2 filhos, classe média, preocupada com educação e saúde." },
      { role: "ELEITOR_EVANGELICO", persona: "Pastor evangélico de 50 anos de Goiânia, líder comunitário, influencia centenas de fiéis, foco em valores morais e família." },
      { role: "ELEITOR_NORDESTE_BAIXA_RENDA", persona: "Trabalhador informal de 35 anos de Fortaleza, beneficiário de programas sociais, preocupado com renda e desemprego." },
    ],
  },
  COMUNICACAO: {
    label: "Estratégia de Comunicação",
    agents: [
      { role: "MARQUETEIRO_ELEITORAL", persona: "Diretor de marketing político com campanhas vencedoras para governadores e senadores. Especialista em posicionamento e narrativa." },
      { role: "ESPECIALISTA_REDES_SOCIAIS", persona: "Head de digital de campanha, especialista em TikTok, Instagram e WhatsApp para política. Foca em viralização e engajamento." },
      { role: "CONSULTOR_IMAGEM", persona: "Especialista em imagem pública e media training para políticos. Avalia percepção e reputação do candidato." },
      { role: "DIRETOR_MIDIA_TRADICIONAL", persona: "Ex-jornalista, especialista em TV, rádio e imprensa. Avalia como o candidato aparece na mídia convencional." },
    ],
  },
  GESTAO_CRISE: {
    label: "Gestão de Crise",
    agents: [
      { role: "ASSESSOR_COMUNICACAO_CRISE", persona: "Especialista em gestão de crise de imagem política. Já gerenciou crises de ministros e presidentes." },
      { role: "ADVOGADO_ELEITORAL", persona: "Advogado especialista em direito eleitoral com 15 anos de atuação no TSE. Avalia riscos jurídicos e respostas legais." },
      { role: "CONSULTOR_ANTI_CRISE", persona: "Consultor de riscos políticos, ex-analista de inteligência. Mapeia ameaças e oportunidades na crise." },
      { role: "PORTA_VOZ_SIMULADO", persona: "Porta-voz experiente de campanha presidencial. Prepara respostas públicas e define o que falar (e o que não falar)." },
    ],
  },
  DEBATE: {
    label: "Simulação de Debate",
    agents: [], // gerado dinamicamente a partir dos candidatos no contexto
  },
  CUSTOM: {
    label: "Simulação Livre",
    agents: [
      { role: "ANALISTA_SENIOR", persona: "Analista político sênior com visão ampla e imparcial sobre eleições brasileiras." },
      { role: "OPOSITOR_CRITICO", persona: "Analista crítico que questiona premissas e aponta fraquezas e riscos." },
      { role: "OTIMISTA_ESTRATEGICO", persona: "Estrategista otimista que identifica oportunidades e caminhos de sucesso." },
    ],
  },
};

type SimCtxRow = typeof schema.simulatorContext.$inferSelect;
function buildSimulatorSystemPrompt(type: string, contextItems: SimCtxRow[], candidateDetails: string[], agentRole: string, agentPersona: string, customPrompt?: string | null): string {
  const contextBlock = contextItems.map((ctx, i) => {
    const prefix = ctx.contextType === "URL" ? `[URL ${i + 1}]` :
      ctx.contextType === "CANDIDATE" ? `[CANDIDATO]` :
      ctx.contextType === "VIDEO" ? `[VÍDEO]` :
      ctx.contextType === "DOCUMENT" ? `[DOCUMENTO]` :
      ctx.contextType === "DATA" ? `[DADOS]` : `[CONTEXTO ${i + 1}]`;
    return `${prefix} ${ctx.label}:\n${ctx.content}`;
  }).join("\n\n");

  const candidateBlock = candidateDetails.length > 0
    ? `\n\nCANDIDATOS NO CONTEXTO:\n${candidateDetails.join("\n")}`
    : "";

  const typeDescriptions: Record<string, string> = {
    CENARIO_ELEITORAL: "Analise o cenário eleitoral com base no contexto fornecido. Projete resultados, identifique tendências e avalie probabilidades para 1° e 2° turno.",
    OPINIAO_PUBLICA: "Simule como este perfil de eleitor reagiria ao candidato/mensagem/situação descrita no contexto. Seja autêntico ao perfil socioeconômico e às preocupações deste eleitor.",
    COMUNICACAO: "Desenvolva uma estratégia de comunicação eleitoral com base no contexto. Sugira mensagens-chave, táticas e posicionamentos.",
    GESTAO_CRISE: "Elabore um plano de gestão de crise com base no contexto. Indique ações imediatas, mensagens, riscos a evitar e oportunidades.",
    DEBATE: "Simule a posição e os argumentos deste candidato no debate sobre os temas do contexto. Seja fiel ao perfil político do candidato.",
    CUSTOM: customPrompt || "Analise o contexto fornecido e gere insights políticos relevantes.",
  };

  return `Você é um simulador de inteligência eleitoral operando como: ${agentRole}

PERFIL DO AGENTE: ${agentPersona}

MISSÃO: ${typeDescriptions[type] || typeDescriptions.CUSTOM}

CONTEXTO DA SIMULAÇÃO:
${contextBlock}${candidateBlock}

INSTRUÇÕES:
- Mantenha-se estritamente no papel do agente descrito
- Baseie sua análise EXCLUSIVAMENTE no contexto fornecido
- Use linguagem técnica e direta, no estilo de um briefing político
- Escreva em português do Brasil
- Seja específico, cite dados e fatos do contexto quando relevante
- Máximo de 400 palavras
- Estruture com títulos em negrito quando pertinente`;
}

// GET /simulator/sessions
app.get("/simulator/sessions", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const sessions = await db.select().from(schema.simulatorSession)
    .orderBy(desc(schema.simulatorSession.updatedAt));
  return c.json(sessions);
});

// POST /simulator/sessions
app.post("/simulator/sessions", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const u = c.get("user");
  const id = nanoid();
  await db.insert(schema.simulatorSession).values({
    id,
    title: body.title,
    description: body.description ?? null,
    type: body.type ?? "CENARIO_ELEITORAL",
    status: "DRAFT",
    customPrompt: body.customPrompt ?? null,
    createdByUserId: u?.id ?? null,
  });
  const [session] = await db.select().from(schema.simulatorSession).where(eq(schema.simulatorSession.id, id));
  return c.json(session, 201);
});

// GET /simulator/sessions/:id
app.get("/simulator/sessions/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const [session] = await db.select().from(schema.simulatorSession).where(eq(schema.simulatorSession.id, id));
  if (!session) return c.json({ error: "Não encontrado" }, 404);
  const contexts = await db.select().from(schema.simulatorContext)
    .where(eq(schema.simulatorContext.sessionId, id))
    .orderBy(schema.simulatorContext.orderIndex);
  const results = await db.select().from(schema.simulatorResult)
    .where(eq(schema.simulatorResult.sessionId, id))
    .orderBy(schema.simulatorResult.roundIndex, schema.simulatorResult.createdAt);
  return c.json({ ...session, contexts, results });
});

// PUT /simulator/sessions/:id
app.put("/simulator/sessions/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const body = await c.req.json();
  const safe = {
    title: body.title,
    description: body.description ?? null,
    type: body.type,
    customPrompt: body.customPrompt ?? null,
    updatedAt: new Date(),
  };
  await db.update(schema.simulatorSession).set(safe).where(eq(schema.simulatorSession.id, id));
  const [session] = await db.select().from(schema.simulatorSession).where(eq(schema.simulatorSession.id, id));
  return c.json(session);
});

// DELETE /simulator/sessions/:id
app.delete("/simulator/sessions/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  await db.delete(schema.simulatorSession).where(eq(schema.simulatorSession.id, id));
  return c.json({ ok: true });
});

// POST /simulator/sessions/:id/context
app.post("/simulator/sessions/:id/context", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const sessionId = c.req.param("id");
  const body = await c.req.json();
  const id = nanoid();
  const existing = await db.select().from(schema.simulatorContext).where(eq(schema.simulatorContext.sessionId, sessionId));
  await db.insert(schema.simulatorContext).values({
    id,
    sessionId,
    contextType: body.contextType ?? "TEXT",
    label: body.label,
    content: body.content ?? "",
    candidateId: body.candidateId ?? null,
    orderIndex: existing.length,
  });
  const [ctx] = await db.select().from(schema.simulatorContext).where(eq(schema.simulatorContext.id, id));
  return c.json(ctx, 201);
});

// DELETE /simulator/sessions/:id/context/:ctxId
app.delete("/simulator/sessions/:id/context/:ctxId", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.simulatorContext).where(eq(schema.simulatorContext.id, c.req.param("ctxId")));
  return c.json({ ok: true });
});

// GET /simulator/sessions/:id/results
app.get("/simulator/sessions/:id/results", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const results = await db.select().from(schema.simulatorResult)
    .where(eq(schema.simulatorResult.sessionId, id))
    .orderBy(schema.simulatorResult.roundIndex, schema.simulatorResult.createdAt);
  return c.json(results);
});

// POST /simulator/sessions/:id/run — streaming SSE
app.post("/simulator/sessions/:id/run", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");

  const [session] = await db.select().from(schema.simulatorSession).where(eq(schema.simulatorSession.id, id));
  if (!session) return c.json({ error: "Sessão não encontrada" }, 404);

  const contexts = await db.select().from(schema.simulatorContext)
    .where(eq(schema.simulatorContext.sessionId, id))
    .orderBy(schema.simulatorContext.orderIndex);

  // Fetch candidate details for CANDIDATE contexts
  const candidateDetails: string[] = [];
  for (const ctx of contexts) {
    if (ctx.contextType === "CANDIDATE" && ctx.candidateId) {
      const [cand] = await db.select().from(schema.candidacy).where(eq(schema.candidacy.id, ctx.candidateId));
      if (cand) {
        const [person] = cand.personId ? await db.select().from(schema.person).where(eq(schema.person.id, cand.personId)) : [null];
        candidateDetails.push(`- ${person?.name ?? ctx.label} (${cand.partyAcronym ?? "—"}) — ${cand.office ?? "—"}`);
      }
    }
  }

  // Determine agents
  let agents = SIM_TYPES[session.type]?.agents ?? SIM_TYPES.CUSTOM.agents;

  // For DEBATE: create agents from CANDIDATE contexts
  if (session.type === "DEBATE") {
    const candContexts = contexts.filter(ctx => ctx.contextType === "CANDIDATE");
    if (candContexts.length > 0) {
      agents = candContexts.map(ctx => ({
        role: ctx.label.toUpperCase().replace(/\s+/g, "_"),
        persona: `Candidato ${ctx.label}. ${ctx.content}`,
      }));
    } else {
      agents = SIM_TYPES.CUSTOM.agents;
    }
  }

  // Get next round index
  const existingResults = await db.select().from(schema.simulatorResult)
    .where(eq(schema.simulatorResult.sessionId, id));
  const maxRound = existingResults.reduce((m, r) => Math.max(m, r.roundIndex), -1);
  const roundIndex = maxRound + 1;

  // Mark session as running
  await db.update(schema.simulatorSession)
    .set({ status: "RUNNING", updatedAt: new Date() })
    .where(eq(schema.simulatorSession.id, id));

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });

  // SSE stream
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      try {
        for (let i = 0; i < agents.length; i++) {
          const agent = agents[i];
          send({ type: "agent_start", agentRole: agent.role, agentPersona: agent.persona, agentIndex: i });

          const systemPrompt = buildSimulatorSystemPrompt(
            session.type, contexts, candidateDetails,
            agent.role, agent.persona, session.customPrompt
          );

          const resultId = nanoid();
          let fullContent = "";

          try {
            const result = streamText({
              model: openai.chat("anthropic/claude-haiku-4.5"),
              messages: [{ role: "user", content: systemPrompt }],
              maxTokens: 600,
            });

            for await (const chunk of result.textStream) {
              fullContent += chunk;
              send({ type: "chunk", agentRole: agent.role, agentIndex: i, content: chunk });
            }
          } catch {
            fullContent = "Erro ao gerar análise para este agente.";
            send({ type: "chunk", agentRole: agent.role, agentIndex: i, content: fullContent });
          }

          // Save result
          await db.insert(schema.simulatorResult).values({
            id: resultId,
            sessionId: id,
            agentRole: agent.role,
            agentPersona: agent.persona,
            content: fullContent,
            roundIndex,
          });

          send({ type: "agent_done", agentRole: agent.role, agentIndex: i, resultId });
        }

        // Mark session done
        await db.update(schema.simulatorSession)
          .set({ status: "DONE", updatedAt: new Date() })
          .where(eq(schema.simulatorSession.id, id));

        send({ type: "simulation_done", roundIndex });
      } catch (err) {
        await db.update(schema.simulatorSession)
          .set({ status: "ERROR", updatedAt: new Date() })
          .where(eq(schema.simulatorSession.id, id));
        send({ type: "error", message: String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
});

// =========================================================
// REDE DE INTELIGÊNCIA — Grafo de Relacionamentos
// =========================================================

type GraphNode = {
  id: string;
  label: string;
  type: string;
  color: string;
  meta?: Record<string, unknown>;
};

type GraphEdge = {
  source: string;
  target: string;
  label: string;
  color?: string;
};

const NODE_COLORS: Record<string, string> = {
  person: "#22c55e",
  party: "#f59e0b",
  candidacy: "#06b6d4",
  election: "#a78bfa",
  fake_news: "#ef4444",
  legal_case: "#f97316",
  coalition: "#8b5cf6",
  federation: "#ec4899",
  donation: "#14b8a6",
  politician: "#84cc16",
};

const EDGE_COLORS: Record<string, string> = {
  CANDIDATO_POR: "#86efac",
  FILIADO_A: "#93c5fd",
  DISPUTOU: "#fcd34d",
  COLIGADO_COM: "#c4b5fd",
  ENVOLVIDO_EM: "#fdba74",
  CITADO_EM: "#fca5a5",
  DOOU_PARA: "#5eead4",
  FEDERADO_COM: "#f9a8d4",
  MEMBRO_DE: "#cbd5e1",
  VINCULADO_A: "#a3a3a3",
};

// GET /graph/search?q=&types=
app.get("/graph/search", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const q = c.req.query("q") ?? "";
  const types = (c.req.query("types") ?? "person,party,candidacy").split(",");

  const results: GraphNode[] = [];
  const search = `%${q}%`;

  if (types.includes("person") && q.length >= 2) {
    const persons = await db.select().from(schema.person)
      .where(like(schema.person.fullName, search)).limit(8);
    for (const p of persons) {
      results.push({ id: `person:${p.id}`, label: p.fullName, type: "person", color: NODE_COLORS.person, meta: { rawId: p.id, photoUrl: p.photoUrl } });
    }
  }

  if (types.includes("party") && q.length >= 1) {
    const parties = await db.select().from(schema.party)
      .where(like(schema.party.name, search)).limit(6);
    for (const p of parties) {
      results.push({ id: `party:${p.id}`, label: `${p.acronym} — ${p.name}`, type: "party", color: p.colorHex ?? NODE_COLORS.party, meta: { rawId: p.id, acronym: p.acronym } });
    }
  }

  if (types.includes("candidacy") && q.length >= 2) {
    const cands = await db.select({
      id: schema.candidacy.id,
      ballotName: schema.candidacy.ballotName,
      partyAcronym: schema.party.acronym,
      personName: schema.person.fullName,
      partyColor: schema.party.colorHex,
    })
      .from(schema.candidacy)
      .leftJoin(schema.person, eq(schema.candidacy.personId, schema.person.id))
      .leftJoin(schema.party, eq(schema.candidacy.partyId, schema.party.id))
      .where(like(schema.person.fullName, search))
      .limit(6);
    for (const c of cands) {
      results.push({ id: `candidacy:${c.id}`, label: `${c.personName ?? c.ballotName} (${c.partyAcronym ?? "—"})`, type: "candidacy", color: NODE_COLORS.candidacy, meta: { rawId: c.id } });
    }
  }

  if (types.includes("fake_news") && q.length >= 2) {
    const fns = await db.select().from(schema.fakeNews)
      .where(like(schema.fakeNews.title, search)).limit(5);
    for (const fn of fns) {
      results.push({ id: `fake_news:${fn.id}`, label: fn.title.slice(0, 60), type: "fake_news", color: NODE_COLORS.fake_news, meta: { rawId: fn.id, severity: fn.severity } });
    }
  }

  return c.json(results);
});

// GET /graph/expand/:entityType/:entityId
app.get("/graph/expand/:entityType/:entityId", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const entityType = c.req.param("entityType");
  const entityId = c.req.param("entityId");

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const nodeIds = new Set<string>();

  const addNode = (node: GraphNode) => {
    if (!nodeIds.has(node.id)) { nodes.push(node); nodeIds.add(node.id); }
  };
  const addEdge = (e: GraphEdge) => edges.push(e);

  const srcId = `${entityType}:${entityId}`;

  if (entityType === "person") {
    const [person] = await db.select().from(schema.person).where(eq(schema.person.id, entityId));
    if (!person) return c.json({ nodes, edges });
    addNode({ id: srcId, label: person.fullName, type: "person", color: NODE_COLORS.person, meta: { rawId: entityId, photoUrl: person.photoUrl, cpf: person.cpf, email: person.email } });

    // candidacies
    const candidacies = await db.select({
      id: schema.candidacy.id,
      ballotName: schema.candidacy.ballotName,
      partyId: schema.candidacy.partyId,
      partyAcronym: schema.party.acronym,
      partyColor: schema.party.colorHex,
      electionId: schema.candidacy.electionId,
      resultStatus: schema.candidacy.resultStatus,
      office: schema.office.name,
    })
      .from(schema.candidacy)
      .leftJoin(schema.party, eq(schema.candidacy.partyId, schema.party.id))
      .leftJoin(schema.election, eq(schema.candidacy.electionId, schema.election.id))
      .leftJoin(schema.office, eq(schema.election.officeId, schema.office.id))
      .where(eq(schema.candidacy.personId, entityId));

    for (const cand of candidacies) {
      const candId = `candidacy:${cand.id}`;
      addNode({ id: candId, label: `Candidatura: ${cand.office ?? cand.ballotName}`, type: "candidacy", color: NODE_COLORS.candidacy, meta: { rawId: cand.id, resultStatus: cand.resultStatus } });
      addEdge({ source: srcId, target: candId, label: "CANDIDATO_POR", color: EDGE_COLORS.CANDIDATO_POR });

      if (cand.partyId) {
        const partyNodeId = `party:${cand.partyId}`;
        addNode({ id: partyNodeId, label: cand.partyAcronym ?? "Partido", type: "party", color: cand.partyColor ?? NODE_COLORS.party, meta: { rawId: cand.partyId } });
        addEdge({ source: candId, target: partyNodeId, label: "FILIADO_A", color: EDGE_COLORS.FILIADO_A });
      }
      if (cand.electionId) {
        const elId = `election:${cand.electionId}`;
        addNode({ id: elId, label: cand.office ?? "Eleição", type: "election", color: NODE_COLORS.election, meta: { rawId: cand.electionId } });
        addEdge({ source: candId, target: elId, label: "DISPUTOU", color: EDGE_COLORS.DISPUTOU });
      }
    }

    // fake news
    const fnCands = await db.select({ fakeNewsId: schema.fakeNewsCandidate.fakeNewsId, role: schema.fakeNewsCandidate.role, title: schema.fakeNews.title, severity: schema.fakeNews.severity })
      .from(schema.fakeNewsCandidate)
      .leftJoin(schema.fakeNews, eq(schema.fakeNewsCandidate.fakeNewsId, schema.fakeNews.id))
      .where(eq(schema.fakeNewsCandidate.personId, entityId));
    for (const fn of fnCands) {
      const fnId = `fake_news:${fn.fakeNewsId}`;
      addNode({ id: fnId, label: fn.title?.slice(0, 50) ?? "Fake News", type: "fake_news", color: NODE_COLORS.fake_news, meta: { rawId: fn.fakeNewsId, severity: fn.severity, role: fn.role } });
      addEdge({ source: srcId, target: fnId, label: "CITADO_EM", color: EDGE_COLORS.CITADO_EM });
    }

    const fnEntities = await db.select({ fakeNewsId: schema.fakeNewsEntity.fakeNewsId, role: schema.fakeNewsEntity.role, title: schema.fakeNews.title })
      .from(schema.fakeNewsEntity)
      .leftJoin(schema.fakeNews, eq(schema.fakeNewsEntity.fakeNewsId, schema.fakeNews.id))
      .where(eq(schema.fakeNewsEntity.personId, entityId));
    for (const fn of fnEntities) {
      const fnId = `fake_news:${fn.fakeNewsId}`;
      if (!nodeIds.has(fnId)) {
        addNode({ id: fnId, label: fn.title?.slice(0, 50) ?? "Fake News", type: "fake_news", color: NODE_COLORS.fake_news, meta: { rawId: fn.fakeNewsId, role: fn.role } });
        addEdge({ source: srcId, target: fnId, label: "CITADO_EM", color: EDGE_COLORS.CITADO_EM });
      }
    }

    // legal cases via candidacy
    const legalCases = await db.select({ id: schema.legalCase.id, caseType: schema.legalCase.caseType, status: schema.legalCase.status, candidacyId: schema.legalCase.candidacyId })
      .from(schema.legalCase)
      .leftJoin(schema.candidacy, eq(schema.legalCase.candidacyId, schema.candidacy.id))
      .where(eq(schema.candidacy.personId, entityId));
    for (const lc of legalCases) {
      const lcId = `legal_case:${lc.id}`;
      addNode({ id: lcId, label: `${lc.caseType} (${lc.status})`, type: "legal_case", color: NODE_COLORS.legal_case, meta: { rawId: lc.id, status: lc.status } });
      addEdge({ source: srcId, target: lcId, label: "ENVOLVIDO_EM", color: EDGE_COLORS.ENVOLVIDO_EM });
    }

    // politician profile
    const [pol] = await db.select().from(schema.politician).where(eq(schema.politician.personId, entityId));
    if (pol?.currentPartyId) {
      const [polParty] = await db.select().from(schema.party).where(eq(schema.party.id, pol.currentPartyId));
      if (polParty) {
        const polPartyId = `party:${polParty.id}`;
        addNode({ id: polPartyId, label: polParty.acronym, type: "party", color: polParty.colorHex ?? NODE_COLORS.party, meta: { rawId: polParty.id } });
        addEdge({ source: srcId, target: polPartyId, label: "FILIADO_A", color: EDGE_COLORS.FILIADO_A });
      }
    }
  }

  else if (entityType === "party") {
    const [party] = await db.select().from(schema.party).where(eq(schema.party.id, entityId));
    if (!party) return c.json({ nodes, edges });
    addNode({ id: srcId, label: party.acronym, type: "party", color: party.colorHex ?? NODE_COLORS.party, meta: { rawId: entityId, name: party.name, status: party.status } });

    // candidacies
    const candidacies = await db.select({
      id: schema.candidacy.id, ballotName: schema.candidacy.ballotName,
      personId: schema.candidacy.personId, personName: schema.person.fullName,
      office: schema.office.name,
    })
      .from(schema.candidacy)
      .leftJoin(schema.person, eq(schema.candidacy.personId, schema.person.id))
      .leftJoin(schema.election, eq(schema.candidacy.electionId, schema.election.id))
      .leftJoin(schema.office, eq(schema.election.officeId, schema.office.id))
      .where(eq(schema.candidacy.partyId, entityId))
      .limit(12);
    for (const cand of candidacies) {
      if (cand.personId) {
        const personNodeId = `person:${cand.personId}`;
        addNode({ id: personNodeId, label: cand.personName ?? cand.ballotName, type: "person", color: NODE_COLORS.person, meta: { rawId: cand.personId } });
        addEdge({ source: personNodeId, target: srcId, label: "FILIADO_A", color: EDGE_COLORS.FILIADO_A });
      }
    }

    // federations
    const fedParties = await db.select({ federationId: schema.federationParty.federationId, fedName: schema.federation.name, fedAcronym: schema.federation.acronym })
      .from(schema.federationParty)
      .leftJoin(schema.federation, eq(schema.federationParty.federationId, schema.federation.id))
      .where(eq(schema.federationParty.partyId, entityId));
    for (const fp of fedParties) {
      const fedId = `federation:${fp.federationId}`;
      addNode({ id: fedId, label: fp.fedAcronym ?? fp.fedName ?? "Federação", type: "federation", color: NODE_COLORS.federation, meta: { rawId: fp.federationId } });
      addEdge({ source: srcId, target: fedId, label: "FEDERADO_COM", color: EDGE_COLORS.FEDERADO_COM });
    }

    // legal cases
    const lcs = await db.select().from(schema.legalCase).where(eq(schema.legalCase.partyId, entityId));
    for (const lc of lcs) {
      const lcId = `legal_case:${lc.id}`;
      addNode({ id: lcId, label: `${lc.caseType} (${lc.status})`, type: "legal_case", color: NODE_COLORS.legal_case, meta: { rawId: lc.id } });
      addEdge({ source: srcId, target: lcId, label: "ENVOLVIDO_EM", color: EDGE_COLORS.ENVOLVIDO_EM });
    }

    // fake news entities
    const fnEntities = await db.select({ fakeNewsId: schema.fakeNewsEntity.fakeNewsId, title: schema.fakeNews.title })
      .from(schema.fakeNewsEntity)
      .leftJoin(schema.fakeNews, eq(schema.fakeNewsEntity.fakeNewsId, schema.fakeNews.id))
      .where(eq(schema.fakeNewsEntity.partyId, entityId));
    for (const fn of fnEntities) {
      const fnId = `fake_news:${fn.fakeNewsId}`;
      addNode({ id: fnId, label: fn.title?.slice(0, 50) ?? "Fake News", type: "fake_news", color: NODE_COLORS.fake_news, meta: { rawId: fn.fakeNewsId } });
      addEdge({ source: srcId, target: fnId, label: "CITADO_EM", color: EDGE_COLORS.CITADO_EM });
    }
  }

  else if (entityType === "candidacy") {
    const [cand] = await db.select({
      id: schema.candidacy.id, ballotName: schema.candidacy.ballotName,
      personId: schema.candidacy.personId, partyId: schema.candidacy.partyId,
      electionId: schema.candidacy.electionId, resultStatus: schema.candidacy.resultStatus,
      personName: schema.person.fullName, partyAcronym: schema.party.acronym,
      partyColor: schema.party.colorHex, officeName: schema.office.name,
    })
      .from(schema.candidacy)
      .leftJoin(schema.person, eq(schema.candidacy.personId, schema.person.id))
      .leftJoin(schema.party, eq(schema.candidacy.partyId, schema.party.id))
      .leftJoin(schema.election, eq(schema.candidacy.electionId, schema.election.id))
      .leftJoin(schema.office, eq(schema.election.officeId, schema.office.id))
      .where(eq(schema.candidacy.id, entityId));
    if (!cand) return c.json({ nodes, edges });

    addNode({ id: srcId, label: `${cand.personName ?? cand.ballotName} (${cand.partyAcronym ?? "—"})`, type: "candidacy", color: NODE_COLORS.candidacy, meta: { rawId: entityId, office: cand.officeName, result: cand.resultStatus } });

    if (cand.personId) {
      const personId = `person:${cand.personId}`;
      addNode({ id: personId, label: cand.personName ?? "Pessoa", type: "person", color: NODE_COLORS.person, meta: { rawId: cand.personId } });
      addEdge({ source: personId, target: srcId, label: "CANDIDATO_POR", color: EDGE_COLORS.CANDIDATO_POR });
    }
    if (cand.partyId) {
      const partyId = `party:${cand.partyId}`;
      addNode({ id: partyId, label: cand.partyAcronym ?? "Partido", type: "party", color: cand.partyColor ?? NODE_COLORS.party, meta: { rawId: cand.partyId } });
      addEdge({ source: srcId, target: partyId, label: "FILIADO_A", color: EDGE_COLORS.FILIADO_A });
    }
    if (cand.electionId) {
      const elId = `election:${cand.electionId}`;
      addNode({ id: elId, label: cand.officeName ?? "Eleição", type: "election", color: NODE_COLORS.election, meta: { rawId: cand.electionId } });
      addEdge({ source: srcId, target: elId, label: "DISPUTOU", color: EDGE_COLORS.DISPUTOU });
    }

    // legal cases
    const lcs = await db.select().from(schema.legalCase).where(eq(schema.legalCase.candidacyId, entityId));
    for (const lc of lcs) {
      const lcId = `legal_case:${lc.id}`;
      addNode({ id: lcId, label: `${lc.caseType} (${lc.status})`, type: "legal_case", color: NODE_COLORS.legal_case, meta: { rawId: lc.id, status: lc.status } });
      addEdge({ source: srcId, target: lcId, label: "ENVOLVIDO_EM", color: EDGE_COLORS.ENVOLVIDO_EM });
    }

    // campaign donations
    const accounts = await db.select().from(schema.campaignAccount).where(eq(schema.campaignAccount.candidacyId, entityId));
    for (const acc of accounts) {
      const donations = await db.select().from(schema.campaignDonation)
        .where(eq(schema.campaignDonation.campaignAccountId, acc.id)).limit(5);
      for (const don of donations) {
        const donId = `donation:${don.id}`;
        addNode({ id: donId, label: `${don.donorName ?? "Doador"} R${don.amount?.toLocaleString("pt-BR")}`, type: "donation", color: NODE_COLORS.donation, meta: { rawId: don.id, amount: don.amount, donorType: don.donorType } });
        addEdge({ source: donId, target: srcId, label: "DOOU_PARA", color: EDGE_COLORS.DOOU_PARA });
      }
    }
  }

  else if (entityType === "fake_news") {
    const [fn] = await db.select().from(schema.fakeNews).where(eq(schema.fakeNews.id, entityId));
    if (!fn) return c.json({ nodes, edges });
    addNode({ id: srcId, label: fn.title.slice(0, 60), type: "fake_news", color: NODE_COLORS.fake_news, meta: { rawId: entityId, severity: fn.severity, status: fn.status, platform: fn.platform } });

    const fnCands = await db.select().from(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.fakeNewsId, entityId));
    for (const fnc of fnCands) {
      if (fnc.personId) {
        const personId = `person:${fnc.personId}`;
        addNode({ id: personId, label: fnc.candidateName, type: "person", color: NODE_COLORS.person, meta: { rawId: fnc.personId, role: fnc.role } });
        addEdge({ source: personId, target: srcId, label: "CITADO_EM", color: EDGE_COLORS.CITADO_EM });
      }
    }

    const fnEntities = await db.select().from(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.fakeNewsId, entityId));
    for (const fne of fnEntities) {
      if (fne.personId) {
        const personId = `person:${fne.personId}`;
        addNode({ id: personId, label: fne.entityName, type: "person", color: NODE_COLORS.person, meta: { rawId: fne.personId, role: fne.role } });
        addEdge({ source: personId, target: srcId, label: "CITADO_EM", color: EDGE_COLORS.CITADO_EM });
      }
      if (fne.partyId) {
        const partyNodeId = `party:${fne.partyId}`;
        const [party] = await db.select().from(schema.party).where(eq(schema.party.id, fne.partyId));
        addNode({ id: partyNodeId, label: party?.acronym ?? fne.entityName, type: "party", color: party?.colorHex ?? NODE_COLORS.party, meta: { rawId: fne.partyId } });
        addEdge({ source: partyNodeId, target: srcId, label: "CITADO_EM", color: EDGE_COLORS.CITADO_EM });
      }
    }
  }

  else if (entityType === "legal_case") {
    const [lc] = await db.select().from(schema.legalCase).where(eq(schema.legalCase.id, entityId));
    if (!lc) return c.json({ nodes, edges });
    addNode({ id: srcId, label: `${lc.caseType} — ${lc.courtName ?? "Tribunal"}`, type: "legal_case", color: NODE_COLORS.legal_case, meta: { rawId: entityId, status: lc.status, outcome: lc.outcome } });

    if (lc.candidacyId) {
      const [cand] = await db.select({ id: schema.candidacy.id, personName: schema.person.fullName, partyAcronym: schema.party.acronym })
        .from(schema.candidacy)
        .leftJoin(schema.person, eq(schema.candidacy.personId, schema.person.id))
        .leftJoin(schema.party, eq(schema.candidacy.partyId, schema.party.id))
        .where(eq(schema.candidacy.id, lc.candidacyId));
      if (cand) {
        const candId = `candidacy:${cand.id}`;
        addNode({ id: candId, label: `${cand.personName} (${cand.partyAcronym})`, type: "candidacy", color: NODE_COLORS.candidacy, meta: { rawId: cand.id } });
        addEdge({ source: candId, target: srcId, label: "ENVOLVIDO_EM", color: EDGE_COLORS.ENVOLVIDO_EM });
      }
    }
    if (lc.partyId) {
      const [party] = await db.select().from(schema.party).where(eq(schema.party.id, lc.partyId));
      if (party) {
        const partyId = `party:${party.id}`;
        addNode({ id: partyId, label: party.acronym, type: "party", color: party.colorHex ?? NODE_COLORS.party, meta: { rawId: party.id } });
        addEdge({ source: partyId, target: srcId, label: "ENVOLVIDO_EM", color: EDGE_COLORS.ENVOLVIDO_EM });
      }
    }
  }

  return c.json({ nodes, edges });
});

// POST /graph/analyze — análise IA do grafo atual (streaming)
app.post("/graph/analyze", authenticatedOnly, async (c) => {
  const { nodes, edges, focusLabel } = await c.req.json();

  const openai = createOpenAI({
    baseURL: c.env.AI_GATEWAY_BASE_URL,
    apiKey: c.env.AI_GATEWAY_API_KEY,
  });

  const nodesSummary = (nodes as GraphNode[]).map(n => `- [${n.type.toUpperCase()}] ${n.label}`).join("\n");
  const edgesSummary = (edges as GraphEdge[]).map(e => {
    const src = (nodes as GraphNode[]).find(n => n.id === e.source)?.label ?? e.source;
    const tgt = (nodes as GraphNode[]).find(n => n.id === e.target)?.label ?? e.target;
    return `- ${src} → ${e.label} → ${tgt}`;
  }).join("\n");

  const prompt = `Você é um analista de inteligência eleitoral especializado em detecção de redes de influência, fraudes e irregularidades políticas no Brasil.

Analise a seguinte rede de relacionamentos políticos centrada em: **${focusLabel ?? "entidade selecionada"}**

**NÓS NA REDE (${(nodes as GraphNode[]).length} entidades):**
${nodesSummary}

**RELACIONAMENTOS (${(edges as GraphEdge[]).length} conexões):**
${edgesSummary}

**ANÁLISE SOLICITADA:**

1. **MAPEAMENTO DE PODER** — Quais são os nós mais influentes (hubs)? Quem centraliza mais conexões?

2. **RISCOS JURÍDICOS E COMPLIANCE** — Identifique entidades com casos jurídicos ativos. Avalie o risco de cassação ou inelegibilidade.

3. **PADRÕES SUSPEITOS** — Detecte padrões anômalos: doações cruzadas, fake news direcionadas, coligações contraditórias, isolamento político.

4. **REDE DE FAKE NEWS** — Mapeie quais entidades estão mais expostas a fake news e qual o padrão de targeting.

5. **RECOMENDAÇÕES TÁTICAS** — 3 ações prioritárias de inteligência eleitoral baseadas nesta rede.

Seja direto, técnico e baseado nos dados. Escreva em português do Brasil no estilo de um briefing de inteligência. Máximo 600 palavras.`;

  const result = streamText({
    model: openai.chat("anthropic/claude-haiku-4.5"),
    messages: [{ role: "user", content: prompt }],
    maxTokens: 800,
  });

  return result.toTextStreamResponse();
});

// =========================================================
// API PÚBLICA v1 + SWAGGER UI
// =========================================================

app.route("/v1", v1);
app.get("/docs", swaggerUI({ url: "/api/docs/openapi.json" }));
app.get("/docs/openapi.json", (c) => c.json(openApiSpec));

// =========================================================
// INFLUENCIADORES — rotas internas (sessão)
// =========================================================

app.get("/influencers", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { platform, riskLevel, status } = c.req.query();
  const conds: ReturnType<typeof eq>[] = [];
  if (platform) conds.push(eq(schema.influencer.platform, platform as typeof schema.influencer.platform._.data));
  if (riskLevel) conds.push(eq(schema.influencer.riskLevel, riskLevel as typeof schema.influencer.riskLevel._.data));
  if (status) conds.push(eq(schema.influencer.monitoringStatus, status as typeof schema.influencer.monitoringStatus._.data));
  const data = await db.select().from(schema.influencer).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.influencer.riskScore));
  return c.json(data);
});

app.get("/influencers/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const [row] = await db.select().from(schema.influencer).where(eq(schema.influencer.id, id));
  if (!row) return c.json({ error: "Not found" }, 404);
  const [posts, ads, reports] = await Promise.all([
    db.select().from(schema.influencerPost).where(eq(schema.influencerPost.influencerId, id)).orderBy(desc(schema.influencerPost.publishedAt)).limit(20),
    db.select().from(schema.influencerAdLibrary).where(eq(schema.influencerAdLibrary.influencerId, id)).orderBy(desc(schema.influencerAdLibrary.collectedAt)).limit(20),
    db.select().from(schema.influencerReport).where(eq(schema.influencerReport.influencerId, id)).orderBy(desc(schema.influencerReport.createdAt)),
  ]);
  return c.json({ ...row, posts, ads, reports });
});

app.post("/influencers", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  const body = await c.req.json();
  await db.insert(schema.influencer).values({ id, ...body, createdAt: new Date(), updatedAt: new Date() });
  return c.json({ id }, 201);
});

app.put("/influencers/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.influencer).set({ ...body, updatedAt: new Date() }).where(eq(schema.influencer.id, c.req.param("id")));
  return c.json({ ok: true });
});

app.delete("/influencers/:id", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  await db.delete(schema.influencerReport).where(eq(schema.influencerReport.influencerId, id));
  await db.delete(schema.influencerAdLibrary).where(eq(schema.influencerAdLibrary.influencerId, id));
  await db.delete(schema.influencerPost).where(eq(schema.influencerPost.influencerId, id));
  await db.delete(schema.influencer).where(eq(schema.influencer.id, id));
  return c.json({ ok: true });
});

// Posts
app.get("/influencer-posts", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { legalClassification, reviewStatus, platform } = c.req.query();
  const conds: ReturnType<typeof eq>[] = [];
  if (legalClassification) conds.push(eq(schema.influencerPost.legalClassification, legalClassification as typeof schema.influencerPost.legalClassification._.data));
  if (reviewStatus) conds.push(eq(schema.influencerPost.reviewStatus, reviewStatus as typeof schema.influencerPost.reviewStatus._.data));
  if (platform) conds.push(eq(schema.influencerPost.platform, platform as typeof schema.influencerPost.platform._.data));
  const data = await db.select().from(schema.influencerPost).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.influencerPost.publishedAt));
  return c.json(data);
});

app.post("/influencers/:id/posts", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const pid = nanoid();
  const body = await c.req.json();
  const influencerId = c.req.param("id");
  const publishedAt = body.publishedAt ? new Date(body.publishedAt) : null;
  const campaignStart = new Date("2026-08-16");
  const isPreCampaign = publishedAt ? publishedAt < campaignStart : false;
  await db.insert(schema.influencerPost).values({ id: pid, influencerId, ...body, isPreCampaign, createdAt: new Date(), updatedAt: new Date() });
  return c.json({ id: pid }, 201);
});

app.put("/influencers/:id/posts/:postId", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.influencerPost).set({ ...body, updatedAt: new Date() }).where(eq(schema.influencerPost.id, c.req.param("postId")));
  return c.json({ ok: true });
});

app.delete("/influencers/:id/posts/:postId", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.influencerPost).where(eq(schema.influencerPost.id, c.req.param("postId")));
  return c.json({ ok: true });
});

app.post("/influencers/:id/posts/:postId/preserve", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const postId = c.req.param("postId");
  const [post] = await db.select().from(schema.influencerPost).where(eq(schema.influencerPost.id, postId));
  if (!post) return c.json({ error: "Not found" }, 404);
  const data = JSON.stringify({ url: post.postUrl, caption: post.caption, publishedAt: post.publishedAt, preservedAt: new Date().toISOString() });
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(data));
  const hash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
  const snapshotUrl = post.postUrl ? `https://web.archive.org/save/${post.postUrl}` : undefined;
  await db.update(schema.influencerPost).set({
    preservedAt: new Date(), preservedHash: hash,
    preservedSnapshotUrl: snapshotUrl ?? post.preservedSnapshotUrl ?? null, updatedAt: new Date(),
  }).where(eq(schema.influencerPost.id, postId));
  return c.json({ hash, preservedAt: new Date().toISOString(), snapshotUrl });
});

app.post("/influencers/:id/posts/:postId/ai-analyze", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const postId = c.req.param("postId");
  const influencerId = c.req.param("id");
  const [post] = await db.select().from(schema.influencerPost).where(eq(schema.influencerPost.id, postId));
  const [inf] = await db.select().from(schema.influencer).where(eq(schema.influencer.id, influencerId));
  if (!post || !inf) return c.json({ error: "Not found" }, 404);

  const userAiKey = c.get("user") ? await db.select().from(schema.userAiProviderKey)
    .where(eq(schema.userAiProviderKey.userId, c.get("user")!.id)).limit(1) : [];
  const aiKey = userAiKey[0];
  if (!aiKey) return c.json({ error: "Nenhuma chave de IA configurada" }, 400);

  const PROVIDERS: Record<string, { url: string; model: string; authHeader: string }> = {
    OPENAI:      { url: "https://api.openai.com/v1/chat/completions",           model: "gpt-4o-mini",                        authHeader: `Bearer ${aiKey.encryptedKey}` },
    OPENROUTER:  { url: "https://openrouter.ai/api/v1/chat/completions",        model: "mistralai/mistral-7b-instruct",       authHeader: `Bearer ${aiKey.encryptedKey}` },
    ANTHROPIC:   { url: "https://api.anthropic.com/v1/messages",                model: "claude-3-haiku-20240307",            authHeader: `Bearer ${aiKey.encryptedKey}` },
    PERPLEXITY:  { url: "https://api.perplexity.ai/chat/completions",           model: "sonar",                              authHeader: `Bearer ${aiKey.encryptedKey}` },
    DEEPSEEK:    { url: "https://api.deepseek.com/chat/completions",            model: "deepseek-chat",                      authHeader: `Bearer ${aiKey.encryptedKey}` },
    GEMINI:      { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.0-flash", authHeader: `Bearer ${aiKey.encryptedKey}` },
    GROQ:        { url: "https://api.groq.com/openai/v1/chat/completions",      model: "llama-3.3-70b-versatile",            authHeader: `Bearer ${aiKey.encryptedKey}` },
    XAI:         { url: "https://api.x.ai/v1/chat/completions",                 model: "grok-3-mini",                        authHeader: `Bearer ${aiKey.encryptedKey}` },
  };
  const prov = PROVIDERS[aiKey.provider] ?? PROVIDERS["OPENROUTER"];

  const prompt = `Você é um especialista em Direito Eleitoral Brasileiro. Analise o seguinte post de um influenciador digital no contexto das Eleições de 2026.

INFLUENCIADOR: ${inf.name} (@${inf.username ?? "—"}) — ${inf.platform} — ${inf.followerCount?.toLocaleString("pt-BR") ?? "?"} seguidores
PUBLICADO EM: ${post.publishedAt ? new Date(post.publishedAt).toLocaleDateString("pt-BR") : "desconhecido"}
PRÉ-CAMPANHA: ${post.isPreCampaign ? "SIM (antes de 16/08/2026)" : "NÃO"}
URL: ${post.postUrl ?? "não informada"}
CAPTION: ${post.caption ?? "(sem texto)"}

Responda SOMENTE com JSON válido, sem texto antes ou depois:
{"hasPoliticalContent":boolean,"politicalContentScore":0-100,"isDisguisedAd":boolean,"disguisedAdScore":0-100,"legalClassification":"IRREGULAR"|"SUSPEITA"|"REGULAR"|"AGUARDANDO","legalBasis":"artigos infringidos","legalNotes":"fundamentação em 2 parágrafos","riskAssessment":"BAIXO"|"MEDIO"|"ALTO"|"CRITICO","summary":"resumo em 2 frases"}`;

  try {
    const resp = await fetch(prov.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": prov.authHeader },
      body: JSON.stringify({ model: prov.model, messages: [{ role: "user", content: prompt }], max_tokens: 800 }),
    });
    const raw = await resp.json() as { choices?: { message?: { content?: string } }[] };
    const text = raw?.choices?.[0]?.message?.content ?? "";
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      await db.update(schema.influencerPost).set({
        hasPoliticalContent: !!parsed.hasPoliticalContent,
        politicalContentScore: parsed.politicalContentScore ?? 0,
        isDisguisedAd: !!parsed.isDisguisedAd,
        disguisedAdScore: parsed.disguisedAdScore ?? 0,
        legalClassification: parsed.legalClassification ?? "AGUARDANDO",
        legalBasis: parsed.legalBasis ?? null,
        legalNotes: parsed.legalNotes ?? null,
        aiAnalysis: text,
        aiAnalyzedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(schema.influencerPost.id, postId));
      // Recalculate influencer risk score
      const allPosts = await db.select({ politicalContentScore: schema.influencerPost.politicalContentScore, disguisedAdScore: schema.influencerPost.disguisedAdScore })
        .from(schema.influencerPost).where(eq(schema.influencerPost.influencerId, influencerId));
      const avgRisk = allPosts.length > 0
        ? allPosts.reduce((s, p) => s + Math.max(p.politicalContentScore ?? 0, p.disguisedAdScore ?? 0), 0) / allPosts.length
        : 0;
      const riskLevel = avgRisk >= 75 ? "CRITICO" : avgRisk >= 50 ? "ALTO" : avgRisk >= 25 ? "MEDIO" : "BAIXO";
      await db.update(schema.influencer).set({ riskScore: avgRisk, riskLevel: riskLevel as typeof schema.influencer.riskLevel._.data, updatedAt: new Date() })
        .where(eq(schema.influencer.id, influencerId));
      return c.json({ ...parsed, aiAnalysis: text });
    }
    await db.update(schema.influencerPost).set({ aiAnalysis: text, aiAnalyzedAt: new Date(), updatedAt: new Date() }).where(eq(schema.influencerPost.id, postId));
    return c.json({ aiAnalysis: text });
  } catch (e: any) {
    return c.json({ error: e?.message ?? "AI error" }, 500);
  }
});

app.get("/influencers/:id/ad-library", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.influencerAdLibrary).where(eq(schema.influencerAdLibrary.influencerId, c.req.param("id"))).orderBy(desc(schema.influencerAdLibrary.collectedAt));
  return c.json(data);
});

app.post("/influencers/:id/ad-library", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  const body = await c.req.json();
  await db.insert(schema.influencerAdLibrary).values({ id, influencerId: c.req.param("id"), ...body, createdAt: new Date(), collectedAt: new Date() });
  return c.json({ id }, 201);
});

app.delete("/influencers/:id/ad-library/:adId", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.influencerAdLibrary).where(eq(schema.influencerAdLibrary.id, c.req.param("adId")));
  return c.json({ ok: true });
});

app.get("/influencers/:id/reports", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.influencerReport).where(eq(schema.influencerReport.influencerId, c.req.param("id"))).orderBy(desc(schema.influencerReport.createdAt));
  return c.json(data);
});

app.post("/influencers/:id/reports", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rid = nanoid();
  const body = await c.req.json();
  const influencerId = c.req.param("id");
  if (!body.reportBody && body.generateAI) {
    const [inf] = await db.select().from(schema.influencer).where(eq(schema.influencer.id, influencerId));
    const posts = await db.select().from(schema.influencerPost)
      .where(and(eq(schema.influencerPost.influencerId, influencerId), eq(schema.influencerPost.legalClassification, "IRREGULAR")))
      .orderBy(desc(schema.influencerPost.publishedAt)).limit(5);
    const userAiKey = c.get("user") ? await db.select().from(schema.userAiProviderKey)
      .where(eq(schema.userAiProviderKey.userId, c.get("user")!.id)).limit(1) : [];
    const aiKey = userAiKey[0];
    if (aiKey) {
      const prov = { url: "https://openrouter.ai/api/v1/chat/completions", model: "mistralai/mistral-7b-instruct", authHeader: `Bearer ${aiKey.encryptedKey}` };
      const PROVMAP: Record<string, typeof prov> = {
        OPENAI:     { url: "https://api.openai.com/v1/chat/completions",    model: "gpt-4o-mini",              authHeader: `Bearer ${aiKey.encryptedKey}` },
        OPENROUTER: { url: "https://openrouter.ai/api/v1/chat/completions", model: "mistralai/mistral-7b-instruct", authHeader: `Bearer ${aiKey.encryptedKey}` },
        GROQ:       { url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", authHeader: `Bearer ${aiKey.encryptedKey}` },
        DEEPSEEK:   { url: "https://api.deepseek.com/chat/completions",     model: "deepseek-chat",            authHeader: `Bearer ${aiKey.encryptedKey}` },
        GEMINI:     { url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.0-flash", authHeader: `Bearer ${aiKey.encryptedKey}` },
      };
      const p = PROVMAP[aiKey.provider] ?? prov;
      const prompt = `Redija uma representação eleitoral ao TSE sobre: ${inf?.name ?? "?"} (@${inf?.username ?? "?"}) ${inf?.platform ?? ""} ${inf?.followerCount ?? "?"} seguidores. Posts irregulares: ${posts.map((p, i) => `${i+1}. ${p.postUrl ?? "?"} (${p.legalBasis ?? "?"})`).join("; ")}. Inclua: qualificação, fatos, fundamentação (Lei 9.504/97 art. 36§3º, 57-C; Res. TSE 23.755/2026), pedido. Linguagem jurídica formal.`;
      try {
        const r = await fetch(p.url, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": p.authHeader }, body: JSON.stringify({ model: p.model, messages: [{ role: "user", content: prompt }], max_tokens: 1200 }) });
        const rd = await r.json() as { choices?: { message?: { content?: string } }[] };
        body.reportBody = rd?.choices?.[0]?.message?.content ?? "";
      } catch { body.reportBody = ""; }
    }
  }
  await db.insert(schema.influencerReport).values({ id: rid, influencerId, ...body, generateAI: undefined, generatedAt: new Date(), createdAt: new Date(), updatedAt: new Date() });
  return c.json({ id: rid }, 201);
});

app.put("/influencers/:id/reports/:reportId", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.influencerReport).set({ ...body, updatedAt: new Date() }).where(eq(schema.influencerReport.id, c.req.param("reportId")));
  return c.json({ ok: true });
});

app.delete("/influencers/:id/reports/:reportId", authenticatedOnly, async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.influencerReport).where(eq(schema.influencerReport.id, c.req.param("reportId")));
  return c.json({ ok: true });
});

export default app;
