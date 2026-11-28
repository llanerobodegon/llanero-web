"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Download, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { useWarehouseContext } from "@/src/contexts/warehouse-context"
import { useCatalogAuditInputs } from "@/src/contexts/catalog-audit-context"
import { catalogAuditService, type CatalogEntry } from "@/src/services/catalog-audit.service"
import { auditLabels, canUpdatePrice, compareCatalog, exportAudit, exportPriceCsv, money, readProfit, type AuditRow } from "@/src/services/catalog-audit-files"

const tabs = [
  ["missing", "No encontrados"],
  ["different", "Diferencias de precio"],
  ["all", "Comparación completa"],
  ["equal", "Precios iguales"],
] as const

type Confirmation =
  | { kind: "price"; rows: AuditRow[] }
  | { kind: "availability"; row: AuditRow }
  | { kind: "pause-all"; rows: AuditRow[] }

export function CatalogAudit() {
  const { selectedWarehouse, warehouses, setSelectedWarehouse, isLoading } = useWarehouseContext()
  return <AuditWorkspace key={selectedWarehouse?.id} warehouse={selectedWarehouse}
    warehouses={warehouses} onWarehouseChange={id => setSelectedWarehouse(warehouses.find(item => item.id === id) ?? null)}
    loadingWarehouses={isLoading} />
}

type WarehouseOption = { id: string; name: string }

