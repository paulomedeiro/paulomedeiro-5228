/**
 * POLITIKOS — API Pública v1
 * Autenticação: X-API-Key header
 * Base URL: /api/v1/
 */
import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "../database/schema";
import { eq, desc, and, like, sql, count } from "drizzle-orm";
import { nanoid } from "nanoid";
import { apiKeyAuth, requireScope } from "../middleware/apiKeyAuth";

type Env = { DB: D1Database; BETTER_AUTH_SECRET: string };
type Variables = {
  user: schema.User | null;
  session: null;
  apiKeyScopes: string[];
  apiKeyId: string;
};

const v1 = new Hono<{ Bindings: Env; Variables: Variables }>();

// All v1 routes require API key
v1.use("*", apiKeyAuth);

// ─── Helper: pagination ─────────────────────────────────────────────────────

function paginate(query: string | null, page: number, limit: number) {
  const p = Math.max(1, page);
  const l = Math.min(200, Math.max(1, limit));
  return { offset: (p - 1) * l, limit: l, page: p };
}

function paginatedResponse<T>(data: T[], total: number, page: number, limit: number) {
  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// ─── SHA-256 helper ──────────────────────────────────────────────────────────
async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
}

// =========================================================
// API KEYS — self-management
// =========================================================

v1.get("/api-keys", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User | null;
  if (!u) return c.json({ error: "Usuário não identificado" }, 401);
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

v1.post("/api-keys", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User | null;
  if (!u) return c.json({ error: "Usuário não identificado" }, 401);
  const body = await c.req.json();
  const { name, scopes = ["read"], expiresAt } = body;
  if (!name) return c.json({ error: "name é obrigatório" }, 400);

  // Generate key: pk_live_ + 32 random chars
  const rawKey = `pk_live_${nanoid(32)}`;
  const hash = await sha256(rawKey);
  const prefix = rawKey.slice(0, 12);
  const id = nanoid();

  await db.insert(schema.apiKey).values({
    id, name, keyHash: hash, keyPrefix: prefix,
    scopes: JSON.stringify(scopes),
    userId: u.id,
    isActive: true,
    expiresAt: expiresAt ? new Date(expiresAt) : null,
  });

  // Return the full key ONCE — never stored in plain text
  return c.json({ id, name, key: rawKey, prefix, scopes, message: "Guarde esta chave — não será exibida novamente." }, 201);
});

v1.put("/api-keys/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User | null;
  const body = await c.req.json();
  await db.update(schema.apiKey).set({
    name: body.name,
    scopes: body.scopes ? JSON.stringify(body.scopes) : undefined,
    isActive: body.isActive,
    expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
  }).where(and(eq(schema.apiKey.id, c.req.param("id")), eq(schema.apiKey.userId, u?.id ?? "")));
  return c.json({ success: true });
});

v1.delete("/api-keys/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const u = c.get("user") as schema.User | null;
  await db.delete(schema.apiKey).where(and(eq(schema.apiKey.id, c.req.param("id")), eq(schema.apiKey.userId, u?.id ?? "")));
  return c.json({ success: true });
});

// =========================================================
// ELECTION CYCLES
// =========================================================

v1.get("/election-cycles", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50" } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const [data, totals] = await Promise.all([
    db.select().from(schema.electionCycle).orderBy(desc(schema.electionCycle.electionYear)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.electionCycle),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/election-cycles/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.electionCycle).where(eq(schema.electionCycle.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/election-cycles", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const id = nanoid();
  await db.insert(schema.electionCycle).values({ id, ...body });
  return c.json({ id }, 201);
});

