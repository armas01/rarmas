import unittest
from test_match import BANK, CARD, D, mv, row, st
from saldo.ledger import build


def only(book):
    [a] = book['accounts']
    return a


class Balance(unittest.TestCase):
    def test_statement_plus_what_came_later(self):
        a = only(build([mv(BANK, D(12), -30000, 'transfer')], [st(BANK, D(10), closing=100000)]))
        self.assertEqual((a['balance'], a['basis'], a['as_of']), (70000, 'estimated', D(12)))

    def test_nothing_later(self):
        a = only(build([mv(BANK, D(9), -30000, 'transfer')], [st(BANK, D(10), closing=100000)]))
        self.assertEqual((a['balance'], a['basis'], a['as_of']), (100000, 'statement', D(10)))

    def test_no_statement_is_unknown_never_zero(self):
        a = only(build([mv(BANK, D(9), 30000, 'credit')], []))
        self.assertEqual((a['balance'], a['available'], a['basis'], a['as_of']), (None, None, 'none', None))

    def test_a_card(self):
        s = st(CARD, D(10), limit=1000000, used=200000, billed=150000, due=D(25))
        moves = [mv(CARD, D(12), -50000), mv(CARD, D(13), 100000, 'payment')]
        a = only(build(moves, [s]))
        self.assertEqual((a['available'], a['used'], a['limit'], a['due'], a['billed'], a['basis']), (850000, 150000, 1000000, D(25), 50000, 'estimated'))
        a = only(build(moves + [mv(CARD, D(14), 1500000, 'limit')], [s]))
        self.assertEqual((a['available'], a['limit']), (1350000, 1500000))

    def test_an_older_limit_does_not_replace_the_statement(self):
        a = only(build([mv(CARD, D(5), 1500000, 'limit')], [st(CARD, D(10), limit=1000000, used=0)]))
        self.assertEqual(a['limit'], 1000000)

    def test_only_a_limit_is_known(self):
        a = only(build([mv(CARD, D(5), 1500000, 'limit')], []))
        self.assertEqual((a['limit'], a['available'], a['basis']), (1500000, None, 'none'))

    def test_the_newest_statement_wins(self):
        a = only(build([], [st(BANK, D(10), closing=100), st(BANK, D(10, 11), closing=900)]))
        self.assertEqual(a['balance'], 100)

    def test_dollars_never_touch_pesos(self):
        book = build([mv(CARD, D(12), -1250, currency='USD', total=None)], [st(CARD, D(10), limit=1000, used=0)])
        self.assertEqual((only(book)['available'], only(book)['basis'], book['movements'][0]['currency']), (1000, 'statement', 'USD'))

    def test_an_account_in_dollars_only_moves_with_dollars(self):
        a = only(build([mv(BANK, D(12), -30000, 'transfer'), mv(BANK, D(12), -500, currency='USD')], [st(BANK, D(10), closing=125075, currency='USD')]))
        self.assertEqual((a['currency'], a['balance']), ('USD', 124575))

    def test_a_statement_that_does_not_add_up_is_shown_and_flagged(self):
        book = build([], [st(BANK, D(10), closing=100, adds_up=False)])
        self.assertEqual((only(book)['balance'], [r['why'] for r in book['review']]), (100, ['sum']))

    def test_a_line_of_credit(self):
        a = only(build([], [st('chile:line:5566', D(10), limit=500000, used=20000)]))
        self.assertEqual((a['available'], a['balance']), (480000, None))

    def test_the_product_name_comes_from_wherever_it_is_printed(self):
        book = build([mv(CARD, D(12), 100, 'payment', product='WorldMember Visa LATAM Pass')], [st(CARD, D(10), limit=1, used=0, product='Visa')])
        self.assertEqual(only(book)['product'], 'WorldMember Visa LATAM Pass')


class NearTheClosingDay(unittest.TestCase):
    def test_a_receipt_the_statement_does_not_list_yet_is_subtracted(self):
        s = st(CARD, D(20), limit=1000000, used=0)
        a = only(build([mv(CARD, D(19), -300000)], [s]))
        self.assertEqual((a['available'], a['basis'], a['as_of']), (700000, 'estimated', D(20)))
        self.assertEqual(only(build([mv(CARD, D(16), -300000)], [s]))['available'], 1000000)

    def test_whether_the_statement_was_checked_is_said(self):
        self.assertEqual([only(build([], [st(CARD, D(20), limit=1, used=0, adds_up=x)]))['checked'] for x in (True, None, False)], [True, None, False])


class Spending(unittest.TestCase):
    def test_only_purchases_fees_and_interest_are_spending(self):
        kinds = {'purchase': True, 'fee': True, 'interest': True, 'transfer': False, 'payment': False}
        book = build([mv(BANK, D(9), -100 - i, k) for i, k in enumerate(kinds)], [])
        self.assertEqual({m['kind']: m['spending'] for m in book['movements']}, kinds)

    def test_a_limit_is_not_a_movement(self):
        self.assertEqual(build([mv(CARD, D(5), 1500000, 'limit')], [])['movements'], [])
