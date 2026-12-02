// The shops, each with the storefront we verified and the data route we use.
// Verified 1 Dec 2026 — see README "Retailer routes" for how each was checked.
// Not included because their sites refuse automated requests: H&M Home (HTTP 403 "Access Denied")
// and Zara Home (bot-check page). They can be added if a partner/product feed becomes available.

import * as shopify from './adapters/shopify.js';
import * as amazon from './adapters/amazon.js';
import * as bol from './adapters/bol.js';
import { hema, prestashop } from './adapters/pages.js';
import { ikea, jysk, apple } from './adapters/homestores.js';

export const RETAILERS = [
  {
    id: 'itsapresent',
    name: "It's a Present",
    amsterdam: true,
    base: 'https://www.itsapresent.nl', // itsapresent.com is a parked domain
    route: 'Shopify search + product endpoint',
    adapter: shopify,
    langs: ['nl', 'en'],
  },
  {
    id: 'bpd',
    name: 'By Popular Demand',
    note: 'BPD, Raadhuisstraat 2 — the closest match to "About Popular Demand"',
    amsterdam: true,
    base: 'https://www.bpd.nu',
    route: 'Shop search page + product page data',
    adapter: prestashop,
    langs: ['en', 'nl'],
  },
  {
    id: 'otherist',
    name: 'The Otherist',
    amsterdam: true,
    base: 'https://www.otherist.com',
    route: 'Shopify search + product endpoint',
    adapter: shopify,
    langs: ['en'],
  },
  {
    id: 'flyingtiger',
    name: 'Flying Tiger Copenhagen',
    base: 'https://flyingtiger.com',
    prefix: '/nl-nl', // Dutch market storefront
    route: 'Shopify search + product endpoint (NL market)',
    adapter: shopify,
    langs: ['nl'],
  },
  {
    id: 'ikea',
    name: 'IKEA',
    base: 'https://www.ikea.com/nl/nl',
    route: "IKEA's site search + product page data",
    adapter: ikea,
    langs: ['nl'],
  },
  {
    id: 'jysk',
    name: 'JYSK',
    base: 'https://jysk.nl',
    route: "JYSK's site search + product page price + JYSK online stock",
    adapter: jysk,
    langs: ['nl'],
    maxQueries: 3,
  },
  {
    id: 'hema',
    name: 'HEMA',
    base: 'https://www.hema.nl',
    route: 'Shop search page + product page data',
    adapter: hema,
    langs: ['nl'],
  },
  {
    id: 'apple',
    name: 'Apple',
    base: 'https://www.apple.com/nl',
    route: 'Apple Store search (accessories) + product page data',
    adapter: apple,
    langs: ['en'],
    // Apple's range is narrow, so it gets its own small query list instead of the mood ideas.
    fixedQueries: ['airtag', 'beats', 'magsafe'],
  },
  {
    id: 'amazon',
    name: 'Amazon.nl',
    base: 'https://www.amazon.nl',
    route: 'Search page + product page buy box',
    adapter: amazon,
    langs: ['nl', 'en'],
    maxQueries: 3,
  },
  {
    id: 'bol',
    name: 'bol',
    base: 'https://www.bol.com',
    route: 'bol Marketing Catalog API',
    adapter: bol,
    langs: ['nl'],
    requiresConfig: () => (bol.isConfigured() ? null : 'needs BOL_CLIENT_ID and BOL_CLIENT_SECRET'),
  },
];