v1.put("/election-cycles/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.electionCycle).set(await c.req.json()).where(eq(schema.electionCycle.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/election-cycles/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.electionCycle).where(eq(schema.electionCycle.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// JURISDICTIONS
// =========================================================

v1.get("/jurisdictions", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "100", ufCode, q } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conditions = [];
  if (ufCode) conditions.push(eq(schema.jurisdiction.ufCode, ufCode));
  if (q) conditions.push(like(schema.jurisdiction.name, `%${q}%`));
  const [data, totals] = await Promise.all([
    db.select().from(schema.jurisdiction).where(conditions.length ? and(...conditions) : undefined).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.jurisdiction).where(conditions.length ? and(...conditions) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/jurisdictions/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.jurisdiction).where(eq(schema.jurisdiction.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/jurisdictions", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const id = nanoid();
  await db.insert(schema.jurisdiction).values({ id, ...body });
  return c.json({ id }, 201);
});

v1.put("/jurisdictions/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.jurisdiction).set(await c.req.json()).where(eq(schema.jurisdiction.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/jurisdictions/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.jurisdiction).where(eq(schema.jurisdiction.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// OFFICES
// =========================================================

v1.get("/offices", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.office).orderBy(schema.office.name);
  return c.json({ data });
});

v1.get("/offices/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.office).where(eq(schema.office.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/offices", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.office).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/offices/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.office).set(await c.req.json()).where(eq(schema.office.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/offices/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.office).where(eq(schema.office.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// PARTIES
// =========================================================

v1.get("/parties", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", q, status } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = [];
  if (q) conds.push(like(schema.party.name, `%${q}%`));
  if (status) conds.push(eq(schema.party.status, status as "ATIVO" | "SUSPENSO" | "CANCELADO"));
  const [data, totals] = await Promise.all([
    db.select().from(schema.party).where(conds.length ? and(...conds) : undefined).orderBy(schema.party.acronym).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.party).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/parties/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.party).where(eq(schema.party.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/parties", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.party).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/parties/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.party).set(await c.req.json()).where(eq(schema.party.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/parties/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.party).where(eq(schema.party.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// PERSONS
// =========================================================

v1.get("/persons", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", q } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = q ? [like(schema.person.fullName, `%${q}%`)] : [];
  const [data, totals] = await Promise.all([
    db.select().from(schema.person).where(conds.length ? and(...conds) : undefined).orderBy(schema.person.fullName).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.person).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/persons/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.person).where(eq(schema.person.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/persons", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.person).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/persons/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.person).set({ ...await c.req.json(), updatedAt: new Date() }).where(eq(schema.person.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/persons/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.person).where(eq(schema.person.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// ELECTIONS
// =========================================================

v1.get("/elections", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", cycleId, officeId, status } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = [];
  if (cycleId) conds.push(eq(schema.election.electionCycleId, cycleId));
  if (officeId) conds.push(eq(schema.election.officeId, officeId));
  if (status) conds.push(eq(schema.election.status, status as typeof schema.election.status._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.election).where(conds.length ? and(...conds) : undefined).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.election).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/elections/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.election).where(eq(schema.election.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/elections", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.election).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/elections/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.election).set(await c.req.json()).where(eq(schema.election.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/elections/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.election).where(eq(schema.election.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// CANDIDACIES
// =========================================================

v1.get("/candidacies", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", electionId, partyId, status } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = [];
  if (electionId) conds.push(eq(schema.candidacy.electionId, electionId));
  if (partyId) conds.push(eq(schema.candidacy.partyId, partyId));
  if (status) conds.push(eq(schema.candidacy.status, status as typeof schema.candidacy.status._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.candidacy).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.candidacy.totalNominalVotes)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.candidacy).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/candidacies/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.candidacy).where(eq(schema.candidacy.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/candidacies", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.candidacy).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/candidacies/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.candidacy).set({ ...await c.req.json(), updatedAt: new Date() }).where(eq(schema.candidacy.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/candidacies/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.candidacy).where(eq(schema.candidacy.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// POLLS (Pesquisas)
// =========================================================

v1.get("/polls", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", jurisdictionId, officeId, status } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = [];
  if (jurisdictionId) conds.push(eq(schema.pollResearch.jurisdictionId, jurisdictionId));
  if (officeId) conds.push(eq(schema.pollResearch.officeId, officeId));
  if (status) conds.push(eq(schema.pollResearch.status, status as typeof schema.pollResearch.status._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.pollResearch).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.pollResearch.actualReleaseAt)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.pollResearch).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/polls/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.pollResearch).where(eq(schema.pollResearch.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  const scenarios = await db.select().from(schema.pollScenario).where(eq(schema.pollScenario.pollResearchId, c.req.param("id")));
  return c.json({ ...row, scenarios });
});

v1.post("/polls", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.pollResearch).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/polls/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.pollResearch).set({ ...await c.req.json(), updatedAt: new Date() }).where(eq(schema.pollResearch.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/polls/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const scenarios = await db.select({ id: schema.pollScenario.id }).from(schema.pollScenario).where(eq(schema.pollScenario.pollResearchId, id));
  for (const sc of scenarios) {
    await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioId, sc.id));
    await db.delete(schema.pollScenarioCandidate).where(eq(schema.pollScenarioCandidate.pollScenarioId, sc.id));
  }
  await db.delete(schema.pollScenario).where(eq(schema.pollScenario.pollResearchId, id));
  await db.delete(schema.pollResult).where(eq(schema.pollResult.pollResearchId, id));
  await db.delete(schema.pollResearch).where(eq(schema.pollResearch.id, id));
  return c.json({ success: true });
});

// Poll scenarios
v1.get("/polls/:id/scenarios", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.pollScenario).where(eq(schema.pollScenario.pollResearchId, c.req.param("id"))).orderBy(schema.pollScenario.orderIndex);
  return c.json({ data });
});

v1.post("/polls/:id/scenarios", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.pollScenario).values({ id, pollResearchId: c.req.param("id"), ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/polls/:pollId/scenarios/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.pollScenario).set(await c.req.json()).where(eq(schema.pollScenario.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/polls/:pollId/scenarios/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioId, id));
  await db.delete(schema.pollScenarioCandidate).where(eq(schema.pollScenarioCandidate.pollScenarioId, id));
  await db.delete(schema.pollScenario).where(eq(schema.pollScenario.id, id));
  return c.json({ success: true });
});

// Scenario candidates & indicators
v1.get("/scenarios/:id/candidates", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.pollScenarioCandidate).where(eq(schema.pollScenarioCandidate.pollScenarioId, c.req.param("id"))).orderBy(schema.pollScenarioCandidate.orderIndex);
  return c.json({ data });
});

v1.post("/scenarios/:id/candidates", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.pollScenarioCandidate).values({ id, pollScenarioId: c.req.param("id"), ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.get("/scenarios/:id/indicators", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioId, c.req.param("id")));
  return c.json({ data });
});

v1.post("/scenarios/:id/indicators/bulk", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const scenarioId = c.req.param("id");
  const body: { candidateId?: string; indicatorTypeId: string; value: number }[] = await c.req.json();
  await db.delete(schema.pollIndicatorValue).where(eq(schema.pollIndicatorValue.pollScenarioId, scenarioId));
  if (body.length > 0) {
    await db.insert(schema.pollIndicatorValue).values(body.map(r => ({ id: nanoid(), pollScenarioId: scenarioId, pollScenarioCandidateId: r.candidateId ?? null, indicatorTypeId: r.indicatorTypeId, value: r.value })));
  }
  return c.json({ saved: body.length });
});

// Poll indicator types
v1.get("/poll-indicator-types", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.pollIndicatorType).orderBy(schema.pollIndicatorType.displayOrder);
  return c.json({ data });
});

