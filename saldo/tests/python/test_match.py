import unittest
from mails import day
from saldo.ledger import build
from saldo.model import Movement, Statement

D = lambda d, m=12, y=2026: day(y, m, d)
n = 0


def mv(place, d, amount, kind='purchase', **kw):
    global n
    n += 1
    bank, type, last4 = place.split(':')
    kw.setdefault('via', 'x:1')
    kw.setdefault('total', abs(amount))
    return Movement(key=f'm{n}:0', bank=bank, type=type, last4=last4, day=d, kind=kind, amount=amount, **kw)


def row(place, d, amount, kind='purchase', **kw):
    return mv(place, d, amount, kind, source='statement', via='', **kw)


def st(place, end, start=None, rows=(), received=None, **kw):
    bank, type, last4 = place.split(':')
    return Statement(bank=bank, type=type, last4=last4, end=end, start=start if start is not None else end - 30, rows=list(rows),
                     received=received if received is not None else end + 3, **{'adds_up': True, **kw})


CARD, BANK = 'santander:card:0000', 'santander:checking:3344'


def shown(book):
    return sorted((m['account'], m['day'], m['amount'], m['shop']) for m in book['movements'])


class SamePurchase(unittest.TestCase):
    def test_a_receipt_and_its_statement_line_are_one(self):
        book = build([mv(CARD, D(2), -45990, shop='TIENDA UNO')], [st(CARD, D(20), limit=1000000, used=45990, rows=[row(CARD, D(5), -45990, shop='MERPAGO*TIENDAUNO')])])
        self.assertEqual(shown(book), [(CARD, D(5), -45990, 'TIENDA UNO')])
        self.assertEqual(book['joined'], 1)

    def test_four_days_apart_are_two(self):
        book = build([mv(CARD, D(2), -45990)], [st(CARD, D(20), limit=1000000, used=45990, rows=[row(CARD, D(6), -45990)])])
        self.assertEqual(len(book['movements']), 2)

    def test_an_instalment_matches_the_whole_purchase(self):
        book = build([mv(CARD, D(2), -90000)], [st(CARD, D(20), limit=1, used=0, rows=[row(CARD, D(2), -30000, total=90000)])])
        self.assertEqual([m['amount'] for m in book['movements']], [-30000])

    def test_equal_purchases_on_one_day_both_survive(self):
        mails, rows = [mv(CARD, D(2), -1000) for _ in range(2)], [row(CARD, D(2), -1000) for _ in range(2)]
        self.assertEqual(len(build(mails, [st(CARD, D(20), limit=1, used=0, rows=rows)])['movements']), 2)
        self.assertEqual(len(build(mails[:1], [st(CARD, D(20), limit=1, used=0, rows=rows)])['movements']), 2)
        self.assertEqual(len(build(mails, [])['movements']), 2)

    def test_the_digital_card_is_the_same_card(self):
        s = st('tenpo:card:2222', D(20), limit=100, used=0, also=['1111'], rows=[row('tenpo:card:2222', D(18), -500)])
        book = build([mv('tenpo:card:1111', D(18), -500), mv('tenpo:card:', D(18), -900)], [s])
        self.assertEqual({m['account'] for m in book['movements']}, {'tenpo:card:2222'})
        self.assertEqual((len(book['movements']), len(book['accounts'])), (2, 1))


class OwnTransfers(unittest.TestCase):
    def test_two_notices_of_one_transfer_move_each_account_once(self):
        book = build([mv(BANK, D(9), -12500, 'payment', via='santander:7'), mv('tenpo:card:', D(9), 12500, 'payment', via='santander:7'),
                      mv('tenpo:card:', D(10), 12500, 'payment', via='tenpo:3')], [st('tenpo:card:2222', D(1), limit=100000, used=12500)])
        self.assertEqual(shown(book), [(BANK, D(9), -12500, ''), ('tenpo:card:2222', D(9), 12500, '')])

    def test_two_real_transfers_of_the_same_amount_stay_two(self):
        book = build([mv(BANK, D(9), -500, 'transfer', via='santander:7'), mv(BANK, D(9), -500, 'transfer', via='santander:7')], [])
        self.assertEqual(len(book['movements']), 2)

    def test_both_sides_known_as_yours_are_marked_own(self):
        book = build([mv(BANK, D(9), -500, 'transfer'), mv('bice:checking:4567', D(9), 500, 'credit', via='y:1'), mv(BANK, D(9), -700, 'transfer')], [])
        self.assertEqual({m['amount']: m['own'] for m in book['movements']}, {-500: True, 500: True, -700: False})

    def test_two_equally_good_partners_go_to_review(self):
        book = build([mv(BANK, D(9), -500, 'transfer'), mv('bice:checking:4567', D(9), 500, 'credit', via='y:1'), mv('chile:checking:9999', D(9), 500, 'credit', via='z:1')], [])
        self.assertEqual([m['own'] for m in book['movements']], [False] * 3)
        self.assertEqual([r['why'] for r in book['review']], ['partner'])

    def test_an_account_that_may_be_someone_elses_is_dropped_unless_known(self):
        unsure = [mv('mercado:prepaid:', D(9), -500, 'transfer'), mv('santander::3344', D(9), 500, 'transfer', sure=False)]
        self.assertEqual({m['account'] for m in build(unsure, [])['movements']}, {'mercado:prepaid:'})
        self.assertIn(BANK, {m['account'] for m in build(unsure, [st(BANK, D(1), closing=0)])['movements']})


