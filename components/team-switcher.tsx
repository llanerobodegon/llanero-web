"use client"

import { Check, ChevronsUpDown, Store, LayoutGrid } from "lucide-react"
import Image from "next/image"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { useWarehouseContext } from "@/src/contexts/warehouse-context"
import { Skeleton } from "@/components/ui/skeleton"

export function TeamSwitcher() {
  const { isMobile, setOpenMobile } = useSidebar()
  const { warehouses, selectedWarehouse, setSelectedWarehouse, isLoading } = useWarehouseContext()
  const selectWarehouse = (warehouse: typeof selectedWarehouse) => {
    setSelectedWarehouse(warehouse)
    if (isMobile) setOpenMobile(false)
  }

  if (isLoading) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <div className="flex items-center gap-2 px-2 py-1.5">
            <Skeleton className="size-8 rounded-lg" />
            <div className="flex-1 space-y-1">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  const warehouseDetails = warehouses.find(warehouse => warehouse.id === selectedWarehouse?.id) ?? selectedWarehouse
  const logoUrl = warehouseDetails?.logoUrl
  const currentWarehouse = (
    <>
      <div className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
        {logoUrl ? (
          <Image src={logoUrl} alt="" fill sizes="32px" className="bg-white object-contain" />
        ) : selectedWarehouse ? <Store className="size-4" /> : <LayoutGrid className="size-4" />}
      </div>
      <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
        <span className="truncate font-medium">{selectedWarehouse?.name || "Todos los bodegones"}</span>
        <span className="truncate text-xs">{selectedWarehouse ? "Bodegón" : "Vista global"}</span>
      </div>
      <ChevronsUpDown className="ml-auto" />
    </>
  )
  const choices = [
    ...(warehouses.length > 1 ? [{ warehouse: null, label: "Todos los bodegones" }] : []),
    ...warehouses.map((warehouse) => ({ warehouse, label: warehouse.name })),
  ]

  if (isMobile) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <Collapsible>
            <CollapsibleTrigger asChild>
              <SidebarMenuButton size="lg" aria-label={`Seleccionar bodegón. ${selectedWarehouse?.name ?? "Vista global"}`}>
                {currentWarehouse}
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-1 max-h-[min(38dvh,18rem)] overflow-y-auto overscroll-contain">
              {choices.map(({ warehouse, label }) => {
                const selected = (warehouse?.id ?? null) === (selectedWarehouse?.id ?? null)
                return (
                  <SidebarMenuButton key={warehouse?.id ?? "all"} type="button" isActive={selected}
                    aria-pressed={selected} className="min-h-11" onClick={() => selectWarehouse(warehouse)}>
                    {warehouse ? <Store /> : <LayoutGrid />}
                    <span>{label}</span>
                    {selected && <Check className="ml-auto" aria-hidden />}
                  </SidebarMenuButton>
                )
              })}
              {choices.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">Sin bodegones asignados</p>}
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
              {currentWarehouse}
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            align="start"
            side="right"
            sideOffset={4}
          >
            {warehouses.length > 1 && (
              <DropdownMenuItem
                onSelect={() => selectWarehouse(null)}
                className="gap-2 p-2 cursor-pointer"
              >
                <div className="flex size-6 items-center justify-center rounded-md border">
                  <LayoutGrid className="size-3.5 shrink-0" />
                </div>
                Todos los bodegones
              </DropdownMenuItem>
            )}
            <DropdownMenuLabel className="text-muted-foreground text-xs">
              Bodegones
            </DropdownMenuLabel>
            {warehouses.map((warehouse) => (
              <DropdownMenuItem
                key={warehouse.id}
                onSelect={() => selectWarehouse(warehouse)}
                className="gap-2 p-2 cursor-pointer"
              >
                <div className="flex size-6 items-center justify-center rounded-md border">
                  <Store className="size-3.5 shrink-0" />
                </div>
                {warehouse.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
