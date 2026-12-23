"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ChevronRight, Download, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

const labels = {
  customers: "Clientes nuevos",
  orders: "Pedidos registrados",
  viewers: "Cuentas que vieron avisos",
  visitors: "Visitantes únicos",
  opens: "Aperturas",
}
type Metric = keyof typeof labels
type Counts = Record<Metric,number|null>
type History = Counts & {end:string;days:(Counts & {day:string})[]}
const keys=Object.keys(labels) as Metric[]
const num=new Intl.NumberFormat("es-VE")
const format=(date:string)=>date.split("-").reverse().join("/")
const note="Avisos registrados desde el 13/12. Visitantes y aperturas desde el 21/12, solo en versiones con medición activa."
const unique="Las cuentas y los visitantes se cuentan una vez por período. Los pedidos incluyen todos los estados."
const values=(row:Counts)=>keys.map(k=>row[k]??"Sin datos")

async function saveDecember(data:History){
  const {Workbook}=await import("exceljs")
  const book=new Workbook()
  const sheet=book.addWorksheet("Diciembre 2026")
  sheet.addRow(["Fecha (Caracas)",...keys.map(k=>labels[k])])
  sheet.addRow(["01/12 al "+format(data.end),...values(data)])
  for(const d of [...data.days].reverse()) sheet.addRow([format(d.day),...values(d)])
  sheet.getRow(1).font={bold:true}
  sheet.getRow(2).font={bold:true}
  sheet.columns.forEach(c=>{c.width=28})
  sheet.addRow([])
  sheet.addRow([note])
  sheet.addRow([unique])
  const a=document.createElement("a")
  a.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}))
  a.download="actividad-diciembre-2026.xlsx"
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

export function DecemberActivity({data}:{data:History|null}){
  const router=useRouter()
  const [pending, refresh]=useTransition()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState(false)
  async function download(){
    if(!data||busy)return
    setBusy(true);setError(false)
    try {await saveDecember(data)} catch {setError(true)} finally {setBusy(false)}
  }
  return <Card className="min-w-0">
    <CardHeader className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <CardTitle>Histórico de diciembre de 2026</CardTitle>
        {data&&<p className="text-sm text-muted-foreground">Del 1 al {Number(data.end.slice(-2))} de diciembre · Hora de Venezuela</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={pending||busy} onClick={()=>refresh(()=>router.refresh())}><RefreshCw/>{pending?"Actualizando…":"Actualizar"}</Button>
        {data&&<Button type="button" variant="outline" disabled={busy||pending} onClick={download}><Download/>{busy?"Preparando…":"Excel de diciembre"}</Button>}
      </div>
    </CardHeader>
    <CardContent className="min-w-0 space-y-4">
      {!data?<p role="alert">No se pudo consultar el histórico de diciembre. Intenta actualizar.</p>:<>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {keys.map(k=><div key={k} className="rounded-lg bg-muted/60 p-3">
            <p className="text-2xl font-semibold tabular-nums">{data[k]===null?"—":num.format(data[k])}</p>
            <p className="text-sm">{labels[k]}</p>
          </div>)}
        </div>
        <p className="text-xs text-muted-foreground">{note} El guion indica que no hay datos disponibles.</p>
        <details className="group border-t pt-3">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold"><ChevronRight className="size-4 group-open:rotate-90"/>Ver detalle por día</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[600px] text-right text-sm tabular-nums">
              <thead><tr className="text-muted-foreground"><th scope="col" className="text-left">Fecha</th>
              {keys.map(k=><th className="px-2 py-2 font-medium" scope="col" key={k}>{labels[k]}</th>)}</tr></thead>
              <tbody>{data.days.map(row=><tr key={row.day} className="border-t hover:bg-muted/50">
                <th scope="row" className="whitespace-nowrap py-2 text-left font-medium">{format(row.day).slice(0,5)}</th>
                {keys.map(k=><td key={k} className="px-2">{row[k]===null?<span aria-label="Sin datos">—</span>:num.format(row[k])}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{unique}</p>
        </details>
        {error&&<p role="alert" className="text-sm text-destructive">No se pudo descargar el Excel.</p>}
      </>}
    </CardContent>
  </Card>
}