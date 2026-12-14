// Gear Studio garment photos (public/gear-mockups/, made by
// scripts/make-gear-mockups.ts) and where each print area sits on them.
//
// Boxes are in percent of the square photo. Each box has the same shape as
// the print file for that area (see FOURTHWALL_GEAR_CATALOG dimensions), so
// the artwork fills it without stretching. Chest crests sit on the wearer's
// left chest, which is the right-hand side of a front photo.
import type { GearPrintZone, GearProductType } from '../types';

export type MockupView = 'front' | 'back';
export interface ZoneBox { left: number; top: number; width: number; height: number }

const PHOTO: Record<GearProductType, string> = {
  WINDBREAKER: 'windbreaker',
  HOODIE: 'hoodie',
  DELIVERY_BAG: 'bag',
  FLEET_POLO: 'polo',
  COURIER_CAP: 'cap',
};

const ZONES: Record<GearProductType, Record<MockupView, Partial<Record<GearPrintZone, ZoneBox>>>> = {
  // Chest patch 4"x4"; back 12"x14".
  WINDBREAKER: {
    front: { FRONT_CHEST: { left: 56, top: 25, width: 13, height: 13 } },
    back: { BACK_FULL: { left: 31, top: 30, width: 38, height: 44.3 } },
  },
  // Chest banner 10"x6"; back 12"x15".
  HOODIE: {
    front: { FRONT_CHEST: { left: 33, top: 25, width: 34, height: 20.4 } },
    back: { BACK_FULL: { left: 30, top: 33, width: 40, height: 50 } },
  },
  // Front flap 14"x10". The side panels are shown in the print-area editor.
  DELIVERY_BAG: {
    front: { FRONT_FLAP: { left: 18, top: 34, width: 64, height: 45.7 } },
    back: {},
  },
  // Chest crest 4"x4"; upper back banner 10"x5".
  FLEET_POLO: {
    front: { FRONT_CHEST: { left: 57, top: 29, width: 12, height: 12 } },
    back: { BACK_FULL: { left: 30, top: 24, width: 40, height: 20 } },
  },
  // Front crown 4.5"x2.5".
  COURIER_CAP: {
    front: { CROWN: { left: 32, top: 34, width: 36, height: 20 } },
    back: {},
  },
};

export function mockupLayers(type: GearProductType, view: MockupView): { shade: string; hi: string } | null {
  const key = PHOTO[type];
  if (!key) return null;
  return { shade: `/gear-mockups/${key}_${view}_shade.webp`, hi: `/gear-mockups/${key}_${view}_hi.webp` };
}

export function mockupZones(type: GearProductType, view: MockupView): Partial<Record<GearPrintZone, ZoneBox>> {
  return ZONES[type]?.[view] || {};
}
