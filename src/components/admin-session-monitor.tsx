"use client"

import { useEffect } from "react"
import { createClient } from "@/lib/supabase/client"
import { parsePanelRole } from "@/lib/supabase/panel-role"

export function AdminSessionMonitor() {
  useEffect(() => {
    const supabase = createClient()
    let checking = false
    let disposed = false

    async function checkAccess() {
      if (checking || disposed || document.visibilityState !== "visible") return
      checking = true
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        if (disposed || sessionError) return
        if (!session) {
          window.location.replace("/auth")
          return
        }
        const { data, error } = await supabase.rpc("admin_panel_role")
        if (disposed || error || parsePanelRole(data)) return
        await supabase.auth.signOut({ scope: "local" })
        if (!disposed) window.location.replace("/auth?error=unauthorized")
      } finally {
        checking = false
      }
    }

    void checkAccess()
    document.addEventListener("visibilitychange", checkAccess)
    const interval = window.setInterval(checkAccess, 15000)
    return () => {
      disposed = true
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", checkAccess)
    }
  }, [])

  return null
}
