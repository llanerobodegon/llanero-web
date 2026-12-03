import { Metadata } from "next"
import { OrdersContent } from "@/src/components/orders/orders-content"
import { parseAdminOrderId } from "@/src/lib/admin-order-link"

export const metadata: Metadata = {
  title: "Pedidos",
}

export default async function OrdersPage({ searchParams }: {
  searchParams: Promise<{ pedido?: string | string[] }>
}) {
  const { pedido } = await searchParams
  const orderId = parseAdminOrderId(pedido)
  return <OrdersContent key={orderId} initialOrderId={orderId} />
}
