"use client"

import { parsePanelRole, type PanelRole } from "@/lib/supabase/panel-role"

import * as React from "react"
import { useEffect, useState } from "react"
import { Bell, Package, Building2, CreditCard, Users, Truck, UserRound, ShoppingBag, LayoutDashboard, Megaphone, Activity, FileBarChart } from "lucide-react"

import { NavMain } from "@/components/nav-main"
import { NavUser } from "@/components/nav-user"
import { TeamSwitcher } from "@/components/team-switcher"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar"
import { createClient } from "@/lib/supabase/client"

const allNavItems = [
  {
    title: "Dashboard",
    url: "/admin/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Pedidos",
    url: "/admin/orders",
    icon: ShoppingBag,
  },
  {
    title: "Productos",
    url: "/admin/products",
    icon: Package,
    items: [
      {
        title: "Stock",
        url: "/admin/stock",
      },
      {
        title: "Almacén",
        url: "/admin/storehouse",
      },
      {
        title: "Auditoría de catálogo",
        url: "/admin/catalog-audit",
      },
      {
        title: "Categorías",
        url: "/admin/categories",
      },
      {
        title: "Subcategorías",
        url: "/admin/subcategories",
      },
    ],
  },
  {
    title: "Bodegones",
    url: "/admin/warehouses",
    icon: Building2,
  },
  {
    title: "Métodos de Pago",
    url: "/admin/payment-methods",
    icon: CreditCard,
  },
  {
    title: "Equipo",
    url: "/admin/team",
    icon: Users,
  },
  {
    title: "Repartidores",
    url: "/admin/delivery",
    icon: Truck,
  },
  {
    title: "Clientes",
    url: "/admin/customers",
    icon: UserRound,
  },
  {
    title: "Marketing",
    url: "/admin/marketing",
    icon: Megaphone,
  },
  {
    title: "Ver actividades de la app",
    url: "/admin/app-activity",
    icon: Activity,
  },
  {
    title: "Reportes",
    url: "/admin/reports",
    icon: FileBarChart,
  },
]

// Items hidden for manager role
const managerHiddenItems = ["Bodegones", "Equipo", "Clientes", "Marketing", "Ver actividades de la app"]
// Subitems hidden for manager role
const managerHiddenSubItems = ["Categorías", "Subcategorías"]

function getNavItemsForRole(role: PanelRole | null) {
  if (role === "admin") return allNavItems
  if (role === "seller") return [
    ...allNavItems.filter((item) => item.url === "/admin/orders"),
    { title: "Avisos de pedidos", url: "/admin/order-alerts", icon: Bell },
  ]
  if (role !== "manager") return []

  // Manager: filtered access
  return allNavItems
    .filter((item) => !managerHiddenItems.includes(item.title))
    .map((item) => {
      if (!item.items) return item
      return {
        ...item,
        items: item.items.filter((sub) => !managerHiddenSubItems.includes(sub.title)),
      }
    })
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const [user, setUser] = useState<{ name: string; email: string }>({
    name: "Usuario",
    email: "",
  })
  const [role, setRole] = useState<PanelRole | null>(null)

  useEffect(() => {
    const supabase = createClient()

    const getUser = async () => {
      const { data: { user: authUser } } = await supabase.auth.getUser()
      if (authUser) {
        setUser({
          name: authUser.user_metadata?.name || authUser.email?.split("@")[0] || "Usuario",
          email: authUser.email || "",
        })

        const { data } = await supabase.rpc("admin_panel_role")
        setRole(parsePanelRole(data))
      }
    }

    getUser()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser({
          name: session.user.user_metadata?.name || session.user.email?.split("@")[0] || "Usuario",
          email: session.user.email || "",
        })
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const navItems = getNavItemsForRole(role)

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <TeamSwitcher />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={navItems} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} role={role} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
