import { redirect } from "next/navigation"
import { getPanelStaff } from "@/lib/supabase/admin-access"
import { CustomersContent } from "@/src/components/customers/customers-content"

export const metadata = { title: "Clientes" }

export default async function CustomersPage() {
  const staff = await getPanelStaff()
  if (!staff?.isAdmin) redirect("/admin")
  return <CustomersContent />
}
