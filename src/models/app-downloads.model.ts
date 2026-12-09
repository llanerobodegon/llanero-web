export type DownloadDay = { date: string; count: number }

export type StoreDownloads =
  | { status: "ready"; days: DownloadDay[]; checkedAt: string }
  | { status: "unconfigured" | "error" }

export type AppDownloads = {
  endDate: string
  ios: StoreDownloads
  android: StoreDownloads
}
