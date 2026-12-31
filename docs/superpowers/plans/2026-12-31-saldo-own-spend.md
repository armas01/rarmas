# Saldo part 1: what I really spent and saved

Approved by Rodo in chat on 2026-12-31. It follows Rodo's own guide (definitions, screens, build order).

**Question it answers:** how much of my own money did I really spend, on what, and how much of my pay did I save?

**Built as:** `saldo/app/report.js`, pure functions over the book and Rodo's decisions. No Python is needed to change a
category or a decision, so the page answers at once. Python only reads documents.

| Term        | How it is worked out                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------ |
| Pay         | Deposits from the payer Rodo names, or equal to a payslip's net pay; plus ESPP, less wellbeing (net)   |
| Gross       | Card and debit purchases by purchase date, card fees included. A purchase in instalments counts once    |
| Own spend   | Gross, less refunds and what was paid back, plus transfers to other people and account fees             |
| Saved       | Pay less own spend. Rate = saved / pay                                                                  |
| Invested    | Sent to investments less withdrawn, plus ESPP                                                           |

**Rules**

- A statement that does not add up stays out of the totals until Rodo accepts it. The page names it.
- Own transfers match within 3 days. Transfers to other people count until Rodo says they do not.
- Nothing is marked as paid back without Rodo's word. A category with no evidence is "Unclear".
- Dollars use the closing rate printed by BICE Inversiones nearest to the date, and are marked approximate.
- Every table adds up to the total it shows. Tests check it.

**Screens:** Overview (months, coverage badge), Spending (top 25, by month, categories), Accounts (coverage grid, add a
PDF), Upcoming (the payday plan, moved). Decisions live in `state.money`, inside the vault.

**History:** 13 months, read again in full by the first update after publishing. Reading only the older part would leave
what is already there without its dollar pages.

**Later:** the review loop and rules (part 2), the savings bridge (part 3), the assistant (part 4, only if Rodo decides).
