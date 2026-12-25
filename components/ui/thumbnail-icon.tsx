import { CircleCheck, Heart, MessageSquare, Square, SquareCheck, Star } from "lucide-react";
import { cn } from "@/lib/utils";

const glyphs = { star: Star, selected: CircleCheck, heart: Heart, note: MessageSquare, bulk: Square };
type Kind = keyof typeof glyphs;
const tones: Record<Kind,string> = {
  star: "text-warning fill-warning", selected: "text-success", heart: "text-error fill-error",
  note: "text-info", bulk: "text-primary",
};

/** Place in a mood-thumbnail container. The enclosing control owns its hit target. */
export function ThumbnailIcon({kind,active=true,count}:{kind:Kind;active?:boolean;count?:number}) {
  const Glyph = kind==="bulk" && active ? SquareCheck : glyphs[kind];
  return <span data-thumb-icon={kind} className={cn(
    "pointer-events-none inline-flex shrink-0 items-center justify-center gap-0.5 bg-bg-card/85 shadow-sm backdrop-blur-sm",
    kind==="bulk" ? "rounded-md" : "rounded-full",
    active ? tones[kind] : "text-text-secondary"
  )}>
    <Glyph strokeWidth={active ? 1.9 : 1.5} aria-hidden />
    {count!==undefined && count>1 && <span className="pr-1 tabular-nums">{count>99?"99+":count}</span>}
  </span>;
}
