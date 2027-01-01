import unittest
from test_match import BANK, D, mv, row, st
from saldo.ledger import build

FUND, FINTUAL, CHECKING = 'bice:investment:', 'fintual:investment:', 'bice:checking:4567'


def fund(end, start, opening, closing, added=0, **kw):
    return st(FUND, end, start, closing=closing, opening=opening, added=added, **kw)


def one(book, key):
    return next(a for a in book['accounts'] if a['key'] == key)


OCT = fund(D(31, 10), D(1, 10), 1000, 1500, 400)
NOV = fund(D(30, 11), D(1, 11), 1500, 2600, 1000)


class Bice(unittest.TestCase):
    def test_value_money_put_in_and_gain(self):
        a = one(build([], [OCT, NOV]), FUND)
        self.assertEqual((a['balance'], a['put_in'], a['gain'], a['since'], a['basis']), (2600, 2400, 200, D(1, 10), 'statement'))

    def test_a_deposit_after_the_statement_waits_for_the_next_one(self):
        a = one(build([mv(FUND, D(9), 500, 'invest')], [OCT, NOV]), FUND)
        self.assertEqual((a['balance'], a['put_in'], a['gain'], a['basis'], a['as_of']), (2600, 2400, 200, 'statement', D(30, 11)))

    def test_a_missing_month_starts_the_count_again(self):
        a = one(build([], [fund(D(31, 8), D(1, 8), 1, 100, 99), NOV]), FUND)
        self.assertEqual((a['put_in'], a['gain'], a['since']), (2500, 100, D(1, 11)))

    def test_paying_for_the_fund_is_not_spending(self):
        for kind in ('invest', 'purchase'):  # even when the bank's words are not recognised
            book = build([mv(FUND, D(10), 500, 'invest', via='b:1')], [st(CHECKING, D(20), rows=[row(CHECKING, D(9), -500, kind, shop='X')], closing=0), NOV])
            self.assertEqual([m['spending'] for m in book['movements']], [False, False])


    def test_a_deposit_moves_neither_balance_before_its_statement(self):
        deposit = mv(FUND, D(9), 500, 'invest', other='bice', via='b:1')
        book = build([deposit], [st(CHECKING, D(1), closing=2000), NOV])
        self.assertEqual((one(book, CHECKING)['balance'], one(book, FUND)['balance']), (2000, 2600))
        self.assertEqual([m['amount'] for m in book['movements'] if m['account'] == CHECKING], [-500])
        # Told by the bank too: once only. Already in the statement: nothing to add.
        told = build([deposit, mv(CHECKING, D(9), -500, 'transfer', via='c:1')], [st(CHECKING, D(1), closing=2000), NOV])
        self.assertEqual([m['amount'] for m in told['movements'] if m['account'] == CHECKING], [-500])
        self.assertEqual(one(build([deposit], [st(CHECKING, D(20), closing=2000), NOV]), CHECKING)['balance'], 2000)

    def test_with_two_checking_accounts_it_does_not_guess(self):
        book = build([mv(FUND, D(9), 500, 'invest', other='bice', via='b:1')], [st(CHECKING, D(1), closing=2000), st('bice:checking:9999', D(1), closing=100), NOV])
        self.assertEqual([one(book, k)['balance'] for k in (CHECKING, 'bice:checking:9999')], [2000, 100])


class Fintual(unittest.TestCase):
    out = [mv(BANK, D(1), -1000, 'invest', other='fintual'), mv(BANK, D(10), -300, 'invest', other='fintual'), mv(BANK, D(12), 200, 'divest', other='fintual')]

    def test_what_went_in_is_known_and_the_value_is_not(self):
        a = one(build(self.out, []), FINTUAL)
        self.assertEqual((a['put_in'], a['balance'], a['gain'], a['basis'], a['since']), (1100, None, None, 'none', D(1)))

    def test_with_the_value_typed_in(self):
        typed = {'value:fintual': f'{D(5)}=1050'}
        a = one(build(self.out, [], typed), FINTUAL)
        self.assertEqual((a['balance'], a['basis'], a['as_of'], a['gain']), (1050, 'typed', D(5), None))
        # On the bank's statement, so it has already left that balance.
        rows = [row(BANK, D(10), -300, 'invest', shop='FINTUAL', other='fintual')]
        a = one(build(self.out, [st(BANK, D(11), rows=rows, closing=0)], typed), FINTUAL)
        self.assertEqual((a['balance'], a['basis'], a['as_of']), (1350, 'estimated', D(10)))

    def test_its_certificates_give_the_value_and_the_gain(self):
        value = st(FINTUAL, D(20), closing=1400)
        flows = [row(FINTUAL, D(1, 3), 900, 'invest'), row(FINTUAL, D(1), 1000, 'invest'), row(FINTUAL, D(9), -800, 'divest')]
        book = build([], [value, st(FINTUAL, D(20), D(1, 3), rows=flows)], {'value:fintual': f'{D(5)}=1050'})
        a = one(book, FINTUAL)
        self.assertEqual((a['balance'], a['basis'], a['as_of'], a['put_in'], a['gain'], a['since']), (1400, 'emailed', D(20), 1100, 300, D(1, 3)))
        self.assertEqual((len(book['accounts']), book['movements'], book['review']), (1, [], []))

    def test_money_still_on_its_way_to_be_invested_is_not_lost(self):
        bank = [st(BANK, D(25), rows=[row(BANK, D(19), -750, 'invest', shop='FINTUAL', other='fintual')], closing=0)]
        flows = [row(FINTUAL, D(1), 1000, 'invest')]
        a = one(build([], bank + [st(FINTUAL, D(20), closing=1400), st(FINTUAL, D(20), D(1), rows=flows)]), FINTUAL)
        self.assertEqual((a['balance'], a['put_in'], a['gain'], a['basis']), (2150, 1750, 400, 'estimated'))
        # Already invested when the certificate was made: nothing to add.
        flows.append(row(FINTUAL, D(20), 750, 'invest'))
        a = one(build([], bank + [st(FINTUAL, D(20), closing=2150), st(FINTUAL, D(20), D(1), rows=flows)]), FINTUAL)
        self.assertEqual((a['balance'], a['put_in'], a['basis']), (2150, 1750, 'emailed'))

    def test_a_certificate_that_does_not_add_up_is_not_used(self):
        self.assertEqual(build([], [st(FINTUAL, D(20), closing=1400, adds_up=False)])['accounts'], [])

    def test_a_second_value_shows_the_gain(self):
        a = one(build(self.out, [], {'value:fintual': f'{D(5)}=1050;{D(20)}=1250'}), FINTUAL)
        self.assertEqual((a['balance'], a['basis'], a['gain'], a['since']), (1250, 'typed', 100, D(5)))

    def test_a_value_alone_is_enough(self):
        a = one(build([], [], {'value:fintual': f'{D(5)}=1050'}), FINTUAL)
        self.assertEqual((a['balance'], a['put_in']), (1050, 0))

    def test_a_broken_value_is_ignored(self):
        self.assertEqual(build([], [], {'value:fintual': 'x;5'})['accounts'], [])

    def test_the_receipt_and_the_statement_line_count_once(self):
        book = build(self.out[:1], [st(BANK, D(20), rows=[row(BANK, D(1), -1000, 'transfer', shop='TRANSF')], closing=0)])
        self.assertEqual((one(book, FINTUAL)['put_in'], book['movements'][0]['kind'], book['movements'][0]['spending']), (1000, 'invest', False))
