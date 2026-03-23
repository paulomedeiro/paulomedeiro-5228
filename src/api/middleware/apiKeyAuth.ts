import { createMiddleware } from "hono/factory";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import * as schema from "../database/schema";

// SHA-256 using Web Crypto API (available in Cloudflare Workers)
async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
}

export type ApiKeyScopes = "read" | "write" | "admin";

export const apiKeyAuth = createMiddleware(async (c, next) => {
  const apiKeyHeader = c.req.header("X-API-Key") || c.req.header("Authorization")?.replace("Bearer ", "");

  if (!apiKeyHeader) {
    return c.json({ error: "API Key obrigatória. Envie via header X-API-Key ou Authorization: Bearer <key>." }, 401);
  }

  const db = drizzle(c.env.DB, { schema });
  const hash = await sha256(apiKeyHeader);

  const [keyRow] = await db
    .select()
    .from(schema.apiKey)
    .where(eq(schema.apiKey.keyHash, hash));

  if (!keyRow) {
    return c.json({ error: "API Key inválida." }, 401);
  }
  if (!keyRow.isActive) {
    return c.json({ error: "API Key revogada." }, 403);
  }
  if (keyRow.expiresAt && keyRow.expiresAt < new Date()) {
    return c.json({ error: "API Key expirada." }, 403);
  }

  // Update lastUsedAt asynchronously (fire and forget)
  (c as any).executionCtx?.waitUntil?.(
    db.update(schema.apiKey).set({ lastUsedAt: new Date() }).where(eq(schema.apiKey.id, keyRow.id))
  );

  // Set context — reuse the "user" variable but mark as API key auth
  if (keyRow.userId) {
    const [u] = await db.select().from(schema.user).where(eq(schema.user.id, keyRow.userId));
    c.set("user", u ?? null);
  } else {
    c.set("user", null);
  }
  c.set("session", null);
  // Store scopes in a custom header for downstream checks
  c.set("apiKeyScopes", JSON.parse(keyRow.scopes || '["read"]') as ApiKeyScopes[]);
  c.set("apiKeyId", keyRow.id);

  return next();
});

export const requireScope = (scope: ApiKeyScopes) =>
  createMiddleware(async (c, next) => {
    const scopes = c.get("apiKeyScopes") as ApiKeyScopes[] | undefined;
    if (!scopes) return c.json({ error: "Autenticação inválida." }, 401);

    const allowed = scopes.includes("admin") || scopes.includes(scope) ||
      (scope === "read" && (scopes.includes("write") || scopes.includes("read")));
    if (!allowed) {
      return c.json({ error: `Escopo insuficiente. Necessário: '${scope}'.` }, 403);
    }
    return next();
  });
