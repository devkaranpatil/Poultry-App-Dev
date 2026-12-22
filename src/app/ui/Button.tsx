import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const button = cva(
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-center text-copy-17 font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:h-5 [&_svg]:w-5 [&_svg]:shrink-0',
  {
    variants: {
      kind: {
        main: 'bg-primary text-primary-foreground hover:bg-primary/90',
        plain: 'border border-input bg-card text-foreground hover:bg-accent hover:text-accent-foreground',
        quiet: 'text-primary hover:bg-accent',
      },
      shape: { text: '', icon: 'w-12 px-0' },
    },
    defaultVariants: { kind: 'main', shape: 'text' },
  }
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof button> {
  asChild?: boolean;
}

/** One main button a screen; the rest are plain or quiet. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, kind, shape, asChild = false, type, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button';
  return <Comp ref={ref} type={asChild ? type : (type ?? 'button')} className={cn(button({ kind, shape }), className)} {...props} />;
});
Button.displayName = 'Button';
