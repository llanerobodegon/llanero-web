"use client"

import { useEffect, useId, useState } from "react"
import { ChevronDown, Clock } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import type { Warehouse } from "@/src/models/warehouse.model"
import {
  storeSettingsService, type WarehouseOpeningDay, type WarehouseOpeningHours,
} from "@/src/services/store-settings.service"

const weekdays = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
const caracasDate = new Intl.DateTimeFormat("es-VE", {
  timeZone: "America/Caracas", weekday: "long", hour: "numeric", minute: "2-digit", hour12: true,
})

function inputTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
}

function minutesOf(time: string) {
  if (!time) return Number.NaN
  const [hour, minute] = time.split(":").map(Number)
  return 60 * hour + minute
}

function ScheduleForm({ warehouse, saved, storeOpen, onSaved }: {
  warehouse: Warehouse
  saved?: WarehouseOpeningHours
  storeOpen: boolean
  onSaved: () => void
}) {
  const [enabled, setEnabled] = useState(Boolean(saved?.enabled))
  const [hours, setHours] = useState<WarehouseOpeningDay[]>(saved?.hours ?? [])
  const [saving, setSaving] = useState(false)
  const valid = !enabled || (hours.length > 0
    && hours.every(({ opens, closes }) => Number.isFinite(opens) && Number.isFinite(closes) && opens !== closes))

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!valid) return
    setSaving(true)
    try {
      await storeSettingsService.saveWarehouseOpeningHours(warehouse.id, enabled, enabled ? hours : saved?.hours ?? [])
      onSaved()
      toast.success("Horario guardado")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar el horario")
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="automatic-hours">Seguir horario automático</Label>
        <Switch id="automatic-hours" checked={enabled} onCheckedChange={setEnabled} disabled={saving} />
      </div>

      {enabled && (
        <div className="space-y-3">
          {weekdays.map((name, index) => {
            const day = index + 1
            const entry = hours.find((hour) => hour.day === day)
            return (
              <div key={day} className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 rounded-md border px-3 py-2">
                <Label htmlFor={`hours-day-${day}`}>{name}</Label>
                <Switch
                  id={`hours-day-${day}`}
                  checked={Boolean(entry)}
                  disabled={saving}
                  onCheckedChange={(checked) => setHours((previous) => checked
                    ? [...previous, { day, opens: 480, closes: 1200 }]
                    : previous.filter((hour) => hour.day !== day))}
                />
                {entry && (
                  <div className="col-span-2 grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor={`hours-open-${day}`} className="text-xs">Apertura<span className="sr-only"> de {name}</span></Label>
                      <Input id={`hours-open-${day}`} type="time" value={Number.isFinite(entry.opens) ? inputTime(entry.opens) : ""}
                        onChange={(event) => {
                          const opens = minutesOf(event.target.value)
                          setHours((previous) => previous.map((hour) => hour.day === day ? { ...hour, opens } : hour))
                        }}
                        disabled={saving} required />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`hours-close-${day}`} className="text-xs">Cierre<span className="sr-only"> de {name}</span></Label>
                      <Input id={`hours-close-${day}`} type="time" value={Number.isFinite(entry.closes) ? inputTime(entry.closes) : ""}
                        onChange={(event) => {
                          const closes = minutesOf(event.target.value)
                          setHours((previous) => previous.map((hour) => hour.day === day ? { ...hour, closes } : hour))
                        }}
                        disabled={saving} required />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          <p className="text-xs text-muted-foreground">Si la hora de cierre es menor que la de apertura, el bodegón cierra al día siguiente.</p>
        </div>
      )}

      {saved?.enabled && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {!storeOpen ? "El cierre general está activo."
            : saved.next_at ? `${saved.is_open ? "Cierra" : "Abre"} el ${caracasDate.format(new Date(saved.next_at))}.`
            : warehouse.isActive ? "El horario automático está activo." : "El bodegón está oculto en la app."}
        </p>
      )}

      <Button type="submit" disabled={saving || !valid}>
        {saving ? "Guardando…" : "Guardar horario"}
      </Button>
    </form>
  )
}

export function WarehouseHoursCard({ warehouses, storeOpen, revision, onSaved }: {
  warehouses: Warehouse[]
  storeOpen: boolean
  revision: number
  onSaved: () => void
}) {
  const [selectedId, setSelectedId] = useState("")
  const [expanded, setExpanded] = useState(false)
  const contentId = useId()
  const [schedules, setSchedules] = useState<WarehouseOpeningHours[] | null>(null)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const data = await storeSettingsService.getWarehouseOpeningHours()
        if (!active) return
        setSchedules(data)
        setError(false)
      } catch {
        if (active) setError(true)
      }
    }
    void load()
    const interval = window.setInterval(load, 30000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [revision, reload])

  const warehouse = warehouses.find((item) => item.id === selectedId) ?? warehouses[0]
  const saved = schedules?.find((item) => item.warehouse_id === warehouse?.id)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="h-5 w-5 text-muted-foreground" />
          Horario automático
        </CardTitle>
        <CardDescription>Programa la apertura y el cierre por bodegón, en hora de Venezuela.</CardDescription>
        <CardAction>
          <Button type="button" variant="ghost" size="icon-sm"
            aria-label={expanded ? "Ocultar horarios" : "Mostrar horarios"}
            aria-expanded={expanded} aria-controls={contentId}
            onClick={() => setExpanded((value) => !value)}>
            <ChevronDown aria-hidden="true" className={expanded ? "rotate-180" : undefined} />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent id={contentId} hidden={!expanded} className="space-y-4">
        {warehouse && (
          <div className="space-y-2">
            <Label htmlFor="schedule-warehouse">Bodegón</Label>
            <Select value={warehouse.id} onValueChange={setSelectedId}>
              <SelectTrigger id="schedule-warehouse"><SelectValue /></SelectTrigger>
              <SelectContent>
                {warehouses.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        {error ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">No se pudieron cargar los horarios.</p>
            <Button variant="outline" onClick={() => setReload((value) => value + 1)}>Reintentar</Button>
          </div>
        ) : schedules === null ? (
          <p role="status" className="text-sm text-muted-foreground">Cargando horarios…</p>
        ) : warehouse ? (
          <ScheduleForm key={warehouse.id} warehouse={warehouse} saved={saved} storeOpen={storeOpen} onSaved={onSaved} />
        ) : (
          <p className="text-sm text-muted-foreground">Agrega un bodegón para programar su horario.</p>
        )}
      </CardContent>
    </Card>
  )
}