v1.post("/poll-indicator-types", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.pollIndicatorType).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/poll-indicator-types/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.pollIndicatorType).set(await c.req.json()).where(eq(schema.pollIndicatorType.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/poll-indicator-types/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.pollIndicatorType).where(eq(schema.pollIndicatorType.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// FAKE NEWS
// =========================================================

v1.get("/fake-news", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", platform, status, severity } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = [];
  if (platform) conds.push(eq(schema.fakeNews.platform, platform as typeof schema.fakeNews.platform._.data));
  if (status) conds.push(eq(schema.fakeNews.status, status as typeof schema.fakeNews.status._.data));
  if (severity) conds.push(eq(schema.fakeNews.severity, severity as typeof schema.fakeNews.severity._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.fakeNews).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.fakeNews.detectedAt)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.fakeNews).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/fake-news/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const [row] = await db.select().from(schema.fakeNews).where(eq(schema.fakeNews.id, id));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  const [media, entities, candidates, producer] = await Promise.all([
    db.select().from(schema.fakeNewsMedia).where(eq(schema.fakeNewsMedia.fakeNewsId, id)),
    db.select().from(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.fakeNewsId, id)),
    db.select().from(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.fakeNewsId, id)),
    db.select().from(schema.fakeNewsProducer).where(eq(schema.fakeNewsProducer.fakeNewsId, id)),
  ]);
  return c.json({ ...row, media, entities, candidates, producer: producer[0] ?? null });
});

v1.post("/fake-news", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const id = nanoid();
  await db.insert(schema.fakeNews).values({ id, ...body, detectedAt: new Date(), updatedAt: new Date() });
  return c.json({ id }, 201);
});

