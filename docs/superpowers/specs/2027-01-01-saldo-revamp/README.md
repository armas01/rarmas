# Saldo revamp: in, spent, invested

**Why.** The figures are right, but the app answers in cards and sheets. It must answer three things at a glance, for a month, quarter, half or year: how much came in and from whom, how much was spent, how much was invested. Everything else is reached from there.

`prototype.html` is the design to use and judge, with invented figures (`prototype.src.html` is the same without the font).

## Design
- **Two pages: Money and Accounts.** To do and Search are in the header. One period control on every page; stepping, switching and Back keep their place in the address.
- **The sentence.** The page opens with the answer in words. Its three figures open their part.
- **The measure.** What came in is a bar. Under it, at the same scale, spent, invested and kept. Going inside a part makes it the whole bar, cut into its own parts: flow, category or person, shop, movement. What does not fit is drawn past the edge.
- **Month by month.** In above the line, spent and invested below, at one scale. It is also how a period is chosen.
- **Ranked lists** for who paid, on what, and where, each with its share and its usual.
- **Sentences by rule.** A change is told only between complete periods, when it is over 10% and $50.000. A cause is named only when it explains half of it. An open month is never compared, and unequal periods are compared by month.
- **Account views.** Checking: balance as steps, in and out. Card: purchases adding up inside each billing cycle, and a second lens with what the bank billed; the two are never added. Fund and pension: value against money put in.
- **Opening.** One click or a double click opens one level. Escape and Back go up.
- **Motion** only explains: a part grows into the whole (380 ms), bars move to the new period (340 ms), a card travels to its page (300 ms). None with reduced motion. No counting up: it shows wrong figures on the way.

## Every peso in one place
In = pay (with ESPP) + other people + interest. Spent = purchases less refunds and what was paid back + sent to people + cash + bank charges. Invested = put in less taken out, with ESPP. Kept = in - spent - invested, and opens into the change in accounts, in card debt and what explains the rest, with anything unexplained named. Outside: own transfers, card payments, fund gains (shown with each fund) and the pension.

## To correct in the calculation first
Checked by running them: pay that arrives after the month ends is missing from that month alone; a time deposit counts as a purchase and its return as money received; a cash withdrawal counts as sent to people; interest is in no total of money in. From reading: a deposit that pays you back must not be in "in" as well; money in dollars other than purchases is left out; "invested" has two definitions.

## What goes
What was different, As the month went by, Where you went back, What cost most, Your savings and What you have as separate cards (their answers are in the three parts and in Accounts); the payday plan and portfolio scenarios; accounts and expenses typed by hand.

## Considered
- A river of money (Sankey) as home: shows sources well, but small flows become slivers, a month that overspends needs an invented source, and it does not fit a phone.
- A table with periods as columns: exact and dense, poor at the big picture. It stays as a "Table" view of the same figures.
- A time strip alone: says when, not from whom. Kept as Month by month.

## How
On today's data and calculation, in this order, each with its tests: the corrections above and sums by period; the Money page; the inside of each part with today's corrections; the account views (needs the instalment number, which the templates drop today); removal of what goes. Nothing is published without a yes.
