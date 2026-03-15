import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./database/schema";

export const createAuth = (env: Env, baseURL: string) => {
  const db = drizzle(env.DB, { schema });
  return betterAuth({
    database: drizzleAdapter(db, { provider: "sqlite" }),
    emailAndPassword: { enabled: true },
    secret: env.BETTER_AUTH_SECRET || "politikos-secret-2026-eleicoes-br",
    baseURL,
    trustedOrigins: async (request) => {
      const origin = request?.headers.get("origin");
      if (origin) return [origin];
      return [];
    },
  });
};

// For CLI schema generation
export const auth = createAuth(
  { DB: {} as D1Database, BETTER_AUTH_SECRET: "dev" } as Env,
  "http://localhost:7135/api/auth"
);
