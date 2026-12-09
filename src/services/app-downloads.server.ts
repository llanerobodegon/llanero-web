import { sign } from "node:crypto"
import { Readable } from "node:stream"
import { gunzipSync } from "node:zlib"
import { Workbook } from "exceljs"
import { unstable_cache } from "next/cache"
import type { DownloadDay, StoreDownloads } from "@/src/models/app-downloads.model"

const appleOrigin = "https://api.appstoreconnect.apple.com"
const googleTokenUrl = "https://oauth2.googleapis.com/token"

export function shiftReportDate(date: string, days: number) {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
}

function signedToken(algorithm: "ES256" | "RS256", privateKey: string, claims: object, keyId?: string) {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")
  const content = `${encode({ alg: algorithm, typ: "JWT", kid: keyId })}.${encode(claims)}`
  const signature = sign("sha256", Buffer.from(content), {
    key: privateKey.replace(/\\n/g, "\n"),
    dsaEncoding: "ieee-p1363",
  })
  return `${content}.${signature.toString("base64url")}`
}

function request(url: string, init?: RequestInit) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(10_000), cache: "no-store" })
}

async function checked(response: Response) {
  if (!response.ok) throw new Error(`Report request failed (${response.status})`)
  return response
}

type AppleResource<T> = { id: string; attributes: T }

async function appleList<T>(path: string, token: string) {
  const items: AppleResource<T>[] = []
  let next: string | null = path
  while (next) {
    const url: URL = new URL(next, appleOrigin)
    if (url.origin !== appleOrigin) throw new Error("Unexpected Apple pagination host")
    const response = await checked(await request(url.href, { headers: { Authorization: `Bearer ${token}` } }))
    const page: { data: AppleResource<T>[]; links?: { next?: string } } = await response.json()
    items.push(...page.data)
    next = page.links?.next ?? null
  }
  return items
}

async function eachReportRow(input: string, delimiter: string, columns: string[], visit: (values: string[]) => void) {
  const sheet = await new Workbook().csv.read(Readable.from([input]), {
    parserOptions: { delimiter, ignoreEmpty: true, trim: true },
    map: (value: string) => value,
  })
  const header = sheet.getRow(1)
  const indices = columns.map((column) => {
    for (let index = 1; index <= header.cellCount; index++) {
      if (header.getCell(index).text.trim() === column) return index
    }
    throw new Error(`Missing report column: ${column}`)
  })
  sheet.eachRow((row, number) => {
    if (number > 1) visit(indices.map((index) => row.getCell(index).text))
  })
}

function addCount(totals: Map<string, number>, date: string, value: string) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error("Invalid report count")
  }
  totals.set(date, (totals.get(date) ?? 0) + Number(value))
}

function toDays(totals: Map<string, number>): DownloadDay[] {
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }))
}

