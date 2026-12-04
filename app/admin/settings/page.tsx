import { Metadata } from "next"
import { redirect } from "next/navigation"
import { SettingsContent } from "@/src/components/settings/settings-content"
import { getPanelStaff } from "@/lib/supabase/admin-access"

export const metadata: Metadata = {
  title: "Configuración",
}

export default async function SettingsPage() {
  const staff = await getPanelStaff()
  if (!staff) redirect("/auth")
  if (staff.role === "seller") redirect("/admin/order-alerts")
  return <SettingsContent canManageSchedule={staff.isAdmin} />
}