v1.put("/fake-news/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.fakeNews).set({ ...await c.req.json(), updatedAt: new Date() }).where(eq(schema.fakeNews.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.patch("/fake-news/:id/metrics", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.fakeNews).set({ ...await c.req.json(), lastUpdatedMetricsAt: new Date(), updatedAt: new Date() }).where(eq(schema.fakeNews.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/fake-news/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  await db.delete(schema.fakeNewsStatusHistory).where(eq(schema.fakeNewsStatusHistory.fakeNewsId, id));
  await db.delete(schema.fakeNewsCandidate).where(eq(schema.fakeNewsCandidate.fakeNewsId, id));
  await db.delete(schema.fakeNewsEntity).where(eq(schema.fakeNewsEntity.fakeNewsId, id));
  await db.delete(schema.fakeNewsMedia).where(eq(schema.fakeNewsMedia.fakeNewsId, id));
  await db.delete(schema.fakeNewsProducer).where(eq(schema.fakeNewsProducer.fakeNewsId, id));
  await db.delete(schema.fakeNews).where(eq(schema.fakeNews.id, id));
  return c.json({ success: true });
});

// Sub-resources
v1.post("/fake-news/:id/media", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const mid = nanoid();
  await db.insert(schema.fakeNewsMedia).values({ id: mid, fakeNewsId: c.req.param("id"), ...await c.req.json() });
  return c.json({ id: mid }, 201);
});

v1.post("/fake-news/:id/entities", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const eid = nanoid();
  await db.insert(schema.fakeNewsEntity).values({ id: eid, fakeNewsId: c.req.param("id"), ...await c.req.json() });
  return c.json({ id: eid }, 201);
});

v1.post("/fake-news/:id/producer", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  const fakeNewsId = c.req.param("id");
  const [existing] = await db.select({ id: schema.fakeNewsProducer.id }).from(schema.fakeNewsProducer).where(eq(schema.fakeNewsProducer.fakeNewsId, fakeNewsId));
  if (existing) {
    await db.update(schema.fakeNewsProducer).set({ ...body, updatedAt: new Date() }).where(eq(schema.fakeNewsProducer.id, existing.id));
    return c.json({ id: existing.id, updated: true });
  }
  const id = nanoid();
  await db.insert(schema.fakeNewsProducer).values({ id, fakeNewsId, ...body });
  return c.json({ id }, 201);
});

// =========================================================
// LEGAL CASES
// =========================================================

v1.get("/legal-cases", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", status } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = status ? [eq(schema.legalCase.status, status as typeof schema.legalCase.status._.data)] : [];
  const [data, totals] = await Promise.all([
    db.select().from(schema.legalCase).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.legalCase.createdAt)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.legalCase).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/legal-cases/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.legalCase).where(eq(schema.legalCase.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/legal-cases", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.legalCase).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/legal-cases/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.legalCase).set(await c.req.json()).where(eq(schema.legalCase.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/legal-cases/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.legalCase).where(eq(schema.legalCase.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// CALENDAR
// =========================================================

v1.get("/calendar", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "100", cycleId } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = cycleId ? [eq(schema.electoralCalendar.electionCycleId, cycleId)] : [];
  const data = await db.select().from(schema.electoralCalendar).where(conds.length ? and(...conds) : undefined).orderBy(schema.electoralCalendar.eventDate).limit(pg.limit).offset(pg.offset);
  return c.json({ data });
});

v1.post("/calendar", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.electoralCalendar).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/calendar/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.electoralCalendar).set(await c.req.json()).where(eq(schema.electoralCalendar.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/calendar/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.electoralCalendar).where(eq(schema.electoralCalendar.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// SCENARIO ANALYSES
// =========================================================

v1.get("/scenario-analyses", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50" } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const [data, totals] = await Promise.all([
    db.select().from(schema.scenarioAnalysis).orderBy(desc(schema.scenarioAnalysis.updatedAt)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.scenarioAnalysis),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/scenario-analyses/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.scenarioAnalysis).where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  const candidates = await db.select().from(schema.scenarioAnalysisCandidate).where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, c.req.param("id")));
  return c.json({ ...row, candidates });
});

