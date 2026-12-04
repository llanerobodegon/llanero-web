"use client"

import Image from "next/image"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { defaultHomePopupButtonText, homePopupButtonFields, homePopupButtonTextLimit, homePopupService, type HomePopup } from "@/src/services/home-popup.service"
import { uploadService } from "@/src/services/upload.service"

export function HomePopupCard() {
  const [saved, setSaved] = useState<HomePopup | null>(null)
  const [draft, setDraft] = useState<HomePopup | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState("")
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let current = true
    void homePopupService.get().then((popup) => {
      if (!current) return
      setSaved(popup)
      setDraft(popup)
    }).catch(() => {
      if (current) setLoadError(true)
    })
    return () => { current = false }
  }, [attempt])

  const chooseImage = (file?: File) => {
    if (!file) return
    if (!["image/jpeg", "image/webp", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast.error("Elige una imagen JPG, WEBP o PNG de hasta 5 MB")
      return
    }
    setImage(file)
    setPreview(URL.createObjectURL(file))
  }

  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview) }
  }, [preview])

  const save = async () => {
    if (!draft || !saved || saving) return
    setSaving(true)
    try {
      const message = draft.message.trim()
      const popup = { ...draft, message }
      let buttonsChanged = false
      for (const [index, { enabled, text, url }] of homePopupButtonFields.entries()) {
        const buttonUrl = draft[url].trim()
        const buttonText = draft[text].trim() || defaultHomePopupButtonText
        const address = buttonUrl.startsWith("https://") && URL.canParse(buttonUrl) ? new URL(buttonUrl) : null
        if (draft[enabled] && (address?.protocol !== "https:" || address.username || address.password)) {
          toast.error(`Escribe una dirección web válida que comience con https:// para el botón ${index + 1}`)
          return
        }
        popup[url] = buttonUrl
        popup[text] = buttonText
        buttonsChanged ||= draft[enabled] !== saved[enabled] ||
          (draft[enabled] && (buttonUrl !== saved[url] || buttonText !== saved[text]))
      }
      const imageUrl = image ? await uploadService.uploadImage(image, "marketing-popup") : draft.imageUrl
      if (image) {
        setDraft({ ...draft, message, imageUrl })
        setImage(null)
        setPreview("")
      }
      if (draft.enabled && !message && !imageUrl) {
        toast.error("Escribe un mensaje o agrega una imagen")
        return
      }
      const contentChanged = message !== saved.message || imageUrl !== saved.imageUrl || buttonsChanged
      popup.imageUrl = imageUrl
      popup.id = contentChanged || !saved.id ? crypto.randomUUID() : saved.id
      await homePopupService.save(popup)
      setSaved(popup)
      setDraft(popup)
      toast.success("Aviso guardado")
    } catch {
      toast.error("No se pudo guardar el aviso")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Aviso emergente en la app</CardTitle>
        <CardDescription>
          Aparece en Inicio. Cada cliente puede cerrarlo hasta que publiques un cambio en el contenido.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loadError ? (
          <Button variant="outline" onClick={() => { setLoadError(false); setAttempt(attempt + 1) }}>
            Reintentar
          </Button>
        ) : draft ? (
          <fieldset className="space-y-4" disabled={saving}>
            <div className="flex items-center gap-3">
              <Switch id="home-popup-enabled" checked={draft.enabled} onCheckedChange={(enabled) => setDraft({ ...draft, enabled })} />
              <Label htmlFor="home-popup-enabled">Aviso activo</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="home-popup-message">Mensaje</Label>
              <Textarea id="home-popup-message" maxLength={280} value={draft.message}
                onChange={(event) => setDraft({ ...draft, message: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="home-popup-image">Imagen</Label>
              {(preview || draft.imageUrl) && (
                <Image src={preview || draft.imageUrl} alt="Vista previa del aviso" unoptimized width={128} height={128} className="rounded-md object-contain" />
              )}
              <Input id="home-popup-image" type="file" className="max-w-sm" accept="image/jpeg,image/webp,image/png"
                onChange={(event) => { chooseImage(event.target.files?.[0]); event.target.value = "" }} />
              <p className="text-sm text-muted-foreground">Recomendado 1080 × 1080 px. JPG, WEBP o PNG.</p>
              {(preview || draft.imageUrl) && (
                <Button variant="ghost" size="sm" onClick={() => { setImage(null); setPreview(""); setDraft({ ...draft, imageUrl: "" }) }}>
                  Quitar imagen
                </Button>
              )}
            </div>
            {homePopupButtonFields.map(({ enabled, text, url }, index) => (
              <div key={enabled} className="space-y-2">
                <div className="flex items-center gap-3">
                  <Switch id={enabled} checked={draft[enabled]}
                    onCheckedChange={(checked) => setDraft({ ...draft, [enabled]: checked })} />
                  <Label htmlFor={enabled}>Mostrar botón {index + 1}</Label>
                </div>
                {draft[enabled] && (
                  <>
                    <Label htmlFor={text}>Texto del botón {index + 1}</Label>
                    <Input id={text} placeholder={defaultHomePopupButtonText} maxLength={homePopupButtonTextLimit}
                      value={draft[text]} onChange={(event) => setDraft({ ...draft, [text]: event.target.value })} />
                    <Label htmlFor={url}>Dirección web del botón {index + 1}</Label>
                    <Input id={url} type="url" placeholder="https://" maxLength={2048}
                      value={draft[url]} onChange={(event) => setDraft({ ...draft, [url]: event.target.value })} />
                  </>
                )}
              </div>
            ))}
            <Button onClick={() => void save()} disabled={saving}>{saving ? "Guardando…" : "Guardar aviso"}</Button>
          </fieldset>
        ) : <p role="status">Cargando aviso…</p>}
      </CardContent>
    </Card>
  )
}
