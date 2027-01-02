import type { BuildingType, PowerId, ZoneKind } from '../sim/civ/types';

/**
 * Multi-tone storybook SVG icon set for the Stone-to-Medieval civilization HUD,
 * styled identically to src/ui/icons.ts so every tab shares one visual language.
 * Isolated inside the civ-ui chunk so the main index bundle stays well under 100 kB.
 */
const wrap = (body: string): string =>
  `<svg class="civ-icon" viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

export const BUILDING_ICONS: Record<BuildingType, string> = {
  town_hall: wrap(
    '<path d="M3 16.5h14" stroke="#6c665f" stroke-width="2"/>' +
    '<rect x="5" y="9" width="11" height="7" fill="#f2e8d4"/>' +
    '<path d="M4 9.5 10.5 5 17 9.5z" fill="#c25438"/>' +
    '<rect x="3.5" y="5" width="4" height="11" fill="#e6d4b2"/>' +
    '<path d="M3 5 5.5 2 8 5z" fill="#4b627a"/>' +
    '<rect x="9.5" y="12.5" width="3" height="3.5" fill="#5c3e26"/>',
  ),
  hut: wrap(
    '<path d="M5 11h10v5H5z" fill="#b68656"/>' +
    '<path d="M3 11.5 10 4.5l7 7z" fill="#ddb25c"/>' +
    '<rect x="8.6" y="12.5" width="2.8" height="3.5" fill="#3f2d22"/>',
  ),
  house: wrap(
    '<rect x="4.5" y="9.5" width="11" height="6.8" fill="#f2e8d4"/>' +
    '<path d="M3 10 10 4l7 6z" fill="#c25438"/>' +
    '<rect x="12.2" y="4.5" width="2" height="3.5" fill="#6c665f"/>' +
    '<rect x="6.5" y="12" width="2.6" height="4.2" fill="#5c3e26"/>' +
    '<rect x="11" y="11.5" width="2.4" height="2.2" fill="#ffdc78"/>',
  ),
  well: wrap(
    '<rect x="5.2" y="11" width="9.6" height="5.5" rx="1" fill="#948c82"/>' +
    '<ellipse cx="10" cy="11.2" rx="4.2" ry="1.4" fill="#3cb4e6"/>' +
    '<path d="M6.2 11V6.5M13.8 11V6.5" stroke="#5c3e26" stroke-width="1.8"/>' +
    '<path d="M4.2 7.2 10 3.5l5.8 3.7z" fill="#9b6b42"/>',
  ),
  pump: wrap(
    '<rect x="3.5" y="10" width="9" height="6.2" fill="#6f96aa"/>' +
    '<path d="M2.8 10.2 8 6.8l5.2 3.4z" fill="#4b627a"/>' +
    '<rect x="12.2" y="6.8" width="3.4" height="9.4" rx="1" fill="#4e5662"/>' +
    '<circle cx="13.9" cy="6.2" r="1.8" fill="#f4c44a"/>' +
    '<path d="M15.6 10.5c1.5 0 2 1.2 2 2.8" stroke="#3cb4e6" stroke-width="1.8"/>',
  ),
  reservoir: wrap(
    '<path d="M2.8 9.2h14.4v6.6a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1z" fill="#948c82"/>' +
    '<ellipse cx="10" cy="9.4" rx="6.8" ry="2.6" fill="#3cb4e6"/>' +
    '<path d="M6.2 9.2c1.4-.7 2.6-.7 3.8 0s2.4.7 3.8 0" stroke="#dff6ff"/>' +
    '<rect x="3.2" y="10.2" width="13.6" height="1.8" fill="#c2b9ac" stroke="none"/>',
  ),
  fishing_hut: wrap(
    '<path d="M2 15.5c2-1 4-1 6 0s4 1 6 0 2.5-.8 4 0v2H2z" fill="#3cb4e6" stroke="none"/>' +
    '<rect x="3.5" y="8.8" width="7.2" height="5.2" fill="#b68656"/>' +
    '<path d="M2.5 9 7.1 5l4.6 4z" fill="#3a82c4"/>' +
    '<path d="M10.5 13.5h6.2M13.6 12.2l3.8-4.5" stroke="#5c3e26" stroke-width="1.6"/>',
  ),
  hunting_lodge: wrap(
    '<rect x="4.8" y="10" width="10.4" height="6" fill="#865b36"/>' +
    '<path d="M3 10.5 10 3.8l7 6.7z" fill="#5c3e26"/>' +
    '<path d="M7.5 6.4 10 4l2.5 2.4-2.5 1.4z" fill="#c25438" stroke="none"/>' +
    '<rect x="8.7" y="12" width="2.6" height="4" fill="#3f2d22"/>',
  ),
  forester: wrap(
    '<rect x="3.2" y="10.2" width="7.2" height="5.8" fill="#e6d4b2"/>' +
    '<path d="M2.2 10.4 6.8 6.4l4.6 4z" fill="#3b6e32"/>' +
    '<path d="M14 16v-3" stroke="#5c3e26" stroke-width="2"/>' +
    '<path d="M14 4.2 11 9.5h1.6L10.4 13h7.2l-2.2-3.5H17z" fill="#589444"/>',
  ),
  herb_hut: wrap(
    '<rect x="4" y="9.2" width="8.6" height="6.8" rx="1" fill="#e6f0e4"/>' +
    '<path d="M2.8 9.6 8.3 4.5l5.5 5.1z" fill="#44aa78"/>' +
    '<circle cx="15.2" cy="13.2" r="2.8" fill="#76c252"/>' +
    '<circle cx="15.2" cy="12.2" r="1.1" fill="#ffe280" stroke="none"/>',
  ),
  cemetery: wrap(
    '<path d="M2.8 16.5h14.4" stroke="#6c665f" stroke-width="2"/>' +
    '<path d="M4.2 16.2v-4.8a2.2 2.2 0 0 1 4.4 0v4.8z" fill="#c2b9ac"/>' +
    '<path d="M12.2 16.2V8.2M10.2 10.8h4" stroke="#6c665f" stroke-width="2"/>' +
    '<path d="M16.2 16.2l-1-4.8 1-1.8 1 1.8z" fill="#3b6e32"/>',
  ),
  temple: wrap(
    '<rect x="3" y="14.2" width="14" height="2.4" fill="#c2b9ac"/>' +
    '<rect x="4.8" y="9.4" width="10.4" height="4.8" fill="#f2e8d4"/>' +
    '<path d="M3.8 9.6 10 4.2l6.2 5.4z" fill="#f4c44a"/>' +
    '<circle cx="10" cy="3.2" r="1.2" fill="#ffe280"/>' +
    '<path d="M7.6 9.6v4.6M12.4 9.6v4.6" stroke="#c2b9ac"/>',
  ),
  warehouse: wrap(
    '<rect x="2.8" y="9.2" width="10.8" height="7" fill="#865b36"/>' +
    '<path d="M2 9.4 8.2 5l6.2 4.4z" fill="#8e3b28"/>' +
    '<rect x="13" y="12.2" width="4.2" height="4" fill="#ddb25c"/>' +
    '<path d="M6.8 12.2h3v4h-3z" fill="#3f2d22"/>',
  ),
  courier_post: wrap(
    '<rect x="3.2" y="10" width="8.8" height="6" fill="#e6d4b2"/>' +
    '<path d="M2.2 10.2 7.6 6l5.4 4.2z" fill="#3a82c4"/>' +
    '<path d="M14.2 16.4V5.2" stroke="#5c3e26" stroke-width="1.8"/>' +
    '<path d="M14.2 5.2h4l-1.2 1.8L18.2 8.8h-4z" fill="#3a82c4"/>',
  ),
  sawmill: wrap(
    '<rect x="2.8" y="9.5" width="9.8" height="6.5" fill="#865b36"/>' +
    '<path d="M2 9.8 7.7 5.6l5.7 4.2z" fill="#5c3e26"/>' +
    '<circle cx="13.8" cy="12.8" r="3.4" fill="#c2b9ac"/>' +
    '<circle cx="13.8" cy="12.8" r="1" fill="#4e5662" stroke="none"/>',
  ),
  brickworks: wrap(
    '<rect x="12.8" y="3.5" width="2.8" height="12.8" fill="#8e3b28"/>' +
    '<path d="M3.2 16.2v-4.2a4.6 4.6 0 0 1 9.2 0v4.2z" fill="#c25438"/>' +
    '<path d="M6.2 16.2v-2.4a1.6 1.6 0 0 1 3.2 0v2.4z" fill="#ff6e24"/>' +
    '<circle cx="14.2" cy="2.6" r="1.1" fill="#c2b9ac" stroke="none"/>',
  ),
  guard_tower: wrap(
    '<path d="M6.5 16.5 7.4 8h5.2l.9 8.5z" fill="#948c82"/>' +
    '<rect x="5.8" y="6.8" width="8.4" height="2" fill="#c2b9ac"/>' +
    '<path d="M5.5 7 10 2.5 14.5 7z" fill="#4b627a"/>' +
    '<rect x="9.2" y="11" width="1.6" height="2.4" fill="#3f2d22" stroke="none"/>',
  ),
};

export const POWER_ICONS: Record<PowerId, string> = {
  rejuvenate: wrap(
    '<path d="M10 16.5v-5" stroke="#3b6e32" stroke-width="2"/>' +
    '<path d="M10 12c-4.2 0-6-3-6-6 3.5 0 6 2 6 6z" fill="#76c252"/>' +
    '<path d="M10 10.5c4.2 0 6-3 6-6-3.5 0-6 2-6 6z" fill="#4fd1a5"/>' +
    '<circle cx="10" cy="4.2" r="1.2" fill="#ffe280" stroke="none"/>',
  ),
  rain: wrap(
    '<path d="M4.8 11a2.6 2.6 0 0 1 .4-5.2A3.6 3.6 0 0 1 12 4.6a2.8 2.8 0 0 1 3.2 3.2A2.4 2.4 0 0 1 14.8 11z" fill="#dff6ff"/>' +
    '<path d="M7 13.5l-1 2.8M10.5 13.5l-1 2.8M14 13.5l-1 2.8" stroke="#3cb4e6" stroke-width="1.9"/>',
  ),
  telekinesis: wrap(
    '<circle cx="10" cy="10" r="6.4" fill="#eef8ff" stroke="#4ba0d6" stroke-dasharray="2.5 2"/>' +
    '<path d="M10 6v8M6 10h8" stroke="#3a82c4" stroke-width="1.8"/>' +
    '<circle cx="10" cy="10" r="2.2" fill="#ffe280"/>',
  ),
  lightning: wrap(
    '<path d="M11.6 2.5 5.4 10.8h4.2L8.4 17.5l6.2-8.4h-4.2z" fill="#ffc94d"/>',
  ),
  sacrifice: wrap(
    '<path d="M10 3.2c2.2 3 4.8 5.2 4.8 8.4a4.8 4.8 0 1 1-9.6 0c0-3.2 2.6-5.4 4.8-8.4z" fill="#e84c22"/>' +
    '<path d="M10 8.5c1.2 1.6 2.2 2.8 2.2 4.4a2.2 2.2 0 1 1-4.4 0c0-1.6 1-2.8 2.2-4.4z" fill="#ffe258" stroke="none"/>',
  ),
};

export const ZONE_ICONS: Record<ZoneKind, string> = {
  holy: wrap(
    '<circle cx="10" cy="10" r="6.8" fill="#fff4c4" stroke="#e2a62b" stroke-width="1.8"/>' +
    '<circle cx="10" cy="10" r="3.6" fill="none" stroke="#f4c44a" stroke-dasharray="2 2"/>' +
    '<circle cx="10" cy="10" r="1.4" fill="#e2a62b" stroke="none"/>',
  ),
  preserve: wrap(
    '<circle cx="10" cy="10" r="6.8" fill="#d9f6ea" stroke="#186b4c" stroke-width="1.8"/>' +
    '<path d="M10 5.5 6.8 11.2h2.2l-1.2 3h4.4l-1.2-3h2.2z" fill="#4fa850"/>',
  ),
};
