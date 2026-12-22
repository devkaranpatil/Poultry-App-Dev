import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';

const row =
  'flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-lg px-3 text-copy-16 outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg]:h-5 [&_svg]:w-5 [&_svg]:shrink-0';

/** A list that opens under its button. */
export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="z-50 max-h-[min(32rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-elevated"
        >
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

export function MenuItem({ children, onSelect, asChild }: { children: ReactNode; onSelect?: () => void; asChild?: boolean }) {
  return (
    <Dropdown.Item asChild={asChild} onSelect={onSelect} className={row}>
      {children}
    </Dropdown.Item>
  );
}

export function MenuChoice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string; lang?: string }>; onChange: (value: T) => void }) {
  return (
    <Dropdown.Group className="border-b border-border py-1.5 first:pt-0">
      <Dropdown.Label className="px-3 py-1 text-copy-14 font-semibold text-muted-foreground">{label}</Dropdown.Label>
      <Dropdown.RadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
        {options.map((option) => (
          <Dropdown.RadioItem key={option.value} value={option.value} lang={option.lang} className={row}>
            <span className="flex-1">{option.label}</span>
            <Dropdown.ItemIndicator>
              <Check className="text-primary" aria-hidden />
            </Dropdown.ItemIndicator>
          </Dropdown.RadioItem>
        ))}
      </Dropdown.RadioGroup>
    </Dropdown.Group>
  );
}
