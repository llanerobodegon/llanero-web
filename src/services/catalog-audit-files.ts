import type { CatalogEntry } from "./catalog-audit.service"

export type AuditStatus = "missing" | "different" | "equal" | "invalid"
export interface AuditRow {
  entry: CatalogEntry
  sku: string
  admin: number | null
  difference: number | null
  variation: number | null
  status: AuditStatus
  note: string
}

export const auditLabels: Record<AuditStatus, string> = {
  missing: "No encontrado en Admin",
  different: "Precio diferente",
  equal: "OK - Precio igual",
  invalid: "Precio inválido",
}

export const normalizeSku = (value: unknown) => String(value ?? "").trim().toUpperCase()
export const money = (value: number | null) => value === null ? "—" : `$${value.toFixed(2)}`

function parsePrice(value: unknown): number | null {
  if (typeof value === "number") return supportedPrice(value)
  let input = String(value ?? "").trim().replace(/^\$\s*/, "")
  if (!/^\d+(?:[.,]\d+)*$/.test(input)) return null
  if (input.includes(",") && input.includes(".")) {
    input = input.lastIndexOf(",") > input.lastIndexOf(".")
      ? input.replaceAll(".", "").replace(",", ".")
      : input.replaceAll(",", "")
  } else {
    input = input.replace(",", ".")
  }
  return supportedPrice(Number(input))
}

function supportedPrice(price: number) {
  // Supabase stores the catalog base price as DECIMAL(10,2).
  return Number.isFinite(price) && price >= 0 && price <= 99999999.99
    && Math.abs(price - Number(price.toFixed(2))) < 0.0000001 ? price : null
}

export async function readProfit(file: File) {
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error("Selecciona un archivo Excel o CSV.")
  const xlsx = await import("xlsx")
  const csv = /\.csv$/i.test(file.name)
  const workbook = xlsx.read(csv ? await file.text() : await file.arrayBuffer(), {
    type: csv ? "string" : "array",
    raw: true,
  })
  const preferredSheet = "Profit_1 Todos"
  const sheetNames = workbook.SheetNames.filter(name => name !== preferredSheet)
  if (workbook.Sheets[preferredSheet]) sheetNames.unshift(preferredSheet)
  if (!sheetNames.length) throw new Error("El archivo no contiene una hoja.")

  for (const name of sheetNames) {
    const sheet = workbook.Sheets[name]
    if (!sheet) continue
    const raw = xlsx.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null })
    const headerIndex = raw.findIndex(row => {
      const headers = row.map(normalizeSku)
      return headers.includes("CODIGO") && (headers.includes("PRECIO UNITARIO 1") || headers.includes("PRECIO"))
    })
    if (headerIndex === -1) continue

    const formatted = xlsx.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: "" })
    return readProfitRows(raw, formatted, headerIndex)
  }

  throw new Error("El archivo debe incluir CODIGO y una columna PRECIO o PRECIO UNITARIO 1.")
}

function readProfitRows(raw: unknown[][], formatted: string[][], headerIndex: number) {
  const headers = raw[headerIndex].map(normalizeSku)
  const codeColumn = headers.indexOf("CODIGO")
  const unitPriceColumn = headers.indexOf("PRECIO UNITARIO 1")
  const priceColumn = unitPriceColumn === -1 ? headers.indexOf("PRECIO") : unitPriceColumn
  const prices = new Map<string, number | null>()
  let duplicates = 0
  let invalid = 0
  for (let index = headerIndex + 1; index < raw.length; index++) {
    const code = normalizeSku(formatted[index][codeColumn])
    if (!code) continue
    if (prices.has(code)) {
      duplicates++
      continue
    }
    const price = parsePrice(raw[index][priceColumn])
    if (price === null) invalid++
    prices.set(code, price)
  }
  if (!prices.size) throw new Error("El archivo no contiene códigos de productos.")
  return { prices, duplicates, invalid }
}

