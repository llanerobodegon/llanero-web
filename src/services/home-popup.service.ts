import { createClient } from "@/lib/supabase/client"

const key = "home_marketing_popup"
export const defaultHomePopupButtonText = "Ver más"
export const homePopupButtonTextLimit = 32

export const homePopupButtonFields = [
  { enabled: "buttonEnabled", text: "buttonText", url: "buttonUrl" },
  { enabled: "secondButtonEnabled", text: "secondButtonText", url: "secondButtonUrl" },
] as const

function readButtonText(value: unknown) {
  return (typeof value === "string" && value.trim().slice(0, homePopupButtonTextLimit)) || defaultHomePopupButtonText
}

export type HomePopup = {
  id: string
  enabled: boolean
  message: string
  imageUrl: string
  buttonEnabled: boolean
  buttonText: string
  buttonUrl: string
  secondButtonEnabled: boolean
  secondButtonText: string
  secondButtonUrl: string
}

export const homePopupService = {
  async get(): Promise<HomePopup> {
    const { data, error } = await createClient().from("store_settings")
      .select("value").eq("key", key).maybeSingle()
    if (error) throw error
    const config = JSON.parse(data?.value || "{}")
    return {
      id: typeof config.id === "string" ? config.id : "",
      enabled: config.enabled === true,
      message: typeof config.message === "string" ? config.message : "",
      imageUrl: typeof config.imageUrl === "string" ? config.imageUrl : "",
      buttonEnabled: config.buttonEnabled === true,
      buttonText: readButtonText(config.buttonText),
      buttonUrl: typeof config.buttonUrl === "string" ? config.buttonUrl : "",
      secondButtonEnabled: config.secondButtonEnabled === true,
      secondButtonText: readButtonText(config.secondButtonText),
      secondButtonUrl: typeof config.secondButtonUrl === "string" ? config.secondButtonUrl : "",
    }
  },
  async save(popup: HomePopup) {
    const { error } = await createClient().from("store_settings").upsert({
      key,
      value: JSON.stringify(popup),
      updated_at: new Date().toISOString(),
    }, { onConflict: "key" }).select("key").single()
    if (error) throw error
  },
}
