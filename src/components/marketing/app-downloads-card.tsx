"use client"

import { useEffect, useState } from "react"
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { AppDownloads, StoreDownloads } from "@/src/models/app-downloads.model"

const playStatistics = "https://play.google.com/console/u/0/developers/7169719134340482065/app/4975662714802158144/statistics?metrics=ACTIVE_USERS-ALL-UNIQUE-PER_INTERVAL-DAY&dimension=COUNTRY&dimensionValues=OVERALL%2CVE%2CUS%2CCL%2CCO&dateRange=2026_11_22-2026_12_19&tab=APP_STATISTICS&ctpMetric=DAU_MAU-ACQUISITION_UNSPECIFIED-COUNT_UNSPECIFIED-CALCULATION_UNSPECIFIED-DAY&ctpDateRange=2026_11_22-2026_12_19&ctpDimension=COUNTRY&ctpDimensionValue=OVERALL&ctpPeersetKey=3%3A0aabe53f40f1a86f"
const googlePlayReport = "https://accounts.google.com/AccountChooser?continue=" + encodeURIComponent(playStatistics.replace("/u/0/", "/"))

const number = new Intl.NumberFormat("es-VE")
const day = new Intl.DateTimeFormat("es-VE", { day: "numeric", month: "short", timeZone: "UTC" })
const updated = new Intl.DateTimeFormat("es-VE", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Caracas",
})

function StoreSummary({ name, metric, store, dates }: {
  name: string
  metric: string
  store: StoreDownloads
  dates: string[]
}) {
  const reportedDays = store.status === "ready" ? store.days.filter(({ date }) => dates.includes(date)) : []
  return (
    <div className="rounded-lg border p-4">
      <h3 className="font-medium">{name}</h3>
      <p className="text-sm text-muted-foreground">{metric}</p>
      {reportedDays.length > 0 && (
        <p className="mt-2 text-2xl font-semibold tabular-nums">
          {number.format(reportedDays.reduce((total, { count }) => total + count, 0))}
        </p>
      )}
      <p className="mt-2 text-sm text-muted-foreground">
        {store.status === "unconfigured" && (
          <>
            El panel aún no está conectado a esta tienda. Consulta las cifras en{" "}
            <a
              className="font-medium text-foreground underline underline-offset-4"
              href={name === "iOS" ? "https://appstoreconnect.apple.com/" : playStatistics}
              target="_blank"
              rel="noopener noreferrer"
            >
              {name === "iOS" ? "App Store Connect → Analytics" : "Estadísticas de Llanero Bodegón"}
            </a>.
            {name === "Android" && (
              <a className="mt-2 block underline underline-offset-4" href={googlePlayReport} target="_blank" rel="noopener noreferrer">
                Elegir otra cuenta de Google
              </a>
            )}
          </>
        )}
        {store.status === "error" && "No se pudo consultar el reporte."}
        {store.status === "ready" && (reportedDays.length
          ? `${reportedDays.length} de ${dates.length} días con datos · Consultado ${updated.format(new Date(store.checkedAt))}`
          : "La tienda aún no tiene datos disponibles para este período.")}
      </p>
    </div>
  )
}

export function AppDownloadsCard() {
  const [result, setResult] = useState<AppDownloads | "error" | null>(null)
  const [period, setPeriod] = useState(30)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const response = await fetch("/api/marketing/app-downloads", { signal: controller.signal })
        if (!response.ok) throw new Error("No se pudieron consultar los reportes")
        setResult(await response.json())
      } catch {
        if (!controller.signal.aborted) setResult("error")
      }
    }
    void load()
    return () => controller.abort()
  }, [])

  const data = result && result !== "error" ? result : null
  const dates = data ? Array.from({ length: period }, (_, index) =>
    new Date(Date.parse(data.endDate) - (period - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  ) : []
  const ios = new Map(data?.ios.status === "ready" ? data.ios.days.map(({ date, count }) => [date, count]) : [])
  const android = new Map(data?.android.status === "ready" ? data.android.days.map(({ date, count }) => [date, count]) : [])
  const series = dates.map((date) => ({ date, ios: ios.get(date) ?? null, android: android.get(date) ?? null }))

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Descargas de Llanero App</CardTitle>
        <select
          aria-label="Período de descargas"
          className="rounded-md border bg-background px-3 py-1.5 text-sm"
          value={period}
          onChange={(event) => setPeriod(Number(event.target.value))}
          disabled={!data}
        >
          <option value={7}>Últimos 7 días</option>
          <option value={30}>Últimos 30 días</option>
        </select>
      </CardHeader>
      <CardContent className="space-y-4">
        {result === null && <p role="status" className="text-sm text-muted-foreground">Consultando reportes…</p>}
        {result === "error" && <p role="alert" className="text-sm text-destructive">No se pudieron consultar los reportes.</p>}
        {data && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <StoreSummary name="iOS" metric="Descargas por primera vez · App Store" store={data.ios} dates={dates} />
              <StoreSummary name="Android" metric="Instalaciones de usuarios · Google Play" store={data.android} dates={dates} />
            </div>
            {series.some(({ ios, android }) => ios !== null || android !== null) && (
              <div className="h-64 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} accessibilityLayer margin={{ top: 8, right: 12 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="date" tickFormatter={(value) => day.format(new Date(value))} minTickGap={24} />
                    <YAxis allowDecimals={false} width={44} />
                    <Tooltip labelFormatter={(value) => day.format(new Date(String(value)))} />
                    <Line name="iOS" dataKey="ios" stroke="var(--chart-1)" strokeWidth={2} />
                    <Line name="Android" dataKey="android" stroke="var(--chart-2)" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            <p className="text-sm text-muted-foreground">Cada tienda publica sus cifras con retraso. Los días sin datos quedan fuera de los totales.</p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
