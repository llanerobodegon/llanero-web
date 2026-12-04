const sellerEmailDomain = "@seller-login.llanero.invalid"

export function normalizeSellerPhone(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/g, "")
  const local = compact.startsWith("+58") ? compact.slice(3)
    : compact.startsWith("58") ? compact.slice(2)
    : compact.replace(/^0/, "")
  return /^4(?:12|14|16|22|24|26)[0-9]{7}$/.test(local) ? `+58${local}` : null
}

export function isInternalSellerEmail(email: string) {
  return email.toLowerCase().endsWith(sellerEmailDomain)
}

export function internalSellerEmail(id: string) {
  return `${id}${sellerEmailDomain}`
}
