import { Metadata } from "next"
import { redirect } from "next/navigation"
import { getPanelStaff } from "@/lib/supabase/admin-access"
import { BankAccountsContent } from "@/src/components/payment-methods/bank-accounts-content"

export const metadata: Metadata = {
  title: "Métodos de Pago",
}

export default async function PaymentMethodsPage() {
  const staff = await getPanelStaff()
  if (!staff) redirect("/auth")
  if (staff.role === "seller") redirect("/admin/order-alerts")
  return <BankAccountsContent isAdmin={staff.isAdmin} />
}
