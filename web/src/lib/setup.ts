import type { Shop } from "./api";

// In the order they're asked: the quick ones first. Addresses like #setup/instagram are also used
// by the server (after connecting Instagram) and by Home, so keep the ids.
export const SETUP_STEPS = ["welcome", "shop", "delivery", "products", "instagram", "payments", "golive"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export function setupDone(shop: Shop, productCount: number) {
  const st = shop.settings;
  return {
    instagram: shop.instagram.connected,
    products: productCount > 0,
    shop: !!(st.delivery_time && (st.address || st.about || st.location)),
    payments: !!shop.payments || !!st.upi_id || (st.payments.cod && !st.payments.upi),
    golive: shop.bot_enabled,
  };
}
export const isSetupDone = (shop: Shop, productCount: number) => Object.values(setupDone(shop, productCount)).every(Boolean);
