import { createClient } from "@/lib/supabase/client"

const workerPath = "/admin-web-push.js"

export const adminWebPushService = {
  async prepare() {
    await navigator.serviceWorker.register(workerPath)
    return navigator.serviceWorker.ready
  },

  async isEnabled(registration: ServiceWorkerRegistration) {
    const subscription = await registration.pushManager.getSubscription()
    if (!subscription) return false
    const { data, error } = await createClient().rpc("has_admin_web_push", {
      p_endpoint: subscription.endpoint,
    })
    if (error) throw error
    return data === true
  },

  async enable(registration: ServiceWorkerRegistration, applicationServerKey: string) {
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    })
    const { keys } = subscription.toJSON()
    if (!keys?.p256dh || !keys.auth) throw new Error("Faltan las claves de este dispositivo")
    const { error } = await createClient().rpc("set_admin_web_push", {
      p_endpoint: subscription.endpoint,
      p_p256dh: keys.p256dh,
      p_auth: keys.auth,
    })
    if (error) throw error
  },

  async disable(registration: ServiceWorkerRegistration) {
    const subscription = await registration.pushManager.getSubscription()
    if (!subscription) return
    const { error } = await createClient().rpc("set_admin_web_push", {
      p_endpoint: subscription.endpoint,
      p_p256dh: null,
      p_auth: null,
    })
    if (error) throw error
    await subscription.unsubscribe()
  },
}
