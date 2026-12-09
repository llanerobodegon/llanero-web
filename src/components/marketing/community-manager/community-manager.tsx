"use client"

import Link from "next/link"
import Image from "next/image"
import { useCallback, useEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { createClient } from "@/lib/supabase/client"
import { officialLogo, templates, type Campaign, type CampaignStatus, type Template } from "./campaign-art"
import { CampaignEditor, copyCaption, type SavedText } from "./campaign-editor"

const supabase = createClient()
const statusLabels: Record<CampaignStatus, string> = {
  draft: "Borrador", approved: "Aprobada", published: "Publicada",
}
const dayFormat = new Intl.DateTimeFormat("es-VE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
const dateFormat = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Caracas",
})
const blankText: SavedText = { name: "", body: "" }

function today() {
  const parts = Object.fromEntries(dateFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

function addDays(date: string, count: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + count)
  return value.toISOString().slice(0, 10)
}

function weekStart(date: string) {
  return addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))
}

function dateLabel(date: string) {
  return dayFormat.format(new Date(`${date}T00:00:00Z`))
}

export function CommunityManager() {
  const [week, setWeek] = useState(() => weekStart(today()))
  const [tab, setTab] = useState("calendar")
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [texts, setTexts] = useState<SavedText[]>([])
  const [editor, setEditor] = useState<Campaign>()
  const [text, setText] = useState<SavedText>(blankText)
  const [calendarLoading, setCalendarLoading] = useState(true)
  const [calendarError, setCalendarError] = useState(false)
  const [textsLoading, setTextsLoading] = useState(true)
  const [textsError, setTextsError] = useState(false)
  const [textBusy, setTextBusy] = useState(false)
  const [publishing, setPublishing] = useState<string>()
  const [calendarVersion, setCalendarVersion] = useState(0)
  const [textsVersion, setTextsVersion] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      setCalendarLoading(true)
      setCalendarError(false)
      const { data, error } = await supabase.from("community_publications").select("*")
        .gte("publication_date", week).lte("publication_date", addDays(week, 6))
        .order("publication_date").order("created_at")
      if (!active) return
      setCampaigns((data ?? []) as Campaign[])
      setCalendarError(Boolean(error))
      setCalendarLoading(false)
    }
    void load()
    return () => { active = false }
  }, [week, calendarVersion])

  useEffect(() => {
    let active = true
    async function load() {
      setTextsLoading(true)
      setTextsError(false)
      const { data, error } = await supabase.from("community_saved_texts").select("id,name,body").order("name")
      if (!active) return
      setTexts(data ?? [])
      setTextsError(Boolean(error))
      setTextsLoading(false)
    }
    void load()
    return () => { active = false }
  }, [textsVersion])

  function openTemplate(template: Template, publicationDate = today()) {
    const { title, subtitle, cta, caption, image_url } = templates[template]
    setEditor({ title, subtitle, cta, caption, image_url, template, publication_date: publicationDate, status: "draft" })
  }

  async function saveCampaign(campaign: Campaign) {
    const row = {
      template: campaign.template, title: campaign.title, subtitle: campaign.subtitle,
      cta: campaign.cta, caption: campaign.caption, image_url: campaign.image_url,
      publication_date: campaign.publication_date, status: campaign.status,
    }
    const table = supabase.from("community_publications")
    const query = campaign.id && editor && editor.status !== "published"
      ? table.update(row).eq("id", campaign.id).eq("status", editor.status)
      : table.insert(row)
    const { error } = await query.select("id").single()
    if (error) {
      toast.error("No se pudo guardar la publicación")
      return false
    }
    toast.success(campaign.status === "approved" ? "Publicación aprobada" : "Borrador guardado")
    setEditor(undefined)
    setTab("calendar")
    setWeek(weekStart(campaign.publication_date))
    setCalendarVersion((version) => version + 1)
    return true
  }

  async function markPublished(id: string) {
    setPublishing(id)
    try {
      const { error } = await supabase.from("community_publications").update({ status: "published" })
        .eq("id", id).eq("status", "approved").select("id").single()
      if (error) {
        toast.error("No se pudo marcar como publicada. Revisa el estado de la pieza.")
      } else {
        toast.success("Marcada como publicada")
      }
      setCalendarVersion((version) => version + 1)
    } finally {
      setPublishing(undefined)
    }
  }

  const closeEditor = useCallback(() => {
    setEditor(undefined)
    setTab("calendar")
  }, [])

  async function saveText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (textBusy || !text.name.trim() || !text.body.trim()) return
    setTextBusy(true)
    try {
      const row = { name: text.name.trim(), body: text.body.trim() }
      const table = supabase.from("community_saved_texts")
      const query = text.id ? table.update(row).eq("id", text.id) : table.insert(row)
      const { error } = await query.select("id").single()
      if (error) {
        toast.error("No se pudo guardar el texto")
        return
      }
      setText(blankText)
      setTextsVersion((version) => version + 1)
      toast.success("Texto guardado")
    } finally {
      setTextBusy(false)
    }
  }

  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index))

  return (
    <main className="mx-auto w-full max-w-[1200px] space-y-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {editor ? (
            <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={closeEditor}>
              ← Calendario
            </button>
          ) : (
            <Link className="text-sm text-muted-foreground hover:underline" href="/admin/marketing">← Marketing</Link>
          )}
          <h1 className="mt-1 text-2xl font-semibold">Community Manager</h1>
          <p className="text-sm text-muted-foreground">Campañas de Instagram de Llanero Bodegón</p>
        </div>
        {!editor && <Button onClick={() => openTemplate("app")}>Nueva publicación</Button>}
      </header>

      {editor ? (
        <Card>
          <CardHeader><CardTitle>{editor.id ? "Editar publicación" : templates[editor.template].label}</CardTitle></CardHeader>
          <CardContent><CampaignEditor initial={editor} texts={texts} onSave={saveCampaign} onClose={closeEditor} /></CardContent>
        </Card>
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="gap-5">
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="calendar">Calendario</TabsTrigger>
            <TabsTrigger value="templates">Plantillas</TabsTrigger>
            <TabsTrigger value="texts">Textos reutilizables</TabsTrigger>
          </TabsList>
          <TabsContent value="calendar" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-medium">{dateLabel(week)} – {dateLabel(days[6])}</h2>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setWeek(addDays(week, -7))}>Anterior</Button>
                <Button variant="outline" size="sm" onClick={() => setWeek(weekStart(today()))}>Hoy</Button>
                <Button variant="outline" size="sm" onClick={() => setWeek(addDays(week, 7))}>Siguiente</Button>
              </div>
            </div>
            {calendarLoading ? <p role="status">Cargando calendario…</p> : calendarError ? (
              <div className="flex flex-wrap items-center gap-3">
                <p role="alert" className="text-sm text-destructive">No se pudo cargar el calendario.</p>
                <Button variant="outline" onClick={() => setCalendarVersion((version) => version + 1)}>Reintentar</Button>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {days.map((date) => (
                  <Card key={date} className={date === today() ? "border-primary" : ""}>
                    <CardHeader className="flex flex-row items-center justify-between gap-2">
                      <CardTitle className="capitalize">{dateLabel(date)}</CardTitle>
                      <Button variant="ghost" size="sm" aria-label={`Nueva publicación para ${dateLabel(date)}`}
                        onClick={() => openTemplate("app", date)}>+</Button>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {campaigns.filter((campaign) => campaign.publication_date === date).map((campaign) => (
                        <article key={campaign.id} className="space-y-2 rounded-md border p-3">
                          <p className="text-xs text-muted-foreground">{statusLabels[campaign.status]}</p>
                          <button type="button" className="w-full break-words text-left text-sm font-medium hover:underline"
                            onClick={() => setEditor(campaign)}>{campaign.title}</button>
                          {campaign.status === "approved" && campaign.id && (
                            <Button size="sm" variant="outline" className="h-auto whitespace-normal px-2 py-1"
                              disabled={Boolean(publishing)}
                              onClick={() => { if (campaign.id) void markPublished(campaign.id) }}>Marcar como publicada</Button>
                          )}
                        </article>
                      ))}
                      {!campaigns.some((campaign) => campaign.publication_date === date) && (
                        <p className="text-sm text-muted-foreground">Sin publicaciones</p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
          <TabsContent value="templates">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(templates) as Template[]).map((key) => (
                <Card key={key} className="overflow-hidden py-0">
                  <div className="flex min-h-36 flex-col justify-center gap-2 bg-[radial-gradient(ellipse_at_center,#87151e,#310508)] px-5 py-6 text-center text-[#fff0cc]">
                    <div className="flex items-center justify-center gap-2">
                      <Image src={officialLogo} alt="" width={40} height={40} className="rounded-md" unoptimized />
                      <p className="text-xs font-semibold tracking-widest">LLANERO BODEGÓN</p>
                    </div>
                    <p className="font-serif text-2xl">{templates[key].title}</p>
                    <p className="text-sm text-[#f4cf88]">{templates[key].cta}</p>
                  </div>
                  <CardContent className="flex items-center justify-between gap-2 pb-5">
                    <p className="font-medium">{templates[key].label}</p>
                    <Button variant="outline" onClick={() => openTemplate(key)}>Usar</Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="texts">
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader><CardTitle>{text.id ? "Editar texto" : "Nuevo texto"}</CardTitle></CardHeader>
                <CardContent>
                  <form className="space-y-3" onSubmit={saveText}>
                    <Label htmlFor="saved-text-name">Nombre</Label>
                    <Input id="saved-text-name" required maxLength={80} value={text.name}
                      onChange={(event) => setText({ ...text, name: event.target.value })} />
                    <Label htmlFor="saved-text-body">Texto</Label>
                    <Textarea id="saved-text-body" required maxLength={2200} rows={5} value={text.body}
                      onChange={(event) => setText({ ...text, body: event.target.value })} />
                    <div className="flex gap-2">
                      <Button type="submit" disabled={textBusy}>Guardar texto</Button>
                      {text.id && <Button type="button" variant="ghost" disabled={textBusy} onClick={() => setText(blankText)}>Cancelar</Button>}
                    </div>
                  </form>
                </CardContent>
              </Card>
              <div className="space-y-3">
                {textsLoading && <p role="status">Cargando textos…</p>}
                {textsError && (
                  <div className="flex flex-wrap items-center gap-3">
                    <p role="alert" className="text-sm text-destructive">No se pudieron cargar los textos.</p>
                    <Button variant="outline" onClick={() => setTextsVersion((version) => version + 1)}>Reintentar</Button>
                  </div>
                )}
                {!textsLoading && !textsError && texts.length === 0 && <p className="text-sm text-muted-foreground">Todavía no hay textos guardados.</p>}
                {texts.map((item) => (
                  <Card key={item.id}>
                    <CardHeader><CardTitle>{item.name}</CardTitle></CardHeader>
                    <CardContent className="space-y-3">
                      <p className="whitespace-pre-wrap break-words text-sm">{item.body}</p>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => copyCaption(item.body)}>Copiar</Button>
                        <Button size="sm" variant="ghost" disabled={textBusy} onClick={() => setText(item)}>Editar</Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </main>
  )
}
