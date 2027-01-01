import unittest
from mails import day
from saldo.ledger import build
from saldo.model import Movement, Statement

D = lambda d, m=12, y=2026: day(y, m, d)


def row(d, amount, kind='purchase', shop='X', total=None, **kw):
    return Movement(day=d, kind=kind, amount=amount, shop=shop, total=total or abs(amount), key=f'{d}:{amount}:{shop}', **kw)


def st(place, end, start=None, rows=(), **kw):
    bank, type, last4 = place.split(':')
    return Statement(bank, type, last4, end, start if start is not None else end - 29, rows=list(rows), name=bank.title(), ref=f'{place}{end}', received=end, **kw)


def one(book, key):
    return next(a for a in book['accounts'] if a['key'] == key)


A, B, CARD = 'aurora:checking:1111', 'boreal:checking:2222', 'boreal:card:3333'


class Book(unittest.TestCase):
    def test_a_balance_is_the_one_printed_last(self):
        a = one(build([st(A, D(10), closing=5), st(A, D(10, 11), closing=9)]), A)
        self.assertEqual((a['balance'], a['as_of'], a['basis']), (5, D(10), 'statement'))

    def test_a_card(self):
        a = one(build([st(CARD, D(10), limit=100, used=30, billed=20, due=D(25), product='Visa')]), CARD)
        self.assertEqual((a['available'], a['used'], a['billed'], a['due'], a['product']), (70, 30, 20, D(25), 'Visa'))

    def test_a_line_of_credit_without_a_limit_does_not_break(self):
        self.assertIsNone(one(build([st('x:loan:1', D(10), used=5)]), 'x:loan:1')['available'])

    def test_statements_that_overlap_count_each_day_once(self):
        old = st(A, D(10), D(1), [row(D(9), -5, shop='OLD')], closing=0)
        new = st(A, D(20), D(8), [row(D(9), -5, shop='NEW'), row(D(15), -7)], closing=0)
        self.assertEqual([m['shop'] for m in build([old, new])['movements']], ['NEW', 'X'])

    def test_the_same_statement_from_two_places_counts_once(self):
        s = [st(A, D(10), rows=[row(D(5), -5)], closing=0), st(A, D(10), rows=[row(D(5), -5)], closing=0)]
        s[1].ref = 'again'
        self.assertEqual(len(build(s)['movements']), 1)

    def test_an_instalment_is_kept_every_month(self):
        rows = lambda: [row(D(2, 10), -300, total=900)]
        book = build([st(CARD, D(20, 10), rows=rows(), used=0), st(CARD, D(20, 11), rows=rows(), used=0)])
        self.assertEqual([m['amount'] for m in book['movements']], [-300, -300])
        self.assertEqual(len({m['key'] for m in book['movements']}), 2)

    def test_money_between_your_accounts_is_yours(self):
        book = build([st(A, D(30), rows=[row(D(9), -500, 'transfer'), row(D(12), -700, 'transfer'), row(D(20), -900, 'payment')], closing=0),
                      st(B, D(30), rows=[row(D(10), 500, 'credit')], closing=0), st(CARD, D(30), rows=[row(D(21), 900, 'payment')], used=0)])
        self.assertEqual({m['amount']: m['own'] for m in book['movements']}, {-500: True, 500: True, -700: False, -900: True, 900: True})

    def test_money_to_an_account_of_yours_that_is_not_read_is_yours_too(self):
        me = 'ANA MARIA SOTO PRUEBA'
        sent = {'Transf a Ana Soto Prueba': True, 'TRANSFERENCIA DE ANA MARIA SOTO PRU': True, 'Transf. Ana Soto Banco de Chile': True, 'Traspaso a SOTO PRUEBA ANA': True,
                # Family shares surnames, and one word is not a person.
                'Transf a Juan Soto Prueba': False, 'Transf a Ana': False, 'Transf a cuenta otro banco': False, 'Transf a Ana Soto Rojas': False}
        rows = [row(D(1 + i), -1000 - i, 'transfer', name) for i, name in enumerate(sent)] + [row(D(20), 7000, 'credit', 'ANA SOTO PRUEBA'), row(D(21), -50, 'purchase', 'ANA SOTO PRUEBA')]
        book = build([st(A, D(28), rows=rows, closing=0, holder=me)])
        self.assertEqual({m['shop']: m['own'] for m in book['movements'] if m['kind'] == 'transfer'}, sent)
        self.assertEqual([(m['kind'], m['own']) for m in book['movements'][-2:]], [('credit', True), ('purchase', False)])

    def test_one_institution_under_two_names(self):
        book = build([st('aurora:checking:1', D(10), closing=1), st('aurora-chile:checking:1', D(10, 11), closing=1), st('chile:checking:1', D(10), closing=1)])
        self.assertEqual(sorted({a['bank'] for a in book['accounts']}), ['aurora', 'chile'])

    def test_an_account_printed_without_its_number(self):
        book = build([st('a:checking:', D(10), closing=1), st('a:checking:9', D(10, 11), closing=2)])
        self.assertEqual([a['key'] for a in book['accounts']], ['a:checking:9'])
        self.assertEqual(book['moved'], {'a:checking:': 'a:checking:9'})

    def test_another_ending_of_the_same_card(self):
        book = build([st('a:card:1', D(10), used=0, also=['2']), st('a:card:2', D(10, 11), used=0)])
        self.assertEqual([a['key'] for a in book['accounts']], ['a:card:1'])


FUND = 'aurora:investment:'


class Investments(unittest.TestCase):
    def fund(self, end, start, opening, closing, added):
        return st(FUND, end, start, opening=opening, closing=closing, added=added)

    def test_value_money_put_in_and_gain(self):
        a = one(build([self.fund(D(31, 10), D(1, 10), 1000, 1500, 400), self.fund(D(30, 11), D(1, 11), 1500, 2600, 1000)]), FUND)
        self.assertEqual((a['balance'], a['put_in'], a['gain'], a['since']), (2600, 2400, 200, D(1, 10)))

    def test_a_missing_month_starts_the_count_again(self):
        a = one(build([self.fund(D(31, 8), D(1, 8), 1, 100, 99), self.fund(D(30, 11), D(1, 11), 1500, 2600, 1000)]), FUND)
        self.assertEqual((a['put_in'], a['gain']), (2500, 100))

    def test_a_value_and_a_list_of_deposits_give_the_gain(self):
        value = st(FUND, D(20), D(20), closing=1400)
        flows = st(FUND, D(20), D(1, 3), [row(D(1, 3), 900, 'invest'), row(D(1), 1000, 'invest'), row(D(9), -800, 'divest')])
        book = build([value, flows])
        a = one(book, FUND)
        self.assertEqual((a['balance'], a['put_in'], a['gain'], a['since'], len(book['accounts']), book['movements']), (1400, 1100, 300, D(1, 3), 1, []))

    def test_money_still_on_its_way_is_not_lost(self):
        bank = st(B, D(25), rows=[row(D(19), -750, 'invest', 'Aurora Fondos')], closing=0)
        a = one(build([bank, st(FUND, D(20), D(20), closing=1400), st(FUND, D(20), D(1), [row(D(1), 1000, 'invest')])]), FUND)
        self.assertEqual((a['balance'], a['put_in'], a['gain']), (2150, 1750, 400))

    def test_only_a_value(self):
        a = one(build([st(FUND, D(20), D(20), closing=1400)]), FUND)
        self.assertEqual((a['balance'], a['put_in'], a['gain']), (1400, None, None))
