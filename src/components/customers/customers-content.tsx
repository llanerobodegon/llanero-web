"use client"

import { useMemo } from "react"
import { Archive, Download, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog"
import { DataTable } from "./data-table"
import { getColumns } from "./columns"
import { CustomersSkeleton } from "./customers-skeleton"
import { useCustomersViewModel } from "@/src/viewmodels/useCustomersViewModel"

export function CustomersContent() {
  const vm = useCustomersViewModel()
  const columns = useMemo(() => getColumns(), [])
  const count = vm.exported.toLocaleString("es-VE")
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            Clientes {!vm.isLoading && !vm.error && <span className="font-normal text-muted-foreground">({vm.pagination.totalCount})</span>}
          </h1>
          <p className="text-sm text-muted-foreground">{vm.archived ? "Clientes archivados" : "Clientes registrados pendientes de archivar"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={vm.busy || vm.isLoading || vm.error} onClick={vm.exportExcel}>
            <Download />{vm.busy && !vm.dialog ? "Generando Excel…" : vm.archived ? "Exportar todos los archivados" : "Exportar todos a Excel"}
          </Button>
          {!vm.archived && <Button variant="outline" className="text-destructive" disabled={vm.busy || !vm.exported} onClick={() => vm.changeDialog(true)}>
            <Archive />Limpiar lista{vm.exported ? " (" + count + ")" : ""}
          </Button>}
        </div>
      </div>
      <p className="text-sm text-muted-foreground" role="status">
        El Excel incluye todas las páginas de {vm.archived ? "archivados" : "pendientes"} de todos los bodegones, sin aplicar la búsqueda.
        {!vm.archived && (vm.exported ? " Verifica que el archivo de " + count + " clientes esté guardado antes de limpiar." : " Exporta primero para habilitar la limpieza.")}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Buscar nombre, correo o teléfono" aria-label="Buscar clientes" value={vm.search}
            disabled={vm.busy} onChange={e => vm.setSearch(e.target.value)} className="pl-9" />
        </div>
        <Button variant="outline" disabled={vm.busy} onClick={() => { vm.setArchived(!vm.archived); vm.setSearch("") }}>
          {vm.archived ? "Volver a pendientes" : "Ver archivados"}
        </Button>
      </div>
      {vm.error ? <div role="alert">No se pudo cargar la lista. <Button variant="link" onClick={vm.refresh}>Reintentar</Button></div>
        : vm.isLoading ? <CustomersSkeleton />
        : vm.customers.length ? <DataTable columns={columns} data={vm.customers} pagination={vm.pagination}
            onPageChange={vm.setPage} onPageSizeChange={vm.setPageSize} />
        : <p className="rounded-lg border p-8 text-center text-muted-foreground">
            {vm.search ? "No hay coincidencias." : vm.archived ? "No hay clientes archivados en esta vista." : "No hay clientes pendientes en esta vista."}
          </p>}
      <Dialog open={vm.dialog} onOpenChange={vm.changeDialog}>
        <DialogContent>
          <DialogTitle>¿Archivar los {count} clientes exportados?</DialogTitle>
          <DialogDescription>
            Confirma que guardaste el Excel. Se limpiará la lista de todos los bodegones para todos los administradores.
            Los clientes nuevos o modificados seguirán pendientes. Se conservan las cuentas y los pedidos.
            Puedes consultar la lista en «Ver archivados».
          </DialogDescription>
          <label className="grid gap-2 text-sm">Escribe LIMPIAR para confirmar
            <Input value={vm.confirmation} autoComplete="off" disabled={vm.busy} onChange={e => vm.setConfirmation(e.target.value)} />
          </label>
          <DialogFooter>
            <Button variant="outline" disabled={vm.busy} onClick={() => vm.changeDialog(false)}>Cancelar</Button>
            <Button variant="destructive" disabled={vm.busy || vm.confirmation !== "LIMPIAR"} onClick={vm.clean}>
              {vm.busy ? "Archivando…" : "Confirmar limpieza"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
