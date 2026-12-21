"use client"

import { createClient } from "@/lib/supabase/client"

const supabase = createClient()

export interface Customer {
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string
  createdAt: string
  version: string
}

export type CustomerFilter = { warehouse: string | null; search: string; archived: boolean }
export type ExportedCustomer = Pick<Customer,"id" | "version">

async function list(filter: CustomerFilter, offset: number, limit: number) {
  const { data, error } = await supabase.rpc("customer_directory", {
    p_warehouse: filter.warehouse, p_search: filter.search, p_archive: filter.archived,
    p_offset: offset, p_limit: limit,
  })
  if (error || !Array.isArray(data?.data)) throw new Error("No se pudo consultar la lista de clientes.")
  return data as { data: Customer[]; totalCount: number }
}

async function exportExcel(filter: CustomerFilter) {
  // Un solo conjunto de resultados evita saltos entre páginas si hay registros nuevos.
  const { data, totalCount } = await list(filter, 0, 0)
  if (!totalCount || data.length !== totalCount) throw new Error("Exportación incompleta")
  const { Workbook } = await import("exceljs")
  const workbook = new Workbook()
  const sheet = workbook.addWorksheet("Clientes", { views: [{ state: "frozen", ySplit: 1 }] })
  sheet.columns = [
    { header: "Nombre", width: 36 }, { header: "Correo", width: 44 },
    { header: "Teléfono", width: 21 }, { header: "Fecha de registro", width: 24 },
  ]
  sheet.getColumn(3).numFmt = "@"
  const date = new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", dateStyle: "short" })
  for (const c of data) {
    sheet.addRow([getFullName(c), c.email, c.phone, date.format(new Date(c.createdAt))])
  }
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } }
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF790020" } }
  sheet.autoFilter = "A1:D1"
  const link = document.createElement("a")
  link.download = "clientes-" + (filter.archived ? "archivados-" : "") + new Date().toISOString().replace(/[:.]/g,"-") + ".xlsx"
  link.href = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  return data.map(({id, version}) => ({id, version}))
}

async function archive(batch: ExportedCustomer[], confirmation: string) {
  const { data, error } = await supabase.rpc("archive_exported_customers", {
    p_export: batch, p_confirmation: confirmation,
  })
  if (error || typeof data !== "number") throw new Error("No se pudo archivar la lista.")
  return data
}

export const customersService = { list, exportExcel, archive }

export function getFullName(customer: Customer): string {
  return `${customer.firstName} ${customer.lastName}`.trim() || customer.email.split("@")[0]
}

export function getInitials(customer: Customer): string {
  const first = customer.firstName?.[0] || customer.email?.[0] || ""
  const last = customer.lastName?.[0] || ""
  return (first + last).toUpperCase() || "?"
}

export function formatDate(dateString: string): string {
  const date = new Date(dateString)
  return date.toLocaleDateString("es-VE", {
    timeZone: "America/Caracas",
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}