v1.post("/scenario-analyses", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.scenarioAnalysis).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/scenario-analyses/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.scenarioAnalysis).set({ ...await c.req.json(), updatedAt: new Date() }).where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/scenario-analyses/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.scenarioAnalysisCandidate).where(eq(schema.scenarioAnalysisCandidate.scenarioAnalysisId, c.req.param("id")));
  await db.delete(schema.scenarioAnalysis).where(eq(schema.scenarioAnalysis.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// INTEL BRASIL — Municipalities & Politicians
// =========================================================

v1.get("/intel-brasil/municipalities", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "100", ufCode } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = ufCode ? [eq(schema.municipalityProfile.ufCode, ufCode)] : [];
  const [data, totals] = await Promise.all([
    db.select().from(schema.municipalityProfile).where(conds.length ? and(...conds) : undefined).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.municipalityProfile).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/intel-brasil/municipalities/:ibgeCode", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.municipalityProfile).where(eq(schema.municipalityProfile.ibgeCode, c.req.param("ibgeCode")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  return c.json(row);
});

v1.post("/intel-brasil/municipalities/:ibgeCode", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const ibgeCode = c.req.param("ibgeCode");
  const body = await c.req.json();
  const [existing] = await db.select({ id: schema.municipalityProfile.id }).from(schema.municipalityProfile).where(eq(schema.municipalityProfile.ibgeCode, ibgeCode));
  if (existing) {
    await db.update(schema.municipalityProfile).set({ ...body, updatedAt: new Date() }).where(eq(schema.municipalityProfile.ibgeCode, ibgeCode));
    return c.json({ id: existing.id, updated: true });
  }
  const id = nanoid();
  await db.insert(schema.municipalityProfile).values({ id, ibgeCode, ...body });
  return c.json({ id }, 201);
});

v1.get("/intel-brasil/politicians", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", ibgeCode, ufCode } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = [];
  if (ibgeCode) conds.push(eq(schema.politician.ibgeCode, ibgeCode));
  if (ufCode) conds.push(eq(schema.politician.ufCode, ufCode));
  const [data, totals] = await Promise.all([
    db.select().from(schema.politician).where(conds.length ? and(...conds) : undefined).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.politician).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/intel-brasil/politicians/:id", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [row] = await db.select().from(schema.politician).where(eq(schema.politician.id, c.req.param("id")));
  if (!row) return c.json({ error: "Não encontrado" }, 404);
  const [socialMedia, electionHistory] = await Promise.all([
    db.select().from(schema.politicianSocialMedia).where(eq(schema.politicianSocialMedia.politicianId, c.req.param("id"))),
    db.select().from(schema.politicianElectionHistory).where(eq(schema.politicianElectionHistory.politicianId, c.req.param("id"))).orderBy(desc(schema.politicianElectionHistory.electionYear)),
  ]);
  return c.json({ ...row, socialMedia, electionHistory });
});

v1.post("/intel-brasil/politicians", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.politician).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.put("/intel-brasil/politicians/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.update(schema.politician).set({ ...await c.req.json(), updatedAt: new Date() }).where(eq(schema.politician.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.delete("/intel-brasil/politicians/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.politicianSocialMedia).where(eq(schema.politicianSocialMedia.politicianId, c.req.param("id")));
  await db.delete(schema.politicianElectionHistory).where(eq(schema.politicianElectionHistory.politicianId, c.req.param("id")));
  await db.delete(schema.politician).where(eq(schema.politician.id, c.req.param("id")));
  return c.json({ success: true });
});

v1.post("/intel-brasil/politicians/:id/social-media", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.politicianSocialMedia).values({ id, politicianId: c.req.param("id"), ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.post("/intel-brasil/politicians/:id/election-history", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.politicianElectionHistory).values({ id, politicianId: c.req.param("id"), ...await c.req.json() });
  return c.json({ id }, 201);
});

// =========================================================
// ALERTS
// =========================================================

v1.get("/alerts", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "50", read } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = read !== undefined ? [eq(schema.alert.read, read === "true")] : [];
  const data = await db.select().from(schema.alert).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.alert.createdAt)).limit(pg.limit).offset(pg.offset);
  return c.json({ data });
});

v1.post("/alerts", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = nanoid();
  await db.insert(schema.alert).values({ id, ...await c.req.json() });
  return c.json({ id }, 201);
});

v1.delete("/alerts/:id", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.alert).where(eq(schema.alert.id, c.req.param("id")));
  return c.json({ success: true });
});

// =========================================================
// AUDIT LOGS (read-only)
// =========================================================

v1.get("/audit-logs", requireScope("admin"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { page = "1", limit = "100", entity, severity } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds = [];
  if (entity) conds.push(eq(schema.auditLog.entity, entity));
  if (severity) conds.push(eq(schema.auditLog.severity, severity as typeof schema.auditLog.severity._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.auditLog).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.auditLog.createdAt)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.auditLog).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

// =========================================================
// DASHBOARD STATS (read-only)
// =========================================================

v1.get("/dashboard/stats", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const [cycles, parties, persons, candidacies, polls, fakeNewsTotal] = await Promise.all([
    db.select({ count: count() }).from(schema.electionCycle),
    db.select({ count: count() }).from(schema.party).where(eq(schema.party.status, "ATIVO")),
    db.select({ count: count() }).from(schema.person),
    db.select({ count: count() }).from(schema.candidacy),
    db.select({ count: count() }).from(schema.pollResearch),
    db.select({ count: count() }).from(schema.fakeNews),
  ]);
  return c.json({
    electionCycles: cycles[0].count,
    activeParties: parties[0].count,
    persons: persons[0].count,
    candidacies: candidacies[0].count,
    pollResearches: polls[0].count,
    fakeNewsTotal: fakeNewsTotal[0].count,
  });
});


