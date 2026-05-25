// @ts-check
/**
 * @file Kill Type definitions — seed data and helpers.
 * Pure; no storage.
 */

/**
 * @typedef {Object} KillType
 * @property {string} id
 * @property {string} label
 * @property {string} glyph
 * @property {number} position
 * @property {boolean} archived
 * @property {number} createdAt
 */

/**
 * Default Kill Types shipped on first run.
 * @param {Date} [now]
 * @returns {KillType[]}
 */
export function seedKillTypes(now = new Date()) {
  const createdAt = now.getTime();
  return [
    {
      id: 'walked-away-from-urge',
      label: 'Walked away from urge',
      glyph: '🚶',
      position: 0,
      archived: false,
      createdAt,
    },
    {
      id: 'ate-in-silence',
      label: 'Ate in silence',
      glyph: '🍽️',
      position: 1,
      archived: false,
      createdAt,
    },
    {
      id: 'did-pull-ups',
      label: 'Did pull-ups',
      glyph: '💪',
      position: 2,
      archived: false,
      createdAt,
    },
    {
      id: 'started-work-despite-friction',
      label: 'Started work despite friction',
      glyph: '⚡',
      position: 3,
      archived: false,
      createdAt,
    },
  ];
}

/**
 * Active types sorted by position.
 * @param {KillType[]} types
 * @returns {KillType[]}
 */
export function activeKillTypes(types) {
  return types
    .filter((t) => !t.archived)
    .sort((a, b) => a.position - b.position);
}

/**
 * Pure: create a new KillType with the next free position.
 * @param {KillType[]} types
 * @param {{ label: string, glyph: string }} fields
 * @param {Date} [now]
 * @returns {KillType}
 */
export function makeKillType(types, fields, now = new Date()) {
  const maxPos = types.reduce(
    (acc, t) => (t.position > acc ? t.position : acc),
    -1
  );
  return {
    id: slugify(fields.label) || `kill-${now.getTime()}`,
    label: fields.label.trim() || 'Unnamed kill',
    glyph: fields.glyph || '🗡️',
    position: maxPos + 1,
    archived: false,
    createdAt: now.getTime(),
  };
}

/**
 * @param {string} s
 */
function slugify(s) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}
