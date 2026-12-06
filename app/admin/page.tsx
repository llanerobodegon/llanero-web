import { redirect } from "next/navigation";
import { parseAdminOrderId } from "@/src/lib/admin-order-link";

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ pedido?: string | string[] }>;
}) {
  const { pedido } = await searchParams;
  const orderId = parseAdminOrderId(pedido);
  redirect(orderId ? `/admin/orders?pedido=${orderId}` : "/admin/orders");
}
