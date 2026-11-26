"use client"

import { useState } from "react"
import { toast } from "sonner"
import type { Product } from "@/src/services/product.service"

function downloadProductsCsv(products: Product[], filePrefix: string) {
  const headers = ["Nombre", "Descripción", "SKU", "Código de barras", "Precio", "Categoría", "Subcategoría", "Estado", "Imágenes"]

  const csvRows = [
    headers.join(","),
    ...products.map((product) => {
      // Ensure imageUrls is an array of strings
      let imageUrlsArray: string[] = []
      if (Array.isArray(product.imageUrls)) {
        imageUrlsArray = product.imageUrls.map((url) => {
          // If url is a JSON string array, parse it
          if (typeof url === "string" && url.startsWith("[")) {
            try {
              const parsed = JSON.parse(url)
              return Array.isArray(parsed) ? parsed[0] : url
            } catch {
              return url
            }
          }
          return url
        })
      }

      const row = [
        `"${product.name.replace(/"/g, '""')}"`,
        product.description ? `"${product.description.replace(/"/g, '""')}"` : "",
        product.sku ? `"${product.sku}"` : "",
        product.barcode ? `"${product.barcode}"` : "",
        product.price.toFixed(2),
        product.category?.name ? `"${product.category.name}"` : "",
        product.subcategory?.name ? `"${product.subcategory.name}"` : "",
        product.isActive ? "Activo" : "Inactivo",
        imageUrlsArray.length > 0 ? `"${imageUrlsArray.join("|")}"` : "",
      ]
      return row.join(",")
    }),
  ]

  const csvContent = csvRows.join("\n")
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.setAttribute("href", url)
  link.setAttribute("download", `${filePrefix}_${new Date().toISOString().split("T")[0]}.csv`)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function useProductCsvExport(loadProducts: () => Promise<Product[]>, filePrefix: string) {
  const [isExporting, setIsExporting] = useState(false)

  const handleExportCSV = async () => {
    if (isExporting) return
    setIsExporting(true)
    const toastId = toast.loading("Exportando…")

    try {
      const products = await loadProducts()
      if (products.length === 0) {
        toast.info("No hay productos para exportar", { id: toastId })
        return
      }

      downloadProductsCsv(products, filePrefix)
      toast.success(`Productos exportados: ${products.length}`, { id: toastId })
    } catch {
      toast.error("No se pudo exportar el CSV. Intenta de nuevo.", { id: toastId })
    } finally {
      setIsExporting(false)
    }
  }

  return { handleExportCSV, isExporting }
}
