"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { toast } from "sonner"
import { customersService, type Customer, type ExportedCustomer } from "@/src/services/customers.service"
import { useWarehouseContext } from "@/src/contexts/warehouse-context"

export type { Customer }

export function useCustomersViewModel() {
  const { selectedWarehouse } = useWarehouseContext()
  const warehouse = selectedWarehouse?.id ?? null
  const [archived, setArchived] = useState(false)
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [revision, setRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState(false)
  const [confirmation, setConfirmation] = useState("")
  const [batch, setBatch] = useState<ExportedCustomer[]>([])
  const [response, setResponse] = useState<{ data: Customer[]; totalCount: number } | null>(null)
  const [error, setError] = useState(false)
  const filter = useMemo(() => ({ warehouse, search: search.trim(), archived }), [warehouse, search, archived])
  const generation = useRef(0)

  useEffect(() => {
    generation.current++
    setBatch([])
    setDialog(false)
    setConfirmation("")
    setPage(1)
  }, [filter])

  useEffect(() => {
    let active = true
    setResponse(null)
    setError(false)
    const timer = setTimeout(() => {
      customersService.list(filter, (page - 1) * pageSize, pageSize).then(result => {
        if (!active) return
        const last = Math.max(1, Math.ceil(result.totalCount / pageSize))
        if (page > last) setPage(last)
        else setResponse(result)
      }).catch(() => { if (active) setError(true) })
    }, filter.search ? 250 : 0)
    return () => { active = false; clearTimeout(timer) }
  }, [filter, page, pageSize, revision])

  async function exportExcel() {
    const current = generation.current
    setBatch([])
    setBusy(true)
    try {
      const ids = await customersService.exportExcel({ warehouse: null, search: "", archived })
      if (current === generation.current && !archived) setBatch(ids)
      toast.success("Excel generado con " + ids.length + " clientes. Verifica la descarga antes de limpiar.")
    } catch {
      toast.error("No se pudo exportar la lista completa. Actualiza e intenta de nuevo.")
    } finally { setBusy(false) }
  }

  async function clean() {
    if (busy || confirmation !== "LIMPIAR" || !batch.length || archived) return
    setBusy(true)
    try {
      const count = await customersService.archive(batch, confirmation)
      toast.success(count + " clientes archivados. Se conservaron los registros nuevos o modificados.")
      setBatch([])
      setDialog(false)
      setConfirmation("")
      setPage(1)
      setRevision(n => n + 1)
    } catch {
      toast.error("No se pudo confirmar la limpieza. Revisa la lista e intenta de nuevo.")
    } finally { setBusy(false) }
  }

  const totalCount = response?.totalCount ?? 0
  return {
    customers: response?.data ?? [], isLoading: !response && !error, error, busy, search, setSearch,
    archived, setArchived, exportExcel, clean, exported: batch.length, confirmation, setConfirmation,
    dialog, changeDialog: (open: boolean) => { if (!busy) { setDialog(open); setConfirmation("") } },
    pagination: { page, pageSize, totalCount, totalPages: Math.ceil(totalCount / pageSize) },
    setPage, setPageSize: (size: number) => { setPageSize(size); setPage(1) },
    refresh: () => setRevision(n => n + 1),
  }
}
