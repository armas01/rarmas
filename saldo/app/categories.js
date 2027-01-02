// What a purchase was, from the words in its name. Without evidence it stays Unclear: a wrong category is worse than none.
export const RECURRING = 'Recurring and subscriptions';
export const MAINTENANCE = 'Maintenance';
export const CATEGORIES = [
  'Eating out and delivery',
  'Groceries',
  'Shopping',
  'Gym and supplements',
  'Health and dental',
  'Pharmacy and personal',
  'Fuel',
  'Transport and parking',
  MAINTENANCE,
  'Travel',
  'Outings and sport',
  RECURRING,
  'Gifts',
  'Fees',
  'Unclear',
];

// The first that matches wins, so the narrow ones come first.
const KNOWN = [
  [
    'Eating out and delivery',
    /pedidos ?ya|uber ?\*? ?eats|rappi|justo|restaur|\bcafe\b|cafeteria|starbucks|mc ?donald|burger|pizz|sushi|\bbar\b|cerveceria|juan maestro|doggis|domino|papa john|heladeria|panaderia|pasteleria|empanad/,
  ],
  [
    'Groceries',
    /jumbo|\blider\b|unimarc|tottus|santa isabel|acuenta|supermerc|almacen|minimarket|oxxo|ok market|verduler|carnicer/,
  ],
  ['Pharmacy and personal', /farmaci|cruz verde|salcobrand|ahumada|peluquer|barber/],
  [
    'Health and dental',
    /clinica|dental|odonto|medic|laborator|hospital|integramedica|redsalud|\bisapre\b|kinesi|psicolog|optica/,
  ],
  ['Fuel', /copec|shell|petrobras|aramco|combustible|gasolin/],
  [
    'Transport and parking',
    /uber|cabify|didi|metro\b|\bbip\b|estaciona|parking|autopista|tag\b|costanera norte|vespucio|\btaxi/,
  ],
  [
    MAINTENANCE,
    /\bmoto\b|motocic|yamaha|honda|neumatic|lubricant|\btaller\b|revision tecnica|permiso de circ|mecanic|repuesto|vulcaniz|lavado|desabollad|gasfiter|electricista|cerrajer|ferreter|servicio tecnico|mantencion|maintenance|reparacion/,
  ],
  ['Travel', /latam ?air|\blatam\b|sky ?air|jetsmart|airbnb|booking|hotel|hostal|despegar|turbus|pullman/],
  [
    RECURRING,
    /netflix|spotify|prime video|disney|\bhbo\b|\bmax\.com|youtube|icloud|apple\.com|google ?\*|openai|anthropic|claude|github|microsoft|adobe|patreon|deezer|paramount|crunchyroll|dropbox|notion|canva|movistar|\bentel\b|\bwom\b|\bvtr\b|gtd\b|mundo pacifico|\benel\b|aguas andinas|metrogas|gasto comun|seguro/,
  ],
  ['Gym and supplements', /gimnasio|\bgym\b|smart ?fit|crossfit|sportlife|suplement|protein|creatin/],
  ['Outings and sport', /\bcine|cinemark|cineplanet|hoyts|\bski\b|andino|tenis|\bpadel|escalada|teatro/],
  ['Gifts', /florer|regalo/],
  [
    'Shopping',
    /falabella|ripley|\bparis\b|mercado ?libre|aliexpress|amazon|\bzara\b|\bh&m\b|decathlon|sodimac|\beasy\b|ikea|pc factory|adidas|\bnike\b|shein|temu/,
  ],
];

export const plain = (s) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
/** A shop's name without the numbers that change from one purchase to the next. */
export const shopKey = (s) =>
  plain(s)
    .replace(/\d+/g, ' ')
    .replace(/[^a-z&. ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Names of an earlier Saldo, which your answers may still hold. */
const RENAMED = { Subscriptions: RECURRING, 'Motorcycle and car': MAINTENANCE };
const named = (category) => RENAMED[category] ?? category;

const IN_A_ROW = 3; // months with one charge each
const ALIKE = 0.1; // how much the charge may change from one month to the next
const DAYS_OFF = 5; // and its day
/** What people buy once a month by habit is still shopping. */
const BY_HABIT = ['Groceries', 'Fuel', 'Eating out and delivery', 'Travel'];
/** The keys of charges that come every month: one from the shop, for about the same, around the same day, three months in a row. */
export function everyMonth(purchases) {
  const shops = new Map();
  for (const m of purchases) {
    const key = shopKey(m.shop);
    if (key) shops.set(key, [...(shops.get(key) ?? []), m]);
  }
  const out = new Set();
  for (const list of shops.values()) {
    const byMonth = new Map();
    for (const m of list) {
      const d = new Date(m.day * 86400000);
      const month = d.getUTCFullYear() * 12 + d.getUTCMonth();
      byMonth.set(month, [...(byMonth.get(month) ?? []), { ...m, month, date: d.getUTCDate() }]);
    }
    const single = [...byMonth.values()].filter((x) => x.length === 1).map(([x]) => x);
    let row = [];
    for (const m of single.sort((a, b) => a.month - b.month)) {
      const last = row.at(-1);
      const apart = last && Math.abs(m.date - last.date);
      const follows =
        last &&
        m.month === last.month + 1 &&
        m.currency === last.currency &&
        Math.abs(m.amount - last.amount) <= Math.abs(last.amount) * ALIKE &&
        Math.min(apart, 30 - apart) <= DAYS_OFF;
      row = follows ? [...row, m] : [m];
      if (row.length >= IN_A_ROW) for (const x of row) out.add(x.key);
    }
  }
  return out;
}

/** Your word first, for one purchase or for the shop; then what the name says. */
export function categoryOf(m, money = {}) {
  for (const key of m.keys ?? []) if (money.category?.[key]) return named(money.category[key]);
  const mine = money.shops?.[shopKey(m.shop)];
  if (mine) return named(mine);
  if (m.kind === 'fee' || m.kind === 'interest') return 'Fees';
  const words = plain(m.shop);
  const known =
    KNOWN.find(([, words_]) => words_.test(words))?.[0] ??
    // A payment company's name says nothing; the shop that emailed the receipt does.
    (m.receipt && KNOWN.find(([, words_]) => words_.test(plain(m.receipt.from)))?.[0]) ??
    (CATEGORIES.includes(named(m.category)) ? named(m.category) : 'Unclear');
  return m.recurring && !BY_HABIT.includes(known) ? RECURRING : known;
}
