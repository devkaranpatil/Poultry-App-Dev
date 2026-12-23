import type { ReactNode } from 'react';
import type { OptionPart } from '@/lib/sceneEdit';
import { HenShape } from './Birds';

// Small pictures of the choices for each part of a shed, all on one 80 x 56 board, so a farmer can choose by looking.
const STEEL = '#8AA0A9';
const DARK = '#5F747D';
const WALL = '#EFE8D8';
const WOOD = '#B9803F';
const GROUND = <path d="M4 52h72" stroke="#7DB35E" strokeWidth="4" strokeLinecap="round" />;

const mesh = (x: number, y: number, w: number, h: number) => (
  <g stroke={DARK} strokeWidth="1" opacity=".55">
    {Array.from({ length: Math.floor(w / 6) - 1 }, (_, i) => (
      <path key={`v${i}`} d={`M${x + 6 * (i + 1)} ${y}v${h}`} />
    ))}
    {Array.from({ length: Math.floor(h / 6) }, (_, i) => (
      <path key={`h${i}`} d={`M${x} ${y + 6 * i + 3}h${w}`} />
    ))}
  </g>
);

const fan = (cx: number, cy: number, r: number) => (
  <g>
    <circle cx={cx} cy={cy} r={r} fill="#DCE8EC" stroke={DARK} strokeWidth="2" />
    <path d={`M${cx} ${cy}l0 ${-r + 2}M${cx} ${cy}l${r * 0.75} ${r * 0.45}M${cx} ${cy}l${-r * 0.75} ${r * 0.45}`} stroke={DARK} strokeWidth="3" strokeLinecap="round" />
  </g>
);

const shed = (inside: ReactNode, roof = STEEL) => (
  <>
    {GROUND}
    <rect x="13" y="25" width="54" height="26" fill={WALL} />
    {inside}
    <path d="M6 27L40 7l34 20z" fill={roof} />
  </>
);

const roofOnly = (d: string, extra?: ReactNode) => (
  <>
    {GROUND}
    <path d="M14 28h52v23H14z" fill={WALL} />
    {d ? <path d={d} fill={STEEL} /> : null}
    {extra}
  </>
);

const sheet = (fill: string, lines: ReactNode) => (
  <>
    <path d="M10 14h60v32H10z" fill={fill} stroke={DARK} strokeWidth="2" strokeLinejoin="round" />
    {lines}
  </>
);
const ribs = (stroke: string) => (
  <g stroke={stroke} strokeWidth="2.5">
    {[18, 26, 34, 42, 50, 58, 66].map((x) => (
      <path key={x} d={`M${x} 15v30`} />
    ))}
  </g>
);

const door = (x: number) => (
  <>
    <rect x={x} y="16" width="20" height="35" rx="1.5" fill={WOOD} />
    <circle cx={x + 16} cy="35" r="1.8" fill="#FFCB3D" />
  </>
);

const hen = (kind: 'broiler' | 'layer' | 'desi', at = 'translate(17 2) scale(.5)') => (
  <g transform={at}>
    <HenShape kind={kind} />
  </g>
);