async function appleDownloads(start: string, end: string): Promise<StoreDownloads> {
  const { APP_DOWNLOADS_APPLE_ISSUER_ID: issuer, APP_DOWNLOADS_APPLE_KEY_ID: keyId,
    APP_DOWNLOADS_APPLE_PRIVATE_KEY: key, APP_DOWNLOADS_APPLE_REPORT_ID: reportId } = process.env
  if (!issuer || !keyId || !key || !reportId) return { status: "unconfigured" }

  const now = Math.floor(Date.now() / 1000)
  const token = signedToken("ES256", key, { iss: issuer, iat: now, exp: now + 600, aud: "appstoreconnect-v1" }, keyId)
  const processingDates = Array.from({ length: 29 }, (_, index) => shiftReportDate(start, index + 2))
  const query = new URLSearchParams({
    "filter[granularity]": "DAILY",
    "filter[processingDate]": processingDates.join(","),
    limit: "50",
  })
  const instances = await appleList<{ processingDate: string }>(
    `/v1/analyticsReports/${encodeURIComponent(reportId)}/instances?${query}`, token,
  )
  const totals = new Map<string, number>()
  instances.sort((a, b) => a.attributes.processingDate.localeCompare(b.attributes.processingDate))
  for (let offset = 0; offset < instances.length; offset += 6) {
    const batches = await Promise.all(instances.slice(offset, offset + 6).map(async (instance) => {
      const segments = await appleList<{ url: string }>(
        `/v1/analyticsReportInstances/${encodeURIComponent(instance.id)}/segments?limit=200`, token,
      )
      const batch = new Map<string, number>()
      for (const { attributes } of segments) {
        const response = await checked(await request(attributes.url))
        const body = Buffer.from(await response.arrayBuffer())
        const content = body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body).toString("utf8") : body.toString("utf8")
        await eachReportRow(content, "\t", ["Date", "Download Type", "Device", "Counts"], ([date, type, device, count]) => {
          if (date < start || date > end || shiftReportDate(date, 2) > instance.attributes.processingDate) return
          if (!batch.has(date)) batch.set(date, 0)
          if (type.toLowerCase() === "first-time download" && /^(iphone|ipad|ipod)\b/i.test(device)) addCount(batch, date, count)
        })
      }
      return batch
    }))
    for (const batch of batches) {
      for (const [date, count] of batch) totals.set(date, count)
    }
  }
  return { status: "ready", days: toDays(totals), checkedAt: new Date().toISOString() }
}

async function googleDownloads(start: string, end: string): Promise<StoreDownloads> {
  const { APP_DOWNLOADS_GOOGLE_CLIENT_EMAIL: email, APP_DOWNLOADS_GOOGLE_PRIVATE_KEY: key,
    APP_DOWNLOADS_GOOGLE_BUCKET: bucket, APP_DOWNLOADS_GOOGLE_PACKAGE: packageName } = process.env
  if (!email || !key || !bucket || !packageName) return { status: "unconfigured" }

  const now = Math.floor(Date.now() / 1000)
  const assertion = signedToken("RS256", key, {
    iss: email, aud: googleTokenUrl, iat: now, exp: now + 3600,
    scope: "https://www.googleapis.com/auth/devstorage.read_only",
  })
  const response = await checked(await request(googleTokenUrl, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  }))
  const { access_token: token } = await response.json()
  const months = new Set(Array.from({ length: 30 }, (_, index) => shiftReportDate(start, index).slice(0, 7)))
  const totals = new Map<string, number>()
  await Promise.all([...months].map(async (month) => {
    const object = `stats/installs/installs_${packageName}_${month.replace("-", "")}_country.csv`
    const file = await request(
      `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(object)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    if (file.status === 404) return
    const body = Buffer.from(await (await checked(file)).arrayBuffer())
    const hasUtf16Bom = (body[0] === 0xff && body[1] === 0xfe) || (body[0] === 0xfe && body[1] === 0xff)
    const encoding = body[0] === 0xfe && body[1] === 0xff ? "utf-16be" : "utf-16le"
    const content = new TextDecoder(hasUtf16Bom || body[1] === 0 ? encoding : "utf-8").decode(body)
    await eachReportRow(content, ",", ["Date", "Daily User Installs"], ([date, count]) => {
      if (date >= start && date <= end) addCount(totals, date, count)
    })
  }))
  return { status: "ready", days: toDays(totals), checkedAt: new Date().toISOString() }
}

const loadApple = unstable_cache(appleDownloads, ["app-downloads-apple"], { revalidate: 3600 })
const loadGoogle = unstable_cache(googleDownloads, ["app-downloads-google"], { revalidate: 3600 })

export async function getAppDownloads(endDate: string) {
  const start = shiftReportDate(endDate, -29)
  const [ios, android] = await Promise.allSettled([loadApple(start, endDate), loadGoogle(start, endDate)])
  function result(store: string, response: PromiseSettledResult<StoreDownloads>): StoreDownloads {
    if (response.status === "fulfilled") return response.value
    console.error(`App downloads (${store}):`, response.reason instanceof Error ? response.reason.message : "unknown error")
    return { status: "error" }
  }
  return { endDate, ios: result("Apple", ios), android: result("Google", android) }
}
