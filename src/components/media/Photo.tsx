import { cn } from '@/lib/utils';

/** The site's photos (public/images): name, the two widths stored, and the shape. Credits are in public/images/CREDITS.md. */
const PHOTOS = {
  'shed-golden-hour': [1600, 800, 3 / 4],
  'shed-interior': [1600, 800, 9 / 16],
  'project-papers': [1200, 640, 3 / 4],
  'layer-cages': [1024, 640, 3 / 4],
  'desi-yard': [1024, 640, 3 / 4],
  'broilers-close': [1024, 480, 3 / 4],
  'layers-litter': [1024, 480, 3 / 4],
  'water-line': [1024, 480, 3 / 4],
  'feed-grain': [1024, 480, 3 / 4],
  'chicks-brooder': [1024, 480, 3 / 4],
  'manure-compost': [1024, 480, 3 / 4],
  'shed-monsoon': [1024, 480, 3 / 4],
  'land-above': [1344, 640, 9 / 16],
  'hen-path': [1344, 640, 9 / 16],
} as const;

export type PhotoName = keyof typeof PHOTOS;

/** A responsive photo. `alt` is empty when the words beside it already say what it shows. */
export function Photo({ name, alt, sizes, className, eager = false }: { name: PhotoName; alt: string; sizes: string; className?: string; eager?: boolean }) {
  const [large, small, ratio] = PHOTOS[name];
  return (
    <img
      src={`/images/${name}-${small}.webp`}
      srcSet={`/images/${name}-${small}.webp ${small}w, /images/${name}-${large}.webp ${large}w`}
      sizes={sizes}
      width={large}
      height={Math.round(large * ratio)}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={cn('object-cover', className)}
    />
  );
}
