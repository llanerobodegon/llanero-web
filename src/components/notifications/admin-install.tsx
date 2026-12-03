"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>
}

const InstallContext = createContext<{
  prompt: InstallPrompt | null
  clearPrompt: () => void
  installed: boolean
} | null>(null)

export function AdminInstallProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const displayMode = window.matchMedia("(display-mode: standalone)")
    const updateDisplayMode = () => setInstalled(
      displayMode.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
    )
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPrompt)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPrompt(null)
    }

    window.addEventListener("beforeinstallprompt", onPrompt)
    window.addEventListener("appinstalled", onInstalled)
    displayMode.addEventListener("change", updateDisplayMode)
    updateDisplayMode()

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt)
      window.removeEventListener("appinstalled", onInstalled)
      displayMode.removeEventListener("change", updateDisplayMode)
    }
  }, [])

  return (
    <InstallContext.Provider value={{ prompt, clearPrompt: () => setPrompt(null), installed }}>
      {children}
    </InstallContext.Provider>
  )
}

export function AdminInstallButton() {
  const install = useContext(InstallContext)
  const [help, setHelp] = useState<"apple" | "chrome" | null>(null)
  const [pending, setPending] = useState(false)
  if (!install || install.installed) return null

  async function installAdmin() {
    if (!install?.prompt) {
      const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
      setHelp(appleMobile ? "apple" : "chrome")
      return
    }
    const { prompt, clearPrompt } = install
    setPending(true)
    setHelp(null)
    try {
      await prompt.prompt()
    } catch {
      setHelp("chrome")
    } finally {
      clearPrompt()
      setPending(false)
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="outline" size="sm" onClick={installAdmin} disabled={pending}>
        Instalar Llanero Admin
      </Button>
      {help && (
        <ol aria-live="polite" className="list-decimal space-y-1 ps-5 text-sm text-muted-foreground">
          {help === "apple" ? (
            <>
              <li>En Safari, toca <strong>Compartir</strong> (el cuadrado con una flecha hacia arriba).</li>
              <li>Toca <strong>Agregar a Inicio</strong>. Si no aparece, búscalo en <strong>Editar acciones</strong>.</li>
              <li>Si ves <strong>Abrir como app web</strong>, actívalo. Toca <strong>Agregar</strong> y abre el ícono nuevo.</li>
            </>
          ) : (
            <>
              <li>En Chrome, abre el menú <strong>⋮</strong>.</li>
              <li>Toca <strong>Instalar aplicación</strong> o <strong>Añadir a pantalla de inicio</strong> y confirma.</li>
            </>
          )}
        </ol>
      )}
    </div>
  )
}
