// What Claude would say of the invented shops in these tests.
import { plain } from '../../app/categories.js';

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
    'Maintenance',
    /\bmoto\b|motocic|yamaha|honda|neumatic|lubricant|taller mec|revision tecnica|permiso de circ/,
  ],
  ['Travel', /latam ?air|\blatam\b|sky ?air|jetsmart|airbnb|booking|hotel|hostal|despegar|turbus|pullman/],
  [
    'Recurring and subscriptions',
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

export const said = (shop) => KNOWN.find(([, words]) => words.test(plain(shop)))?.[0] ?? 'Unclear';
