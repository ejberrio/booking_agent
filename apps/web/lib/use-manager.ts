"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ConnectionInfo } from "@/lib/types";

const NAMES = { beds24: "Beds24", hostex: "Hostex" } as const;

export const managerName = (c?: Pick<ConnectionInfo, "provider">) => NAMES[c?.provider ?? "beds24"];

/** Nombre del Channel Manager de la cuenta (feature 064), para los textos que lo mencionan. */
export function useManagerName(): string {
  const q = useQuery({ queryKey: ["connection"], queryFn: api.connection, staleTime: 5 * 60_000, retry: false });
  return managerName(q.data);
}
