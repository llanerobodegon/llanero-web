import { Metadata } from "next"
import { redirect } from "next/navigation"
import { OrdersContent } from "@/src/components/orders/orders-content"
import { parseAdminOrderId } from "@/src/lib/admin-order-link"
import { getPanelStaff } from "@/lib/supabase/admin-access"

export const metadata: Metadata = {
  title: "Pedidos",
}

export default async function OrdersPage({ searchParams }: {
  searchParams: Promise<{ pedido?: string | string[] }>
}) {
  const [{ pedido }, staff] = await Promise.all([searchParams, getPanelStaff()])
  if (!staff) redirect("/auth")
  const orderId = parseAdminOrderId(pedido)
  return <OrdersContent admin={staff.isAdmin} key={orderId} initialOrderId={orderId} seller={staff.role === "seller"} />
}