// =========================================================
// INFLUENCIADORES — Monitoramento de infrações eleitorais
// =========================================================

v1.get("/influencers", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { platform, riskLevel, status, page = "1", limit = "50" } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds: ReturnType<typeof eq>[] = [];
  if (platform) conds.push(eq(schema.influencer.platform, platform as typeof schema.influencer.platform._.data));
  if (riskLevel) conds.push(eq(schema.influencer.riskLevel, riskLevel as typeof schema.influencer.riskLevel._.data));
  if (status) conds.push(eq(schema.influencer.monitoringStatus, status as typeof schema.influencer.monitoringStatus._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.influencer).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.influencer.riskScore)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.influencer).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.get("/influencers/:id", requireScope("read"), async (c) => {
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

v1.post("/influencers", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = crypto.randomUUID();
  const body = await c.req.json();
  await db.insert(schema.influencer).values({ id, ...body, createdAt: new Date(), updatedAt: new Date() });
  return c.json({ id }, 201);
});

v1.put("/influencers/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.influencer).set({ ...body, updatedAt: new Date() }).where(eq(schema.influencer.id, c.req.param("id")));
  return c.json({ ok: true });
});

v1.delete("/influencers/:id", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  await db.delete(schema.influencerReport).where(eq(schema.influencerReport.influencerId, id));
  await db.delete(schema.influencerAdLibrary).where(eq(schema.influencerAdLibrary.influencerId, id));
  await db.delete(schema.influencerPost).where(eq(schema.influencerPost.influencerId, id));
  await db.delete(schema.influencer).where(eq(schema.influencer.id, id));
  return c.json({ ok: true });
});

// Posts
v1.get("/influencers/:id/posts", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const { legalClassification, reviewStatus, page = "1", limit = "50" } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds: ReturnType<typeof eq>[] = [eq(schema.influencerPost.influencerId, id)];
  if (legalClassification) conds.push(eq(schema.influencerPost.legalClassification, legalClassification as typeof schema.influencerPost.legalClassification._.data));
  if (reviewStatus) conds.push(eq(schema.influencerPost.reviewStatus, reviewStatus as typeof schema.influencerPost.reviewStatus._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.influencerPost).where(and(...conds)).orderBy(desc(schema.influencerPost.publishedAt)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.influencerPost).where(and(...conds)),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

v1.post("/influencers/:id/posts", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const pid = crypto.randomUUID();
  const body = await c.req.json();
  const influencerId = c.req.param("id");
  // Auto-detect pre-campaign: before 2026-08-16
  const publishedAt = body.publishedAt ? new Date(body.publishedAt) : null;
  const campaignStart = new Date("2026-08-16");
  const isPreCampaign = publishedAt ? publishedAt < campaignStart : false;
  await db.insert(schema.influencerPost).values({ id: pid, influencerId, ...body, isPreCampaign, createdAt: new Date(), updatedAt: new Date() });
  return c.json({ id: pid }, 201);
});

v1.put("/influencers/:id/posts/:postId", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.influencerPost).set({ ...body, updatedAt: new Date() }).where(eq(schema.influencerPost.id, c.req.param("postId")));
  return c.json({ ok: true });
});

v1.delete("/influencers/:id/posts/:postId", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.influencerPost).where(eq(schema.influencerPost.id, c.req.param("postId")));
  return c.json({ ok: true });
});

v1.post("/influencers/:id/posts/:postId/preserve", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const postId = c.req.param("postId");
  const [post] = await db.select().from(schema.influencerPost).where(eq(schema.influencerPost.id, postId));
  if (!post) return c.json({ error: "Not found" }, 404);
  // Generate SHA-256 hash of the post data
  const data = JSON.stringify({ url: post.postUrl, caption: post.caption, publishedAt: post.publishedAt, preservedAt: new Date().toISOString() });
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(data));
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hash = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
  const snapshotUrl = post.postUrl ? `https://web.archive.org/save/${post.postUrl}` : undefined;
  await db.update(schema.influencerPost).set({
    preservedAt: new Date(),
    preservedHash: hash,
    preservedSnapshotUrl: snapshotUrl ?? post.preservedSnapshotUrl,
    updatedAt: new Date(),
  }).where(eq(schema.influencerPost.id, postId));
  return c.json({ hash, preservedAt: new Date().toISOString(), snapshotUrl });
});

