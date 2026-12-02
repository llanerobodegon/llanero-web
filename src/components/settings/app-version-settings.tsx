"use client"

import { useEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { storeSettingsService, type AppVersionSettings } from "@/src/services/store-settings.service"

const buildFields = [
  { key: "ios", label: "Última compilación publicada en iOS" },
  { key: "android", label: "Última compilación publicada en Android" },
  { key: "testflight", label: "Compilación objetivo para probar en TestFlight" },
] as const

export function AppVersionSettingsCard() {
  const [settings, setSettings] = useState<AppVersionSettings | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    storeSettingsService.getAppVersionSettings().then(
      (value) => { if (active) setSettings(value) },
      () => { if (active) setLoadFailed(true) },
    )
    return () => { active = false }
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!settings) return
    setSaving(true)
    try {
      await storeSettingsService.saveAppVersionSettings(settings)
      toast.success("Aviso de actualización guardado")
    } catch {
      toast.error("No se pudo guardar el aviso")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Versión de la app</CardTitle>
        <CardDescription>
          Usa el número de compilación. Actualiza los valores públicos cuando la versión esté en la tienda.
          Deja el campo vacío o usa 0 para desactivar un destino.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {settings ? (
          <form onSubmit={save} className="space-y-4">
            <div className="flex items-center gap-3">
              <Switch id="app-version-enabled" checked={settings.enabled}
                onCheckedChange={(enabled) => setSettings({ ...settings, enabled })} disabled={saving} />
              <Label htmlFor="app-version-enabled">Aviso activo</Label>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {buildFields.map(({ key, label }) => (
                <div className="space-y-2" key={key}>
                  <Label htmlFor={`app-version-${key}`}>{label}</Label>
                  <Input id={`app-version-${key}`} type="number" min={0} max={2147483647}
                    step={1} placeholder="0" value={settings[key]}
                    onChange={(event) => setSettings({ ...settings, [key]: event.target.value })}
                    disabled={saving} />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="app-version-message">Mensaje del aviso</Label>
              <Textarea id="app-version-message" rows={3} maxLength={300} value={settings.message}
                onChange={(event) => setSettings({ ...settings, message: event.target.value })}
                disabled={saving} />
            </div>
            <Button type="submit" disabled={saving}>Guardar</Button>
          </form>
        ) : <p className="text-sm text-muted-foreground">{loadFailed ? "No se pudo cargar el aviso." : "Cargando aviso…"}</p>}
      </CardContent>
    </Card>
  )
}