function AuditWorkspace({ warehouse, warehouses, onWarehouseChange, loadingWarehouses }: {
  warehouse: WarehouseOption | null
  warehouses: WarehouseOption[]
  onWarehouseChange: (id: string) => void
  loadingWarehouses: boolean
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const operation = useRef(false)
  const inputs = useCatalogAuditInputs()
  const warehouseId = warehouse?.id
  const savedInput = warehouseId ? inputs.get(warehouseId) : undefined
  const [restoring, setRestoring] = useState(Boolean(savedInput))
  const [report, setReport] = useState<Awaited<ReturnType<typeof readProfit>> | null>(null)
  const [entries, setEntries] = useState<CatalogEntry[]>([])
  const [filename, setFilename] = useState("")
  const [working, setBusy] = useState(false)
  const busy = working || restoring
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("missing")
  const [query, setQuery] = useState("")
  const [missingFilter, setMissingFilter] = useState("all")
  const [sort, setSort] = useState("amount")
  const [selected, setSelected] = useState(new Set<string>())
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (!warehouseId) return
    const input = inputs.get(warehouseId)
    if (!input) return
    let cancelled = false
    catalogAuditService.load(warehouseId).then(catalog => {
      if (cancelled) return
      setEntries(catalog)
      setReport(input.report)
      setFilename(input.filename)
    }).catch(() => {
      if (!cancelled) setError("No se pudo actualizar el catálogo. Vuelve a entrar a Auditoría para reintentar.")
    }).finally(() => {
      if (!cancelled) setRestoring(false)
    })
    return () => { cancelled = true }
  }, [inputs, warehouseId])
  const rows = useMemo(() => report ? compareCatalog(entries, report.prices) : [], [entries, report])
  const different = rows.filter(row => row.status === "different")
  const missing = rows.filter(row => row.status === "missing")
  const equal = rows.filter(row => row.status === "equal")
  const found = rows.length - missing.length
  const updatableRows = different.filter(canUpdatePrice)
  const selectedRows = updatableRows.filter(row => selected.has(row.entry.products.id))
  const term = query.trim().toLowerCase()
  const visible = rows.filter(row => (tab === "all" || row.status === tab)
    && (row.sku.toLowerCase().includes(term) || row.entry.products.name.toLowerCase().includes(term))
    && (tab !== "missing" || missingFilter === "all" || (missingFilter === "variant") === row.note.startsWith("Variante ")))
  if (tab === "different") {
    const magnitude = (row: AuditRow) => Math.abs((sort === "percent" ? row.variation : row.difference) ?? -Infinity)
    visible.sort((a, b) => {
      const aValue = magnitude(a)
      const bValue = magnitude(b)
      return (Number.isFinite(bValue) ? bValue : -1) - (Number.isFinite(aValue) ? aValue : -1)
    })
  }
  const availableToPause = visible.filter(row => row.status === "missing" && row.entry.is_available === true)
  const percentage = (count: number) => found ? `${(100 * count / found).toFixed(1)}% de encontrados` : "0% de encontrados"

  async function run(task: () => Promise<void>, fallback: string) {
    if (operation.current || restoring) return
    operation.current = true
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await task()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallback)
    } finally {
      operation.current = false
      setBusy(false)
    }
  }

  async function load(file?: File) {
    if (!file || !warehouse) return
    await run(async () => {
      const input = await readProfit(file)
      const catalog = await catalogAuditService.load(warehouse.id)
      inputs.set(warehouse.id, { filename: file.name, report: input })
      setReport(input)
      setFilename(file.name)
      setEntries(catalog)
      setSelected(new Set())
      setTab("missing")
      setQuery("")
      setMissingFilter("all")
    }, "No se pudo consultar el catálogo de la sucursal.")
  }

  async function confirm() {
    if (!confirmation || !warehouse) return
    const action = confirmation
    setConfirmation(null)
    await run(async () => {
      if (action.kind === "pause-all") {
        const updated = await catalogAuditService.pauseProducts(warehouse.id, action.rows.map(row => row.entry.products.id))
        setEntries(current => current.map(entry => updated.has(entry.products.id) ? { ...entry, is_available: false } : entry))
        if (updated.size) setNotice(`Productos pausados en ${warehouse.name}: ${updated.size}.`)
        const unconfirmed = action.rows.length - updated.size
        if (unconfirmed) setError(`Quedaron ${unconfirmed} productos sin confirmar. Vuelve a cargar el archivo para consultar su disponibilidad antes de reintentar.`)
        return
      }
      if (action.kind === "availability") {
        const entry = action.row.entry
        const available = entry.is_available !== true
        await catalogAuditService.setAvailability(warehouse.id, entry, available)
        setEntries(current => current.map(item => item.products.id === entry.products.id ? { ...item, is_available: available } : item))
        setNotice(available ? "Producto reactivado en esta sucursal." : "Producto pausado para revisión en esta sucursal.")
        return
      }
      const updated = new Map<string, number>()
      const failed: string[] = []
      for (const row of action.rows) {
        if (!canUpdatePrice(row) || row.admin === null) continue
        try {
          await catalogAuditService.updatePrice(row.entry.products, row.admin)
          updated.set(row.entry.products.id, row.admin)
        } catch {
          failed.push(row.sku)
        }
      }
      setEntries(current => current.map(entry => {
        const price = updated.get(entry.products.id)
        return price === undefined ? entry : { ...entry, products: { ...entry.products, price } }
      }))
      setSelected(current => new Set([...current].filter(id => !updated.has(id))))
      if (updated.size) setNotice(`Precios actualizados: ${updated.size}.`)
      if (failed.length) setError(`No se pudieron confirmar ${failed.length} cambios. Vuelve a cargar el archivo para consultar los precios vigentes. SKUs: ${failed.join(", ")}.`)
    }, "No se pudo guardar el cambio. Vuelve a cargar el archivo y revisa la disponibilidad.")
  }

  return <div className="mx-auto max-w-screen-2xl space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="text-2xl font-semibold">Auditoría de catálogo y precios</h1>
      <label className="grid gap-1 text-sm font-medium">
        Bodegón
        <select className="min-w-56 rounded-md border bg-background p-2" value={warehouse?.id ?? ""}
          disabled={busy || loadingWarehouses || !warehouses.length} onChange={event => onWarehouseChange(event.target.value)}>
          <option value="">{loadingWarehouses ? "Cargando bodegones…" : warehouses.length ? "Selecciona un bodegón" : "No hay bodegones disponibles"}</option>
          {warehouses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-4"
      onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); void load(event.dataTransfer.files[0]) }}>
      <div>
        <p className="font-medium">{filename || savedInput?.filename || "Archivo de Profit Plus"}</p>
        <p className="text-sm text-muted-foreground">{warehouse
          ? "Arrastra el Excel o CSV con CODIGO y PRECIO o PRECIO UNITARIO 1."
          : "Selecciona un bodegón arriba para habilitar la carga."}</p>
      </div>
      <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" hidden onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ""
        void load(file)
      }} />
      <Button disabled={!warehouse || busy} onClick={() => fileInput.current?.click()}><Upload />{filename ? "Cargar otro archivo" : "Elegir archivo"}</Button>
    </div>
    {busy && <p role="status" className="text-sm">Procesando…</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
    {report && <>
      {(report.duplicates > 0 || report.invalid > 0) && <div className="space-y-1 rounded-lg border p-3 text-sm">
        {report.duplicates > 0 && <p>{report.duplicates} códigos repetidos en Profit Plus. Se usó la primera fila de cada código.</p>}
        {report.invalid > 0 && <p>{report.invalid} filas de Profit Plus tienen un precio inválido.</p>}
      </div>}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {[
          ["SKUs de la app", rows.length, ""], ["Encontrados", found, ""],
          ["Precios iguales", equal.length, percentage(equal.length)],
          ["Precios distintos", different.length, percentage(different.length)],
          ["No encontrados", missing.length, ""],
        ].map(([label, count, detail]) => <div key={label} className="rounded-xl border bg-card p-3">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className={`text-xl font-semibold tabular-nums ${label === "No encontrados" ? "text-destructive" : ""}`}>{count}</p>
          {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
        </div>)}
      </div>
      <div className="space-y-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap gap-2" aria-label="Resultados de la auditoría">
          {tabs.map(([id, label]) => <Button key={id} size="sm" variant={tab === id ? "secondary" : "outline"}
            aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</Button>)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input className="max-w-64" aria-label="Buscar por SKU o producto" placeholder="Buscar por SKU o producto" value={query} onChange={event => setQuery(event.target.value)} />
          {tab === "missing" && <select aria-label="Tipo de producto no encontrado" className="rounded-md border bg-background p-2 text-sm"
            value={missingFilter} onChange={event => setMissingFilter(event.target.value)}>
            <option value="all">Todos los no encontrados</option><option value="variant">Variantes con sufijo</option><option value="code">Sin coincidencia de código</option>
          </select>}
          {tab === "missing" && <Button className="sm:ml-auto" variant="destructive"
            disabled={busy || !availableToPause.length}
            onClick={() => setConfirmation({ kind: "pause-all", rows: availableToPause })}>
            Desactivar todos los visibles ({availableToPause.length})
          </Button>}
          {tab === "different" && <select aria-label="Ordenar diferencias" className="rounded-md border bg-background p-2 text-sm"
            value={sort} onChange={event => setSort(event.target.value)}>
            <option value="amount">Mayor diferencia en USD</option><option value="percent">Mayor variación porcentual</option>
          </select>}
          {(tab === "different" || tab === "all") && <>
            <Button variant="outline" disabled={busy || selectedRows.length === updatableRows.length}
              onClick={() => setSelected(new Set(updatableRows.map(row => row.entry.products.id)))}>
              Seleccionar todo ({updatableRows.length})
            </Button>
            {selectedRows.length > 0 && <Button variant="ghost" disabled={busy} onClick={() => setSelected(new Set())}>
              Quitar selección
            </Button>}
          </>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums [&_td]:p-2 [&_th]:p-2">
            <thead className="border-b text-muted-foreground"><tr>
              {(tab === "different" || tab === "all") && <th scope="col">Elegir</th>}
              <th scope="col">Producto / SKU</th><th scope="col">Precio app</th><th scope="col">Profit Plus</th><th scope="col">Diferencia</th><th scope="col">Estado</th>
              {(tab === "missing" || tab === "all") && <th scope="col">Acción</th>}
            </tr></thead>
            <tbody>
              {visible.map(row => {
                const product = row.entry.products
                return <tr key={product.id} className="border-b">
                  {(tab === "different" || tab === "all") && <td>{canUpdatePrice(row) && <input type="checkbox" disabled={busy}
                    aria-label={`Seleccionar ${product.name}`} checked={selected.has(product.id)}
                    onChange={event => {
                      const checked = event.target.checked
                      setSelected(current => {
                        const next = new Set(current)
                        if (checked) next.add(product.id)
                        else next.delete(product.id)
                        return next
                      })
                    }} />}</td>}
                  <td><strong className="font-medium">{product.name}</strong><br /><span className="text-muted-foreground">{row.sku || "Sin SKU"}</span></td>
                  <td>{money(product.price)}</td><td>{money(row.admin)}</td>
                  <td>{money(row.difference)}{row.variation !== null && <div className="text-xs text-muted-foreground">{(row.variation * 100).toFixed(2)}%</div>}</td>
                  <td><span className={`rounded-full px-2 py-1 text-xs ${row.status === "equal" ? "bg-green-500/15 text-green-800 dark:text-green-300" : row.status === "different" ? "bg-amber-500/15 text-amber-900 dark:text-amber-300" : "bg-destructive/10 text-destructive"}`}>{auditLabels[row.status]}</span>
                    {row.note && <p className="mt-1 text-xs text-muted-foreground">{row.note}</p>}
                    {row.entry.is_available !== true && <p className="mt-1 text-xs font-medium">No disponible en la sucursal</p>}
                    {!product.is_active && <p className="mt-1 text-xs text-muted-foreground">Inactivo en el catálogo general</p>}
                  </td>
                  {(tab === "missing" || tab === "all") && <td>{row.status === "missing" && <Button size="sm" variant={row.entry.is_available ? "destructive" : "outline"}
                    disabled={busy || (!row.entry.is_available && !product.is_active)}
                    onClick={() => setConfirmation({ kind: "availability", row })}>{row.entry.is_available ? "Desactivar producto" : "Reactivar"}</Button>}</td>}
                </tr>
              })}
            </tbody>
          </table>
          {!visible.length && <p className="py-4 text-center text-sm text-muted-foreground">Sin resultados en esta vista.</p>}
        </div>
        {(tab === "different" || tab === "all") && <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm">{selectedRows.length} seleccionados</span>
          <Button disabled={busy || !selectedRows.length} onClick={() => setConfirmation({ kind: "price", rows: selectedRows })}>Actualizar precios seleccionados</Button>
        </div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void run(() => exportAudit(rows), "No se pudo generar el Excel.")}><Download />Descargar Excel auditado</Button>
        <Button variant="outline" disabled={busy || !different.some(canUpdatePrice)}
          onClick={() => exportPriceCsv(rows)}><Download />Descargar CSV de precios</Button>
      </div>
    </>}
    <AlertDialog open={confirmation !== null} onOpenChange={open => { if (!open) setConfirmation(null) }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirmation?.kind === "price" ? "Actualizar precios base"
            : confirmation?.kind === "pause-all" ? "Desactivar productos no encontrados"
            : confirmation?.row.entry.is_available ? "Desactivar producto" : "Reactivar producto"}</AlertDialogTitle>
          <AlertDialogDescription>{confirmation?.kind === "price"
            ? `Se aplicará el precio de Profit Plus a ${confirmation.rows.length} productos. El precio base se comparte con todos los bodegones que tengan esos productos.`
            : confirmation?.kind === "pause-all"
              ? `Se pausarán ${confirmation.rows.length} productos disponibles que coinciden con la búsqueda y los filtros actuales, solo en ${warehouse?.name}. Si el reporte de Profit Plus excluye productos sin stock, esos productos también pueden aparecer como no encontrados. Podrás reactivarlos desde esta lista.`
            : confirmation?.kind === "availability"
              ? `${confirmation.row.entry.products.name} (${confirmation.row.sku || "sin SKU"}) ${confirmation.row.entry.is_available ? "quedará fuera de venta" : "volverá a estar disponible"} en ${warehouse?.name}.`
              : ""}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => void confirm()}>Confirmar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
}
