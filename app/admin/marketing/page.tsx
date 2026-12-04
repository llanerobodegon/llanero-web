import { Metadata } from "next";
import { MarketingContent } from "@/src/components/marketing/marketing-content";
import { redirect } from "next/navigation";
import { getActiveStaff } from "@/lib/supabase/admin-access";

export const metadata: Metadata = {
  title: "Marketing",
};

export default async function MarketingPage() {
  const staff = await getActiveStaff();
  if (!staff) redirect("/admin");
  return <MarketingContent isAdmin={staff.isAdmin} />;
}
