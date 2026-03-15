import { createMiddleware } from "hono/factory";
import { createAuth } from "../auth";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import * as schema from "../database/schema";

const getBaseURL = (request: Request) => {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
};

export const authMiddleware = createMiddleware(async (c, next) => {
  // Skip auth middleware for auth routes
  if (c.req.path.startsWith("/api/auth/") || c.req.path.includes("/auth/")) return next();
  const auth = createAuth(c.env, getBaseURL(c.req.raw));
  const sessionData = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
  if (!sessionData) {
    c.set("user", null);
    c.set("session", null);
    return next();
  }
  // Busca role e active diretamente do banco (Better Auth não expõe campos extras por padrão)
  const db = drizzle(c.env.DB, { schema });
  const [fullUser] = await db.select().from(schema.user).where(eq(schema.user.id, sessionData.user.id));
  c.set("user", fullUser ?? sessionData.user);
  c.set("session", sessionData.session);
  return next();
});

export const authenticatedOnly = createMiddleware(async (c, next) => {
  const sessionData = c.get("session");
  if (!sessionData) {
    return c.json({ message: "Acesso não autorizado" }, 401);
  }
  return next();
});

export const rolesRequired = (...roles: string[]) =>
  createMiddleware(async (c, next) => {
    const u = c.get("user") as { role?: string } | null;
    if (!u || !roles.includes(u.role ?? "")) {
      return c.json({ message: "Permissão insuficiente" }, 403);
    }
    return next();
  });