class WhichAccount(unittest.TestCase):
    def test_an_email_without_the_number_uses_the_only_one_there_is(self):
        book = build([mv('bice:checking:4567', D(12), -100, 'transfer')], [st('bice:checking:', D(1), closing=1000)])
        self.assertEqual([(a['key'], a['balance']) for a in book['accounts']], [('bice:checking:4567', 1000)])
        self.assertEqual([m['account'] for m in book['movements']], ['bice:checking:4567'])

    def test_with_two_candidates_it_asks_instead_of_guessing(self):
        book = build([mv('tenpo:card:', D(9), -500)], [st('tenpo:card:1111', D(1), limit=1, used=0), st('tenpo:card:2222', D(1), limit=1, used=0)])
        self.assertEqual([r['why'] for r in book['review']], ['which'])
        self.assertEqual(sum(a['available'] for a in book['accounts']), 2)

    def test_a_notice_without_the_type_finds_the_account(self):
        book = build([mv('santander::3344', D(12), 500, 'credit')], [st(BANK, D(1), closing=1000)])
        self.assertEqual([(a['key'], a['balance']) for a in book['accounts']], [(BANK, 1000)])
        self.assertEqual([m['account'] for m in book['movements']], [BANK])


class RenewedCard(unittest.TestCase):
    old, new = 'chile:card:1111', 'chile:card:2222'

    def book(self, links=None):
        return build([mv(self.old, D(5, 11), -100), mv(self.new, D(25, 11), -200)],
                     [st(self.old, D(23, 11), limit=1000, used=100), st(self.new, D(23), limit=1000, used=300)], links or {})

    def test_it_asks_once_and_never_joins_on_its_own(self):
        book = self.book()
        self.assertEqual(book['questions'], [{'old': self.old, 'new': self.new}])
        self.assertEqual(len(book['accounts']), 2)

    def test_yes_joins_the_history(self):
        book = self.book({self.old: self.new})
        self.assertEqual(([a['key'] for a in book['accounts']], len(book['movements']), book['questions']), ([self.new], 2, []))

    def test_no_keeps_both_and_stops_asking(self):
        book = self.book({self.old: 'different'})
        self.assertEqual((len(book['accounts']), book['questions']), (2, []))

    def test_cards_used_side_by_side_are_two_cards(self):
        book = build([mv(self.old, D(d, 11), -d) for d in (1, 28)] + [mv(self.new, D(d, 11), -d) for d in (2, 27)], [])
        self.assertEqual(book['questions'], [])

    def test_links_that_go_in_a_circle_do_not_hang(self):
        self.assertTrue(self.book({self.old: self.new, self.new: self.old})['accounts'])


class RepeatedStatements(unittest.TestCase):
    def test_the_same_statement_twice_counts_once(self):
        a = lambda received, closing: st(BANK, D(9), D(1), [row(BANK, D(2), 500, 'credit')], received, closing=closing)
        book = build([], [a(D(10), 100), a(D(11), 200)])
        self.assertEqual((len(book['movements']), book['accounts'][0]['balance']), (1, 200))

    def test_overlapping_periods_do_not_repeat_movements(self):
        first = st(BANK, D(9), D(1), [row(BANK, D(2), 500, 'credit'), row(BANK, D(8), -100)], closing=400)
        second = st(BANK, D(15), D(5), [row(BANK, D(8), -100), row(BANK, D(14), -50)], closing=350)
        self.assertEqual([m['amount'] for m in build([], [first, second])['movements']], [500, -100, -50])

    def test_the_same_facts_always_give_the_same_book(self):
        mails = [mv(CARD, D(2), -1000), mv(CARD, D(2), -1000), mv(BANK, D(3), -500, 'transfer')]
        s = [st(CARD, D(20), limit=9999, used=2000, rows=[row(CARD, D(3), -1000)])]
        self.assertEqual(build(mails, s), build(mails[::-1], s))


