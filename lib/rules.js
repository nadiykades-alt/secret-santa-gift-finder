// Taste rules, in code. Checked in this order: is it right for the person at all, is it a gift here, size.
// Shared by the curated shortlist and general search.

// --- Taste rules ---
// Nothing crude or vulgar, for anyone.
const CRUDE = /\b(fuck\w*|shit\w*|bitch\w*|dick|penis|piemel|pik|lul|boobs?|tits|borsten|billen|kont|butt|sex\w*|sexy|nudes?|naakt|naked|bloot|torso|six-?pack|bikini|lingerie|stripper|kut|balzak|scrotum|testicles?|tepels?|nipples?|drunk|stoned|willy|condoom|condom|wtf|ass|poep\w*|drol|pooing|farts?|scheet)\b/i;
// Intimate products, checked in name, description and URL for every branch.
const INTIMATE = /\b(anaa?l(?!oog|og)\w*|anal(?!og|ys)\w*|dildo\w*|vibrator\w*|butt ?plugs?|seks ?speeltje\w*|sex ?toys?|erotisch\w*|erotic\w*|bondage|glijmiddel\w*|lubricant|klysma|enema|intiem\w*|intimate|penis\w*|condoom\w*|condoms?|lingerie)\b/i;
// Pet products: there is no "pets" question, so they never appear.
const PETS = /\b(voor (katten|honden|huisdieren|de kat|de hond)|for (cats?|dogs?|pets?)|katten\w*|honden\w*|huisdier\w*|kattenbak|krabpaal|halsband|hondenriem|pet ?toys?|cat ?toys?|dog ?toys?|kitten|puppy)\b/i;
// Other holidays: this is a Christmas & New Year gift finder.
const OTHER_HOLIDAY = /\b(halloween|ghost\w*|spook\w*|spooky|skulls?|doodshoofd\w*|pumpkins?|pompoen\w*|witch\w*|heks\w*|vampire?\w*|pasen|easter|paas\w*|valentijn\w*|valentine\w*|carnaval|carnival|sinterklaas|sint|pieten|piet|moederdag|mother'?s ?day|vaderdag|father'?s ?day|verjaardag|birthday)\b/i;

// HARD: never a gift here, whatever the source. Things that are not presents, things the
// site owner ruled out (glasses, perfume, earplugs, baby items, plain baubles), and anything that
// makes the person work (cutting, peeling, cleaning, detergent storage).
const HARD = /\b(vlinders?|butterfl(y|ies)|opgezet\w*|taxidermy|schort|apron|kabel|cable|oplader|charger|douchegordijn\w*|shower ?curtains?|gordijn\w*|curtains?|handdouche|douchekop\w*|douchestang\w*|stang|koffiekan\w*|kookboek\w*|cookbook|mok|mokken|mug|mugs|beker|bekers|kopje|kopjes|cups?|kaars|kaarsen|(?<!stopper )candles?(?!\s*(holders?|sticks?))|geurkaars\w*|waxine\w*|theelicht\w*|tea ?lights?|parfum|perfume|eau de \w+|oordop\w*|earplugs?|baby|letters|postcards?|ansichtkaart\w*|wenskaart\w*|greeting ?cards?|verjaardagskaart\w*|discomedusae|dekbed\w*|duvets?|servet\w*|napkins?|theedoek\w*|tea ?towels?|keukendoek\w*|kitchen ?cloths?|dishcloths?|vaatdoek\w*|\w*snijder|cutters?|choppers?|hakmolen|rasp|graters?|\w*schiller|peelers?|mandoline|spiralizer|pannen?|pans?|schoonmaak\w*|cleaning|cleaners?|wasmiddel\w*|detergent|caddy|afwas\w*|vaatwas\w*|stofzuiger\w*|bezem|organi[sz]er|opberg\w*|\w*borstels?|\w*brush(es)?|\w*handdoek\w*|towels?|zeepschaal\w*|zeephouder\w*|soap ?dish(es)?|soap ?holders?|nagel\w*|nail ?lamp|tent|tenten|olijfolie|olive ?oil|olie|oil|azijn|vinegar|pasta|saus|sauce|kruiden|spices?|zitbank\w*|bankstel\w*|sofa|bijzettafel\w*|side ?tables?|matras|mattress|bed|kast|wardrobe|dressoir|stoel|chair|tas|tassen|bags?(?!\s*charm)|draadloze|wireless|muismat|deur|ladefront|front)\b|\b\d+\s*(stuks|pcs|pieces)\b/i;
// SOFT: everyday objects that are only a gift in an unusual, designer version (a wavy frame,
// a hand-painted cup, a sculptural candle, art playing cards). General search never shows them.
const SOFT = /\b(glas|glazen|glass|glasses|drinkglas\w*|wijnglas\w*|shotglas\w*|tumblers?|karaf|carafe|hoesje|case|sleeve|etui|toilettas\w*|pouch|lijst|fotolijst\w*|frames?|framed|ingelijst|poster|posters|schilderij\w*|painting|canvas|art ?print|sokken|sok|socks?|onderzetter\w*|coasters?|sleutelhanger\w*|key ?rings?|keyrings?|key ?chains?|notitieboek\w*|notebooks?|magneet|magnets?|stickers?|garen|yarn|kaarten|cards?|set|sets)\b|\b(set|pack) (van|of) \d+\b/i;
// In general search, only products whose own name or description names a concrete design detail are shown.
const DESIGN_SIGNAL = /\b(wavy|wave|golvend\w*|ripple\w*|pleat\w*|pliss[eé]\w*|sculpt\w*|velvet|fluwe\w*|hand-?painted|handbeschilderd\w*|hand-?carved|mouth-?blown|mondgeblazen|glazed|geglazuurd|brass|messing|mushroom|paddenstoel\w*|disco\w*|porcelain|porselein\w*|marble\w*|marmer\w*|terrazzo|checker\w*|checked|geruit\w*|stripe[sd]?|gestreept|polka|stip\w*|shaped|in the shape|vormig|figur\w*|ikebana|palette|palet|boucl[eé]|ribbed|ribbel\w*|iridescent|pearl\w*|parelmoer|tortoise\w*|neon|projector|lava|duck|eend\w*|fietsbel\w*|bike ?bell|olive ?(dish|charm)|olijvenschaal|mouse ?lamp|muislamp|kunstenaar|artist|abstract|bold|blob|squiggle|bubble|chunky)\b/i;
export const hasDesignSignal = (r) => DESIGN_SIGNAL.test(r.name + ' ' + (r.description || ''));
export const isSoft = (name = '') => SOFT.test(name);
const NOT_A_GIFT = /\b(gift ?card|cadeaukaart|cadeaubon|giftcard|cadeaulint|cadeautas|cadeauzakje|cadeau-?envelop\w*|inpakpapier|cadeaupapier|wrapping paper|gift ?bag)\b|\/inpakken\//i;

