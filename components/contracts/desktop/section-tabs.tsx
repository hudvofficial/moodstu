import { type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Tab<Key extends string> = { key: Key; label: string; count?: ReactNode };

export function SectionTabs<Key extends string>({ label, items, active, select, children }: {
  label: string;
  items: Tab<Key>[];
  active: Key;
  select: (key: Key) => void;
  children?: ReactNode;
}) {
  return (
    <div className="ct-section-bar">
      <div role="group" aria-label={label} className="ct-sections">
        {items.map(item => (
          <Button unstyled key={item.key} aria-pressed={active === item.key}
            onClick={() => select(item.key)}>
            {item.label}
            {item.count != null && <small>{item.count}</small>}
          </Button>
        ))}
      </div>
      {children}
    </div>
  );
}
