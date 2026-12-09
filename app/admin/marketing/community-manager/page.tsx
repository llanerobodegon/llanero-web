import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { getActiveStaff } from "@/lib/supabase/admin-access"
import { CommunityManager } from "@/src/components/marketing/community-manager/community-manager"

export const metadata: Metadata = { title: "Community Manager" }

export default async function CommunityManagerPage() {
  const staff = await getActiveStaff()
  if (!staff?.isAdmin) redirect("/admin")

  return <CommunityManager />
}
