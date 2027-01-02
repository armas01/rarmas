// What a purchase was, from the words in its name. Without evidence it stays Unclear: a wrong category is worse than none.
export const CATEGORIES = [
  'Eating out and delivery',
  'Groceries',
  'Shopping',
  'Gym and supplements',
  'Health and dental',
  'Pharmacy and personal',
  'Fuel',
  'Transport and parking',
  'Motorcycle and car',
  'Travel',
  'Outings and sport',
  'Subscriptions',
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
    'Motorcycle and car',
    /\bmoto\b|motocic|yamaha|honda|neumatic|lubricant|taller mec|revision tecnica|permiso de circ/,
  ],
  ['Travel', /latam ?air|\blatam\b|sky ?air|jetsmart|airbnb|booking|hotel|hostal|despegar|turbus|pullman/],
  [
    'Subscriptions',
    /netflix|spotify|prime video|disney|\bhbo\b|\bmax\.com|youtube|icloud|apple\.com|google ?\*|openai|anthropic|claude|github|microsoft|adobe|patreon/,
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

/** Your word first, for one purchase or for the shop; then what the name says. */
export function categoryOf(m, money = {}) {
  for (const key of m.keys ?? []) if (money.category?.[key]) return money.category[key];
  const mine = money.shops?.[shopKey(m.shop)];
  if (mine) return mine;
  if (m.kind === 'fee' || m.kind === 'interest') return 'Fees';
  const words = plain(m.shop);
  return (
    KNOWN.find(([, words_]) => words_.test(words))?.[0] ??
    // A payment company's name says nothing; the shop that emailed the receipt does.
    (m.receipt && KNOWN.find(([, words_]) => words_.test(plain(m.receipt.from)))?.[0]) ??
    (CATEGORIES.includes(m.category) ? m.category : 'Unclear')
  );
}
