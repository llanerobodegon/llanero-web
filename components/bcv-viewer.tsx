"use client"

import { useEffect, useState } from "react"
import { CalendarDays, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { getBcvRates } from "./bcv-data"

type Rates = Awaited<ReturnType<typeof getBcvRates>>
const amount = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const date = new Intl.DateTimeFormat("es-VE", {
  timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
})

export function BcvViewer() {
  const [open, setOpen] = useState(false)
  const [rates, setRates] = useState<Rates | null>(null)
  const [loading, setLoading] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!open) return
    let active = true
    async function refresh() {
      setLoading(true)
      const result = await getBcvRates().catch(() => null)
      if (active) {
        setRates(result)
        setLoading(false)
      }
    }
    void refresh()
    const timer = setInterval(refresh, 60_000)
    return () => { active = false; clearInterval(timer) }
  }, [open, retry])

  const { current, upcoming, applied } = rates ?? {}
  return (
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) setRates(null) }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="cursor-pointer" aria-label="Consultar tasas del dólar BCV">
          <CalendarDays className="size-4" /> BCV
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Dólar BCV</DialogTitle>
          <DialogDescription>Bolívares por 1 USD · Hora de Venezuela</DialogDescription>
        </DialogHeader>
        <div aria-live="polite" className="grid gap-3">
          {([current, upcoming] as const).map((rate, index) => (
            <div key={index} className={index ? "rounded-xl border border-amber-500/40 bg-amber-500/5 p-4" : "rounded-xl border p-4"}>
              <div className="text-sm font-medium">{index ? "Próximo día hábil" : "Tasa vigente"}</div>
              {rate ? <>
                <div className="my-1 text-2xl font-semibold tabular-nums">{amount.format(rate.value)} Bs</div>
                <div className="text-sm capitalize">{date.format(new Date(rate.day))}</div>
              </> : <p className="mt-2 text-sm text-muted-foreground">
                {loading ? "Consultando…" : index && rates?.available ? "Aún no publicada" : "No se pudo consultar"}
              </p>}
            </div>
          ))}
          {current && upcoming && <p className="text-sm">
            Variación {upcoming.value > current.value ? "+" : ""}{amount.format(upcoming.value - current.value)} Bs
            {" "}({amount.format((upcoming.value / current.value - 1) * 100)} %)
          </p>}
          {applied && <p className="rounded-lg bg-primary/10 p-3 text-sm font-semibold">
            Tasa prevista en Llanero hoy · {amount.format(applied.value)} Bs
          </p>}
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          Fuente · DolarAPI
          <Button variant="ghost" size="sm" disabled={loading} onClick={() => setRetry(n => n + 1)}>
            <RefreshCw className={loading ? "animate-spin" : ""} /> Actualizar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
