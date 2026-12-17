"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Point = [latitude: number, longitude: number]
type Trace = { label: string; points: Point[] }

const MAX_POINTS = 100
const MAX_FILE_SIZE = 2 * 1024 * 1024

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function readTraces(text: string): Trace[] {
  const root = object(JSON.parse(text.replace(/^\uFEFF/, "")))
  if (!root) return []
  const entries = root.type === "FeatureCollection" && Array.isArray(root.features) ? root.features : [root]

  return entries.flatMap((entry, index) => {
    const feature = object(entry)
    const geometry = feature?.type === "Feature" ? object(feature.geometry) : feature
    const coordinates = geometry?.coordinates
    if (!Array.isArray(coordinates)) return []
    const ring = geometry?.type === "LineString" ? coordinates
      : geometry?.type === "Polygon" && coordinates.length === 1 ? coordinates[0]
        : undefined
    if (!Array.isArray(ring)) return []

    const points: Point[] = []
    for (const pair of ring) {
      if (!Array.isArray(pair)) return []
      const [longitude, latitude] = pair
      if (typeof longitude !== "number" || typeof latitude !== "number" ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return []
      const point: Point = [Number(latitude.toFixed(8)), Number(longitude.toFixed(8))]
      if (String(points.at(-1)) !== String(point)) points.push(point)
    }
    if (String(points[0]) === String(points.at(-1))) points.pop()
    if (new Set(points.map(String)).size < 3) return []

    const properties = object(feature?.properties)
    const name = typeof properties?.name === "string" ? properties.name.trim().slice(0, 80) : ""
    return [{ label: name ? `Trazado ${index + 1} · ${name}` : `Trazado ${index + 1}`, points }]
  })
}

function previewPaths(traces: Trace[]) {
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180
  for (const { points } of traces) {
    for (const [lat, lon] of points) {
      minLat = Math.min(minLat, lat)
      maxLat = Math.max(maxLat, lat)
      minLon = Math.min(minLon, lon)
      maxLon = Math.max(maxLon, lon)
    }
  }
  const scale = Math.min(268 / (maxLon - minLon || 1), 118 / (maxLat - minLat || 1))
  return traces.map(({ points }) => points.map(([lat, lon]) =>
    `${150 + (lon - (minLon + maxLon) / 2) * scale},${75 - (lat - (minLat + maxLat) / 2) * scale}`,
  ).join(" "))
}

export function DeliveryGeoJsonImport({ zoneName, onImport }: { zoneName: string; onImport: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const [traces, setTraces] = useState<Trace[]>([])
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState("")
  const readId = useRef(0)
  const trace = traces[selected]
  const paths = traces.length ? previewPaths(traces) : []

  function changeOpen(next: boolean) {
    readId.current++
    setTraces([])
    setSelected(0)
    setError("")
    setOpen(next)
  }

  async function chooseFile(file: File) {
    const request = ++readId.current
    setTraces([])
    setSelected(0)
    setError("")
    if (file.size > MAX_FILE_SIZE) {
      setError("Elige un archivo GeoJSON de hasta 2 MB.")
      return
    }
    try {
      const candidates = readTraces(await file.text())
      if (request !== readId.current) return
      if (!candidates.length) {
        setError("El archivo necesita al menos un trazado con tres puntos distintos o un polígono sin huecos.")
        return
      }
      setTraces(candidates)
    } catch {
      if (request === readId.current) setError("No se pudo leer el archivo. Expórtalo en formato GeoJSON.")
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">Importar GeoJSON</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar contorno{zoneName ? ` · ${zoneName}` : ""}</DialogTitle>
          <DialogDescription>Selecciona el archivo exportado desde el mapa y elige el trazado para esta zona.</DialogDescription>
        </DialogHeader>
        <Input type="file" aria-label="Archivo GeoJSON" accept=".geojson,.json,application/geo+json,application/json"
          onChange={event => {
            const file = event.target.files?.[0]
            if (file) void chooseFile(file)
            event.target.value = ""
          }} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {trace && (
          <div className="space-y-2">
            <Label className="flex-col items-start">
              Trazado del archivo
              <select className="w-full rounded-md border bg-background px-3 py-2" value={selected}
                onChange={event => setSelected(Number(event.target.value))}>
                {traces.map(({ label, points }, index) => (
                  <option key={index} value={index}>{label} · {points.length} puntos</option>
                ))}
              </select>
            </Label>
            <svg viewBox="0 0 300 150" className="h-36 w-full rounded-md border bg-muted/40"
              role="img" aria-label={`Contorno seleccionado: ${trace.label}`}>
              {paths.map((path, index) => index !== selected && (
                <polygon key={index} points={path} className="fill-none stroke-muted-foreground/50" strokeWidth="1" />
              ))}
              <polygon points={paths[selected]} className="fill-primary/15 stroke-primary" strokeWidth="2" />
            </svg>
            {trace.points.length > MAX_POINTS && (
              <p role="alert" className="text-sm text-destructive">
                Este trazado supera los 100 puntos por zona. Simplifícalo en el mapa y vuelve a exportarlo.
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => changeOpen(false)}>Cancelar</Button>
          <Button type="button" disabled={!trace || trace.points.length > MAX_POINTS} onClick={() => {
            if (!trace || trace.points.length > MAX_POINTS) return
            onImport(trace.points.map(([lat, lon]) => `${lat.toFixed(8)}, ${lon.toFixed(8)}`).join("\n"))
            changeOpen(false)
          }}>Usar contorno</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