// Christmas ornaments: from general search never (plain baubles); from the curated list only with Christmas chosen.
const ORNAMENT = /\b(kerstbal\w*|kersthanger\w*|kerstboomversiering|ornaments?|baubles?|tree ?toppers?|kerstboompiek|piek)\b/i;
// Christmas decorations only when Christmas is chosen; otherwise they are left out entirely.
const XMAS_DECOR = /\b(kerst\w*|christmas|xmas|noel|peperkoek\w*|gingerbread|notenkraker\w*|nutcracker|sneeuwbol\w*|snow ?globes?|adventskalender\w*|advent)\b/i;
export const isXmasDecor = (name = '') => XMAS_DECOR.test(name);
// Must be easy to carry home on the metro or a bike: anything measuring 90 cm or more is out.
export function tooBig(name = '') {
  if (/\b(plaid|deken|blanket|throw|kussen|cushion)\b/i.test(name)) return false; // textiles fold
  return [...String(name).matchAll(/(\d{2,3})(?:\s*[x×]\s*\d{2,3})*\s*cm/gi)].some((m) =>
    m[0].match(/\d{2,3}/g).some((n) => Number(n) >= 90)
  );
}

// Checks run in this order: is it right for the person at all, then is it a gift here, then size.
export function tasteReject(name = '', url = '', input = null, description = '', { curated = false, exception = false } = {}) {
  const all = name + ' ' + (description || '') + ' ' + decodeURIComponent(String(url || '')).replace(/[-_/]/g, ' ');
  if (INTIMATE.test(all)) return 'intimate product';
  if (CRUDE.test(name)) return 'crude or vulgar';
  if (PETS.test(all)) return 'pet product';
  if (OTHER_HOLIDAY.test(name + ' ' + (description || ''))) return 'made for another holiday';
  if (input && !input.moods.includes('christmas') && isXmasDecor(name)) return 'Christmas item, but Christmas not chosen';
  if (NOT_A_GIFT.test(name) || NOT_A_GIFT.test(url)) return 'gift card or wrapping supplies';
  if (ORNAMENT.test(name) && !(curated && input?.moods.includes('christmas'))) return 'Christmas ornament (only from the curated list, with Christmas chosen)';
  if (!exception && HARD.test(name)) return 'not a gift here (mugs, single candles, towels, chores, plain baubles…)';
  if (tooBig(name)) return 'too big to carry home (90 cm or more)';
  return null;
}
