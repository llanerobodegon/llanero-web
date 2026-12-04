import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AdminWebPush } from "@/src/components/notifications/admin-web-push"
import { AdminInstallButton } from "@/src/components/notifications/admin-install"

export function OrderAlertsCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Avisos en este dispositivo</CardTitle>
        <CardDescription>Recibe un aviso cuando entre un pedido, incluso con el panel cerrado.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <AdminWebPush />
        <AdminInstallButton />
      </CardContent>
    </Card>
  )
}
