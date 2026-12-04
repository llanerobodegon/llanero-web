import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getPanelStaff } from "@/lib/supabase/admin-access"
import { OrderAlertsCard } from "@/src/components/settings/order-alerts-card"

export const metadata: Metadata = { title: "Avisos de pedidos" }

export default async function OrderAlertsPage() {
  const staff = await getPanelStaff()
  if (!staff) redirect("/auth")

  return (
    <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-4 py-[50px]">
      <h1 className="text-2xl font-semibold">Avisos de pedidos</h1>
      <OrderAlertsCard />
    </div>
  )
}
