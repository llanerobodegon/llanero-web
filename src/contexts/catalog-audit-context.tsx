"use client"

import { createContext, useContext, useState, type ReactNode } from "react"
import type { readProfit } from "@/src/services/catalog-audit-files"

type AuditInput = { filename: string; report: Awaited<ReturnType<typeof readProfit>> }
const CatalogAuditContext = createContext<Map<string, AuditInput> | null>(null)

export function CatalogAuditProvider({ children }: { children: ReactNode }) {
  const [inputs] = useState(() => new Map<string, AuditInput>())
  return <CatalogAuditContext.Provider value={inputs}>{children}</CatalogAuditContext.Provider>
}

export function useCatalogAuditInputs() {
  const inputs = useContext(CatalogAuditContext)
  if (!inputs) throw new Error("CatalogAuditProvider is required")
  return inputs
}
