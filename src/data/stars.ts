/** The three constellations of the astronomy chapter: J2000 positions, magnitudes and figures. */

export interface Sky {
  /** Right ascension in hours. */
  ra: number;
  /** Declination in degrees. */
  dec: number;
}

export interface Star extends Sky {
  /** Apparent visual magnitude: smaller is brighter. */
  mag: number;
  /** Visibly red or blue to the eye. */
  tint?: 'warm' | 'cool';
}

export type Up = 'north' | 'south';

export interface Constellation {
  centre: Sky;
  up: Up;
  stars: Record<string, Star>;
  /** Each chain is drawn star to star, in order. */
  lines: string[][];
}

/**
 * Gnomonic projection onto the plane touching the sky at `centre`, with screen axes (y down).
 * Looking at the sky east is to the left when north is up, and to the right when south is up.
 */
export function project(star: Sky, centre: Sky, up: Up): { x: number; y: number } {
  const rad = Math.PI / 180;
  const d = star.dec * rad;
  const d0 = centre.dec * rad;
  const da = (star.ra - centre.ra) * 15 * rad;
  const cos = Math.sin(d0) * Math.sin(d) + Math.cos(d0) * Math.cos(d) * Math.cos(da);
  const east = (Math.cos(d) * Math.sin(da)) / cos;
  const north = (Math.cos(d0) * Math.sin(d) - Math.sin(d0) * Math.cos(d) * Math.cos(da)) / cos;
  return up === 'north' ? { x: -east, y: -north } : { x: east, y: north };
}

const s = (ra: number, dec: number, mag: number, tint?: Star['tint']): Star => ({ ra, dec, mag, tint });

export const constellations = {
  // Seen facing south from Santiago: upright
  crux: {
    centre: { ra: 12.5, dec: -60 },
    up: 'north',
    stars: {
      Acrux: s(12.443, -63.1, 0.76, 'cool'),
      Mimosa: s(12.795, -59.69, 1.25, 'cool'),
      Gacrux: s(12.519, -57.11, 1.64, 'warm'),
      Imai: s(12.252, -58.75, 2.79),
      Ginan: s(12.356, -60.4, 3.59),
    },
    lines: [
      ['Acrux', 'Gacrux'],
      ['Mimosa', 'Imai'],
    ],
  },
  // Seen facing north: upside down, Rigel on top
  orion: {
    centre: { ra: 5.58, dec: -1.2 },
    up: 'south',
    stars: {
      Betelgeuse: s(5.919, 7.41, 0.5, 'warm'),
      Rigel: s(5.242, -8.2, 0.13, 'cool'),
      Bellatrix: s(5.419, 6.35, 1.64),
      Mintaka: s(5.533, -0.3, 2.23),
      Alnilam: s(5.604, -1.2, 1.69),
      Alnitak: s(5.679, -1.94, 1.77),
      Saiph: s(5.796, -9.67, 2.09),
    },
    lines: [
      ['Betelgeuse', 'Bellatrix', 'Mintaka', 'Rigel', 'Saiph', 'Alnitak', 'Betelgeuse'],
      ['Mintaka', 'Alnilam', 'Alnitak'],
    ],
  },
  scorpius: {
    centre: { ra: 16.9, dec: -32 },
    up: 'south',
    stars: {
      Graffias: s(16.091, -19.81, 2.62),
      Dschubba: s(16.006, -22.62, 2.32),
      Fang: s(15.981, -26.11, 2.89),
      Alniyat: s(16.353, -25.59, 2.89),
      Antares: s(16.49, -26.43, 1.06, 'warm'),
      Paikauhale: s(16.598, -28.22, 2.82),
      Larawag: s(16.836, -34.29, 2.29),
      Xamidimura: s(16.864, -38.05, 3.04),
      Zeta: s(16.91, -42.36, 3.62),
      Eta: s(17.203, -43.24, 3.33),
      Sargas: s(17.622, -43, 1.86),
      Iota: s(17.793, -40.13, 2.99),
      Kappa: s(17.708, -39.03, 2.39),
      Shaula: s(17.56, -37.1, 1.62, 'cool'),
    },
    lines: [
      ['Graffias', 'Dschubba', 'Fang'],
      [
        'Dschubba',
        'Alniyat',
        'Antares',
        'Paikauhale',
        'Larawag',
        'Xamidimura',
        'Zeta',
        'Eta',
        'Sargas',
        'Iota',
        'Kappa',
        'Shaula',
      ],
    ],
  },
} satisfies Record<string, Constellation>;
