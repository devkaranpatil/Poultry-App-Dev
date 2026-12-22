import type { ReactNode } from 'react';

export type BirdKind = 'broiler' | 'layer' | 'desi';

interface Feathers {
  body: string;
  wing: string;
  tail: string;
  line: string;
}

const FEATHERS: Record<BirdKind, Feathers> = {
  broiler: { body: '#FFFDF6', wing: '#EFE9DA', tail: '#EFE9DA', line: '#5B5A4E' },
  layer: { body: '#C96F35', wing: '#A95424', tail: '#8E431B', line: '#5A2A12' },
  desi: { body: '#E3A33C', wing: '#7B4A22', tail: '#26443A', line: '#4A2C14' },
};

/**
 * One hen in flat shapes, about 100 x 100 with her feet at y = 96. The three kinds differ as the birds do: a broad
 * white broiler, a slim brown layer, and a long-tailed desi bird.
 */
export function HenShape({ kind }: { kind: BirdKind }) {
  const c = FEATHERS[kind];
  const tail: Record<BirdKind, ReactNode> = {
    broiler: <path d="M22 58C10 52 6 42 9 34c9 1 18 7 24 17z" fill={c.tail} />,
    layer: <path d="M24 58C10 48 5 34 9 22c12 4 21 16 27 30z" fill={c.tail} />,
    desi: <path d="M26 58C8 54-2 38 2 20c5 3 8 7 10 12 0-8 2-14 7-19 9 9 14 24 18 40z" fill={c.tail} />,
  };
  const body =
    kind === 'broiler'
      ? 'M18 56c6-8 18-9 28-8 9 0 14-6 17-16 3-11 9-16 17-15 8 0 13 7 12 16-1 7-1 12-2 20-2 20-17 31-38 31-21 0-37-11-34-28z'
      : 'M22 54c7-5 16-5 25-4 9 0 14-7 17-18 3-10 8-15 15-15 8 0 12 7 11 15-1 6-2 11-4 18-5 19-16 30-34 30-19 0-33-10-30-26z';
  return (
    <g>
      <g stroke="#E08A1E" strokeWidth="3.4" strokeLinecap="round" fill="none">
        <path d="M47 80v14M42 96l5-3 6 3M61 79v15M56 96l5-3 6 3" />
      </g>
      {tail[kind]}
      <path d={body} fill={c.body} stroke={kind === 'broiler' ? '#D8D0BC' : 'none'} strokeWidth="1.5" />
      <path d="M31 58c9-6 24-5 32 3-5 13-26 15-32-3z" fill={c.wing} />
      <path d="M38 63c6 3 13 3 19 0" stroke={c.line} strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M70 19c-2-6 1-9 4-7 1-5 6-5 7-1 4-2 7 1 6 7-5-2-11-2-17 1z" fill="#D8392B" />
      <path d="M90 26l10 5-10 4z" fill="#F2A51F" />
      <path d="M88 36c4 1 5 7 2 9-4 0-5-5-2-9z" fill="#D8392B" />
      <circle cx="82" cy="27" r="2.6" fill="#1E2A24" />
    </g>
  );
}

/** A bird on a patch of ground, for the first question. */
export function BirdPicture({ kind }: { kind: BirdKind }) {
  return (
    <svg viewBox="0 0 160 120" className="block h-auto w-full" aria-hidden="true">
      <path d="M0 98c30-7 60-3 86-5 28-2 50-1 74 3v24H0z" fill={kind === 'broiler' ? '#EBCF97' : '#9CCB7B'} />
      <g transform="translate(30 6)">
        <HenShape kind={kind} />
      </g>
      {kind === 'layer' ? (
        <g fill="#F6E3CC" stroke="#D9B892" strokeWidth="1">
          <ellipse cx="22" cy="100" rx="7" ry="9" />
          <ellipse cx="136" cy="102" rx="7" ry="9" />
        </g>
      ) : null}
      {kind === 'broiler' ? <path d="M12 104l7-3M26 110l8-1M130 107l8 2M118 112l7-3" stroke="#C39B53" strokeWidth="2" strokeLinecap="round" /> : null}
      {kind === 'desi' ? <path d="M14 98l-3-8M17 98l1-9M140 97l-2-8M144 97l3-8" stroke="#4E8F45" strokeWidth="2.4" strokeLinecap="round" /> : null}
    </svg>
  );
}
