"use client"

import { ColumnDef } from "@tanstack/react-table"
import Image from "next/image"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MoreVertical, Package, Store, Pencil, Trash2 } from "lucide-react"
import { WarehouseWithProductCount } from "@/src/viewmodels/useWarehousesViewModel"

const deliveryAmount = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

interface ColumnsProps {
  onEdit: (warehouse: WarehouseWithProductCount) => void
  onDelete: (warehouse: WarehouseWithProductCount) => void
  onViewProducts: (warehouse: WarehouseWithProductCount) => void
  deliveryRates: Record<string, number[]>
}

export function getColumns({ onEdit, onDelete, onViewProducts, deliveryRates }: ColumnsProps): ColumnDef<WarehouseWithProductCount>[] {
  return [
    {
      accessorKey: "name",
      header: "Nombre",
      cell: ({ row }) => {
        const name = row.getValue("name") as string
        const { address, logoUrl } = row.original
        return (
          <div className="flex items-center gap-3">
            <div className="relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10">
              {logoUrl ? (
                <Image src={logoUrl} alt="" fill sizes="36px" className="bg-white object-contain" />
              ) : (
                <Store className="h-4 w-4 text-primary" />
              )}
            </div>
            <div className="flex flex-col">
              <span className="font-medium">{name}</span>
              {address && (
                <span className="text-xs text-muted-foreground">{address}</span>
              )}
            </div>
          </div>
        )
      },
    },
    {
      accessorKey: "productCount",
      header: "Productos",
      cell: ({ row }) => {
        const count = row.original.productCount
        const warehouse = row.original
        return (
          <button
            onClick={() => onViewProducts(warehouse)}
            className="flex items-center gap-2 hover:bg-muted px-2 py-1 rounded-md transition-colors cursor-pointer"
          >
            <Package className="h-4 w-4 text-muted-foreground" />
            <span>{count}</span>
          </button>
        )
      },
    },
    {
      accessorKey: "deliveryFee",
      header: "Delivery",
      cell: ({ row }) => {
        const { id, deliveryFee, returnDeliveryFee } = row.original
        const rates = deliveryRates[id]
        const lines: { label: string; price: number | string }[] = rates?.length === 2
          ? [
              { label: "Delivery corto", price: rates[0] },
              { label: "Delivery largo", price: rates[1] },
            ]
          : rates?.length
            ? [{ label: "Por zonas", price: rates.map(rate => deliveryAmount.format(rate)).join(" / ") }]
            : [{ label: "Tarifa fija", price: deliveryFee }]
        if (returnDeliveryFee > 0) lines.push({ label: "Retorno de caja", price: returnDeliveryFee })

        return (
          <dl className="grid w-fit grid-cols-[auto_auto] gap-x-3 gap-y-1 whitespace-nowrap text-xs">
            {lines.map(({ label, price }) => (
              <div className="contents" key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium tabular-nums">
                  US$ {typeof price === "number" ? deliveryAmount.format(price) : price}
                </dd>
              </div>
            ))}
          </dl>
        )
      },
    },
    {
      accessorKey: "isOpen",
      header: "Estado",
      cell: ({ row }) => {
        const isOpen = row.original.isOpen
        return (
          <Badge
            variant="outline"
            className="bg-transparent border-gray-300 text-gray-700 font-normal"
          >
            <span className={`h-2 w-2 rounded-full ${isOpen ? "bg-green-500" : "bg-gray-400"}`} />
            {isOpen ? "Abierto" : "Cerrado"}
          </Badge>
        )
      },
    },
    {
      id: "actions",
      header: () => <div className="text-right"></div>,
      cell: ({ row }) => {
        const warehouse = row.original

        return (
          <div className="text-right">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 cursor-pointer">
                  <MoreVertical className="h-4 w-4" />
                  <span className="sr-only">Abrir menú</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onEdit(warehouse)}>
                  <Pencil className="h-4 w-4" />
                  Editar
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onDelete(warehouse)}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                  Eliminar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )
      },
    },
  ]
}
