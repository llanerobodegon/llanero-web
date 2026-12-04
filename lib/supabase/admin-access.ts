import { createClient } from "./server"
import { parsePanelRole } from "./panel-role"

export async function getPanelStaff() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data } = await supabase.rpc("admin_panel_role")
  const role = parsePanelRole(data)
  if (!role) return null

  return { user, supabase, role, isAdmin: role === "admin" }
}

export async function getActiveStaff() {
  const staff = await getPanelStaff()
  return staff?.role === "seller" ? null : staff
}
