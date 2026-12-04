import { Metadata } from "next"
import { redirect } from "next/navigation"
import { SettingsContent } from "@/src/components/settings/settings-content"
import { OrderAlertsCard } from "@/src/components/settings/order-alerts-card"
import { getPanelStaff } from "@/lib/supabase/admin-access"

export const metadata: Metadata = {
  title: "Configuración",
}

export default async function SettingsPage() {
  const staff = await getPanelStaff()
  if (!staff) redirect("/auth")
  if (staff.role === "seller") {
    return (
      <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-4 py-[50px]">
        <h1 className="text-2xl font-semibold">Avisos de pedidos</h1>
        <OrderAlertsCard />
      </div>
    )
  }
  return <SettingsContent />
}