export function compareCatalog(entries: CatalogEntry[], prices: Map<string, number | null>): AuditRow[] {
  const counts = new Map<string, number>()
  for (const { products } of entries) {
    const sku = normalizeSku(products.sku)
    counts.set(sku, (counts.get(sku) ?? 0) + 1)
  }
  return entries.map(entry => {
    const sku = normalizeSku(entry.products.sku)
    const suffix = sku.match(/-[A-Z]+$/)?.[0]
    const hasMatch = Boolean(sku && !suffix && prices.has(sku))
    const admin = hasMatch ? prices.get(sku) ?? null : null
    const difference = admin === null || !Number.isFinite(entry.products.price) ? null : entry.products.price - admin
    const variation = difference === null || !admin ? null : difference / admin
    const base = suffix ? sku.slice(0, -suffix.length) : ""
    if (!hasMatch) {
      const note = suffix
        ? `Variante ${suffix} · Base ${base}${prices.has(base) ? ` en Admin (${money(prices.get(base) ?? null)})` : " sin coincidencia"}`
        : sku ? "Código inexistente" : "Producto sin SKU"
      return { entry, sku, admin, difference, variation, status: "missing", note }
    }
    if (difference === null) return { entry, sku, admin, difference, variation, status: "invalid", note: "Verificar precio de origen" }
    const status = Math.abs(difference) < 0.001 ? "equal" : "different"
    const note = (counts.get(sku) ?? 0) > 1 ? "SKU repetido en la app. Revisar antes de actualizar." : ""
    return { entry, sku, admin, difference, variation, status, note }
  })
}

export function canUpdatePrice(row: AuditRow) {
  return row.status === "different" && !row.note
}

export async function exportAudit(rows: AuditRow[]) {
  const exceljs = await import("exceljs")
  const workbook = new (exceljs.Workbook ?? exceljs.default.Workbook)()
  const groups = [
    ["No Encontrados en Admin", rows.filter(row => row.status === "missing")],
    ["Diferencia de Precios", rows.filter(row => row.status === "different")],
    ["Comparación Completa", rows],
    ["Precios Iguales", rows.filter(row => row.status === "equal")],
  ] as const
  const summary = workbook.addWorksheet("Resumen General")
  summary.columns = [{ header: "Indicador", width: 32 }, { header: "Total", width: 14 }, { header: "% de encontrados", width: 22 }]
  const found = rows.filter(row => row.status !== "missing").length
  summary.addRows([["SKUs en App", rows.length], ["Encontrados en Admin", found],
    ...Object.entries(auditLabels).map(([status, label]) => {
      const count = rows.filter(row => row.status === status).length
      return [label, count, found && (status === "equal" || status === "different") ? count / found : null]
    })])
  summary.getColumn(3).numFmt = "0.00%"
  for (const [name, products] of groups) {
    const worksheet = workbook.addWorksheet(name)
    worksheet.columns = ["SKU", "Nombre", "Precio App", "Precio Admin", "Diferencia", "Variación", "Estado", "Nota", "Disponible", "Acción"]
      .map((header, i) => ({ header, width: [19, 36, 14, 14, 14, 14, 31, 58, 15, 48][i] }))
    for (const row of products) {
      const action = canUpdatePrice(row) ? `Actualizar precio en App a ${money(row.admin)}`
        : row.status === "missing" ? "Verificar SKU o pausar en la sucursal" : row.note ? "Revisar datos" : ""
      worksheet.addRow([row.sku, row.entry.products.name, row.entry.products.price, row.admin, row.difference,
        row.variation, auditLabels[row.status], row.note, row.entry.is_available && row.entry.products.is_active ? "Sí" : "No", action])
    }
    for (const column of [3, 4, 5]) worksheet.getColumn(column).numFmt = '$#,##0.00'
    worksheet.getColumn(6).numFmt = "0.00%"
    for (const [index, [status, color]] of Object.entries({ missing: "FFFFE4E6", different: "FFFFF2CC", equal: "FFE2F0D9", invalid: "FFFFE4E6" }).entries()) {
      if (products.length) worksheet.addConditionalFormatting({
        ref: `G2:G${products.length + 1}`,
        rules: [{ type: "expression", priority: index + 1, formulae: [`G2="${auditLabels[status as AuditStatus]}"`],
          style: { fill: { type: "pattern", pattern: "solid", fgColor: { argb: color } } } }],
      })
    }
  }
  workbook.eachSheet(sheet => {
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } }
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF790528" } }
    sheet.views = [{ state: "frozen", ySplit: 1 }]
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } }
  })
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer())
  download(bytes, "auditoria-catalogo.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
}

export function exportPriceCsv(rows: AuditRow[]) {
  const escape = (value: string) => `"${(/^[=+\-@\t\r\n]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`
  const lines = rows.filter(canUpdatePrice).map(row =>
    [escape(row.sku), escape(row.entry.products.name), row.admin!.toString()].join(","))
  download("\ufeffSKU,Nombre,Precio_Nuevo\r\n" + lines.join("\r\n"), "precios-actualizados.csv", "text/csv;charset=utf-8")
}

function download(contents: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
