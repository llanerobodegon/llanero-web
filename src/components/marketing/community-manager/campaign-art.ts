export const christmasImage = "/community-llanero-navidad.png"
export const officialLogo = "/llanero-community-logo.png"

export const templates = {
  app: {
    label: "Descarga la app",
    title: "Llanero en tu teléfono",
    subtitle: "Explora nuestros productos y haz tu pedido desde la app.",
    cta: "Descarga Llanero en Android y iOS",
    caption: "Lleva Llanero contigo. Descarga la app en Android y iOS.",
    image_url: "/mock-1.png",
  },
  product: {
    label: "Producto destacado",
    title: "El favorito de hoy",
    subtitle: "Descúbrelo en Llanero Bodegón.",
    cta: "Encuéntralo en Llanero App",
    caption: "Descubre nuestra selección en Llanero App.",
    image_url: "",
  },
  promotion: {
    label: "Promoción general",
    title: "Promociones Llanero",
    subtitle: "Explora las promociones de Llanero Bodegón.",
    cta: "Ver promociones en la app",
    caption: "Consulta las promociones vigentes en Llanero App.",
    image_url: "",
  },
  guide: {
    label: "Cómo pedir",
    title: "Pide en Llanero App",
    subtitle: "Elige tus productos, arma tu carrito y confirma tu pedido.",
    cta: "Haz tu pedido desde la app",
    caption: "Abre Llanero App, arma tu carrito y sigue los pasos para hacer tu pedido.",
    image_url: "/mock-1.png",
  },
  seasonal: {
    label: "Campaña navideña",
    title: "¡Feliz Navidad!",
    subtitle: "Que nunca falten motivos para compartir.",
    cta: "Descarga Llanero en Android y iOS",
    caption: "Que nunca falten motivos para compartir. ¡Feliz Navidad de parte de Llanero Bodegón!",
    image_url: christmasImage,
  },
}

export type Template = keyof typeof templates
export const formatDimensions = {
  feed: { height: 1350, label: "Feed · 4:5", description: "feed" },
  square: { height: 1080, label: "Cuadrada · 1:1", description: "publicación cuadrada" },
  story: { height: 1920, label: "Historia · 9:16", description: "historia" },
} as const

export type Format = keyof typeof formatDimensions
export type CampaignStatus = "draft" | "approved" | "published"
export type Campaign = Omit<(typeof templates)[Template], "label"> & {
  id?: string
  publication_date: string
  template: Template
  status: CampaignStatus
}

function drawText(
  context: CanvasRenderingContext2D,
  value: string,
  y: number,
  width: number,
  size: number,
  font: string,
) {
  context.font = `${size}px ${font}`
  const lines: string[] = []
  let line = ""
  for (const word of value.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && context.measureText(next).width > width) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  lines.push(line)
  const scale = Math.min(1, (size * 2.25) / (lines.length * size * 1.12))
  context.font = `${size * scale}px ${font}`
  lines.forEach((row, index) => context.fillText(row, 540, y + index * size * 1.12 * scale, width))
  return y + lines.length * size * 1.12 * scale
}

export function drawCampaign(
  canvas: HTMLCanvasElement,
  campaign: Campaign,
  format: Format,
  artwork: HTMLImageElement | null,
  logo: HTMLImageElement,
) {
  const story = format === "story"
  const square = format === "square"
  const { height } = formatDimensions[format]
  canvas.width = 1080
  canvas.height = height
  const context = canvas.getContext("2d")
  if (!context) return

  const backdrop = context.createRadialGradient(540, height * 0.54, 30, 540, height * 0.54, height * 0.7)
  backdrop.addColorStop(0, "#87151e")
  backdrop.addColorStop(0.6, "#48090e")
  backdrop.addColorStop(1, "#250509")
  context.fillStyle = backdrop
  context.fillRect(0, 0, 1080, height)

  const top = story ? 236 : square ? 52 : 78
  const footer = height - (story ? 278 : square ? 112 : 142)
  context.textAlign = "center"
  context.textBaseline = "top"
  context.fillStyle = "#fff0cc"
  context.font = "bold 34px Arial"
  const brand = "L L A N E R O   B O D E G Ó N"
  const logoSize = 104
  const brandGap = 24
  const brandWidth = context.measureText(brand).width
  const logoLeft = (1080 - logoSize - brandGap - brandWidth) / 2
  context.save()
  context.beginPath()
  context.roundRect(logoLeft, top - 25, logoSize, logoSize, 18)
  context.clip()
  context.drawImage(logo, logoLeft, top - 25, logoSize, logoSize)
  context.restore()
  context.fillText(brand, logoLeft + logoSize + brandGap + brandWidth / 2, top + 8)
  context.fillStyle = "#edae43"
  context.fillRect(455, top + 91, 170, 4)
  context.fillStyle = "#fff0cc"
  const titleEnd = drawText(context, campaign.title, top + 112, 944, square ? 83 : 99, "Georgia")
  const textEnd = campaign.subtitle
    ? drawText(context, campaign.subtitle, titleEnd + 7, 890, square ? 34 : 38, "Georgia")
    : titleEnd

  if (artwork) {
    const christmas = campaign.image_url === christmasImage
    const sourceTop = christmas ? artwork.height * 0.261 : 0
    const sourceHeight = christmas ? artwork.height * 0.656 : artwork.height
    const artTop = Math.max(top + 270, textEnd + 16)
    const scale = Math.min((christmas ? 1080 : 900) / artwork.width, (footer - artTop - 20) / sourceHeight)
    const width = artwork.width * scale
    const artHeight = sourceHeight * scale
    const x = (1080 - width) / 2
    const y = artTop + (footer - artTop - 20 - artHeight) / 2
    context.save()
    if (christmas) {
      context.beginPath()
      context.roundRect(x, y, width, artHeight, 22)
      context.clip()
    }
    context.drawImage(artwork, 0, sourceTop, artwork.width, sourceHeight, x, y, width, artHeight)
    context.restore()
  }

  if (campaign.cta) {
    context.fillStyle = "#edae43"
    context.fillRect(54, footer, 972, 3)
    context.fillStyle = "#fff0cc"
    drawText(context, campaign.cta, footer + 20, 930, square ? 39 : 47, "Arial")
  }
}
