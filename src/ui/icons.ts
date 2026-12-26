import type { ObjectCategory } from '../content/objects';
import type { EnvKey, ObjectType } from '../sim/types';

/**
 * Unified 18x18 storybook-line icon library (rounded ink strokes + soft semantic fills).
 * Decorative only (aria-hidden="true"), containing no text nodes so button.textContent
 * stays identical for localization and automated UI checks.
 */
const wrap = (body: string, viewBox = '0 0 20 20', cls = 'ui-icon'): string =>
  `<svg class="${cls}" viewBox="${viewBox}" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const OBJECT_ICONS: Record<ObjectType, string> = {
  grass: wrap(
    '<path d="M4 16h12" opacity=".45"/>' +
    '<path d="M6 16c0-4-1.5-6-2.5-7.5C6 9 7.5 11.5 8 16" fill="#8fc15c"/>' +
    '<path d="M9.5 16c0-5 .5-8 1-10.5 1 2.5 2 6 2 10.5" fill="#70ad47"/>' +
    '<path d="M12.5 16c.5-3.5 1.8-5.5 3.5-6.5-1 2.2-1.5 4.2-1.5 6.5" fill="#9fd166"/>',
  ),
  sand: wrap(
    '<path d="M2.5 14.5C5 10.5 8 10 10.5 12c2.2 1.7 4.7 1.3 7-1.2V16h-15z" fill="#e5cc88"/>' +
    '<circle cx="7" cy="14" r=".7" fill="currentColor" stroke="none"/>' +
    '<circle cx="12.5" cy="13.5" r=".7" fill="currentColor" stroke="none"/>' +
    '<path d="M4 8.2c2-1 4-1 6 0" opacity=".45"/>',
  ),
  rock: wrap(
    '<path d="M3.5 15.5 5 9l4.5-3.5 5 2 2 5-1.5 3z" fill="#a8b0ba"/>' +
    '<path d="M5 9l4.5 1.5L14.5 7.5" opacity=".55"/>' +
    '<path d="M9.5 10.5v5" opacity=".4"/>',
  ),
  hill: wrap(
    '<path d="M2 15.5C4.5 8 7.5 6.5 10 6.5s5.5 1.5 8 9z" fill="#86ad63"/>' +
    '<path d="M7.5 15.5C9 11 11 10 13 10c1.8 0 3.2 1 5 5.5z" fill="#6b944f" opacity=".65"/>',
  ),
  mountain: wrap(
    '<path d="M2 16 8.2 5l3.6 5.2L14 7.5 18 16z" fill="#8b93a0"/>' +
    '<path d="M6.4 8.2 8.2 5l2.2 3.2-1.4-.6-1 1z" fill="#eef4ff"/>' +
    '<path d="M12.7 9.4 14 7.5l1.6 2.8-1.3-.5z" fill="#eef4ff"/>',
  ),
  ocean: wrap(
    '<path d="M2 7c2 0 2-1.5 4-1.5S8 7 10 7s2-1.5 4-1.5S16 7 18 7v9H2z" fill="#3f8fd0"/>' +
    '<path d="M3.5 11.2c1.6 0 1.6-1.2 3.2-1.2s1.6 1.2 3.3 1.2 1.7-1.2 3.3-1.2 1.6 1.2 3.2 1.2" stroke="#eef4ff"/>' +
    '<path d="M5 14c1.3 0 1.3-.9 2.5-.9s1.2.9 2.5.9 1.2-.9 2.5-.9 1.2.9 2.5.9" stroke="#eef4ff" opacity=".75"/>',
  ),
  lake: wrap(
    '<ellipse cx="10" cy="12" rx="7.5" ry="4" fill="#63b7d8"/>' +
    '<path d="M6.2 11.5c1.2-.7 2.6-.7 3.8 0s2.6.7 3.8 0" stroke="#eef4ff"/>' +
    '<path d="M7.5 6.8c0-1.5 1-2.6 1-2.6s1 1.1 1 2.6a1 1 0 1 1-2 0z" fill="#63b7d8" stroke="none"/>',
  ),
  tree: wrap(
    '<path d="M10 17v-5" stroke="#6f4e37" stroke-width="2.4"/>' +
    '<path d="M10 3 5.2 9.5h2.6L4.5 14h11l-3.3-4.5h2.6z" fill="#4f9d69"/>',
  ),
  bush: wrap(
    '<path d="M4 15.5a3 3 0 0 1 .7-5.8A3.8 3.8 0 0 1 10 6.5a3.8 3.8 0 0 1 5.3 3.2 3 3 0 0 1 .7 5.8z" fill="#5aa85a"/>' +
    '<circle cx="7.5" cy="11.5" r=".9" fill="#ffc94d" stroke="none"/>' +
    '<circle cx="12.5" cy="12.2" r=".9" fill="#ff7a66" stroke="none"/>',
  ),
  flower: wrap(
    '<path d="M10 17v-5.5" stroke="#3f8f4a"/>' +
    '<path d="M10 15c-2.2 0-3-1.4-3-2 2.2 0 3 .9 3 2z" fill="#5aa85a"/>' +
    '<circle cx="10" cy="5.5" r="2.2" fill="#f09ec2"/>' +
    '<circle cx="6.5" cy="8.2" r="2.2" fill="#f09ec2"/>' +
    '<circle cx="13.5" cy="8.2" r="2.2" fill="#f09ec2"/>' +
    '<circle cx="10" cy="10.2" r="2.2" fill="#f09ec2"/>' +
    '<circle cx="10" cy="8" r="2.1" fill="#ffc94d"/>',
  ),
  deer: wrap(
    '<path d="M6.5 6.5 4.8 3.5M6.5 6.5 7.4 3.8M13.5 6.5 15.2 3.5M13.5 6.5 12.6 3.8"/>' +
    '<path d="M6 10.5c0-2.5 1.8-4.5 4-4.5s4 2 4 4.5v1.5c0 2.2-1.8 4-4 4s-4-1.8-4-4z" fill="#d09a64"/>' +
    '<circle cx="8.6" cy="10.5" r=".8" fill="currentColor" stroke="none"/>' +
    '<circle cx="11.4" cy="10.5" r=".8" fill="currentColor" stroke="none"/>' +
    '<ellipse cx="10" cy="13.2" rx="1.6" ry="1.1" fill="#26334d" stroke="none"/>',
  ),
  fox: wrap(
    '<path d="M4.5 9 4 4l4 2.5h4L16 4l-.5 5c1 2.8-.6 6-5.5 7.2C5.1 15 3.5 11.8 4.5 9z" fill="#e27a3f"/>' +
    '<path d="M5.5 11.8C7 14 8.5 15 10 15.6c1.5-.6 3-1.6 4.5-3.8-.7 1.2-2.2 1.2-3 .5L10 13.5l-1.5-1.2c-.8.7-2.3.7-3-.5z" fill="#fffaf0" stroke="none"/>' +
    '<circle cx="7.8" cy="10.2" r=".85" fill="currentColor" stroke="none"/>' +
    '<circle cx="12.2" cy="10.2" r=".85" fill="currentColor" stroke="none"/>' +
    '<circle cx="10" cy="13.6" r="1" fill="#26334d" stroke="none"/>',
  ),
  bird: wrap(
    '<path d="M3.5 12c2.5-5 7-7 11-4.5l2.5 1-2 1.8c-.4 3.5-3.4 5.7-7 5.7-1.6 0-3-.5-4.5-1.5 1.5-.8 1.5-1.7 0-2.5z" fill="#6fc5e8"/>' +
    '<path d="M7.5 11.5c1.5-1.5 3.4-1.5 4.5-.2" stroke="#eef4ff"/>' +
    '<circle cx="12.2" cy="8.8" r=".85" fill="#26334d" stroke="none"/>' +
    '<path d="M14.5 7.5 17 8.5l-2 1" fill="#ffc94d"/>',
  ),
};

export const SPECIES_ICONS: Record<'deer' | 'fox' | 'bird' | 'fish' | 'insect', string> = {
  deer: OBJECT_ICONS.deer,
  fox: OBJECT_ICONS.fox,
  bird: OBJECT_ICONS.bird,
  fish: wrap(
    '<path d="M3 10c2.6-3.8 6.4-4.5 9.8-2.2L17 5.5v9l-4.2-2.3C9.4 14.5 5.6 13.8 3 10z" fill="#55b8ee"/>' +
    '<circle cx="7.2" cy="9.5" r=".9" fill="#26334d" stroke="none"/>' +
    '<path d="M9.6 8.2c.8 1.2.8 2.4 0 3.6" stroke="#eef4ff"/>',
  ),
  insect: wrap(
    '<ellipse cx="7.2" cy="8.2" rx="3.4" ry="2.4" fill="#ffc94d" transform="rotate(-20 7.2 8.2)"/>' +
    '<ellipse cx="12.8" cy="8.2" rx="3.4" ry="2.4" fill="#ffc94d" transform="rotate(20 12.8 8.2)"/>' +
    '<ellipse cx="7.6" cy="12.4" rx="2.3" ry="1.8" fill="#ff9c6e" transform="rotate(20 7.6 12.4)"/>' +
    '<ellipse cx="12.4" cy="12.4" rx="2.3" ry="1.8" fill="#ff9c6e" transform="rotate(-20 12.4 12.4)"/>' +
    '<path d="M10 6v8.5" stroke="#26334d" stroke-width="2"/>',
  ),
};

export const CATEGORY_ICONS: Record<ObjectCategory, string> = {
  terrain: wrap('<path d="M2.5 15.5h15L14 9l-3.5 2.5L7.5 7z" fill="#d8c389"/>', '0 0 20 20', 'cat-icon'),
  geography: wrap('<path d="M2 16 8 5.5l3.5 5L14 7.5 18 16z" fill="#8b93a0"/>', '0 0 20 20', 'cat-icon'),
  water: wrap('<path d="M10 3.5C7 8 5 10.6 5 13a5 5 0 0 0 10 0c0-2.4-2-5-5-9.5z" fill="#55b8ee"/>', '0 0 20 20', 'cat-icon'),
  vegetation: wrap('<path d="M10 17V9M10 9c0-3.5 2.5-5.5 6-5.5 0 3.5-2.5 5.5-6 5.5zm0 2c0-2.8-2.2-4.5-5.5-4.5 0 2.8 2.2 4.5 5.5 4.5z" fill="#4fd1a5"/>', '0 0 20 20', 'cat-icon'),
  wildlife: wrap('<circle cx="10" cy="12" r="3.4" fill="#d9a441"/><circle cx="5.8" cy="8.5" r="1.5" fill="#d9a441"/><circle cx="8.4" cy="6" r="1.5" fill="#d9a441"/><circle cx="11.6" cy="6" r="1.5" fill="#d9a441"/><circle cx="14.2" cy="8.5" r="1.5" fill="#d9a441"/>', '0 0 20 20', 'cat-icon'),
};

export const ENV_ICONS: Record<EnvKey, string> = {
  temperature: wrap('<path d="M10 11.5V4.5a1.5 1.5 0 1 1 3 0v7a3.5 3.5 0 1 1-3 0z" fill="#ff9c6e" transform="translate(-1.5 0)"/>', '0 0 20 20', 'stat-icon'),
  water: wrap('<path d="M10 3.5C7 8 5 10.6 5 13a5 5 0 0 0 10 0c0-2.4-2-5-5-9.5z" fill="#55b8ee"/>', '0 0 20 20', 'stat-icon'),
  humidity: wrap('<path d="M5.5 13a3.5 3.5 0 0 1 .4-6.9A4.5 4.5 0 0 1 14.5 7a3 3 0 0 1-.5 6z" fill="#9ad7ef"/><path d="M8 15.5l-.8 1.5M12 15.5l-.8 1.5"/>', '0 0 20 20', 'stat-icon'),
  oxygen: wrap('<circle cx="8" cy="10" r="4" fill="#9ef0d2"/><circle cx="14.2" cy="13" r="2.2" fill="#4fd1a5"/>', '0 0 20 20', 'stat-icon'),
  fertility: wrap('<path d="M4 15.5h12M10 15.5V9M10 9C10 6 12.2 4.5 15 4.5c0 3-2.2 4.5-5 4.5zm0 2.5C10 9 8 7.6 5.3 7.6c0 2.7 2 3.9 4.7 3.9z" fill="#8fc15c"/>', '0 0 20 20', 'stat-icon'),
  biodiversity: wrap('<circle cx="10" cy="6" r="2.5" fill="#f0a8c8"/><circle cx="6.2" cy="12.5" r="2.5" fill="#ffc94d"/><circle cx="13.8" cy="12.5" r="2.5" fill="#b18bff"/>', '0 0 20 20', 'stat-icon'),
  energy: wrap('<path d="M11.2 2.5 4.8 11h4.7L8.8 17.5 15.2 9h-4.7z" fill="#ffc94d"/>', '0 0 20 20', 'stat-icon'),
  stability: wrap('<path d="M10 2.8 16 5.5v4.3c0 3.7-2.6 6.3-6 7.4-3.4-1.1-6-3.7-6-7.4V5.5z" fill="#8cc0d6"/>', '0 0 20 20', 'stat-icon'),
};

export const UI_ICONS = {
  lock: wrap('<rect x="5" y="9" width="10" height="7.5" rx="2" fill="#d9d2c0"/><path d="M7.5 9V6.8a2.5 2.5 0 0 1 5 0V9"/>', '0 0 20 20', 'lock-icon'),
  weather: wrap('<circle cx="10" cy="10" r="3.8" fill="#ffc94d"/><path d="M10 2.8v1.8M10 15.4v1.8M2.8 10h1.8M15.4 10h1.8M4.9 4.9l1.3 1.3M13.8 13.8l1.3 1.3M15.1 4.9l-1.3 1.3M6.2 13.8l-1.3 1.3"/>', '0 0 20 20', 'section-icon'),
  target: wrap('<circle cx="10" cy="10" r="6.8" fill="#fffaf0"/><circle cx="10" cy="10" r="3.8" fill="#ff7a66"/><circle cx="10" cy="10" r="1.4" fill="#ffc94d" stroke="none"/>', '0 0 20 20', 'section-icon'),
  flag: wrap('<path d="M5 17V3.5M5 4.2h9l-1.8 3.2L14 10.6H5z" fill="#4fd1a5"/>', '0 0 20 20', 'section-icon'),
  leaf: wrap('<path d="M4.5 15.5c2.2-6.5 6.8-10 11-10.5-.5 5-4 9.5-11 10.5z" fill="#4f9d69"/><path d="M4.5 15.5 11.5 9"/>', '0 0 20 20', 'section-icon'),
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
