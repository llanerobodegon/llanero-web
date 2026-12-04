"use client"

import { useRouter } from "next/navigation"
import Link from "next/link"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  ChevronsUpDown,
  LogOut,
  Settings,
  User,
  Store,
} from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { authService } from "@/src/services/auth.service"
import type { PanelRole } from "@/lib/supabase/panel-role"

export function NavUser({
  user,
  role,
}: {
  user: {
    name: string
    email: string
  }
  role: PanelRole | null
}) {
  const { isMobile, setOpenMobile } = useSidebar()
  const router = useRouter()
  const closeMobileMenu = () => {
    if (isMobile) setOpenMobile(false)
  }

  const handleLogout = async () => {
    await authService.logout()
    closeMobileMenu()
    router.push("/auth")
    router.refresh()
  }

  const userLabel = (
    <>
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-sidebar-primary-foreground">
        <User className="size-4" />
      </div>
      <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{user.name}</span>
        <span className="truncate text-xs">{user.email}</span>
      </div>
      <ChevronsUpDown className="ml-auto size-4" />
    </>
  )
  const canManageStore = role === "admin" || role === "manager"

  if (isMobile) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <Collapsible>
            <CollapsibleTrigger asChild>
              <SidebarMenuButton size="lg" aria-label="Opciones de cuenta">
                {userLabel}
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-1">
              {canManageStore && (
                <SidebarMenuButton asChild className="min-h-11">
                  <Link href="/admin/settings" onClick={closeMobileMenu}><Store /> Configuración de tienda</Link>
                </SidebarMenuButton>
              )}
              <SidebarMenuButton asChild className="min-h-11">
                <Link href="/admin/account" onClick={closeMobileMenu}><Settings /> Configuración de cuenta</Link>
              </SidebarMenuButton>
              <SidebarMenuButton type="button" className="min-h-11" onClick={handleLogout}>
                <LogOut /> Cerrar sesión
              </SidebarMenuButton>
            </CollapsibleContent>
          </Collapsible>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground cursor-pointer"
            >
              {userLabel}
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side="right"
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sidebar-primary text-sidebar-primary-foreground">
                  <User className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user.name}</span>
                  <span className="truncate text-xs">{user.email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {canManageStore && (
              <DropdownMenuItem asChild className="cursor-pointer">
                <Link href="/admin/settings" onNavigate={closeMobileMenu}>
                  <Store />
                  Configuración de tienda
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href="/admin/account" onNavigate={closeMobileMenu}>
                <Settings />
                Configuración de cuenta
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="cursor-pointer">
              <LogOut />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
