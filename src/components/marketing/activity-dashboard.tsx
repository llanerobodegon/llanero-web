"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Download, RefreshCw } from "lucide-react"
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { createClient } from "@/lib/supabase/client"

type Day = { day: string; visitors: number; opens: number }
type Report = {
  date: string; min: string; start: string; end: string
  overview: { today: number; week: number; month: number; previous: number }
  totals: { visitors: number; accounts: number; guests: number; android: number; ios: number }
  days: Day[]
  hours: number[]
  archive: (Day & { period: "day" | "month" })[]
}

const measurementStart = "2026-12-21"
const num = new Intl.NumberFormat("es-VE")
const dayLabel = (date: string) => date.split("-").reverse().join("/")
const field = "min-w-0 rounded-md border bg-background px-2 py-1.5 text-sm"

async function download(data: Report) {
  const { Workbook } = await import("exceljs")
  const book = new Workbook()
  function sheet(name: string, rows: (string | number)[][]) {
    const page = book.addWorksheet(name)
    page.addRows(rows)
    page.getRow(1).font = { bold: true }
    page.columns.forEach(col => { col.width = 24 })
  }
  const { totals: t } = data
  const missing = data.end < measurementStart
  sheet("Rango", [["Desde","Hasta","Visitantes únicos","Cuentas","Invitados","Aperturas Android","Aperturas iOS"],
    [data.start,data.end,...[t.visitors,t.accounts,t.guests,t.android,t.ios].map(n => missing ? "Sin datos" : n)]])
  sheet("Diario", [["Fecha","Visitantes únicos","Aperturas"],...data.days.map(d => [d.day,...(d.day < measurementStart ? ["Sin datos","Sin datos"] : [d.visitors,d.opens])])])
  sheet("Horas", [["Hora de Venezuela","Aperturas"],...data.hours.map((n,h) => [h + ":00",missing ? "Sin datos" : n])])
  sheet("Histórico", [["Período","Inicio","Visitantes únicos","Aperturas"],
    ...data.archive.map(d => [d.period === "month" ? "Mes" : "Día",d.day,d.visitors,d.opens])])
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))
  a.download = "actividad-" + data.start + "-" + data.end + ".xlsx"
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export function ActivityDashboard({ data }: { data: Report }) {
  const router = useRouter()
  const [pending, refresh] = useTransition()
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState<"reset" | "compact" | null>(null)
  const [confirmation, setConfirmation] = useState("")
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const { overview: o, totals: t } = data
  const measured = data.days.filter(d => d.day >= measurementStart)
  const peak = Math.max(...data.hours)
  const months = data.archive.filter(row => row.period === "month")
  const disabled = pending || busy

  async function run(operation: "reset" | "compact" | "excel") {
    setBusy(true)
    setError("")
    setMessage("")
    try {
      if (operation === "excel") return await download(data)
      const { error } = await createClient().rpc("manage_app_activity", {
        p_action: operation, p_confirmation: confirmation,
      })
      if (error) throw error
      setAction(null)
      setConfirmation("")
      setMessage(operation === "reset" ? "Estadísticas reiniciadas." : "Limpieza completada. Se conservaron los resúmenes mensuales.")
      refresh(() => router.refresh())
    } catch {
      setError("No se pudo completar la operación. Verifica tus permisos y vuelve a intentarlo.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <section aria-label="Visitantes únicos por período" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["Hoy",o.today],["Esta semana",o.week],["Este mes",o.month],["Mes anterior",o.previous]] as const).map(([label,value]) => (
          <Card key={label} className="gap-1 p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-3xl font-semibold tabular-nums">{label === "Mes anterior" && data.date.slice(0,7) === "2026-12" ? "Sin datos" : num.format(value)}</p>
            <p className="text-xs text-muted-foreground">Visitantes únicos</p>
          </Card>
        ))}
      </section>
      <Card>
        <CardHeader>
          <CardTitle>Actividad por fecha</CardTitle>
          <form className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs">Desde<input required type="date" name="desde" className={field} min={data.min} max={data.date} defaultValue={data.start} /></label>
            <label className="grid gap-1 text-xs">Hasta<input required type="date" name="hasta" className={field} min={data.min} max={data.date} defaultValue={data.end} /></label>
            <Button type="submit" disabled={disabled}>Consultar</Button>
            <Button type="button" variant="outline" disabled={disabled} onClick={() => refresh(() => router.refresh())}><RefreshCw />Actualizar</Button>
            <Button type="button" variant="outline" disabled={disabled} onClick={() => run("excel")}><Download />Excel</Button>
          </form>
        </CardHeader>
        <CardContent className="space-y-5">
          {data.start < measurementStart && (
            <p className="rounded-lg bg-muted p-3 text-sm">
              La medición de visitantes y aperturas comenzó el 21/12/2026. Las fechas anteriores no tienen datos.
            </p>
          )}
          {measured.length > 0 && <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><strong>{num.format(t.visitors)} visitantes únicos</strong><p className="text-sm text-muted-foreground">{num.format(t.accounts)} cuentas · {num.format(t.guests)} invitados</p></div>
            <div><strong>{num.format(t.android+t.ios)} aperturas</strong><p className="text-sm text-muted-foreground">Android {num.format(t.android)} · iOS {num.format(t.ios)}</p></div>
            <div><strong>Hora más activa</strong><p className="text-sm text-muted-foreground">{peak ? data.hours.indexOf(peak) + ":00 · " + num.format(peak) + " aperturas" : "Sin datos"}</p></div>
          </div>
          {t.visitors ? (
            <div className="h-64 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={measured}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" tickFormatter={d => dayLabel(d).slice(0,5)} minTickGap={20} />
                  <YAxis allowDecimals={false} width={44} />
                  <Tooltip labelFormatter={d => dayLabel(String(d))} contentStyle={{ background: "var(--background)" }} />
                  <Legend />
                  <Line name="Visitantes únicos" dataKey="visitors" stroke="#0d9488" strokeWidth={2} dot={measured.length<15} />
                  <Line name="Aperturas" dataKey="opens" stroke="#d97706" strokeWidth={2} dot={measured.length<15} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="rounded-lg bg-muted p-5 text-sm">No hay aperturas registradas en estas fechas. Solo se cuentan versiones de la app con medición activa.</p>}
          </>}
          <p className="text-xs text-muted-foreground">Cada cuenta o instalación invitada cuenta una vez por período. Una persona que usa ambos modos puede contar dos veces. Las aperturas incluyen el regreso desde segundo plano.</p>
        </CardContent>
      </Card>
      <details className="rounded-xl border p-4">
        <summary className="cursor-pointer font-medium">Histórico mensual</summary>
        {months.length ? <table className="mt-4 w-full text-left text-sm">
          <thead><tr><th>Mes</th><th>Visitantes únicos</th><th>Aperturas</th></tr></thead>
          <tbody>{months.map(row => <tr key={row.day}><td>{row.day.slice(0,7)}</td><td>{num.format(row.visitors)}</td><td>{num.format(row.opens)}</td></tr>)}</tbody>
        </table> : <p className="mt-2 text-sm">Aún no hay meses cerrados con actividad.</p>}
      </details>
      <section className="space-y-3 pb-6">
        <h2 className="font-semibold">Conservación de datos</h2>
        <p className="text-sm text-muted-foreground">La limpieza automática conserva 90 días de detalle, un año de resúmenes diarios y todos los totales mensuales. El Excel incluye el histórico disponible.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={disabled} onClick={() => { setError(""); setAction("compact") }}>Limpiar registros antiguos</Button>
          <Button variant="outline" className="text-destructive" disabled={disabled} onClick={() => { setError(""); setAction("reset") }}>Reiniciar estadísticas</Button>
        </div>
        <p role="status">{message}</p>
        {!action && error && <p role="alert">{error}</p>}
      </section>
      <Dialog open={!!action} onOpenChange={open => { if (!open && !busy) { setAction(null); setConfirmation(""); setError("") } }}>
        <DialogContent>
          <DialogTitle>{action === "reset" ? "¿Borrar toda la actividad?" : "¿Limpiar registros antiguos?"}</DialogTitle>
          <DialogDescription>{action === "reset" ?
            "Se borrarán todas las estadísticas de uso, incluido el histórico. No afecta pedidos, clientes ni descargas. Esta acción no se puede deshacer." :
            "Se aplicarán los plazos automáticos de conservación y se guardarán los resúmenes mensuales."}</DialogDescription>
          {action === "reset" && <label className="grid gap-2 text-sm">Escribe REINICIAR para confirmar<input className={field} value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>}
          {error && <p role="alert">{error}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => { setAction(null); setConfirmation(""); setError("") }}>Cancelar</Button>
            <Button variant={action === "reset" ? "destructive" : "default"} disabled={disabled || (action === "reset" && confirmation !== "REINICIAR")} onClick={() => action && run(action)}>
              {action === "reset" ? "Borrar estadísticas" : "Limpiar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
