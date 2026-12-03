import { createClient } from "npm:@supabase/supabase-js@2.86.0"
// @deno-types="npm:@types/web-push@3.6.4"
import webPush from "npm:web-push@3.6.7"

type Job = {
  notification_id: string
  subscription_id: string
  attempts: number
  endpoint: string
  p256dh: string
  auth_secret: string
  order_id: string | null
  title: string
  warehouse_name: string | null
}

const allowedHosts = new Set(["fcm.googleapis.com", "web.push.apple.com"])
type Outcome = "accepted" | "expired" | "retried" | "rejected" | "skipped"

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 })
  const secret = Deno.env.get("ADMIN_WEB_PUSH_WORKER_SECRET")
  if (!secret || request.headers.get("x-web-push-secret") !== secret) {
    return new Response(null, { status: 401 })
  }

  const subject = Deno.env.get("ADMIN_WEB_PUSH_SUBJECT")
  const publicKey = Deno.env.get("ADMIN_WEB_PUSH_PUBLIC_KEY")
  const privateKey = Deno.env.get("ADMIN_WEB_PUSH_PRIVATE_KEY")
  if (!subject || !publicKey || !privateKey) {
    return new Response("Web Push keys are missing", { status: 503 })
  }
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const { data, error } = await supabase.rpc("claim_admin_order_push")
  if (error) return new Response("Could not claim push jobs", { status: 500 })

  const results = await Promise.allSettled((data as Job[]).map(async (job): Promise<Outcome> => {
    const queue = () => supabase.from("admin_order_push_queue")
    const currentJob = {
      notification_id: job.notification_id,
      subscription_id: job.subscription_id,
      attempts: job.attempts,
    }
    let outcome: Outcome = "skipped"
    if (job.order_id) {
      const endpoint = new URL(job.endpoint)
      if (endpoint.protocol === "https:" && !endpoint.port && !endpoint.username &&
          !endpoint.password && allowedHosts.has(endpoint.hostname)) {
        try {
          const push = webPush.generateRequestDetails({
            endpoint: job.endpoint,
            keys: { p256dh: job.p256dh, auth: job.auth_secret },
          }, JSON.stringify({
            id: job.notification_id,
            orderId: job.order_id,
            title: job.title,
            body: job.warehouse_name ?? "Hay un pedido nuevo por revisar",
          }), {
            vapidDetails: { subject, publicKey, privateKey },
            TTL: 300,
            urgency: "high",
          })
          const response = await fetch(push.endpoint, {
            method: push.method,
            headers: Object.entries(push.headers).map(([key, value]) => [key, String(value)]),
            body: push.body ? new Uint8Array(push.body) : null,
            redirect: "error",
            signal: AbortSignal.timeout(10000),
          })
          await response.body?.cancel()
          if (!response.ok) throw { statusCode: response.status }
          outcome = "accepted"
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) {
            const result = await supabase.from("admin_web_push_subscriptions").delete().eq("id", job.subscription_id)
            if (result.error) throw result.error
            return "expired"
          }
          console.error("Admin Web Push delivery failed", job.notification_id, status ?? "transport")
          outcome = job.attempts < 5 && (!status || status === 429 || status >= 500)
            ? "retried"
            : "rejected"
        }
      }
    }
    const result = outcome === "retried"
      ? await queue().update({ available_at: new Date(Date.now() + job.attempts * 60000).toISOString() }).match(currentJob)
      : await queue().delete().match(currentJob)
    if (result.error) throw result.error
    return outcome
  }))

  const counts = { accepted: 0, expired: 0, retried: 0, rejected: 0, skipped: 0, failed: 0 }
  for (const result of results) {
    counts[result.status === "fulfilled" ? result.value : "failed"]++
  }
  return Response.json({ claimed: data.length, ...counts }, { status: counts.failed ? 500 : 200 })
})
