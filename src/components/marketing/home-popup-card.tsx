"use client"

import Image from "next/image"
import { X } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { CardContent } from "@/components/ui/card"
import { MarketingDisclosure } from "./marketing-disclosure"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { defaultHomePopupButtonText, homePopupButtonFields, homePopupButtonTextLimit, homePopupService, type HomePopup } from "@/src/services/home-popup.service"
import { uploadService } from "@/src/services/upload.service"

function HomePopupActivity({ popup }: { popup: HomePopup }) {
  const [activity, setActivity] = useState<{ views: number; firstButton: number; secondButton: number } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function load() {
    setLoading(true)
    setError("")
    try {
      const response = await fetch(`/api/marketing/home-popup-activity?popup=${encodeURIComponent(popup.id)}`)
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      setActivity(data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo cargar la actividad.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="mt-6 space-y-3 border-t pt-4" aria-label="Actividad del aviso guardado">
      <Button type="button" variant="outline" onClick={load} disabled={loading}>
        {loading ? "Cargando…" : activity ? "Actualizar actividad" : "Ver actividad del aviso"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {activity && (
        <dl className="space-y-1 text-sm" aria-live="polite">
          <div><dt className="inline font-medium">Clientes que vieron el aviso </dt><dd className="inline">{activity.views}</dd></div>
          {popup.buttonEnabled && <div><dt className="inline font-medium">Botón 1 · {popup.buttonText} </dt><dd className="inline">{activity.firstButton}</dd></div>}
          {popup.secondButtonEnabled && <div><dt className="inline font-medium">Botón 2 · {popup.secondButtonText} </dt><dd className="inline">{activity.secondButton}</dd></div>}
        </dl>
      )}
    </section>
  )
}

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
    <MarketingDisclosure
      title="Aviso emergente en la app"
      description="Aparece en Inicio. Cada cliente puede cerrarlo hasta que publiques un cambio en el contenido."
    >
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
                <div className="relative w-fit">
                  <Image src={preview || draft.imageUrl} alt="Vista previa del aviso" unoptimized width={128} height={128} className="rounded-md object-contain" />
                  <Button type="button" variant="destructive" size="icon-sm" className="absolute right-1 top-1 rounded-full"
                    aria-label="Quitar imagen del aviso" title="Quitar imagen" disabled={saving}
                    onClick={() => {
                      setImage(null)
                      setPreview("")
                      setDraft(current => current && { ...current, imageUrl: "" })
                    }}>
                    <X aria-hidden="true" />
                  </Button>
                </div>
              )}
              <Input id="home-popup-image" type="file" className="max-w-sm" accept="image/jpeg,image/webp,image/png"
                onChange={(event) => { chooseImage(event.target.files?.[0]); event.target.value = "" }} />
              <p className="text-sm text-muted-foreground">Recomendado 1080 × 1080 px. JPG, WEBP o PNG.</p>
              {saved?.imageUrl && !preview && !draft.imageUrl && (
                <p role="status" className="text-sm text-muted-foreground">
                  Pulsa «Guardar aviso» para retirar la imagen en la app.
                </p>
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
        {saved?.id && <HomePopupActivity key={saved.id} popup={saved} />}
      </CardContent>
    </MarketingDisclosure>
  )
}
