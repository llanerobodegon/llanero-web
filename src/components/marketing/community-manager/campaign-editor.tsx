"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { productService, type Product } from "@/src/services/product.service"
import { uploadService } from "@/src/services/upload.service"
import { drawCampaign, officialLogo, type Campaign, type CampaignStatus, type Format } from "./campaign-art"

export type SavedText = { id?: string; name: string; body: string }

export async function copyCaption(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success("Texto copiado")
  } catch {
    toast.error("No se pudo copiar el texto")
  }
}

export function CampaignEditor({
  initial,
  texts,
  onSave,
  onClose,
}: {
  initial: Campaign
  texts: SavedText[]
  onSave: (campaign: Campaign) => Promise<boolean>
  onClose: () => void
}) {
  const [campaign, setCampaign] = useState(initial)
  const [format, setFormat] = useState<Format>("feed")
  const [art, setArt] = useState<{ url: string; image: HTMLImageElement | null }>()
  const [logo, setLogo] = useState<HTMLImageElement | null>()
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [search, setSearch] = useState("")
  const [products, setProducts] = useState<Product[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const imageUrl = campaign.image_url
  const imagePending = Boolean(imageUrl && art?.url !== imageUrl)
  const imageError = Boolean(imageUrl && art?.url === imageUrl && !art.image)

  useEffect(() => {
    const image = new Image()
    image.onload = () => setLogo(image)
    image.onerror = () => setLogo(null)
    image.src = officialLogo
    return () => { image.onload = null; image.onerror = null }
  }, [])

  useEffect(() => {
    if (!imageUrl) return
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.onload = () => setArt({ url: imageUrl, image })
    image.onerror = () => setArt({ url: imageUrl, image: null })
    image.src = imageUrl
    return () => { image.onload = null; image.onerror = null }
  }, [imageUrl])

  useEffect(() => {
    if (canvas.current && logo) drawCampaign(canvas.current, campaign, format, imageUrl && art?.url === imageUrl ? art.image : null, logo)
  }, [campaign, format, imageUrl, art, logo])

  function update<Key extends keyof Campaign>(key: Key, value: Campaign[Key]) {
    setCampaign((previous) => ({ ...previous, [key]: value }))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || uploading || !campaign.title.trim()) return
    const action = (event.nativeEvent as SubmitEvent).submitter
    const status = action instanceof HTMLButtonElement && action.value
      ? action.value as CampaignStatus
      : "draft"
    setSaving(true)
    try {
      await onSave({ ...campaign, status, title: campaign.title.trim() })
    } finally {
      setSaving(false)
    }
  }

  async function findProducts() {
    if (!search.trim() || searching) return
    setSearching(true)
    setProducts([])
    setSearched(false)
    try {
      const result = await productService.getPaginated({ page: 1, pageSize: 6 }, {
        search: search.trim(), isActive: true,
      })
      setProducts(result.data)
      setSearched(true)
    } catch {
      toast.error("No se pudo buscar en el catálogo")
    } finally {
      setSearching(false)
    }
  }

  async function upload(file?: File) {
    if (!file) return
    const extensions: Record<string, string> = {
      "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp",
    }
    const extension = extensions[file.type]
    if (!extension || file.size > 5 * 1024 * 1024) {
      toast.error("Usa un PNG, JPG o WebP de hasta 5 MB")
      return
    }
    setUploading(true)
    try {
      const safeFile = new File([file], `artwork.${extension}`, { type: file.type })
      update("image_url", await uploadService.uploadImage(safeFile, "community"))
    } catch {
      toast.error("No se pudo subir la imagen")
    } finally {
      setUploading(false)
    }
  }

  function download() {
    if (!canvas.current || !logo || imagePending || imageError) return
    drawCampaign(canvas.current, campaign, format, imageUrl && art?.url === imageUrl ? art.image : null, logo)
    canvas.current.toBlob((blob) => {
      if (!blob) {
        toast.error("No se pudo generar el PNG")
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `llanero-${campaign.publication_date}-${format}.png`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }, "image/png")
  }

  return (
    <form onSubmit={save} className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="campaign-date">Fecha de publicación</Label>
          <Input id="campaign-date" type="date" required value={campaign.publication_date}
            onChange={(event) => update("publication_date", event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="campaign-title">Titular</Label>
          <Input id="campaign-title" required maxLength={85} value={campaign.title}
            onChange={(event) => update("title", event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="campaign-subtitle">Subtítulo</Label>
          <Input id="campaign-subtitle" maxLength={125} value={campaign.subtitle}
            onChange={(event) => update("subtitle", event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="campaign-cta">Llamado a la acción</Label>
          <Input id="campaign-cta" maxLength={75} value={campaign.cta}
            onChange={(event) => update("cta", event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="campaign-upload">Imagen de la campaña</Label>
          <div className="flex gap-2">
            <Input id="campaign-upload" type="file" accept="image/png,image/jpeg,image/webp" disabled={uploading || saving}
              onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = "" }} />
            {imageUrl && <Button type="button" variant="outline" onClick={() => update("image_url", "")}>Quitar</Button>}
          </div>
          {uploading && <p role="status" className="text-sm text-muted-foreground">Subiendo imagen…</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="campaign-product">Producto del catálogo</Label>
          <div className="flex gap-2">
            <Input id="campaign-product" value={search} placeholder="Nombre o SKU" onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void findProducts() } }} />
            <Button type="button" variant="outline" disabled={searching || !search.trim()} onClick={findProducts}>
              {searching ? "Buscando…" : "Buscar"}
            </Button>
          </div>
          {searched && products.length === 0 && <p className="text-sm text-muted-foreground">Sin productos activos para esa búsqueda.</p>}
          {products.length > 0 && (
            <ul className="divide-y rounded-md border">
              {products.map((product) => (
                <li key={product.id}>
                  <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => {
                    setCampaign((previous) => ({
                      ...previous, title: product.name.slice(0, 85), image_url: product.imageUrls[0] ?? "",
                    }))
                    setProducts([])
                    setSearched(false)
                  }}>
                    {product.name} {product.sku && <span className="text-muted-foreground">· {product.sku}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="campaign-caption">Texto para Instagram</Label>
          {texts.length > 0 && (
            <select aria-label="Usar texto guardado" className="w-full rounded-md border bg-background p-2 text-sm" value=""
              onChange={(event) => {
                const text = texts.find((item) => item.id === event.target.value)
                if (text) update("caption", text.body)
              }}>
              <option value="">Usar texto guardado</option>
              {texts.map((text) => <option key={text.id} value={text.id}>{text.name}</option>)}
            </select>
          )}
          <Textarea id="campaign-caption" rows={4} maxLength={2200} value={campaign.caption}
            onChange={(event) => update("caption", event.target.value)} />
          <Button type="button" variant="outline" disabled={!campaign.caption.trim()} onClick={() => copyCaption(campaign.caption)}>Copiar texto</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" value="draft" variant="outline" disabled={saving || uploading}>
            {initial.status === "published" ? "Guardar como nuevo borrador" : "Guardar borrador"}
          </Button>
          {initial.status !== "published" && (
            <Button type="submit" value="approved" disabled={saving || uploading || !logo || imagePending || imageError}>Guardar y aprobar</Button>
          )}
          <Button type="button" variant="ghost" disabled={saving || uploading} onClick={onClose}>Cerrar editor</Button>
        </div>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={format === "feed" ? "default" : "outline"} aria-pressed={format === "feed"} onClick={() => setFormat("feed")}>Feed · 4:5</Button>
          <Button type="button" variant={format === "story" ? "default" : "outline"} aria-pressed={format === "story"} onClick={() => setFormat("story")}>Historia · 9:16</Button>
          <Button type="button" variant="outline" disabled={!logo || imagePending || imageError || uploading} onClick={download}>Descargar PNG</Button>
        </div>
        {imagePending && <p role="status" className="text-sm">Cargando imagen…</p>}
        {imageError && <p role="alert" className="text-sm text-destructive">La imagen no se pudo cargar. Sube una copia o elige otra imagen.</p>}
        {logo === null && <p role="alert" className="text-sm text-destructive">No se pudo cargar el logo oficial. Recarga el editor para exportar la pieza.</p>}
        <canvas ref={canvas} role="img" aria-label={`Vista previa de ${format === "story" ? "historia" : "feed"}`}
          className="mx-auto block h-auto w-full max-w-[430px] rounded-lg border"
          style={{ aspectRatio: format === "story" ? "9/16" : "4/5" }} />
      </div>
    </form>
  )
}