v1.post("/influencers/:id/posts/:postId/ai-analyze", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const postId = c.req.param("postId");
  const influencerId = c.req.param("id");
  const [post] = await db.select().from(schema.influencerPost).where(eq(schema.influencerPost.id, postId));
  const [inf] = await db.select().from(schema.influencer).where(eq(schema.influencer.id, influencerId));
  if (!post || !inf) return c.json({ error: "Not found" }, 404);
  const ai = c.env.AI;
  const prompt = `Você é um especialista em Direito Eleitoral Brasileiro. Analise o seguinte post de um influenciador digital no contexto das Eleições de 2026.

INFLUENCIADOR: ${inf.name} (@${inf.username ?? "—"}) — ${inf.platform} — ${inf.followerCount?.toLocaleString("pt-BR") ?? "?"} seguidores
PUBLICADO EM: ${post.publishedAt ? new Date(post.publishedAt).toLocaleDateString("pt-BR") : "desconhecido"}
PRÉ-CAMPANHA: ${post.isPreCampaign ? "SIM (antes de 16/08/2026)" : "NÃO"}
URL: ${post.postUrl ?? "não informada"}
CAPTION: ${post.caption ?? "(sem texto)"}

ANALISE E RESPONDA EM JSON VÁLIDO com os seguintes campos:
{
  "hasPoliticalContent": boolean,
  "politicalContentScore": 0-100,
  "isDisguisedAd": boolean,
  "disguisedAdScore": 0-100,
  "legalClassification": "IRREGULAR"|"SUSPEITA"|"REGULAR"|"AGUARDANDO",
  "legalBasis": "artigos infringidos (ex: Art. 36 §3º Lei 9504/97, Res. TSE 23.755/2026)",
  "legalNotes": "fundamentação em até 3 parágrafos",
  "riskAssessment": "BAIXO"|"MEDIO"|"ALTO"|"CRITICO",
  "summary": "resumo da análise em 2 frases"
}`;
  let analysis = "";
  try {
    const resp = await ai.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [{ role: "user", content: prompt }],
      max_tokens: 800,
    }) as { response?: string };
    analysis = resp?.response ?? "";
    // Try to parse and apply JSON fields
    const jsonMatch = analysis.match(/\{[\s\S]*\}/);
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
        aiAnalysis: analysis,
        aiAnalyzedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(schema.influencerPost.id, postId));
      // Update influencer risk score based on all posts
      const allPosts = await db.select({ politicalContentScore: schema.influencerPost.politicalContentScore, disguisedAdScore: schema.influencerPost.disguisedAdScore })
        .from(schema.influencerPost).where(eq(schema.influencerPost.influencerId, influencerId));
      const avgRisk = allPosts.length > 0
        ? allPosts.reduce((s, p) => s + Math.max(p.politicalContentScore ?? 0, p.disguisedAdScore ?? 0), 0) / allPosts.length
        : 0;
      const riskLevel = avgRisk >= 75 ? "CRITICO" : avgRisk >= 50 ? "ALTO" : avgRisk >= 25 ? "MEDIO" : "BAIXO";
      await db.update(schema.influencer).set({ riskScore: avgRisk, riskLevel: riskLevel as typeof schema.influencer.riskLevel._.data, updatedAt: new Date() })
        .where(eq(schema.influencer.id, influencerId));
      return c.json({ ...parsed, aiAnalysis: analysis });
    }
  } catch (e) { /* ignore parse errors */ }
  await db.update(schema.influencerPost).set({ aiAnalysis: analysis, aiAnalyzedAt: new Date(), updatedAt: new Date() }).where(eq(schema.influencerPost.id, postId));
  return c.json({ aiAnalysis: analysis });
});

// Ad Library
v1.get("/influencers/:id/ad-library", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = c.req.param("id");
  const data = await db.select().from(schema.influencerAdLibrary).where(eq(schema.influencerAdLibrary.influencerId, id)).orderBy(desc(schema.influencerAdLibrary.collectedAt));
  return c.json(data);
});

v1.post("/influencers/:id/ad-library", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const id = crypto.randomUUID();
  const body = await c.req.json();
  await db.insert(schema.influencerAdLibrary).values({ id, influencerId: c.req.param("id"), ...body, createdAt: new Date(), collectedAt: new Date() });
  return c.json({ id }, 201);
});

