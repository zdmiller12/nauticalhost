/**
 * Hand-authored logo definitions shown as worked examples on the widget page.
 *
 * Plain data, like `catalog.ts` — each one is a definition a visitor could
 * have built themselves, spanning a range of side counts, palettes, and
 * pipeline lengths from zero steps to four.
 */

import type { LogoDefinition } from './definition';

export const SAMPLE_LOGOS: LogoDefinition[] = [
  {
    author: '',
    date: '2026-12-01',
    definition: {
      canvas: { color: '#f5efe3', opacity: 1, size: 1024 },
      curveResolution: 0.25,
      dissolveBand: false,
      interior: { color: '#1b2a4a', opacity: 1 },
      shape: {
        circumradius: 420,
        sideStyles: [{ color: '#1b2a4a', opacity: 1, width: 60 }],
        sides: 1,
        vertexJoins: [],
      },
      transformations: [],
    },
    description: 'A single navy ring on parchment — the plainest mark the tool can produce.',
    slug: 'anchor-mark',
  },
  {
    author: '',
    date: '2026-12-01',
    definition: {
      canvas: { color: '#fdf6ec', opacity: 1, size: 1024 },
      curveResolution: 0.25,
      dissolveBand: false,
      interior: { color: '#c0392b', opacity: 1 },
      shape: {
        circumradius: 380,
        sideStyles: [
          { color: '#c0392b', opacity: 1, width: 50 },
          { color: '#16697a', opacity: 1, width: 50 },
          { color: '#c0392b', opacity: 1, width: 50 },
          { color: '#16697a', opacity: 1, width: 50 },
          { color: '#c0392b', opacity: 1, width: 50 },
          { color: '#16697a', opacity: 1, width: 50 },
          { color: '#c0392b', opacity: 1, width: 50 },
          { color: '#16697a', opacity: 1, width: 50 },
        ],
        sides: 8,
        vertexJoins: Array.from({ length: 8 }, () => 'round' as const),
      },
      transformations: [{ op: 'rotate', params: { degrees: 22.5 } }],
    },
    description: 'An octagon with sides alternating two colours, turned to point a vertex up.',
    slug: 'compass-rose',
  },
  {
    author: '',
    date: '2026-12-01',
    definition: {
      canvas: { color: '#d9d9d9', opacity: 1, size: 1024 },
      curveResolution: 0.25,
      dissolveBand: false,
      interior: { color: '#ffcb77', opacity: 1 },
      shape: {
        circumradius: 350,
        sideStyles: Array.from({ length: 4 }, () => ({ color: '#116466', opacity: 1, width: 55 })),
        sides: 4,
        vertexJoins: Array.from({ length: 4 }, () => 'miter' as const),
      },
      transformations: [
        { op: 'shear', params: { ax: 0.6, ay: 0.15 } },
        { op: 'rotate', params: { degrees: 15 } },
      ],
    },
    description: 'A square sheared into a slant, then rotated — two affine steps, one chevron.',
    slug: 'harbor-chevron',
  },
  {
    author: '',
    date: '2026-12-01',
    definition: {
      canvas: { color: '#1d1340', opacity: 1, size: 1024 },
      curveResolution: 0.25,
      dissolveBand: false,
      interior: { color: '#e0a458', opacity: 1 },
      shape: {
        circumradius: 400,
        sideStyles: Array.from({ length: 6 }, () => ({ color: '#4b1d57', opacity: 1, width: 70 })),
        sides: 6,
        vertexJoins: Array.from({ length: 6 }, () => 'round' as const),
      },
      transformations: [
        { op: 'buffer', params: { distance: 40, join: 'round' } },
        { op: 'smooth', params: { iterations: 2 } },
        { op: 'cornerRadius', params: { radius: 60 } },
      ],
    },
    description: 'A hexagon grown, smoothed, and filleted — three shape steps softening it to a knot.',
    slug: 'tide-knot',
  },
  {
    author: '',
    date: '2026-12-01',
    definition: {
      canvas: { color: '#f1f1f1', opacity: 1, size: 1024 },
      curveResolution: 0.25,
      dissolveBand: false,
      interior: { color: '#14213d', opacity: 1 },
      shape: {
        circumradius: 430,
        sideStyles: Array.from({ length: 3 }, () => ({ color: '#9e2a2b', opacity: 1, width: 65 })),
        sides: 3,
        vertexJoins: Array.from({ length: 3 }, () => 'bevel' as const),
      },
      transformations: [
        { op: 'scale', params: { sx: 1.4, sy: 0.7 } },
        { op: 'rotate', params: { degrees: 90 } },
        { op: 'buffer', params: { distance: 15, join: 'miter' } },
        { op: 'simplify', params: { tolerance: 6 } },
      ],
    },
    description:
      'A triangle stretched, turned, pulled in, and simplified — the longest pipeline here, four steps deep.',
    slug: 'regatta-burst',
  },
  {
    author: '',
    date: '2026-12-01',
    definition: {
      canvas: { color: '#121212', opacity: 1, size: 1024 },
      curveResolution: 0.25,
      dissolveBand: false,
      interior: { color: '#f4a259', opacity: 1 },
      shape: {
        circumradius: 390,
        sideStyles: Array.from({ length: 7 }, () => ({ color: '#e63946', opacity: 1, width: 55 })),
        sides: 7,
        vertexJoins: Array.from({ length: 7 }, () => 'bevel' as const),
      },
      transformations: [
        { op: 'rotate', params: { degrees: 180 / 7 } },
        { op: 'cornerRadius', params: { radius: 30 } },
      ],
    },
    description: 'A heptagon on near-black, turned to stand on a flat and lightly filleted.',
    slug: 'night-signal',
  },
];
