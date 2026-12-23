import { cn } from '@/lib/utils';
import { Art } from './Art';

/** A shed with hens on a green field: what a page shows before, or instead of, the live 3D farm. Fills its box. */
export function ShedScene({ label, className }: { label: string; className?: string }) {
  return (
    <div role="img" aria-label={label} className={cn('overflow-hidden bg-gradient-to-b from-[hsl(200_80%_84%)] to-[hsl(200_75%_94%)] [container-type:size]', className)}>
      <div aria-hidden="true" className="absolute inset-x-[-20%] bottom-0 h-[36%] rounded-[50%_50%_0_0/45%_45%_0_0] bg-[hsl(98_42%_56%)]" />
      <div aria-hidden="true" className="absolute bottom-[4cqh] left-1/2 w-[min(92cqw,88cqh)] -translate-x-1/2">
        <Art name="shed" sizes="(min-width: 1024px) 50vw, 90vw" eager />
        <Art name="hen-layer" sizes="200px" eager className="absolute -left-[10%] bottom-[-2%] w-[36%]" />
        <Art name="hen-broiler" sizes="200px" eager className="absolute -right-[6%] bottom-[-4%] w-[34%] -scale-x-100" />
      </div>
    </div>
  );
}
