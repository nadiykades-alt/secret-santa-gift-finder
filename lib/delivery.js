// Official NL delivery terms per shop, read from each shop's own delivery page on the date below.
// maxDays = worst case in working days from order to door, processing included.
// A shop passes when maxDays <= 7. "unclear" means the shop's page did not state it: such items are not shown.
// amsterdamStore is only a label ("Amsterdam Store"); it never means the item is in stock there.

export const CHECKED_AT = '2026-12-02';
export const MAX_DAYS = 7;

export const DELIVERY = {
  hm: { maxDays: 5, text: 'Delivered in 2-5 working days', source: 'https://www2.hm.com/nl_nl/customer-service/shippinganddelivery.html', amsterdamStore: 'H&M HOME' },
  zarahome: { maxDays: null, status: 'unclear', text: 'Delivery time not stated on the shop page', source: 'https://www.zarahome.com/nl/en/customer-service.html?section=envio', amsterdamStore: 'Zara Home' },
  bijenkorf: { maxDays: 1, text: 'Order today, delivered tomorrow', source: 'https://www.debijenkorf.nl/klantenservice/Bestellen-en-bezorgen', amsterdamStore: 'de Bijenkorf' },
  itsapresent: { maxDays: 2, text: 'Delivered in 1-2 working days (PostNL)', source: 'https://itsapresent.nl/policies/shipping-policy', amsterdamStore: "It's a Present" },
  klevering: { maxDays: 3, text: 'Ships within 1-2 working days', source: 'https://klevering.com/products/jar-charlo-blue', amsterdamStore: '&klevering' },
  thingsilike: { maxDays: 5, text: 'Ships within 1-4 working days', source: 'https://www.thingsilikethingsilove.com/policies/shipping-policy' },
  pauliepocket: { maxDays: 2, text: 'Ordered before 16:00, shipped the same day', source: 'https://pauliepocket.com/products/rondelle-phone-cord-green' },
  xoxowildhearts: { maxDays: 1, text: 'Delivered the next working day (PostNL)', source: 'https://www.xoxowildhearts.com/policies/shipping-policy' },
  zinaantafel: { maxDays: 2, text: 'Ordered before 15:00, shipped the same working day', source: 'https://www.zinaantafel.nl/betalen-bezorgen' },
  wolterswonen: { maxDays: 1, text: 'Ordered before 17:00, delivered tomorrow', source: 'https://www.wolterswonen.nl/verzending-bezorging' },
  meltingpot: { maxDays: 4, text: 'Delivered in 2-4 working days', source: 'https://www.meltingpotamsterdam.nl/service/shipping-returns/', amsterdamStore: 'Meltingpot' },
  lampenmaster: { maxDays: 4, text: 'Delivered in 2-4 working days', source: 'https://www.lampenmaster.nl/p/mouse-lamp-mac-sitting-tafellamp-seletti-10009896.html' },
  fotofilmfabriek: { maxDays: 1, text: 'In stock and paid: delivered the next day', source: 'https://fotofilmfabriek.nl/bezorgen/' },
  jysk: { maxDays: 4, text: 'Delivered in 2-4 working days (PostNL)', source: 'https://jysk.nl/customer-service-category/12285' },
  ikea: { maxDays: 3, text: 'Parcel delivered in 1-3 working days', source: 'https://www.ikea.com/nl/nl/customer-service/services/delivery/' },
  douglas: { maxDays: 2, text: 'Delivered in 1-2 working days', source: 'https://www.douglas.nl/nl/cp/helpv2whichdeliveryoptionsarethere/help-which-delivery-options-are-there' },
  netaporter: { maxDays: 4, text: 'Delivered within 4 working days', source: 'https://www.net-a-porter.com/en-nl/content/help/delivery/' },
  urbanoutfitters: { maxDays: 5, text: 'Delivered in 3-5 working days', source: 'https://www.urbanoutfitters.com/en-gb/help/shipping', amsterdamStore: 'Urban Outfitters' },
  amazon: { maxDays: 3, text: 'Delivery date shown on the product page (3 days on the check date)', source: 'product page' },

  // Checked, but the worst case is over 7 days: not shown.
  connox: { maxDays: 8, text: 'Ships in 2-4 days, then 2-4 working days', source: 'https://help.connox.com/hc/nl-nl/articles/37564108451602-Verzending-naar-Nederland' },
  burga: { maxDays: 10, text: '3-9 working days after shipping', source: 'https://burga.nl/products/core-magnetische-portemonnee' },
  klikcamera: { maxDays: 10, text: 'Ships within 1 working day, then 3-9 working days', source: 'https://klikcamera.com/policies/shipping-policy' },
  annanina: { maxDays: 10, text: 'Delivery within 10 working days', source: 'https://www.anna-nina.nl/nl/policies/shipping-policy' },

  // Pages checked, no NL delivery time stated: not shown until confirmed.
  umbra: { maxDays: null, status: 'unclear', text: '1-5 working days after shipping; processing time not stated', source: 'https://eu.umbra.com/policies/shipping-policy' },
  fragola: { maxDays: null, status: 'unclear', text: '2-4 working days after dispatch; processing time not stated', source: 'https://fragolabrand.com/policies/shipping-policy' },
  printworks: { maxDays: null, status: 'unclear', text: 'Shown only at checkout', source: 'https://printworksmarket.com/en-nl/pages/shipping-policy' },
  misc: { maxDays: null, status: 'unclear', text: 'Dispatched within 36 hours; delivery time not stated', source: 'https://misc-store.com/policies/shipping-policy' },
  ateliertoon: { maxDays: null, status: 'unclear', text: 'Ships within 4 working days; delivery time not stated', source: 'https://ateliertoon.com/policies/shipping-policy' },
  oilvinegar: { maxDays: null, status: 'unclear', text: 'Order cut-off 17:00; delivery time not stated', source: 'https://www.oilvinegar.nl/products/aubergine-bord-19x10x2cm' },
  nooma: { maxDays: null, status: 'unclear', text: 'Not stated', source: 'https://noo.ma/policies/shipping-policy' },
  bloomandwolf: { maxDays: null, status: 'unclear', text: 'Not stated', source: 'https://www.bloomandwolf.com/support/bezorgen-en-retourneren' },
  kare: { maxDays: null, status: 'unclear', text: 'Stated per product, not on this one', source: 'https://www.kare.be/nl/content/4-levering' },
  makermarket: { maxDays: null, status: 'unclear', text: 'Shipped by the maker; time not stated', source: 'https://www.themakermarket.nl/shop/handmade-ceramic-olive-dish-appetizer-plate' },
  flowerlovesme: { maxDays: null, status: 'unclear', text: 'Not stated', source: 'https://flowerlovesme.com/policies/shipping-policy' },
  lovelyday: { maxDays: null, status: 'unclear', text: 'Next day only in the Velsen area', source: 'https://lovelydaystore.nl/policies/shipping-policy' },
  hema: { maxDays: null, status: 'unclear', text: 'Not read', source: 'https://www.hema.nl/klantenservice/bezorgen', amsterdamStore: 'HEMA' },
  ysl: { maxDays: null, status: 'unclear', text: 'Stock not shown', source: 'product page' },
  speelkaartenwinkel: { maxDays: null, status: 'unclear', text: 'Page behind a bot check', source: 'product page' },
  scottys: { maxDays: null, status: 'unclear', text: 'No price or delivery data read', source: 'product page' },
};

