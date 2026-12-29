// Shop types and everything that follows from type + seed. Used on the main thread and in both workers, so it must stay deterministic and DOM-free.
import { SHOPS } from '../shops/list.js';
const SH = Object.fromEntries(SHOPS.map(s => [s.id, s]));       // units you can walk into: their front is drawn as designed there
export const TYPES = ['gift', 'restaurant', 'cafe', 'bar', 'fastfood', 'bakery', 'convenience', 'grocery', 'clothing', 'jewellery', 'hair', 'nails', 'pharmacy', 'bank', 'clinic', 'office',
  'electronics', 'books', 'home', 'laundry', 'cannabis', 'liquor', 'gym', 'gallery', 'pets', 'flowers', 'auto', 'hotel', 'bigbox', 'vacant', 'lobby', 'cinema', 'community', 'optical', 'music', 'toys'];
export const T = Object.fromEntries(TYPES.map((k, i) => [k, i]));
export const LANG = ['', 'zh', 'ko', 'el', 'it', 'pt', 'hi', 'pl'];
export const F = { NAMED: 1, SIDE: 2, CORNER: 4, MAIN: 8, PLAZA: 16, SDOOR: 32, TALL: 64, PATIO: 128, CURB: 256 };
export const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul((b | 0) + 101, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = (a, r) => a[Math.min(a.length - 1, r * a.length | 0)];

// interiors (layers of public/data/storefronts/interiors.webp, see pipeline/build_storefront_interiors.py)
export const INTERIORS = ['restaurant', 'cafe', 'bar', 'grocery', 'clothing', 'salon', 'pharmacy', 'office', 'gift', 'fastfood', 'gallery', 'gym'];
const I = Object.fromEntries(INTERIORS.map((k, i) => [k, i]));
//            interior(s)                       open  close  shutter awning blade  dayLight  lightK(0 warm..1 cool)
const D = {
  gift: [[I.gift, I.gallery], 10, 19, .2, .3, .3, .6, .4], restaurant: [[I.restaurant, I.bar, I.restaurant], 11, 23, .05, .3, .35, .5, .1], cafe: [[I.cafe, I.cafe, I.fastfood], 7, 21, 0, .35, .45, .6, .15], bar: [[I.bar, I.restaurant], 12, 26, .05, .15, .5, .3, .05],
  fastfood: [[I.fastfood], 10, 25, .05, .2, .25, .9, .5], bakery: [[I.cafe, I.fastfood], 8, 20, .05, .4, .3, .7, .2], convenience: [[I.grocery, I.pharmacy], 7, 25, .25, .35, .15, 1, .9], grocery: [[I.grocery], 8, 21, .15, .55, .1, 1, .8],
  clothing: [[I.clothing], 10, 20, .12, .12, .25, .8, .3], jewellery: [[I.gift, I.gift], 10, 18, .7, .2, .2, 1, .5], hair: [[I.salon], 10, 19, .12, .25, .45, .8, .5], nails: [[I.salon], 10, 20, .1, .2, .3, .8, .7], pharmacy: [[I.pharmacy], 9, 22, .05, .05, .2, 1, .9],
  bank: [[I.office], 9, 24, 0, 0, .25, .8, .6], clinic: [[I.office, I.pharmacy], 9, 18, .05, .1, .15, .8, .9], office: [[I.office], 9, 18, .1, .1, .15, .7, .8], electronics: [[I.gift, I.pharmacy], 10, 19, .5, .1, .3, 1, .9], books: [[I.gift, I.gallery], 10, 20, .1, .3, .35, .7, .2],
  home: [[I.gift, I.gallery], 9, 18, .15, .2, .15, .7, .4], laundry: [[I.salon, I.office], 7, 21, .2, .2, .2, .9, .9], cannabis: [[I.gallery, I.pharmacy], 10, 23, .1, .05, .3, .9, .6], liquor: [[I.grocery, I.pharmacy], 10, 22, .05, .05, .2, 1, .7], gym: [[I.gym], 6, 23, 0, 0, .2, .9, .8],
  gallery: [[I.gallery], 11, 19, .05, .05, .25, 1, .5], pets: [[I.gift, I.pharmacy], 10, 19, .1, .3, .3, .8, .5], flowers: [[I.gift, I.cafe], 9, 19, .1, .6, .2, .8, .4], auto: [[I.office], 8, 18, .4, 0, .1, .6, .9], hotel: [[I.office, I.restaurant], 0, 24, 0, .3, .2, .8, .2],
  bigbox: [[I.pharmacy, I.grocery], 9, 22, 0, 0, .1, 1, .9], vacant: [[I.gallery], 30, 31, .25, .05, 0, .1, .5], lobby: [[I.office], 0, 24, 0, .2, 0, .8, .3], cinema: [[I.bar], 12, 25, 0, 0, .3, .8, .1], community: [[I.office], 9, 20, .15, .1, .1, .5, .7], optical: [[I.gift, I.pharmacy], 10, 19, .2, .1, .35, 1, .8],
  music: [[I.gift, I.gallery], 11, 20, .1, .15, .4, .7, .3], toys: [[I.gift], 11, 21, .1, .1, .3, .9, .7],
};
export const DEF = TYPES.map(k => D[k]);

// names for units the data leaves blank: what the shop sells, nothing invented
export const GENERIC = [['CONVENIENCE', T.convenience], ['VARIETY', T.convenience], ['DRY CLEANERS', T.laundry], ['NAILS', T.nails], ['BARBER', T.hair], ['ALTERATIONS', T.laundry], ['SHOE REPAIR', T.laundry], ['COIN LAUNDRY', T.laundry], ['FRUIT & VEGETABLES', T.grocery], ['COMPUTER REPAIR', T.electronics],
  ['TRAVEL', T.office], ['TATTOO', T.gallery], ['PIZZA', T.fastfood], ['HAIR SALON', T.hair], ['FLOWERS', T.flowers], ['SHAWARMA', T.fastfood], ['PHONE REPAIR', T.electronics], ['VAPE', T.cannabis], ['ESPRESSO BAR', T.cafe], ['BAKERY', T.bakery], ['WALK-IN CLINIC', T.clinic], ['INCOME TAX', T.office], ['VINTAGE', T.clothing], ['ANTIQUES', T.gift], ['FRAMING', T.gallery], ['OPTICAL', T.optical], ['MASSAGE', T.nails], ['TAILOR', T.laundry]];
// the same for Chinatown: plain words in both languages that mean the same thing
const GENERIC_ZH = [['HAIR SALON', T.hair, '髮型屋'], ['TRAVEL', T.office, '旅行社'], ['JEWELLERY', T.jewellery, '珠寶金行'], ['OPTICAL', T.optical, '眼鏡'], ['BAKERY', T.bakery, '麵包西餅'], ['ACUPUNCTURE', T.clinic, '針灸'], ['PHONE REPAIR', T.electronics, '手機維修'], ['INCOME TAX', T.office, '會計報稅'], ['GIFTS', T.gift, '禮品'], ['BEAUTY', T.nails, '美容'], ['VARIETY', T.convenience, '便利店'], ['BUBBLE TEA', T.cafe, '珍珠奶茶'], ['BOOKS', T.books, '書局']];
/** Chinese on the City's own street-name signs in Chinatown */
export const STREET_ZH = { 'Spadina Avenue': '士巴丹拿道', 'Dundas Street West': '登打士西街' };
// a shop whose Chinese name nobody has looked up only gets the word for its trade if it is that kind of shop; the coffee bars, tattoo studios and sneaker shops of Spadina have English signs
const ASIAN = /dragon|jade|lucky|fortune|ho king|swatow|rosewood|sichuan|canton|dumpling|noodle|seafood|chin|herb|ginseng|saigon|pho\b|viet|thai|hong|hang|hing|ming|fung|wing|kwang|phat|chau|\bdai\b|\bkim|jewel|trading|fruit|beauty|bakery|hair|meat|bbq|b\.b\.q|mart\b|supermarket|hot ?pot|tea\b|asia|import|optical|pharmacy|watch|gift/i;
// second line in the neighbourhood's language: the kind of shop, never a made-up translation of a name
export const VOCAB = {
  zh: { restaurant: ['餐廳', '美食'], cafe: ['奶茶', '茶'], fastfood: ['快餐', '外賣'], bakery: ['麵包西餅', '餅店'], convenience: ['便利店', '士多'], grocery: ['超級市場', '雜貨'], clothing: ['時裝', '服飾'], jewellery: ['珠寶金行', '金飾'], hair: ['髮型屋', '美髮'], nails: ['美容'], pharmacy: ['藥房'], bank: ['銀行'], clinic: ['診所'], electronics: ['電子用品'], books: ['書店'], home: ['家居用品'], laundry: ['洗衣'], gift: ['禮品', '精品百貨'], optical: ['眼鏡'], bar: ['酒吧'], flowers: ['花店'] },
  ko: { restaurant: ['식당', '한식당', '숯불갈비', '분식'], cafe: ['카페', '커피'], fastfood: ['치킨', '분식'], bakery: ['제과점', '떡집'], convenience: ['편의점'], grocery: ['식품', '슈퍼마켓'], clothing: ['패션'], hair: ['미용실', '헤어'], nails: ['네일', '피부관리'], pharmacy: ['약국'], bank: ['은행'], clinic: ['치과', '한의원'], office: ['여행사', '이민'], electronics: ['휴대폰'], books: ['서점'], bar: ['노래방', '호프'], optical: ['안경'], gift: ['선물'], generic: ['상점'] },
  el: { restaurant: ['ΕΣΤΙΑΤΟΡΙΟ', 'ΤΑΒΕΡΝΑ'], cafe: ['ΚΑΦΕΝΕΙΟ', 'ΚΑΦΕ'], bakery: ['ΖΑΧΑΡΟΠΛΑΣΤΕΙΟ', 'ΑΡΤΟΠΟΙΕΙΟ'], pharmacy: ['ΦΑΡΜΑΚΕΙΟ'], grocery: ['ΠΑΝΤΟΠΩΛΕΙΟ', 'ΚΡΕΟΠΩΛΕΙΟ'], fastfood: ['ΣΟΥΒΛΑΚΙ'], bar: ['ΟΥΖΕΡΙ'], office: ['ΤΑΞΙΔΙΑ'], hair: ['ΚΟΜΜΩΤΗΡΙΟ'], jewellery: ['ΚΟΣΜΗΜΑΤΑ'] },
  it: { restaurant: ['RISTORANTE', 'TRATTORIA'], cafe: ['CAFFÈ', 'ESPRESSO BAR'], bakery: ['PASTICCERIA', 'PANETTERIA'], grocery: ['ALIMENTARI', 'MACELLERIA'], fastfood: ['PIZZERIA'], bar: ['ENOTECA'], clothing: ['ABBIGLIAMENTO'], hair: ['PARRUCCHIERE'] },
  pt: { restaurant: ['CHURRASQUEIRA', 'RESTAURANTE'], cafe: ['CAFÉ', 'PASTELARIA'], bakery: ['PADARIA', 'PASTELARIA'], grocery: ['TALHO', 'PEIXARIA', 'MERCEARIA'], bar: ['CERVEJARIA'], pharmacy: ['FARMÁCIA'], office: ['VIAGENS', 'SEGUROS'], hair: ['CABELEIREIRO'], jewellery: ['OURIVESARIA'] },
  hi: { restaurant: ['भोजनालय', 'ढाबा'], clothing: ['साड़ी', 'वस्त्र'], jewellery: ['आभूषण'], grocery: ['किराना'], bakery: ['मिठाई'], fastfood: ['चाट'], generic: ['बाज़ार'] },
  pl: { restaurant: ['RESTAURACJA', 'PIEROGI'], bakery: ['PIEKARNIA', 'CUKIERNIA'], grocery: ['DELIKATESY', 'WĘDLINY'], cafe: ['KAWIARNIA'], office: ['TURYSTYKA', 'PACZKI DO POLSKI'], pharmacy: ['APTEKA'] },
};

// recognisable colour pairs for chains (type set in stand-in fonts, no logo artwork): [regex, background, text, font, style]
const B = (re, bg, fg, font = 'Montserrat', style = 1, ...x) => [re, bg, fg, font, style, ...x];
export const CHAINS = [B(/^mcdonald/i, '#b01e17', '#ffc52a', 'Poppins'), B(/^7-eleven|^7 eleven/i, '#f4f4ee', '#c8371f', 'ArchivoBlack', 0), B(/^tim horton/i, '#7a1f22', '#fff', 'Lobster'), B(/^starbucks/i, '#123f31', '#fff', 'JosefinSans'), B(/^subway$/i, '#135c33', '#ffd22e', 'ArchivoBlack'), B(/^second cup/i, '#2b2320', '#f0e6d8', 'JosefinSans'),
  B(/^td |td canada/i, '#17803d', '#fff'), B(/^rbc|royal bank/i, '#123f8c', '#ffe14a'), B(/^scotiabank/i, '#d1101f', '#fff'), B(/^cibc/i, '#7d1229', '#fff'), B(/^bmo|bank of montreal/i, '#0f6db3', '#fff'), B(/^national bank/i, '#d8232c', '#fff'), B(/^hsbc/i, '#f3f3f3', '#c8102e'), B(/^shoppers drug/i, '#f2f0ea', '#d0202a', 'Montserrat', 1), B(/^rexall/i, '#1d4690', '#fff'), B(/^lcbo/i, '#24302b', '#fff', 'Montserrat'), B(/beer store/i, '#e2641f', '#fff', 'ArchivoBlack'),
  B(/^dollarama/i, '#17663a', '#ffd52b', 'ArchivoBlack', 0), B(/^loblaws/i, '#f3efe6', '#d9481c'), B(/^metro$/i, '#d5202c', '#fff', 'Poppins'), B(/^no frills/i, '#ffd400', '#1b1b1b', 'ArchivoBlack', 0), B(/^freshco/i, '#148543', '#fff'), B(/^sobeys/i, '#1c7a3e', '#fff'), B(/^winners/i, '#1d2b6b', '#fff', 'Poppins'), B(/^canadian tire/i, '#d3202b', '#fff', 'ArchivoBlack'), B(/^pizza pizza/i, '#e2731c', '#fff', 'ArchivoBlack', 0), B(/^pizza nova/i, '#b3151d', '#fff', 'Lobster', 0), B(/^a&w/i, '#d9531e', '#fff', 'ArchivoBlack'), B(/^wendy/i, '#c32330', '#fff', 'ArchivoBlack'), B(/^burger king/i, '#5a2a18', '#f4a728', 'Fredoka'), B(/^popeyes/i, '#e9681e', '#fff', 'Fredoka'), B(/^kfc/i, '#b4121b', '#fff', 'ArchivoBlack'), B(/^harvey/i, '#d6601e', '#fff', 'ArchivoBlack', 0), B(/^freedom mobile/i, '#e07a1c', '#fff', 'Poppins'), B(/^rogers/i, '#c6161f', '#fff', 'Poppins'), B(/^bell$/i, '#0a54a0', '#fff', 'Poppins'), B(/^telus/i, '#5b2a86', '#fff', 'Poppins'), B(/^h mart/i, '#c5202c', '#fff', 'ArchivoBlack'), B(/^jollibee/i, '#d41f26', '#fff', 'Fredoka'), B(/^chipotle/i, '#45140e', '#fff', 'BebasNeue'), B(/^foot locker/i, '#1a1a1c', '#fff', 'ArchivoBlack'), B(/^h&m/i, '#f1efec', '#cc1424', 'Kalam'), B(/^uniqlo/i, '#c8141e', '#fff', 'ArchivoBlack'), B(/^indigo/i, '#1f2a44', '#fff', 'JosefinSans'), B(/^circle k/i, '#d0301c', '#fff', 'ArchivoBlack', 0), B(/^gateway news/i, '#1b3f8f', '#fff', 'ArchivoBlack', 0), B(/^value village/i, '#c4202b', '#fff', 'ArchivoBlack', 0), B(/^zanzibar/i, '#1c0f14', '#ff3a4a', 'Limelight', 4), B(/^salad king/i, '#efe9da', '#2c6b34', 'Oswald')];

const SANS = ['Oswald', 'BebasNeue', 'Montserrat', 'Poppins', 'JosefinSans', 'ArchivoBlack', 'Anton'], FANCY = ['Lobster', 'Pacifico', 'DancingScript'], SERIF = ['PlayfairDisplay', 'AbrilFatface', 'Cinzel', 'CormorantGaramond'], RETRO = ['Righteous', 'Limelight', 'AlfaSlabOne', 'Rye', 'Bungee', 'Monoton'];
const FONTS = { restaurant: [...SANS, ...FANCY, ...SERIF, 'AlfaSlabOne', 'Righteous'], cafe: ['Pacifico', 'JosefinSans', 'Poppins', 'DancingScript', 'Fredoka', 'BebasNeue', 'PlayfairDisplay'], bar: [...RETRO, 'BebasNeue', 'Oswald', 'PlayfairDisplay', 'Lobster'], fastfood: ['ArchivoBlack', 'Anton', 'Fredoka', 'Bungee', 'Poppins', 'Oswald'], bakery: ['Pacifico', 'Lobster', 'DancingScript', 'PlayfairDisplay', 'Poppins'], convenience: ['ArchivoBlack', 'Oswald', 'Anton'], grocery: ['ArchivoBlack', 'Oswald', 'Fredoka', 'Lobster', 'Poppins'],
  clothing: ['Montserrat', 'JosefinSans', 'Cinzel', 'BebasNeue', 'CormorantGaramond', 'PlayfairDisplay', 'Poppins'], jewellery: ['Cinzel', 'PlayfairDisplay', 'CormorantGaramond', 'AbrilFatface'], hair: ['JosefinSans', 'DancingScript', 'Montserrat', 'Cinzel', 'BebasNeue', 'Limelight'], nails: ['DancingScript', 'JosefinSans', 'Pacifico', 'Poppins', 'CormorantGaramond'], gallery: ['JosefinSans', 'Montserrat', 'PlayfairDisplay', 'SedgwickAveDisplay'], cannabis: ['Montserrat', 'JosefinSans', 'BebasNeue', 'Righteous'], hotel: ['Cinzel', 'PlayfairDisplay', 'Montserrat'], flowers: ['DancingScript', 'Pacifico', 'PlayfairDisplay'], cinema: ['Limelight', 'BebasNeue', 'Monoton'], music: RETRO, toys: ['Fredoka', 'Bungee', 'Righteous'], books: ['PlayfairDisplay', 'AbrilFatface', 'BebasNeue', 'Oswald'] };
const BRIGHT = [['#c3161c', '#ffffff'], ['#f3efe2', '#b3151d'], ['#ffd21f', '#b3151d'], ['#ffd21f', '#1a1a1a'], ['#0f4c96', '#ffffff'], ['#f4f3ee', '#123c86'], ['#0f6b3c', '#ffffff'], ['#f4f3ee', '#1f6b35'], ['#e2641f', '#ffffff'], ['#1c1c1e', '#ffd21f'], ['#7c1f63', '#ffffff'], ['#f6f3ea', '#222222'], ['#0f8a8d', '#ffffff'], ['#b3151d', '#ffd84a']];
const MUTED = [['#1d1f21', '#f2efe8'], ['#24323a', '#f0e9da'], ['#2e3b2f', '#e9dfc4'], ['#3a2320', '#ecd9b8'], ['#ece7db', '#26221e'], ['#4b4a48', '#ffffff'], ['#101113', '#d9b25a'], ['#54301f', '#f3e2c0'], ['#f3f1ec', '#1c1c1c'], ['#1f2d4a', '#efe9dc'], ['#6a2329', '#f1e2c9'], ['#c9bda5', '#2a221a']];

/** Everything about one sign + frontage. s = {type, flags, seed, name, lang, w, h}. style: 0 lightbox 1 channel letters 2 painted/wood with goosenecks 3 printed panel 4 neon 5 halo letters */
export function design(s) {
  if (s.shop) return { type: s.type, key: TYPES[s.type], ...SH[s.shop].d };
  const r = (k) => hash(s.seed, k); let type = s.type, name = s.name, generic = false, own = '';
  if (type === 255 || !name) { if (type === T.vacant) name = ''; else { const g = pick(s.lang === 1 ? GENERIC_ZH : GENERIC, r(1)); name = g[0]; if (type === 255 || s.lang === 1) type = g[1]; own = g[2]; generic = true; } }
  const key = TYPES[type], d = DEF[type], chain = name && CHAINS.find(c => c[0].test(name)); let bg, fg, font, style;
  const cheap = ['convenience', 'laundry', 'grocery', 'fastfood', 'electronics', 'office', 'clinic', 'nails'].includes(key) || s.lang === 1 || s.lang === 6 || generic;
  if (chain) [, bg, fg, font, style] = chain;
  else { [bg, fg] = pick(cheap && r(2) < .8 ? BRIGHT : r(2) < .22 ? BRIGHT : MUTED, r(3)); font = pick(FONTS[key] || SANS, r(4)); const q = r(5); style = cheap ? (q < .62 ? 0 : q < .8 ? 3 : 1) : key === 'bar' ? (q < .35 ? 4 : q < .6 ? 2 : q < .8 ? 1 : 5) : (q < .3 ? 2 : q < .58 ? 1 : q < .74 ? 5 : q < .9 ? 3 : 0); }
  if (s.sign) { const [b, f, st] = s.sign; if (b && f) { bg = b; fg = f; if (!chain) font = pick(FONTS[key] || SANS, r(4)); if (st == null) style = chain ? style : 1; } if (st != null) style = st; }      // colours as painted on the real sign (pipeline/stores)
  if (type === T.bigbox || type === T.bank) style = 1;
  const lang = LANG[s.lang], V = VOCAB[lang]; let sub = '';
  if (own) sub = own; else if (V && !chain && (s.lang !== 1 || ASIAN.test(name || '')) && !/[\u0370-\u03ff\u0900-\u097f\u2e80-\u9fff\uac00-\ud7af]/.test(name || '')) { const l = V[key] || ((lang === 'ko' || lang === 'hi') ? V.generic : null); if (l && r(6) < { zh: .92, ko: .75, el: .5, hi: .6 }[lang] || l && r(6) < .35 && !{ zh: 1, ko: 1, el: 1, hi: 1 }[lang]) sub = pick(l, r(7)); }
  if (s.sign?.[3]) sub = s.sign[3];
  // frontage: 0 aluminium 1 traditional timber 2 tiled/brick with aluminium 3 black steel grid 4 stone/metal chain
  const q = r(8), front = type === T.bank || type === T.bigbox || type === T.hotel || chain ? 4 : s.h > 18 ? 4 : cheap ? (q < .45 ? 0 : q < .85 ? 2 : 1) : key === 'bar' ? (q < .6 ? 1 : 3) : (q < .3 ? 1 : q < .55 ? 0 : q < .8 ? 3 : 2);
  const paint = front === 1 ? pick(['#1d2b26', '#27303c', '#5b1f22', '#e8e3d6', '#2b2a29', '#31493f', '#8a2a22', '#1e3a5c', '#c8b98f', '#4a3323'], r(9)) : front === 3 ? '#17181a' : front === 4 ? (chain ? pick([bg, '#3a3c3f', '#d9d6cf'], r(9)) : pick(['#8f8a82', '#3a3c3f', '#c9c3b6'], r(9))) : pick(['#b9bcbf', '#8d9093', '#4a3a2c', '#2a2b2d', '#d6d4ce'], r(9));
  const base = front === 2 ? pick(['#7b3b2e', '#b59a72', '#d8d2c4', '#5c6f63', '#2f4858', '#6d6a64'], r(10)) : front === 0 ? pick([paint, '#9c968c', '#c9c4ba', '#6e6b67'], r(10)) : paint;
  return { type, key, name, sub, lang, generic, bg, fg, font, style, front, paint, base, chain: !!chain, interior: pick(d[0], r(11)), open: d[1] + (r(12) - .5), close: d[2] + (r(13) - .7) * 1.5, shutter: r(14) < d[3] * (chain ? .2 : 1), awning: !(s.flags & (F.PLAZA)) && s.h < 18 && !chain && r(15) < d[4], blade: !!name && !(s.flags & (F.SIDE | F.PLAZA)) && s.w > 3.4 && r(16) < d[5] * (s.lang === 1 ? 2.2 : 1), day: d[6], cool: d[7] };
}

/** Metric layout of a unit: x = to the right for someone facing the shop, metres from its centre, y above the pavement. */
export function layout(s, d) {
  if (s.shop) return SH[s.shop].l;
  const r = (k) => hash(s.seed, k), W = s.w, one = s.h < 4.7; let top = one ? Math.max(2.9, s.h - .12) : s.h > 18 ? 4.7 + r(20) * .5 : 4.05 + r(20) * .35; if (d.type === T.bigbox) top = Math.min(s.h - .2, 5.6);
  const fh = Math.min(top - 2.35, d.type === T.bigbox ? 1.7 : d.front === 4 ? .85 + r(21) * .25 : .62 + r(21) * .34), cor = d.front === 1 ? .24 : d.front === 2 ? .1 : .06, fb = top - cor - fh, pw = Math.min(W * .08, d.front === 1 ? .26 : d.front === 4 ? .34 : d.front === 2 ? .3 : .1);
  let x0 = -W / 2 + pw, x1 = W / 2 - pw, side = 0; if (s.flags & F.SDOOR && W > 5) { side = r(22) < .5 ? -1 : 1; if (side < 0) x0 += 1.18; else x1 -= 1.18; }
  const cw = x1 - x0, stall = s.type === T.bigbox || d.front === 4 ? .12 : d.front === 1 ? .55 : d.front === 2 ? .62 : d.front === 3 ? .35 : .22, dw = Math.min(cw * .5, cw > 7 ? 2.0 : 1.12), q = r(23);
  const noDoor = !!(s.flags & F.SIDE) || cw < 1.9, dx = noDoor ? 99 : q < .36 || cw > 9 ? (x0 + x1) / 2 : q < .68 ? x0 + dw / 2 + .12 : x1 - dw / 2 - .12, rec = noDoor ? 0 : d.front === 1 ? 1.0 : d.front === 2 ? .75 : r(24) < .4 ? .7 : .1;
  const transom = fb > 2.75 ? 2.32 + r(25) * .18 : 0, panes = Math.max(1, Math.round(cw / (d.front === 3 ? 1.05 : d.front === 1 ? 1.7 : 2.0)));
  return { W, top, fh, fb, cor, pw, x0, x1, side, stall, dw, dx, rec, transom, panes, depth: 7 + r(26) * 5 };
}
