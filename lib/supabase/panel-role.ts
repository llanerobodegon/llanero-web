export type PanelRole = "admin" | "manager" | "seller"

export function parsePanelRole(value: unknown): PanelRole | null {
  return value === "admin" || value === "manager" || value === "seller" ? value : null
}