export function deliveryFor(shop) {
  const d = DELIVERY[shop];
  if (!d) return { ok: false, reason: 'no delivery terms on file' };
  if (d.maxDays == null) return { ok: false, reason: 'delivery time not confirmed', ...d };
  if (d.maxDays > MAX_DAYS) return { ok: false, reason: `delivery up to ${d.maxDays} working days`, ...d };
  return { ok: true, ...d };
}

export const SHOP_NAMES = {
  hm: 'H&M HOME', zarahome: 'Zara Home', bijenkorf: 'de Bijenkorf', itsapresent: "It's a Present", klevering: '&klevering',
  thingsilike: 'Things I Like Things I Love', pauliepocket: 'Paulie Pocket', xoxowildhearts: 'XOXO Wild Hearts',
  zinaantafel: 'ZIN aan Tafel', wolterswonen: 'Wolters Wonen', meltingpot: 'Meltingpot Amsterdam', lampenmaster: 'Lampenmaster',
  fotofilmfabriek: 'Foto Film Fabriek', jysk: 'JYSK', ikea: 'IKEA', douglas: 'Douglas', netaporter: 'NET-A-PORTER',
  urbanoutfitters: 'Urban Outfitters', amazon: 'Amazon.nl', connox: 'Connox', umbra: 'Umbra', fragola: 'Fragola',
  printworks: 'Printworks', hema: 'HEMA',
};
