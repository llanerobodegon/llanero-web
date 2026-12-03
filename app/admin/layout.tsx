import { AppSidebar } from "@/components/app-sidebar"
import { AdminHeader } from "@/components/admin-header"
import {
  SidebarInset,
  SidebarProvider,
} from "@/components/ui/sidebar"
import { BreadcrumbProvider } from "@/src/contexts/breadcrumb-context"
import { WarehouseProvider } from "@/src/contexts/warehouse-context"
import { NotificationsProvider } from "@/src/contexts/notifications-context"
import { CatalogAuditProvider } from "@/src/contexts/catalog-audit-context"
import type { Metadata } from "next"

export const metadata: Metadata = { manifest: "/llanero-admin.webmanifest" }

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <WarehouseProvider>
      <BreadcrumbProvider>
        <NotificationsProvider>
          <SidebarProvider>
            <AppSidebar />
            <SidebarInset className="flex flex-col h-screen overflow-hidden">
              <AdminHeader />
              <main className="flex-1 overflow-y-auto">
                <CatalogAuditProvider>{children}</CatalogAuditProvider>
              </main>
            </SidebarInset>
          </SidebarProvider>
        </NotificationsProvider>
      </BreadcrumbProvider>
    </WarehouseProvider>
  )
}
