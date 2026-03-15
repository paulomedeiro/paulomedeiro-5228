import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  basePath: "/api/auth",
});

export type UserRole = "SUPERADMIN" | "ADMIN" | "ANALISTA" | "OPERADOR" | "VISUALIZADOR";

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPERADMIN: "General",
  ADMIN: "Coronel",
  ANALISTA: "Major",
  OPERADOR: "Sargento",
  VISUALIZADOR: "Cabo",
};

export const ROLE_COLORS: Record<UserRole, string> = {
  SUPERADMIN: "text-red-400",
  ADMIN: "text-amber-400",
  ANALISTA: "text-blue-400",
  OPERADOR: "text-green-400",
  VISUALIZADOR: "text-gray-400",
};

export const canWrite = (role?: string) =>
  ["SUPERADMIN", "ADMIN", "OPERADOR", "ANALISTA"].includes(role ?? "");

export const isAdmin = (role?: string) =>
  ["SUPERADMIN", "ADMIN"].includes(role ?? "");

export const isSuperAdmin = (role?: string) => role === "SUPERADMIN";