v1.delete("/influencers/:id/ad-library/:adId", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.influencerAdLibrary).where(eq(schema.influencerAdLibrary.id, c.req.param("adId")));
  return c.json({ ok: true });
});

// Reports
v1.get("/influencers/:id/reports", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const data = await db.select().from(schema.influencerReport).where(eq(schema.influencerReport.influencerId, c.req.param("id"))).orderBy(desc(schema.influencerReport.createdAt));
  return c.json(data);
});

v1.post("/influencers/:id/reports", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rid = crypto.randomUUID();
  const body = await c.req.json();
  const influencerId = c.req.param("id");
  // If body has no reportBody, generate via AI
  if (!body.reportBody && body.generateAI) {
    const [inf] = await db.select().from(schema.influencer).where(eq(schema.influencer.id, influencerId));
    const posts = await db.select().from(schema.influencerPost)
      .where(and(eq(schema.influencerPost.influencerId, influencerId), eq(schema.influencerPost.legalClassification, "IRREGULAR")))
      .orderBy(desc(schema.influencerPost.publishedAt)).limit(5);
    const ai = c.env.AI;
    const prompt = `Você é um advogado eleitoral brasileiro. Redija uma representação eleitoral ao TSE sobre o seguinte caso de propaganda eleitoral irregular por influenciador digital:

INFLUENCIADOR: ${inf?.name ?? "?"} (@${inf?.username ?? "?"}) — ${inf?.platform ?? "?"} — ${inf?.followerCount?.toLocaleString("pt-BR") ?? "?"} seguidores

POSTS IRREGULARES (${posts.length} encontrados):
${posts.map((p, i) => `${i+1}. URL: ${p.postUrl ?? "não informada"} | Data: ${p.publishedAt ? new Date(p.publishedAt).toLocaleDateString("pt-BR") : "?"} | Base: ${p.legalBasis ?? "a definir"}`).join("\n")}

Redija a representação completa com: qualificação do representado, exposição dos fatos, fundamentação jurídica (Lei 9.504/97 arts. 36 §3º, 57-C; Res. TSE 23.755/2026), pedido. Tom formal, linguagem jurídica.`;
    try {
      const resp = await ai.run("@cf/meta/llama-3.1-8b-instruct", { messages: [{ role: "user", content: prompt }], max_tokens: 1200 }) as { response?: string };
      body.reportBody = resp?.response ?? "";
    } catch { body.reportBody = ""; }
  }
  await db.insert(schema.influencerReport).values({ id: rid, influencerId, ...body, generatedAt: new Date(), createdAt: new Date(), updatedAt: new Date() });
  return c.json({ id: rid }, 201);
});

v1.put("/influencers/:id/reports/:reportId", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const body = await c.req.json();
  await db.update(schema.influencerReport).set({ ...body, updatedAt: new Date() }).where(eq(schema.influencerReport.id, c.req.param("reportId")));
  return c.json({ ok: true });
});

v1.delete("/influencers/:id/reports/:reportId", requireScope("write"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  await db.delete(schema.influencerReport).where(eq(schema.influencerReport.id, c.req.param("reportId")));
  return c.json({ ok: true });
});

// All posts across influencers (for global views)
v1.get("/influencer-posts", requireScope("read"), async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const { legalClassification, reviewStatus, platform, page = "1", limit = "50" } = c.req.query();
  const pg = paginate(null, Number(page), Number(limit));
  const conds: ReturnType<typeof eq>[] = [];
  if (legalClassification) conds.push(eq(schema.influencerPost.legalClassification, legalClassification as typeof schema.influencerPost.legalClassification._.data));
  if (reviewStatus) conds.push(eq(schema.influencerPost.reviewStatus, reviewStatus as typeof schema.influencerPost.reviewStatus._.data));
  if (platform) conds.push(eq(schema.influencerPost.platform, platform as typeof schema.influencerPost.platform._.data));
  const [data, totals] = await Promise.all([
    db.select().from(schema.influencerPost).where(conds.length ? and(...conds) : undefined).orderBy(desc(schema.influencerPost.publishedAt)).limit(pg.limit).offset(pg.offset),
    db.select({ count: count() }).from(schema.influencerPost).where(conds.length ? and(...conds) : undefined),
  ]);
  return c.json(paginatedResponse(data, totals[0].count, pg.page, pg.limit));
});

export default v1;
