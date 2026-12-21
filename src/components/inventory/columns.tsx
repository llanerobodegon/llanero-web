"use client"

import Image from "next/image"
import { ColumnDef } from "@tanstack/react-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MoreVertical, ImageIcon, Pencil, Trash2 } from "lucide-react"

export interface ProductItem {
  id: string
  name: string
  imageUrls: string[]
  sku: string | null
  barcode: string | null
  price: number
  isActive: boolean
  isAvailableInWarehouse?: boolean
  category: {
    id: string
    name: string
  } | null
  subcategory: {
    id: string
    name: string
  } | null
}

const bolivars = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

interface ColumnsProps {
  bcvRate?: number | null
  onEdit: (item: ProductItem) => void
  onDelete: (item: ProductItem) => void
  showStatus?: boolean
}

export function getColumns({ onEdit, onDelete, bcvRate, showStatus = true }: ColumnsProps): ColumnDef<ProductItem>[] {
  return [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Seleccionar todos"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Seleccionar fila"
        />
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: "name",
      header: "Producto",
      cell: ({ row }) => {
        const item = row.original
        const imageUrl = item.imageUrls?.[0]
        const isValidUrl = imageUrl && (imageUrl.startsWith("http://") || imageUrl.startsWith("https://") || imageUrl.startsWith("/"))
        return (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onEdit(item)}
              aria-label={`Editar ${item.name}`}
              className="relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg bg-muted hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isValidUrl ? (
                <Image
                  src={imageUrl}
                  alt=""
                  fill
                  className="object-cover"
                />
              ) : (
                <ImageIcon className="h-4 w-4 text-muted-foreground" />
              )}
            </button>
            <div>
              <span className="font-medium">{item.name}</span>
              {item.sku && (
                <p className="text-xs text-muted-foreground">SKU: {item.sku}</p>
              )}
            </div>
          </div>
        )
      },
    },
    {
      accessorKey: "category",
      header: "Categoría",
      cell: ({ row }) => {
        const category = row.original.category
        return (
          <span className="text-muted-foreground">
            {category?.name ?? "Sin categoría"}
          </span>
        )
      },
    },
    {
      accessorKey: "subcategory",
      header: "Subcategoría",
      cell: ({ row }) => {
        const subcategory = row.original.subcategory
        return (
          <span className="text-muted-foreground">
            {subcategory?.name ?? "-"}
          </span>
        )
      },
    },
    {
      accessorKey: "price",
      header: "Precio",
      cell: ({ row }) => {
        const price = row.original.price
        return <span className="font-medium">${price.toFixed(2)}</span>
      },
    },
    ...(bcvRate === undefined ? [] : [{
      id: "priceBcv",
      header: "Precio BCV",
      cell: ({ row }: { row: { original: ProductItem } }) => bcvRate === null
        ? <span className="text-muted-foreground" title="Tasa BCV no disponible">—</span>
        : <span className="whitespace-nowrap font-medium tabular-nums" title={`1 USD = ${bcvRate.toLocaleString("es-VE", { maximumFractionDigits: 10 })} Bs`}>
            {bolivars.format(row.original.price * bcvRate)} Bs
          </span>,
    }]),
    ...(showStatus ? [{
      accessorKey: "isActive",
      header: "Estado",
      cell: ({ row }: { row: { original: ProductItem } }) => {
        const { isActive, isAvailableInWarehouse } = row.original
        const unavailable = isActive && isAvailableInWarehouse === false
        const state = unavailable ? "No disponible en este bodegón" : isActive ? "Activo" : "Inactivo"
        return (
          <Badge
            variant="outline"
            className="bg-transparent border-gray-300 text-gray-700 font-normal"
          >
            <span className={`h-2 w-2 rounded-full ${unavailable ? "bg-amber-500" : isActive ? "bg-green-500" : "bg-gray-400"}`} />
            {state}
          </Badge>
        )
      },
    }] : []),
    {
      id: "actions",
      header: () => <div className="text-right"></div>,
      cell: ({ row }) => {
        const item = row.original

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
                <DropdownMenuItem onClick={() => onEdit(item)}>
                  <Pencil className="h-4 w-4" />
                  Editar
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onDelete(item)}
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
