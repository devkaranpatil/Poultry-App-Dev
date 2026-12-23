import { cn } from '@/lib/utils';

/** The 3D pictures, all from one set (scripts/render-art). */
export type ArtName = 'hen-layer' | 'hen-broiler' | 'hen-desi' | 'shed' | 'feed' | 'water' | 'climate' | 'manure' | 'money' | 'report' | 'eggs';

/**
 * One 3D picture on a clear background. Decorative unless given a `label`: the words beside it say what it is.
 * `sizes` is how wide it is drawn; `eager` for those on the first screen.
 */
export function Art({ name, sizes, label = '', eager = false, className }: { name: ArtName; sizes: string; label?: string; eager?: boolean; className?: string }) {
  return (
    <img
      src={`/images/art/${name}-640.webp`}
      srcSet={`/images/art/${name}-320.webp 320w, /images/art/${name}-640.webp 640w`}
      sizes={sizes}
      width={640}
      height={640}
      alt={label}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      className={cn('aspect-square h-auto w-full select-none object-contain', className)}
    />
  );
}
