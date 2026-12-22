import * as THREE from 'three';
import { wrapHour, type DayConditions } from '@/lib/dayClock';
import type { SkyId } from '@/lib/sceneEnvironment';
import { SKY_LOOKS, type LandscapeLook } from './environmentLooks';

/**
 * Turns the hour and the weather into light: where the sun and moon stand, and every colour and strength between the
 * four looks of SKY_LOOKS (day, golden, night, and overcast over any of them). Pure, so the whole day can be tested.
 */
export interface SkyState {
  sun: THREE.Vector3;
  moon: THREE.Vector3;
  /** The light that casts shadows: the sun, or the moon once the sun is down. */
  key: { direction: THREE.Vector3; color: THREE.Color; intensity: number };
  fill: { color: THREE.Color; intensity: number };
  rim: { color: THREE.Color; intensity: number };
  hemisphere: { sky: THREE.Color; ground: THREE.Color; intensity: number };
  ambient: number;
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
  zenith: THREE.Color;
  cloud: THREE.Color;
  /** Share of the sky under cloud. */
  cover: number;
  /** Multiplies the land's colours. */
  shade: number;
  /** 1 in full day, 0 at night. */
  daylight: number;
  /** Warm glow round a low sun. */
  glow: number;
  stars: number;
  rain: number;
  snow: number;
  /** Wet ground and roofs. */
  wet: number;
  wind: number;
  /** 0 to 1 as the storm gets heavy enough for lightning. */
  thunder: number;
  /** The shed's bulbs. */
  lamps: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const ZENITH: Record<SkyId, string> = { day: '#2f78bd', golden: '#54719f', overcast: '#8c979f', night: '#0b1530' };
const STORM = new THREE.Color('#5d6871');
const FOG_VEIL = new THREE.Color('#d9dee2');
const SNOW_VEIL = new THREE.Color('#e2e9ef');
const NIGHT_VEIL = new THREE.Color('#1b2438');

/** The bulbs burn from before dawn to mid evening, then go off so the birds can sleep. */
export const LAMPS_ON = 4.5;
export const LAMPS_OFF = 21;

/** Height of the sun: 1 overhead, 0 on the horizon at six, negative at night. */
export const sunHeight = (hour: number) => Math.sin(((wrapHour(hour) - 6) / 12) * Math.PI);

const arc = (hour: number) => {
  const a = ((wrapHour(hour) - 6) / 12) * Math.PI;
  return new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.95, 0.42).normalize();
};

export function skyAt({ hour, storm, veil }: Pick<DayConditions, 'hour' | 'storm' | 'veil'>, land: LandscapeLook): SkyState {
  const up = sunHeight(hour);
  const daylight = smooth(-0.26, 0.04, up);
  const dayShare = smooth(0.08, 0.5, up);
  const nightShare = 1 - daylight;
  const goldenShare = Math.max(0, 1 - dayShare - nightShare);
  const grey = Math.max(smooth(0.15, 0.5, storm), veil === 'none' ? 0 : 0.85);
  const dark = smooth(0.5, 1, storm);

  const shares: Array<[SkyId, number]> = [
    ['day', dayShare],
    ['golden', goldenShare],
    ['night', nightShare],
  ];
  // Grey cloud over the day; at night it only dims, or the sky would glow.
  const over = grey * daylight;
  const number = (pick: (look: (typeof SKY_LOOKS)[SkyId]) => number) =>
    mix(shares.reduce((sum, [id, share]) => sum + pick(SKY_LOOKS[id]) * share, 0), pick(SKY_LOOKS.overcast), over);
  const colour = (pick: (look: (typeof SKY_LOOKS)[SkyId], id: SkyId) => string) => {
    const total = new THREE.Color(0, 0, 0);
    const part = new THREE.Color();
    for (const [id, share] of shares) total.add(part.set(pick(SKY_LOOKS[id], id)).multiplyScalar(share));
    return total.lerp(part.set(pick(SKY_LOOKS.overcast, 'overcast')), over);
  };

  const sun = arc(hour);
  const moon = arc(hour + 12);
  const isSun = up > -0.08;
  const direction = (isSun ? sun : moon).clone();
  // Never quite level, so the shadows stay on the ground they were made for.
  direction.y = Math.max(direction.y, 0.1);
  direction.normalize();
  // Both lights fade out as they swap at the horizon, so the shadows do not jump across the shed.
  const swap = smooth(0, 0.3, Math.abs(up + 0.08));

  const fog = colour((look) => look.fog).lerp(new THREE.Color(land.haze), land.hazeWeight * number((look) => look.hazeTint));
  const zenith = colour((_, id) => ZENITH[id]);
  fog.lerp(STORM, dark * 0.55 * daylight);
  zenith.lerp(STORM, dark * 0.75 * daylight);
  let fogNear = number((look) => look.fogNear);
  let fogFar = number((look) => look.fogFar) * mix(1, 0.62, dark);
  if (veil !== 'none') {
    const pale = (veil === 'fog' ? FOG_VEIL : SNOW_VEIL).clone().lerp(NIGHT_VEIL, nightShare);
    fog.lerp(pale, 0.75);
    zenith.lerp(pale, 0.8);
    const thick = veil === 'fog' ? 0.24 : 0.6;
    fogNear *= thick;
    fogFar *= thick;
  }

  const rain = veil === 'snow' ? 0 : smooth(0.38, 0.95, storm);
  const ground = colour((look) => look.hemisphere.ground).lerp(new THREE.Color(land.ground), mix(0.15, 0.45, daylight));
  const dim = 1 - dark * 0.4;
  const h = wrapHour(hour);
  const scheduled = smooth(LAMPS_ON, LAMPS_ON + 0.3, h) * (1 - smooth(LAMPS_OFF - 0.3, LAMPS_OFF, h));
  return {
    sun,
    moon,
    key: { direction, color: colour((look) => look.sun.color), intensity: number((look) => look.sun.intensity) * swap * dim },
    fill: { color: colour((look) => look.fill.color), intensity: number((look) => look.fill.intensity) * dim },
    rim: { color: colour((look) => look.rim.color), intensity: number((look) => look.rim.intensity) * dim },
    hemisphere: { sky: colour((look) => look.hemisphere.sky), ground, intensity: number((look) => look.hemisphere.intensity) * dim },
    ambient: (number((look) => look.ambient) + 0.16 * goldenShare) * (veil === 'none' ? dim : 1.15),
    fog,
    fogNear,
    fogFar,
    zenith,
    cloud: colour((look) => look.clouds.color).lerp(STORM, dark * 0.5 * daylight),
    cover: veil === 'none' ? mix(0.2, 1, smooth(0.05, 0.5, storm)) : 1,
    shade: number((look) => look.shade) * mix(1, 0.8, dark),
    daylight,
    glow: Math.max(0, 1 - Math.abs(up) * 2.4) * (1 - grey),
    stars: nightShare * (1 - grey),
    rain,
    snow: veil === 'snow' ? mix(0.45, 1, storm) : 0,
    wet: veil === 'snow' ? 0 : smooth(0.4, 0.8, storm),
    wind: mix(0.6, 3.2, smooth(0.2, 1, storm)),
    thunder: veil === 'snow' ? 0 : smooth(0.82, 1, storm),
    lamps: scheduled * Math.max(nightShare, dark * 0.75),
  };
}
