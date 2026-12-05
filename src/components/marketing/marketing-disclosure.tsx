import type { ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { Card } from "@/components/ui/card"

export function MarketingDisclosure({ title, description, children }: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <Card>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 [&::-webkit-details-marker]:hidden">
          <span className="grid gap-2">
            <span className="leading-none font-semibold">{title}</span>
            <span className="text-sm text-muted-foreground">{description}</span>
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-6">{children}</div>
      </details>
    </Card>
  )
}
