import { plotParts, type Ground } from '@/components/farm/scene/birdSpace';
import { formatNumber } from '@/lib/format';
import type { FarmLand, Irrigation, LandFit, LandPart, LandUseKind } from '@/types/land';

/**
 * Where the ground beside the sheds and the leased or bought ground are drawn. The plan from above and the 3D view both
 * ask here, so they cannot disagree.
 *
 * Uses lie in the kept ground, side by side along its long direction, each as deep as the strip. Where leased and bought
 * ground really lies is not known: it is shown as bands from the plot's edge opposite the kept ground, as an example.
 */

/** A piece of ground in metres from the plot's middle; `lengthM` runs along z, as the sheds do. */
export interface Piece {
  kind: LandUseKind | 'undecided' | LandPart['kind'];
  x: number;
  z: number;
  lengthM: number;
  widthM: number;
  /** The area drawn: lengthM times widthM. */
  areaSqm: number;
  /** Which of `land.uses` or `land.parts` it is, from 0; -1 for the undecided ground. */
  index: number;
  crop?: string;
  irrigation?: Irrigation;
}

export interface LandPieces {
  uses: Piece[];
  /** The kept ground no use is given for; null when there is none. */
  undecided: Piece | null;
  parts: Piece[];
}

const MOST_USES = 6;
const MOST_PARTS = 3;
/** Less than this is rounding, not ground. */
const LEAST_SQM = 1;

const positive = (n: number) => Number.isFinite(n) && n > 0;

/**
 * Cuts pieces of the given areas off a piece of ground, one after the other from its low end, each as wide as the
 * ground. An area that is not one is skipped; what runs past the end is cut off.
 */
function cut(ground: Ground, along: 'x' | 'z', areas: number[]): Array<Omit<Piece, 'kind'>> {
  const [from, to] = along === 'x' ? [ground.x0, ground.x1] : [ground.z0, ground.z1];
  const deep = along === 'x' ? ground.z1 - ground.z0 : ground.x1 - ground.x0;
  let at = from;
  return areas.flatMap((area, index) => {
    const long = positive(area) ? Math.min(area / deep, to - at) : 0;
    if (!(long * deep > 1e-6)) return [];
    const middle = at + long / 2;
    at += long;
    const [x, z] = along === 'x' ? [middle, (ground.z0 + ground.z1) / 2] : [(ground.x0 + ground.x1) / 2, middle];
    const [widthM, lengthM] = along === 'x' ? [long, deep] : [deep, long];
    return [{ x, z, widthM, lengthM, areaSqm: widthM * lengthM, index }];
  });
}

export function piecesOf(fit: LandFit, land: FarmLand): LandPieces {
  const ground = plotParts(fit);
  const found: LandPieces = { uses: [], undecided: null, parts: [] };
  if (!ground) return found;
  const { plot, reserved } = ground;

  if (reserved) {
    const along = reserved.x1 - reserved.x0 >= reserved.z1 - reserved.z0 ? 'x' : 'z';
    const uses = (land.uses ?? []).slice(0, MOST_USES);
    found.uses = cut(reserved, along, uses.map((use) => use.areaSqm)).map((piece) => {
      const { kind, crop, irrigation } = uses[piece.index];
      return { ...piece, kind, crop, irrigation };
    });
    // What is left is a last piece after the uses.
    const used = found.uses.reduce((sum, piece) => sum + (along === 'x' ? piece.widthM : piece.lengthM), 0);
    const rest: Ground = along === 'x' ? { ...reserved, x0: reserved.x0 + used } : { ...reserved, z0: reserved.z0 + used };
    const area = (rest.x1 - rest.x0) * (rest.z1 - rest.z0);
    if (area >= LEAST_SQM) found.undecided = { ...cut(rest, along, [area])[0], kind: 'undecided', index: -1 };
  }

  // The kept ground is at the high end of z or of x, so the bands start at the low end; with nothing kept, of the long side.
  const along = (fit.reserved ? fit.reserved.side : fit.plot.lengthM >= fit.plot.widthM ? 'z' : 'x') === 'z' ? 'z' : 'x';
  const parts = (land.parts ?? []).slice(0, MOST_PARTS);
  found.parts = cut(plot, along, parts.map((part) => part.areaSqm)).map((piece) => ({ ...piece, kind: parts[piece.index].kind }));
  return found;
}

/** The ground a piece covers. */
export const pieceGround = ({ x, z, widthM, lengthM }: Piece): Ground => ({ x0: x - widthM / 2, x1: x + widthM / 2, z0: z - lengthM / 2, z1: z + lengthM / 2 });

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * The ground of a leased or bought band that is tinted and patterned: with uses given, not where a use or the undecided
 * ground is drawn (only the band's outline runs there). Null when nothing of it is left. Without uses, the whole band.
 */
export function clearOfUses(band: Piece, pieces: LandPieces): Ground | null {
  const ground = pieceGround(band);
  if (pieces.uses.length === 0) return ground;
  // The uses and the undecided ground together are the kept ground, at the high end of x or of z.
  const kept = [...pieces.uses, ...(pieces.undecided ? [pieces.undecided] : [])].map(pieceGround);
  const [x0, x1, z0, z1] = [Math.min(...kept.map((g) => g.x0)), Math.max(...kept.map((g) => g.x1)), Math.min(...kept.map((g) => g.z0)), Math.max(...kept.map((g) => g.z1))];
  if (Math.min(ground.x1, x1) - Math.max(ground.x0, x0) <= 1e-6 || Math.min(ground.z1, z1) - Math.max(ground.z0, z0) <= 1e-6) return ground;
  const alongX = ground.z0 >= z0 - 1e-6 && ground.z1 <= z1 + 1e-6;
  const left = alongX ? { ...ground, x1: x0 } : { ...ground, z1: z0 };
  return left.x1 - left.x0 > 1e-6 && left.z1 - left.z0 > 1e-6 ? left : null;
}

/** The crops of shared/crop-norms.json; each has its name under `land.crop.<id>`. */
export const CROP_IDS: readonly string[] = ['rice', 'sugarcane', 'groundnut', 'sorghum', 'maize', 'ragi', 'cotton', 'blackgram', 'soybean', 'sesame', 'sunflower'];

/** What a piece is called: a crop by its name, anything else by its kind. */
export function pieceName(piece: Piece, t: Translate): string {
  const named = piece.kind === 'crop' && piece.crop !== undefined && CROP_IDS.includes(piece.crop);
  return t(named ? `land.crop.${piece.crop}` : `land.uses.${piece.kind}`);
}

/** Its name and area in words, to lie on a picture. */
export const pieceWords = (piece: Piece, t: Translate): string => t('land.uses.named', { name: pieceName(piece, t), area: formatNumber(Math.round(piece.areaSqm)) });

/** The names of all the pieces, each at its place from the plot's middle, the largest first: it is placed first. */
export function pieceSpots(pieces: LandPieces, t: Translate): Array<{ id: string; at: [number, number, number]; words: string }> {
  const all = [...pieces.parts, ...pieces.uses, ...(pieces.undecided && pieces.uses.length > 0 ? [pieces.undecided] : [])].sort((a, b) => b.areaSqm - a.areaSqm);
  return all.map((piece) => ({ id: `land-${piece.kind}-${piece.index}`, at: [piece.x, 0.2, piece.z], words: pieceWords(piece, t) }));
}
