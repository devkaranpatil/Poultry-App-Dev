import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Photo } from '@/components/media/Photo';
import { PHOTO_SECTIONS, SECTION_PHOTO } from '@/components/media/sectionPhotos';
import { useI18n } from '@/context/I18nContext';

/** The seven parts of a farm plan as a wall of photos; each opens that part of the demo farm. */
export function SectionIndex() {
  const { t } = useI18n();
  return (
    <ul className="grid grid-cols-2 gap-3 lg:flex lg:h-[30rem]">
      {PHOTO_SECTIONS.map((id) => (
        <li key={id} className="min-w-0 max-lg:last:col-span-2 lg:flex-1 lg:transition-[flex-grow] lg:duration-500 lg:ease-out lg:focus-within:grow-[2.8] lg:hover:grow-[2.8]">
          <Link
            to={`/demo/${id}`}
            className="group relative flex h-44 flex-col justify-end overflow-hidden rounded-card bg-primary p-4 text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-straw sm:h-56 lg:h-full lg:p-5"
          >
            <Photo name={SECTION_PHOTO[id]} alt="" sizes="(min-width: 1024px) 420px, 50vw" className="absolute inset-0 h-full w-full transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none" />
            <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[hsl(165_45%_6%/0.94)] via-[hsl(165_45%_6%/0.5)] via-45% to-transparent" />
            <span className="relative font-display text-lg font-extrabold leading-tight sm:text-xl">{t(`farm.section.${id}`)}</span>
            <span className="relative mt-1 text-copy-14 leading-snug text-white/90 max-sm:sr-only">{t(`home.part.${id}`)}</span>
            <ArrowUpRight aria-hidden="true" className="absolute right-4 top-4 h-5 w-5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