const PICTURES: Record<OptionPart, Record<string, ReactNode>> = {
  housing: {
    'open-sided': shed(
      <>
        <rect x="16" y="28" width="48" height="14" fill="#6A5743" />
        {mesh(16, 28, 48, 14)}
      </>
    ),
    'environment-controlled': shed(
      <>
        {fan(29, 38, 8)}
        {fan(51, 38, 8)}
      </>
    ),
    backyard: (
      <>
        {GROUND}
        <path d="M22 28h30v23H22z" fill="#D9B07A" />
        <rect x="32" y="35" width="11" height="16" fill="#6A4A28" />
        <path d="M14 30L37 9l23 21z" fill="#D8AE4E" />
        <path d="M62 51V38M70 51V38M58 43h16" stroke={WOOD} strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  roof: {
    gable: roofOnly('M6 30L40 8l34 22z'),
    monitor: roofOnly('M6 30L28 17h24l22 13z', <><path d="M30 12h20v6H30z" fill="#6A5743" /><path d="M24 13L40 4l16 9z" fill={DARK} /></>),
    'lean-to': (
      <>
        {GROUND}
        <path d="M14 51V31l52-17v37z" fill={WALL} />
        <path d="M6 31L72 9v7L8 38z" fill={STEEL} />
      </>
    ),
  },
  frame: {
    'steel-truss': (
      <>
        {GROUND}
        <path d="M14 51V28M66 51V28M8 28h64L40 9zM24 19v9M40 9v19M56 19v9M24 19l16 9 16-9" fill="none" stroke={DARK} strokeWidth="3" strokeLinejoin="round" />
      </>
    ),
    'rcc-pillars': (
      <>
        {GROUND}
        <path d="M12 28h9v23h-9zM36 28h9v23h-9zM60 28h9v23h-9zM8 22h65v7H8z" fill="#B9B4AA" />
        <path d="M8 22L40 8l33 14" fill="none" stroke={DARK} strokeWidth="3" strokeLinejoin="round" />
      </>
    ),
    'bamboo-wood': (
      <>
        {GROUND}
        <path d="M14 51V28M66 51V28M40 51V12M8 28h64M8 28L40 9l32 19" fill="none" stroke={WOOD} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ),
  },
  roofSheet: {
    'gi-sheet': sheet('#C3D0D5', ribs('#98AAB2')),
    galvalume: sheet('#E3ECEF', ribs('#B9C9CF')),
    'fibre-cement': sheet('#B5AEA1', ribs('#948C7E')),
    'puf-panel': sheet('#F7FAFB', <path d="M11 24h58M11 36h58" stroke="#F2C14B" strokeWidth="5" />),
    thatch: sheet('#D8AE4E', <path d="M14 22l8-4M26 24l9-5M40 21l8-3M55 24l9-5M16 33l9-5M31 34l8-4M47 33l9-5M62 32l6-3M15 43l8-4M28 44l9-5M44 43l8-4M58 43l8-4" stroke="#9A7424" strokeWidth="2.4" strokeLinecap="round" />),
  },
  sideWalls: {
    'mesh-curtain': (
      <>
        {GROUND}
        <rect x="10" y="10" width="60" height="28" fill="#6A5743" />
        {mesh(10, 10, 60, 28)}
        <path d="M10 10h60v10q-30 6-60 0z" fill="#F2B632" />
        <rect x="10" y="38" width="60" height="13" fill={WALL} />
      </>
    ),
    'mesh-auto-curtain': (
      <>
        {GROUND}
        <rect x="6" y="10" width="52" height="28" fill="#6A5743" />
        {mesh(6, 10, 52, 28)}
        <path d="M6 10h52v10q-26 6-52 0z" fill="#F2B632" />
        <rect x="6" y="38" width="52" height="13" fill={WALL} />
        <path d="M66 12v26" stroke={DARK} strokeWidth="2" />
        <rect x="61" y="36" width="11" height="13" rx="2" fill={DARK} />
        <path d="M67 38l-3 5h4l-2 4" stroke="#FFCB3D" strokeWidth="1.8" fill="none" />
      </>
    ),
    'closed-tunnel': (
      <>
        {GROUND}
        <rect x="10" y="10" width="60" height="41" fill={WALL} stroke="#CFC4AC" strokeWidth="1.5" />
        {fan(27, 30, 10)}
        {fan(53, 30, 10)}
      </>
    ),
  },
  entry: {
    'single-door': (
      <>
        {GROUND}
        <rect x="14" y="8" width="52" height="43" fill={WALL} />
        {door(30)}
      </>
    ),
    'door-footbath': (
      <>
        <rect x="14" y="4" width="52" height="40" fill={WALL} />
        <g transform="translate(0 -7)">{door(30)}</g>
        <path d="M4 48h72" stroke="#7DB35E" strokeWidth="6" strokeLinecap="round" />
        <rect x="25" y="44" width="30" height="8" rx="2" fill="#58A9CF" stroke="#3B7E9E" strokeWidth="1.5" />
      </>
    ),
    anteroom: (
      <>
        {GROUND}
        <rect x="6" y="8" width="40" height="43" fill="#DDD3BE" />
        <rect x="38" y="22" width="34" height="29" fill={WALL} />
        <path d="M34 23l5-8h32l5 8z" fill={STEEL} />
        <rect x="48" y="29" width="14" height="22" fill={WOOD} />
      </>
    ),
  },
  birds: {
    broiler: hen('broiler'),
    'layer-cage': (
      <>
        {hen('layer', 'translate(20 6) scale(.4)')}
        <path d="M10 8h60v40H10zM22 8v40M34 8v40M46 8v40M58 8v40" fill="none" stroke={DARK} strokeWidth="2" />
      </>
    ),
    'layer-floor': (
      <>
        <path d="M6 51h68" stroke="#E2BE77" strokeWidth="7" strokeLinecap="round" />
        {hen('layer')}
      </>
    ),
    desi: hen('desi'),
  },
  feeding: {
    manual: (
      <>
        {GROUND}
        <path d="M40 4v8" stroke={DARK} strokeWidth="2.5" />
        <path d="M30 12h20l3 24H27z" fill="#D8392B" />
        <path d="M18 36h44l-5 12H23z" fill="#F2B632" />
      </>
    ),
    'semi-auto': (
      <>
        {GROUND}
        <path d="M4 14h72" stroke={STEEL} strokeWidth="5" />
        <path d="M22 16v14M58 16v8" stroke={DARK} strokeWidth="3" />
        <path d="M10 32h24l-4 11H14z" fill="#D8392B" />
        <path d="M52 24h12v5H52z" fill={DARK} />
        <path d="M58 32c5 6 4 10 0 10s-5-4 0-10z" fill="#58A9CF" />
      </>
    ),
    automatic: (
      <>
        {GROUND}
        <path d="M8 10h22v16l-7 9h-8l-7-9z" fill="#E3ECEF" stroke={DARK} strokeWidth="2" />
        <path d="M19 35v5h55" fill="none" stroke={STEEL} strokeWidth="5" />
        <path d="M36 42h12l-2 7h-8zM58 42h12l-2 7h-8z" fill="#D8392B" />
      </>
    ),
    trough: (
      <>
        {GROUND}
        <path d="M8 26h64l-6 16H14z" fill={STEEL} />
        <path d="M12 26h56" stroke="#E2BE77" strokeWidth="7" strokeLinecap="round" />
      </>
    ),
  },
};

export function PartPicture({ part, value }: { part: OptionPart; value: string }) {
  return (
    <svg viewBox="0 0 80 56" className="h-full w-full" aria-hidden="true">
      {PICTURES[part][value] ?? null}
    </svg>
  );
}