class FromTheReview(unittest.TestCase):
    def test_equal_purchases_posted_late_are_still_two(self):
        mails = [mv(CARD, D(10), -5000), mv(CARD, D(12), -5000)]
        rows = [row(CARD, D(12), -5000), row(CARD, D(14), -5000)]
        self.assertEqual(len(build(mails, [st(CARD, D(20), limit=1, used=0, rows=rows)])['movements']), 2)

    def test_a_receipt_prefers_the_line_of_its_own_day(self):
        rows = [row(CARD, D(10), -5000, shop='OTHER'), row(CARD, D(12), -5000, shop='X')]
        book = build([mv(CARD, D(12), -5000, shop='TIENDA')], [st(CARD, D(20), limit=1, used=0, rows=rows)])
        self.assertEqual([m['shop'] for m in book['movements']], ['OTHER', 'TIENDA'])

    def test_two_different_payments_of_one_amount_stay_two(self):
        a, b = mv(BANK, D(9), -100000, 'transfer', via='santander:7', shop='Pedro'), mv(BANK, D(9), -100000, 'payment', via='santander:8')
        self.assertEqual(len(build([a, b], [])['movements']), 2)
        a, b = mv(BANK, D(9), 5000, 'credit', via='x:1', shop='Luis Rojas'), mv(BANK, D(9), 5000, 'credit', via='x:2', shop='Juana Soto')
        self.assertEqual(len(build([a, b], [])['movements']), 2)
        a, b = mv(BANK, D(9), 5000, 'credit', via='x:1', shop='Luis Rojas'), mv(BANK, D(9), 5000, 'credit', via='x:2', shop='LUIS ROJAS DIAZ')
        self.assertEqual(len(build([a, b], [])['movements']), 1)

    def test_the_day_two_statements_share_keeps_its_movements(self):
        old = st(BANK, D(30, 11), D(30, 10), [row(BANK, D(30, 11), -7000, shop='A'), row(BANK, D(30, 11), -100, shop='B')], closing=0)
        new = st(BANK, D(30), D(30, 11), [row(BANK, D(30, 11), -100, shop='B'), row(BANK, D(5), -5)], closing=0)
        self.assertEqual(sorted(m['amount'] for m in build([], [old, new])['movements']), [-7000, -100, -5])

    def test_a_movement_that_fits_two_cards_offers_both_and_keeps_its_bank(self):
        cards = [st('tenpo:card:1111', D(1), limit=9, used=0), st('tenpo:card:2222', D(1), limit=9, used=0)]
        m = mv('tenpo:card:', D(9), -5)
        book = build([m], cards)
        self.assertEqual(book['review'], [{'why': 'which', 'key': m.key, 'account': 'tenpo:card:', 'options': ['tenpo:card:1111', 'tenpo:card:2222'],
                                           'bank': 'tenpo', 'kind': 'purchase', 'amount': -5, 'currency': 'CLP', 'shop': '', 'day': D(9)}])
        self.assertEqual(book['movements'][0]['bank'], 'tenpo')
        book = build([m], cards, {f'move:{m.key}': 'tenpo:card:2222'})
        self.assertEqual((book['review'], [x['account'] for x in book['movements']]), ([], ['tenpo:card:2222']))

    def test_a_new_limit_that_fits_two_cards_is_asked_about_too(self):
        cards = [st('tenpo:card:1111', D(1), limit=9, used=0), st('tenpo:card:2222', D(1), limit=9, used=0)]
        m = mv('tenpo:card:', D(9), 50, 'limit')
        [r] = build([m], cards)['review']
        self.assertEqual((r['kind'], r['amount']), ('limit', 50))
        self.assertEqual([a['limit'] for a in build([m], cards, {f'move:{m.key}': 'tenpo:card:1111'})['accounts']], [50, 9])

    def test_it_says_which_accounts_changed_name(self):
        book = build([mv('bice:checking:4567', D(12), -100, 'transfer')], [st('bice:checking:', D(1), closing=1000)])
        self.assertEqual(book['moved'], {'bice:checking:': 'bice:checking:4567'})
