import { createClient } from "@/lib/supabase/client"

const key = "home_marketing_popup"

export type HomePopup = {
  id: string
  enabled: boolean
  message: string
  imageUrl: string
  buttonEnabled: boolean
  buttonUrl: string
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
      buttonUrl: typeof config.buttonUrl === "string" ? config.buttonUrl : "",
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
