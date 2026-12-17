"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { createClient } from "@/lib/supabase/client"
import { DeliveryGeoJsonImport } from "./delivery-geojson-import"

type Zone = { name: string; enabled?: boolean; excluded: boolean; price: number; points: number[][] }
type Configuration = { preferred_mode: "fixed" | "zones"; zones: Zone[] }
type Match = { name: string; excluded: boolean; price: number | null }

export function DeliveryZonesSettings({ warehouseId }: { warehouseId: string }) {
  const [config, setConfig] = useState<Configuration | null>(null)
  const [geometry, setGeometry] = useState<string[]>([])
  const [point, setPoint] = useState("")
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState("")
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    void createClient().from("warehouse_delivery_zones").select("preferred_mode,zones")
      .eq("warehouse_id", warehouseId).maybeSingle<Configuration>().then(({ data, error }) => {
        if (!current) return
        if (error) {
          setMessage("No se pudo cargar la configuración de delivery.")
          return
        }
        setConfig(data ?? { preferred_mode: "fixed", zones: [] })
        setGeometry(data?.zones.map(zone => zone.points.map(vertex => vertex.join(", ")).join("\n")) ?? [])
      })
    return () => { current = false }
  }, [warehouseId, attempt])

  function action(preview: boolean) {
    if (!config || working) return
    setWorking(true)
    setMessage("")
    void (async () => {
      const zones = config.zones.map((zone, index) => ({
        ...zone,
        enabled: zone.enabled !== false,
        name: zone.name.trim(),
        points: geometry[index].split("\n").filter(line => line.trim()).map(parsePoint),
      }))
      if (zones.some(zone => !zone.name || zone.points.length > 100 ||
        zone.points.some(vertex => vertex.length !== 2) || new Set(zone.points.map(vertex => vertex.join(","))).size < 3)) {
        throw new Error("Completa el nombre y entre 3 y 100 puntos válidos por zona, con al menos tres puntos distintos.")
      }
      if (zones.some(zone => !zone.excluded && (!Number.isFinite(zone.price) || zone.price < 0 ||
        zone.price > 99999999.99 || Math.abs(zone.price * 100 - Math.round(zone.price * 100)) > 0.00001))) {
        throw new Error("Indica una tarifa válida con hasta dos decimales en cada zona atendida.")
      }
      const supabase = createClient()
      if (preview) {
        const [lat, lon] = parsePoint(point)
        if (lat === undefined || lon === undefined) throw new Error("Escribe una latitud y longitud válidas.")
        const { data, error } = await supabase.rpc("preview_warehouse_delivery_zone", {
          p_zones: zones, p_latitude: lat, p_longitude: lon,
        })
        if (error) throw new Error("No se pudo probar el punto.")
        const match = data as Match | null
        setMessage(match && !match.excluded && match.price !== null
          ? `${match.name} · Envío US$ ${match.price.toFixed(2)}`
          : match ? `${match.name} · Solo retiro` : "Fuera de cobertura · Solo retiro")
        return
      }
      const { data: saved, error } = await supabase.from("warehouse_delivery_zones").upsert({
        warehouse_id: warehouseId, preferred_mode: config.preferred_mode, zones,
      }).select("preferred_mode,zones").single<Configuration>()
      if (error) throw new Error("No se pudo guardar. Revisa los precios y configura una zona atendida para seleccionar el modo por zonas.")
      if (!saved || saved.zones.length !== zones.length || zones.some((zone, index) =>
        saved.zones[index].name !== zone.name || JSON.stringify(saved.zones[index].points) !== JSON.stringify(zone.points),
      )) {
        throw new Error("No se pudo confirmar el contorno guardado. Vuelve a abrir la zona antes de repetir el guardado.")
      }
      const updatedContours = zones
        .filter((zone, index) => JSON.stringify(zone.points) !== JSON.stringify(config.zones[index].points))
        .map(zone => `${zone.name} (${zone.points.length} puntos)`)
      setConfig(saved)
      const confirmation = updatedContours.length
        ? `Contorno guardado: ${updatedContours.join(", ")}.`
        : "Configuración de delivery guardada."
      setMessage(confirmation)
      toast.success(confirmation)
    })().catch(error => {
      const message = error instanceof Error ? error.message : "No se pudo completar la operación."
      setMessage(message)
      if (!preview) toast.error(message)
    }).finally(() => setWorking(false))
  }

  if (!config) return (
    <div className="text-sm text-muted-foreground">
      {message || "Cargando configuración de delivery…"}
      {message && <Button type="button" variant="ghost" onClick={() => { setMessage(""); setAttempt(value => value + 1) }}>Reintentar</Button>}
    </div>
  )

  function editZone(index: number, change: Partial<Zone>) {
    setConfig(current => current && ({ ...current, zones: current.zones.map((zone, i) => i === index ? { ...zone, ...change } : zone) }))
  }

  return (
    <fieldset disabled={working} className="space-y-4 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">Piloto de delivery</legend>
      <div className="flex items-center gap-2">
        <Switch id="warehouse-zone-mode" checked={config.preferred_mode === "zones"}
          onCheckedChange={checked => setConfig({ ...config, preferred_mode: checked ? "zones" : "fixed" })} />
        <Label htmlFor="warehouse-zone-mode">Preparar modo por zonas</Label>
      </div>
      <p className="text-sm text-muted-foreground">Configuración de prueba. El cobro actual usa la tarifa fija hasta conectar el piloto con el pago.</p>
      <p className="text-sm text-muted-foreground">Las zonas pausadas conservan sus datos. Entre las zonas activas, las exclusiones tienen prioridad y los empates se resuelven por el orden de la lista.</p>
      {config.zones.map((zone, index) => (
        <div className="space-y-2 rounded-md border p-3" key={index}>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`zone-enabled-${index}`}>{zone.enabled === false ? "Zona pausada" : "Zona activa"}</Label>
            <Switch id={`zone-enabled-${index}`} aria-label={`Activar zona ${zone.name || index + 1}`}
              checked={zone.enabled !== false} onCheckedChange={enabled => editZone(index, { enabled })} />
          </div>
          <Label htmlFor={`zone-name-${index}`}>Nombre de la zona</Label>
          <Input id={`zone-name-${index}`} maxLength={80} value={zone.name} onChange={event => editZone(index, { name: event.target.value })} />
          <Label className="flex gap-2"><input type="checkbox" checked={zone.excluded}
            onChange={event => editZone(index, { excluded: event.target.checked })} /> Solo retiro</Label>
          {!zone.excluded && <>
            <Label htmlFor={`zone-fee-${index}`}>Tarifa (US$)</Label>
            <Input id={`zone-fee-${index}`} type="number" min={0} step="0.01" value={Number.isFinite(zone.price) ? zone.price : ""}
              onChange={event => editZone(index, { price: event.target.valueAsNumber })} />
          </>}
          <Label htmlFor={`zone-polygon-${index}`}>Contorno · latitud, longitud por línea</Label>
          <Textarea id={`zone-polygon-${index}`} value={geometry[index]} rows={3} maxLength={6000}
            className="field-sizing-fixed h-16 resize-y overflow-y-auto leading-4"
            onChange={event => setGeometry(current => current.map((text, i) => i === index ? event.target.value : text))} />
          <DeliveryGeoJsonImport zoneName={zone.name} onImport={contour => {
            setGeometry(current => current.map((text, i) => i === index ? contour : text))
            const confirmation = `Contorno cargado en ${zone.name.trim() || `zona ${index + 1}`}. Pulsa «Guardar configuración de delivery» para aplicarlo.`
            setMessage(confirmation)
            toast.info(confirmation)
          }} />
          <Button type="button" variant="ghost" onClick={() => {
            setConfig({ ...config, zones: config.zones.filter((_, i) => i !== index) })
            setGeometry(current => current.filter((_, i) => i !== index))
          }}>Quitar zona</Button>
        </div>
      ))}
      <Button type="button" variant="outline" disabled={config.zones.length >= 50} onClick={() => {
        setConfig({ ...config, zones: [...config.zones, { name: "", enabled: true, excluded: false, price: 2.5, points: [] }] })
        setGeometry(current => [...current, ""])
      }}>Agregar zona</Button>
      <div className="space-y-2">
        <Label htmlFor="delivery-preview-pin">Probar ubicación · latitud, longitud</Label>
        <Input id="delivery-preview-pin" value={point} onChange={event => setPoint(event.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => action(true)}>Probar tarifa</Button>
          <Button type="button" onClick={() => action(false)}>Guardar configuración de delivery</Button>
        </div>
      </div>
      <p role="status" className="text-sm">{message}</p>
    </fieldset>
  )
}

function parsePoint(text: string) {
  const parts = text.split(",").map(value => value.trim())
  if (parts.length !== 2 || parts.some(value => !/^-?\d+(\.\d+)?$/.test(value))) return []
  const [lat, lon] = parts.map(Number)
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : []
}
