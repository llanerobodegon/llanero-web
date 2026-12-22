"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { getPaymentProofUrl } from "@/src/services/orders.service"
import { listPaymentReviews, resolvePaymentReview, type PaymentReview } from "@/src/services/payment-reviews"

const field = "w-full min-w-0 rounded-md border bg-background p-2 text-sm"
const time = (s: string) => new Date(s).toLocaleString("es-VE", {timeZone:"America/Caracas"})
const money = (n: number) => n.toLocaleString("es-VE", {minimumFractionDigits:2,maximumFractionDigits:2})

function ReviewCard({item, done}: {item: PaymentReview; done: (message: string) => void}) {
  const [quoteId, selectQuote] = useState("")
  const [method, selectMethod] = useState("")
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const quote = item.quotes?.find(q => q.id === quoteId)
  const national = method === "transferencia" || method === "pago_movil"
  const form = useRef<HTMLFormElement>(null)

  async function openProof() {
    setError("")
    try { setUrl(await getPaymentProofUrl(item.proof)) }
    catch { setError("No se pudo abrir el comprobante. Vuelve a intentarlo.") }
  }

  async function submit(archive: boolean) {
    if (!form.current || busy) return
    const values = new FormData(form.current)
    if (String(values.get("reason") ?? "").trim().length < 4) {
      setError("Escribe un motivo de al menos cuatro caracteres.")
      return
    }
    const prompt = archive ? "¿Archivar sin crear un pedido? Se conservará el comprobante."
      : "¿Confirmaste el comprobante, el monto, la entrega y que no existe otro pedido? Se creará un pedido pendiente de verificación."
    if (!window.confirm(prompt)) return
    setBusy(true)
    setError("")
    try {
      const result = await resolvePaymentReview(item.id, values, archive)
      done(archive ? "Comprobante archivado." : "Pedido creado · " + result + " · Pago pendiente de verificación.")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Actualiza la bandeja antes de reintentar.")
      setBusy(false)
    }
  }

  return <form className="grid min-w-0 gap-3 border-t py-4 text-sm" ref={form}
    onSubmit={event => { event.preventDefault(); void submit(false) }}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="break-all"><strong>{item.customer}</strong> · {item.phone || "Sin teléfono"} {item.reference && " · Referencia reportada " + item.reference}
        <p className="text-muted-foreground">{time(item.created)} · {item.legacy ? "Sin vínculo directo al carrito" : "Comprobante sin pedido confirmado"}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={openProof}>{url ? "Renovar enlace" : "Preparar comprobante"}</Button>
        {url && <a href={url} rel="noreferrer" target="_blank" className="underline">Ver comprobante ↗</a>}
      </div>
    </div>
    {!item.quotes?.length ? <p>Sin cotización identificable. Contacta al cliente y revisa sus pedidos antes de archivar.</p> :
      <label>Cotización {item.legacy && "posible · confirma el carrito con el cliente"}
        <select className={field} name="quote" required value={quoteId} onChange={e=>{selectQuote(e.target.value);selectMethod("")}}>
          <option value="">Selecciona la sucursal y el monto</option>
          {item.quotes.map(q=><option key={q.id} value={q.id}>{q.store} · {time(q.time)} · $ {money(q.usd)} · Bs. {money(q.bs)} · {q.delivery ? "Delivery" : "Retiro"}</option>)}
        </select>
      </label>}
    {quote && <div key={quote.id} className="grid min-w-0 gap-3 sm:grid-cols-2">
      <p className="sm:col-span-2">{quote.items} · <strong>$ {money(quote.usd)} / Bs. {money(quote.bs)}</strong></p>
      {item.needsName && <label>Nombre confirmado para completar el perfil<input name="name" required maxLength={100} className={field}/></label>}
      {item.needsPhone && <label>Teléfono confirmado para completar el perfil<input name="phone" required pattern="[0-9]{11}" className={field}/></label>}
      {quote.delivery && <label className="sm:col-span-2">Dirección confirmada con el cliente
        <select className={field} required name="address" defaultValue="">
          <option value="">Confirma la dirección y cobertura</option>
          {item.addresses?.filter(a=>!quote.address || a.id===quote.address).map(a=><option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>}
      <label>Método de pago
        <select name="method" required className={field} value={method} onChange={e=>selectMethod(e.target.value)}>
          <option value="">Seleccionar</option><option value="pago_movil">Pago móvil</option>
          <option value="transferencia">Transferencia</option><option value="zelle">Zelle</option>
          <option value="banesco_panama">Banesco Panamá</option>
        </select>
      </label>
      <label>Cuenta receptora
        <select key={method} name="account" className={field} required defaultValue="">
          <option value="">Seleccionar</option>
          {quote.accounts?.filter(a=>national ? a.scope==="nacional" && (method!=="pago_movil" || a.mobile) : a.type===method)
            .map(a=><option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      {national && <label>Banco emisor<input name="bank" required className={field} maxLength={100}/></label>}
      <label>Referencia<input name="reference" defaultValue={item.reference ?? ""} required className={field} minLength={4} maxLength={10} pattern={national ? "[0-9]{4,10}" : "[A-Za-z0-9]{4,10}"}/></label>
    </div>}
    <label>Motivo de la resolución<input className={field} name="reason" minLength={4} maxLength={300} required/></label>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={busy || !quote || !url}>Recuperar pedido</Button>
      <Button variant="outline" type="button" disabled={busy} onClick={()=>void submit(true)}>Archivar sin pedido</Button>
    </div>
  </form>
}

export function PaymentReviews() {
  const [items, setItems] = useState<PaymentReview[]>([])
  const [status, setStatus] = useState("Consultando comprobantes…")
  const [notice, setNotice] = useState("")
  const request = useRef(0)
  const refresh = useCallback(async () => {
    const current = ++request.current
    try {
      const rows = await listPaymentReviews()
      if (current === request.current) {setItems(rows);setStatus("")}
    } catch {
      if (current === request.current) setStatus("No se pudo actualizar la bandeja. Reintenta.")
    }
  }, [])
  useEffect(()=>{
    const tick = () => { if (!document.hidden) void refresh() }
    const start = setTimeout(tick,0)
    const timer = setInterval(tick,60000)
    document.addEventListener("visibilitychange",tick)
    return ()=>{ clearTimeout(start);clearInterval(timer);document.removeEventListener("visibilitychange",tick) }
  },[refresh])

  return <section className="min-w-0 rounded-xl border p-4">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-semibold">Pagos por revisar {status ? "" : "("+items.length+")"}</h2>
      <Button size="sm" variant="outline" onClick={()=>void refresh()}>Actualizar</Button>
    </div>
    <p role="status" className="text-sm">{status || notice}</p>
    {!!items.length && <details className="mt-2">
      <summary className="cursor-pointer text-sm font-medium">Revisar comprobantes sin pedido</summary>
      <p className="my-2 text-sm text-muted-foreground">Todas las sucursales. Verifica el abono y busca pedidos previos. Una imagen por sí sola no confirma el pago.</p>
      {items.map(item=><ReviewCard key={item.id} item={item} done={msg=>{setNotice(msg);void refresh()}}/>)}
    </details>}
  </section>
}