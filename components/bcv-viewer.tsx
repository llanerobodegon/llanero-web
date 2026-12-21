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

function parsePrice(input: string) {
  const price = input.trim().replace(/^\$\s*|\s*\$$/g, "").replace(",", ".")
  return /^(?:\d{1,9}(?:\.\d{0,2})?|\.\d{1,2})$/.test(price) ? Number(price) : null
}

function PriceCalculator({ current, applied }: Pick<Rates, "current" | "applied">) {
  const [input, setInput] = useState("")
  const usd = parsePrice(input)
  const invalid = !!input.trim() && usd === null
  const showStore = applied && applied.value !== current?.value

  return (
    <section className="grid min-w-0 gap-2 border-t pt-4">
      <label htmlFor="bcv-price" className="text-sm font-medium">Precio del producto en dólares</label>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
        <input id="bcv-price" type="text" inputMode="decimal" autoComplete="off"
          placeholder="0,00" maxLength={16} value={input} onChange={e => setInput(e.target.value)}
          aria-invalid={invalid} aria-describedby="bcv-result"
          className="h-11 w-full rounded-lg border bg-background pl-8 pr-16 text-base tabular-nums focus-visible:outline-2 focus-visible:outline-primary" />
        {input && <button type="button" className="absolute inset-y-0 right-0 cursor-pointer px-3 text-xs font-medium text-primary"
          onClick={() => setInput("")}>Limpiar</button>}
      </div>
      <div id="bcv-result" aria-live="polite" className="grid gap-1 rounded-lg bg-muted/60 p-3 text-sm">
        {invalid ? <p className="text-destructive">Usa un precio positivo con hasta dos decimales, por ejemplo 2,50.</p> : <>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <span>BCV vigente</span>
            <output htmlFor="bcv-price" className="break-all text-xl font-semibold tabular-nums">
              {!current ? "Sin tasa" : usd === null ? "—" : amount.format(usd * current.value) + " Bs"}
            </output>
          </div>
          {showStore && usd !== null && <div className="flex flex-wrap justify-between gap-x-2 font-medium text-primary">
            <span>Llanero hoy</span><span className="break-all tabular-nums">{amount.format(usd * applied.value)} Bs</span>
          </div>}
          {current && usd !== null && <p className="text-xs text-muted-foreground">
            Tasa usada · {current.value.toLocaleString("es-VE", { maximumFractionDigits: 10 })} Bs por USD
          </p>}
        </>}
      </div>
    </section>
  )
}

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
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm">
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
        <PriceCalculator current={current ?? null} applied={applied ?? null} />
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
