import { Metadata } from "next";
import { WarehousesContent } from "@/src/components/warehouses/warehouses-content";
import { getPanelStaff } from "@/lib/supabase/admin-access";

export const metadata: Metadata = {
  title: "Bodegones",
};

export default async function WarehousesPage() {
  const staff = await getPanelStaff();
  return <WarehousesContent canConfigureDelivery={staff?.isAdmin === true} />;
}
