import type { ObjectCategory } from '../content/objects';
import type { EnvKey, ObjectType } from '../sim/types';

/**
 * Unified crisp storybook icon library matching the low-poly diorama palette.
 * Rounded ink strokes + layered highlight/shadow fills, decorative only (aria-hidden="true"),
 * containing no text nodes so button.textContent stays identical for localization and checks.
 */
const wrap = (body: string, viewBox = '0 0 20 20', cls = 'ui-icon'): string =>
  `<svg class="${cls}" viewBox="${viewBox}" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const OBJECT_ICONS: Record<ObjectType, string> = {
  grass: wrap(
    '<path d="M3.5 16.5h13" stroke="#5a8f3a" opacity=".55"/>' +
    '<path d="M6.2 16.2C5.8 11.8 4.4 9.5 3.2 8.2c2.8.8 4.3 3.2 4.8 8z" fill="#63ad44"/>' +
    '<path d="M8.8 16.2c-.2-5.4.5-8.5 1.4-11 1 2.8 2 6.5 1.8 11z" fill="#82cc58"/>' +
    '<path d="M12.2 16.2c.6-3.8 2-5.8 4.2-6.8-1.2 2.4-1.8 4.6-1.8 6.8z" fill="#529a3b"/>',
  ),
  sand: wrap(
    '<path d="M2.2 14.8C4.8 10 8 9.2 10.6 11.6c2.2 2 4.8 1.5 7.2-1.4v6.2H2.2z" fill="#e5bf6e"/>' +
    '<path d="M2.2 14.8C4.8 11.4 7.5 10.9 10 12.7c-1.8 1.6-4.4 2.4-7.8 2.1z" fill="#f7dea0" stroke="none"/>' +
    '<circle cx="7.4" cy="14.5" r=".75" fill="#9b7038" stroke="none"/>' +
    '<circle cx="13" cy="13.8" r=".75" fill="#9b7038" stroke="none"/>',
  ),
  rock: wrap(
    '<path d="M3 16 4.8 8.8l4.8-3.8 5.2 2.4 2.2 5.4-1.8 3.2z" fill="#9c8e80"/>' +
    '<path d="M4.8 8.8 9.6 5l2.2 5.4-3.8 1.2z" fill="#c7baa8" stroke="none"/>' +
    '<path d="M9.6 10.4 14.8 7.4 17 12.8 15.2 16H9.6z" fill="#73665c" stroke="none"/>' +
    '<path d="M3 16 4.8 8.8l4.8-3.8 5.2 2.4 2.2 5.4-1.8 3.2z"/>' +
    '<path d="M4.8 8.8 9.6 10.4 14.8 7.4M9.6 10.4V16" opacity=".48"/>',
  ),
  hill: wrap(
    '<path d="M1.8 16C4.4 7.6 7.5 5.8 10.2 5.8S16 7.6 18.2 16z" fill="#74b84c"/>' +
    '<path d="M7.2 16C8.8 10.8 11 9.6 13.2 9.6c2 0 3.5 1.2 5 6.4z" fill="#4f9642" stroke="none"/>' +
    '<path d="M1.8 16C4.4 7.6 7.5 5.8 10.2 5.8S16 7.6 18.2 16z"/>',
  ),
  mountain: wrap(
    '<path d="M1.8 16.2 8.2 4.4l3.6 5.4L14.2 6.8l4 9.4z" fill="#7d7778"/>' +
    '<path d="M8.2 4.4 11.8 9.8l-.6 6.4H4.6z" fill="#9e9590" stroke="none"/>' +
    '<path d="M6.2 8 8.2 4.4l2.4 3.6-1.5-.8-1.1 1.2z" fill="#f4f9ff"/>' +
    '<path d="M12.7 9 14.2 6.8l1.6 3-1.4-.6z" fill="#f4f9ff"/>',
  ),
  ocean: wrap(
    '<path d="M2 7c2 0 2-1.6 4-1.6S8 7 10 7s2-1.6 4-1.6S16 7 18 7v9.2H2z" fill="#2996d8"/>' +
    '<path d="M2 10.6h16v5.6H2z" fill="#1d7cb8" stroke="none"/>' +
    '<path d="M3.4 11c1.6 0 1.6-1.2 3.3-1.2s1.6 1.2 3.3 1.2 1.7-1.2 3.3-1.2 1.7 1.2 3.3 1.2" stroke="#dff6ff"/>' +
    '<path d="M4.8 14c1.3 0 1.3-.9 2.6-.9s1.3.9 2.6.9 1.3-.9 2.6-.9 1.3.9 2.6.9" stroke="#9be4fa" opacity=".85"/>',
  ),
  lake: wrap(
    '<ellipse cx="10" cy="12" rx="8" ry="4.4" fill="#d9f4fc"/>' +
    '<ellipse cx="10" cy="12.2" rx="6.4" ry="3.2" fill="#42b6e8" stroke="#2c7ea8" stroke-width="1"/>' +
    '<path d="M6.4 11.6c1.2-.8 2.4-.8 3.6 0s2.4.8 3.6 0" stroke="#e8fbff"/>' +
    '<path d="M7.6 6.2c0-1.5 1-2.6 1-2.6s1 1.1 1 2.6a1 1 0 1 1-2 0z" fill="#55c4f0" stroke="none"/>',
  ),
  tree: wrap(
    '<path d="M10 17.2v-3.6" stroke="#6f472c" stroke-width="2.6"/>' +
    '<path d="M10 2.5 5.4 8.2h2.2L4.2 12.6h2.1L3.6 15.2h12.8l-2.7-2.6h2.1l-3.4-4.4h2.2z" fill="#3a944e"/>' +
    '<path d="M10 2.5 7 7.6h3zM10 6.8 6.4 11.8H10z" fill="#72c75a" stroke="none"/>' +
    '<path d="M10 2.5 5.4 8.2h2.2L4.2 12.6h2.1L3.6 15.2h12.8l-2.7-2.6h2.1l-3.4-4.4h2.2z"/>',
  ),
  bush: wrap(
    '<path d="M3.8 15.6a3 3 0 0 1 .7-5.8A3.8 3.8 0 0 1 10 6.2a3.8 3.8 0 0 1 5.5 3.6 3 3 0 0 1 .7 5.8z" fill="#4fa850"/>' +
    '<path d="M5.4 11.6a3.1 3.1 0 0 1 4.4-3.8c1.1-.4 2.4-.1 3.1.8-2.4-.2-4.6.8-7.5 3z" fill="#82cf60" stroke="none"/>' +
    '<circle cx="7.4" cy="11.8" r="1.05" fill="#ffd24d" stroke="none"/>' +
    '<circle cx="12.6" cy="12.4" r="1.05" fill="#ff846a" stroke="none"/>' +
    '<circle cx="10.4" cy="9.8" r=".85" fill="#ffdf80" stroke="none"/>',
  ),
  flower: wrap(
    '<path d="M10 17.2v-5.6" stroke="#3f8f46" stroke-width="2"/>' +
    '<path d="M10 15.2c-2.4 0-3.2-1.5-3.2-2.2 2.4 0 3.2 1 3.2 2.2z" fill="#64b856"/>' +
    '<circle cx="10" cy="5.2" r="2.2" fill="#f49bc2"/>' +
    '<circle cx="6.4" cy="8.2" r="2.2" fill="#ffb8d8"/>' +
    '<circle cx="13.6" cy="8.2" r="2.2" fill="#f49bc2"/>' +
    '<circle cx="10" cy="10.4" r="2.2" fill="#ffb8d8"/>' +
    '<circle cx="10" cy="8" r="2.2" fill="#ffd447"/>',
  ),
  deer: wrap(
    '<path d="M6.6 6.8 4.6 3.2M6.6 6.8 7.6 3.6M13.4 6.8 15.4 3.2M13.4 6.8 12.4 3.6" stroke="#7d4f2d"/>' +
    '<path d="M5.8 10.6c0-2.6 1.9-4.6 4.2-4.6s4.2 2 4.2 4.6v1.4c0 2.3-1.9 4.2-4.2 4.2s-4.2-1.9-4.2-4.2z" fill="#c7844a"/>' +
    '<ellipse cx="10" cy="13.2" rx="2.6" ry="1.9" fill="#f0d5ad" stroke="none"/>' +
    '<circle cx="8.3" cy="10.4" r=".9" fill="#26334d" stroke="none"/>' +
    '<circle cx="11.7" cy="10.4" r=".9" fill="#26334d" stroke="none"/>' +
    '<ellipse cx="10" cy="13.3" rx="1.4" ry="1" fill="#3a2a20" stroke="none"/>',
  ),
  fox: wrap(
    '<path d="M4.4 9.2 3.8 3.6l4.2 2.8h4L16.2 3.6l-.6 5.6c1 2.8-.6 6-5.6 7.2-5-1.2-6.6-4.4-5.6-7.2z" fill="#eb6e34"/>' +
    '<path d="M5.4 12C7 14.3 8.5 15.2 10 15.8c1.5-.6 3-1.5 4.6-3.8-.8 1.2-2.2 1.2-3 .5L10 13.7l-1.6-1.2c-.8.7-2.2.7-3-.5z" fill="#fffaf2" stroke="none"/>' +
    '<circle cx="7.6" cy="10.2" r=".9" fill="#26334d" stroke="none"/>' +
    '<circle cx="12.4" cy="10.2" r=".9" fill="#26334d" stroke="none"/>' +
    '<circle cx="10" cy="13.7" r="1.05" fill="#26334d" stroke="none"/>',
  ),
  bird: wrap(
    '<path d="M3.2 12c2.5-5 7-7 11-4.5l2.6 1-2 1.8c-.4 3.5-3.4 5.7-7 5.7-1.6 0-3-.5-4.6-1.5 1.5-.8 1.5-1.7 0-2.5z" fill="#4ccaf2"/>' +
    '<path d="M7.2 11.4c1.6-1.6 3.5-1.6 4.7-.2-.8 1.8-2.8 2.6-4.7 1.6z" fill="#cbf4fc" stroke="none"/>' +
    '<circle cx="12.2" cy="8.8" r=".9" fill="#26334d" stroke="none"/>' +
    '<path d="M14.5 7.4 17.4 8.5l-2.2 1.1" fill="#ffb838"/>',
  ),
};

export const SPECIES_ICONS: Record<'deer' | 'fox' | 'bird' | 'fish' | 'insect', string> = {
  deer: OBJECT_ICONS.deer,
  fox: OBJECT_ICONS.fox,
  bird: OBJECT_ICONS.bird,
  fish: wrap(
    '<path d="M2.8 10c2.7-3.9 6.5-4.6 10-2.2l4.4-2.3v9l-4.4-2.3c-3.5 2.4-7.3 1.7-10-2.2z" fill="#40bae6"/>' +
    '<path d="M5 10c1.8 1.6 4.4 2 6.8.9-2.2-.2-4.6-.4-6.8-.9z" fill="#b4f2fc" stroke="none"/>' +
    '<circle cx="7.2" cy="9.4" r=".95" fill="#26334d" stroke="none"/>' +
    '<path d="M9.8 8.2c.8 1.2.8 2.4 0 3.6" stroke="#e8fbff"/>',
  ),
  insect: wrap(
    '<ellipse cx="7" cy="8" rx="3.4" ry="2.4" fill="#ffe066" transform="rotate(-20 7 8)"/>' +
    '<ellipse cx="13" cy="8" rx="3.4" ry="2.4" fill="#ffe066" transform="rotate(20 13 8)"/>' +
    '<ellipse cx="7.5" cy="12.4" rx="2.4" ry="1.8" fill="#64d8e8" transform="rotate(20 7.5 12.4)"/>' +
    '<ellipse cx="12.5" cy="12.4" rx="2.4" ry="1.8" fill="#b486f4" transform="rotate(-20 12.5 12.4)"/>' +
    '<path d="M10 5.6v9" stroke="#26334d" stroke-width="2.1"/>',
  ),
};

export const CATEGORY_ICONS: Record<ObjectCategory, string> = {
  terrain: wrap('<path d="M2 16h16l-3.8-7.2-3.6 2.6L7.4 6.8z" fill="#d8b272"/><path d="M7.4 6.8 10.6 11.4 8.5 16H2z" fill="#ebd09a" stroke="none"/>', '0 0 20 20', 'cat-icon'),
  geography: wrap('<path d="M1.8 16.2 8 5.2l3.6 5.2L14 7.4l4.2 8.8z" fill="#8f8680"/><path d="M6.4 8.2 8 5.2l2 3.2-1.4-.6-.9 1z" fill="#f4f9ff" stroke="none"/>', '0 0 20 20', 'cat-icon'),
  water: wrap('<path d="M10 3.2C6.8 7.8 4.8 10.6 4.8 13.2a5.2 5.2 0 0 0 10.4 0c0-2.6-2-5.4-5.2-10z" fill="#3bb6ea"/><path d="M7.8 12.8c0 1.4 1 2.4 2.2 2.4" stroke="#e6f9ff"/>', '0 0 20 20', 'cat-icon'),
  vegetation: wrap('<path d="M10 17.2V9M10 9c0-3.6 2.6-5.8 6.2-5.8 0 3.6-2.6 5.8-6.2 5.8zm0 2.2c0-2.9-2.3-4.7-5.6-4.7 0 2.9 2.3 4.7 5.6 4.7z" fill="#63bd54"/>', '0 0 20 20', 'cat-icon'),
  wildlife: wrap('<circle cx="10" cy="12.2" r="3.4" fill="#c7844a"/><circle cx="5.6" cy="8.6" r="1.55" fill="#c7844a"/><circle cx="8.3" cy="5.8" r="1.55" fill="#c7844a"/><circle cx="11.7" cy="5.8" r="1.55" fill="#c7844a"/><circle cx="14.4" cy="8.6" r="1.55" fill="#c7844a"/>', '0 0 20 20', 'cat-icon'),
};

export const ENV_ICONS: Record<EnvKey, string> = {
  temperature: wrap('<path d="M10 11.4V4.4a1.6 1.6 0 1 1 3.2 0v7a3.6 3.6 0 1 1-3.2 0z" fill="#f0784e" transform="translate(-1.6 0)"/><circle cx="10" cy="14" r="1.4" fill="#ffd8c2" stroke="none"/>', '0 0 20 20', 'stat-icon'),
  water: wrap('<path d="M10 3.2C6.8 7.8 4.8 10.6 4.8 13.2a5.2 5.2 0 0 0 10.4 0c0-2.6-2-5.4-5.2-10z" fill="#3bb6ea"/><path d="M7.9 12.8c0 1.2.8 2.1 1.9 2.3" stroke="#e4f9ff"/>', '0 0 20 20', 'stat-icon'),
  humidity: wrap('<path d="M5.2 13a3.5 3.5 0 0 1 .4-6.9A4.5 4.5 0 0 1 14.6 7a3 3 0 0 1-.5 6z" fill="#a8e2f8"/><path d="M8 15.4l-.8 1.6M12 15.4l-.8 1.6" stroke="#3bb6ea"/>', '0 0 20 20', 'stat-icon'),
  oxygen: wrap('<circle cx="8" cy="10" r="4" fill="#7be8be"/><circle cx="14.4" cy="13" r="2.3" fill="#46cc98"/>', '0 0 20 20', 'stat-icon'),
  fertility: wrap('<path d="M3.8 15.8h12.4M10 15.8V9M10 9C10 5.8 12.2 4.2 15.2 4.2c0 3.2-2.2 4.8-5.2 4.8zm0 2.6C10 9 7.9 7.4 5 7.4c0 2.8 2.1 4.2 5 4.2z" fill="#7cc252"/>', '0 0 20 20', 'stat-icon'),
  biodiversity: wrap('<circle cx="10" cy="5.8" r="2.5" fill="#f49ec4"/><circle cx="6" cy="12.6" r="2.5" fill="#ffd24d"/><circle cx="14" cy="12.6" r="2.5" fill="#9c86f4"/>', '0 0 20 20', 'stat-icon'),
  energy: wrap('<path d="M11.4 2.4 4.6 11h4.8L8.6 17.6 15.4 9h-4.8z" fill="#ffd046"/>', '0 0 20 20', 'stat-icon'),
  stability: wrap('<path d="M10 2.6 16.2 5.4v4.4c0 3.8-2.7 6.4-6.2 7.6-3.5-1.2-6.2-3.8-6.2-7.6V5.4z" fill="#72b6cf"/><path d="M7.5 10.2l1.8 1.8 3.4-3.6" stroke="#f0fcff"/>', '0 0 20 20', 'stat-icon'),
};

export const UI_ICONS = {
  lock: wrap('<rect x="5" y="9" width="10" height="7.5" rx="2" fill="#d9d2c0"/><path d="M7.5 9V6.8a2.5 2.5 0 0 1 5 0V9"/>', '0 0 20 20', 'lock-icon'),
  weather: wrap('<circle cx="10" cy="10" r="3.8" fill="#ffd046"/><path d="M10 2.6v1.9M10 15.5v1.9M2.6 10h1.9M15.5 10h1.9M4.8 4.8l1.3 1.3M13.9 13.9l1.3 1.3M15.2 4.8l-1.3 1.3M6.1 13.9l-1.3 1.3"/>', '0 0 20 20', 'section-icon'),
  target: wrap('<circle cx="10" cy="10" r="6.8" fill="#fffaf0"/><circle cx="10" cy="10" r="3.8" fill="#ff7a66"/><circle cx="10" cy="10" r="1.4" fill="#ffc94d" stroke="none"/>', '0 0 20 20', 'section-icon'),
  flag: wrap('<path d="M5 17V3.5M5 4.2h9l-1.8 3.2L14 10.6H5z" fill="#4fd1a5"/>', '0 0 20 20', 'section-icon'),
  leaf: wrap('<path d="M4.4 15.6c2.2-6.6 6.8-10.2 11.2-10.6-.5 5-4 9.6-11.2 10.6z" fill="#52b058"/><path d="M4.4 15.6 11.6 8.8"/>', '0 0 20 20', 'section-icon'),
  undo: wrap('<path d="M6.5 8 3 11.5 6.5 15"/><path d="M3.5 11.5H12a4.2 4.2 0 1 1 0 8.4" transform="translate(0 -3)"/>', '0 0 20 20', 'btn-icon'),
  soundOn: wrap('<path d="M3.5 8h3.2L11 4.2v11.6L6.7 12H3.5z" fill="#6fd39b"/><path d="M13.6 7.4a3.8 3.8 0 0 1 0 5.2M15.8 5.2a6.8 6.8 0 0 1 0 9.6"/>', '0 0 20 20', 'btn-icon'),
  soundOff: wrap('<path d="M3.5 8h3.2L11 4.2v11.6L6.7 12H3.5z" fill="#d9d2c0"/><path d="M13.8 7.6 17.4 12.4M17.4 7.6 13.8 12.4" stroke="#b03d2e"/>', '0 0 20 20', 'btn-icon'),
};

export function weatherEmojiIcon(type: string): string {
  switch (type) {
    case 'rain':
      return wrap('<path d="M5.2 11.5a3.2 3.2 0 0 1 .4-6.4A4.2 4.2 0 0 1 13.8 6a2.8 2.8 0 0 1-.4 5.5z" fill="#c7e2f5"/><path d="M7.5 14l-.9 2.4M10.8 14l-.9 2.4M14 14l-.9 2.4" stroke="#55b8ee"/>', '0 0 20 20', 'section-icon');
    case 'storm':
      return wrap('<path d="M5 11a3 3 0 0 1 .4-6A4 4 0 0 1 13.2 6a2.6 2.6 0 0 1-.3 5z" fill="#8b93a0"/><path d="M10.5 10.5 8 14h2.5l-1 3.5L13 13h-2.5z" fill="#ffc94d"/>', '0 0 20 20', 'section-icon');
    case 'snow':
      return wrap('<path d="M10 3v14M3.5 6.5l13 7M16.5 6.5l-13 7" stroke="#55b8ee"/><circle cx="10" cy="10" r="2" fill="#eef4ff"/>', '0 0 20 20', 'section-icon');
    case 'heatwave':
    case 'drought':
      return wrap('<circle cx="10" cy="10" r="4.2" fill="#ff9c6e"/><path d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4" stroke="#d8542a"/>', '0 0 20 20', 'section-icon');
    case 'fog':
    case 'cloudy':
      return wrap('<path d="M4.8 12.5a3.3 3.3 0 0 1 .5-6.6 4.4 4.4 0 0 1 8.5 1 2.9 2.9 0 0 1-.5 5.6z" fill="#dce5ef"/><path d="M5 15.5h10" stroke="#7c8a9e"/>', '0 0 20 20', 'section-icon');
    default:
      return UI_ICONS.weather;
  }
}
