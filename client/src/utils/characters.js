export const COLORS = [
  '#38bdf8',
  '#34d399',
  '#f472b6',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
];

export const CHARACTERS = [
  {
    id: 'hoodie',
    name: 'Hoodie',
    subtitle: 'Wavy hair',
    hairStyle: 'wavy',
    hairColor: '#2d211c',
    skinColor: '#f5cfa8',
    pantsColor: '#1e293b',
    shoeColor: '#e2e8f0',
  },
  {
    id: 'uniform',
    name: 'Uniform',
    subtitle: 'Neat part',
    hairStyle: 'parted',
    hairColor: '#3b2416',
    skinColor: '#f0c49a',
    pantsColor: '#334155',
    shoeColor: '#0f172a',
  },
  {
    id: 'tshirt',
    name: 'T-Shirt',
    subtitle: 'Spiky hair',
    hairStyle: 'spiky',
    hairColor: '#1f1b18',
    skinColor: '#dca576',
    pantsColor: '#1d4ed8',
    shoeColor: '#f8fafc',
  },
  {
    id: 'jacket',
    name: 'Jacket',
    subtitle: 'Ponytail',
    hairStyle: 'ponytail',
    hairColor: '#4a2511',
    skinColor: '#f3c9a4',
    pantsColor: '#0f172a',
    shoeColor: '#f43f5e',
  },
  {
    id: 'kurta',
    name: 'Kurta',
    subtitle: 'Swept hair',
    hairStyle: 'swept',
    hairColor: '#1e1612',
    skinColor: '#d79e6c',
    pantsColor: '#f8fafc',
    shoeColor: '#78350f',
  },
  {
    id: 'sports',
    name: 'Sports Kit',
    subtitle: 'Curly + band',
    hairStyle: 'curly',
    hairColor: '#261a14',
    skinColor: '#c98e5d',
    pantsColor: '#0f172a',
    shoeColor: '#38bdf8',
  },
];

export const CHARACTER_IDS = CHARACTERS.map((c) => c.id);
export const CHARACTER_ID_SET = new Set(CHARACTER_IDS);
export const DEFAULT_CHARACTER_ID = 'hoodie';

const LEGACY_EMOJI_MAP = {
  '🙂': 'hoodie',
  '🤓': 'uniform',
  '🥳': 'tshirt',
  '😎': 'jacket',
  '🐱': 'kurta',
  '🦊': 'sports',
};

export function normalizeCharacterId(value) {
  if (typeof value === 'string') {
    if (CHARACTER_ID_SET.has(value)) return value;
    if (LEGACY_EMOJI_MAP[value]) return LEGACY_EMOJI_MAP[value];
  }
  return DEFAULT_CHARACTER_ID;
}

export function getCharacterById(value) {
  const id = normalizeCharacterId(value);
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}
