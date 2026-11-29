"use client";
// Usuario actual para las reglas centrales de acceso (lib/access.ts).
// undefined = sin capa de seguridad montada; si la capa existe pero no hay sesión, se trata como "Solo lectura".
import { useAuthOptional } from "./auth";
import type { Viewer } from "@/lib/access";

export function useViewer(): Viewer | undefined {
  const auth = useAuthOptional();
  if (!auth) return undefined;
  return auth.user ?? { role: "viewer", projects: ["__ninguno__"] };
}
