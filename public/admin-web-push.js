self.addEventListener("push", (event) => {
  const notice = event.data?.json()
  if (!notice?.orderId) return
  event.waitUntil(Promise.all([
    self.registration.showNotification(notice.title, {
      body: notice.body,
      icon: "/llanero-logo.png",
      tag: notice.id,
      data: { orderId: notice.orderId },
    }),
    self.navigator.setAppBadge?.().catch(() => {}),
  ]))
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const orderId = event.notification.data?.orderId
  const url = new URL(orderId ? "/admin/orders" : "/admin/settings", self.location.origin)
  if (orderId) url.searchParams.set("pedido", orderId)
  event.waitUntil(Promise.all([
    self.navigator.clearAppBadge?.().catch(() => {}),
    openNotification(url),
  ]))
})

async function openNotification(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
  const admin = windows.find((client) => new URL(client.url).pathname.startsWith("/admin/"))
  if (admin) {
    const navigated = await admin.navigate(url.href)
    if (navigated) return navigated.focus()
  }
  return self.clients.openWindow(url.href)
}
