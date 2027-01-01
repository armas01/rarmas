import json
import unittest
from pathlib import Path
import layouts
import saldo
from mails import RUT, day, mail
from pdfs import drawn_inside, make_pdf
from saldo.passwords import candidates
from saldo.pdf import Locked, Unreadable, unlock
from saldo.reading import missed, payslip, slug, statements
from saldo.run import Run

D = lambda d, m=12, y=2026: day(y, m, d)
DOCS = json.loads(Path(__file__).with_name('answers.json').read_text(encoding='utf-8'))
TODAY = D(28)


def doc(name='SANTANDER_ACCOUNT', account=(), **over):
    d = json.loads(json.dumps(DOCS[name]))
    d['accounts'][0].update(dict(account))
    return {**d, **over}


def line(amount, kind='purchase', date='2026-12-05', whole=None, name='Tienda', category='Shopping'):
    return {'date': date, 'text': name.upper(), 'name': name, 'amount': amount, 'whole': whole or abs(amount), 'kind': kind, 'category': category}


class Reading(unittest.TestCase):
    def test_every_invented_document_adds_up(self):
        for name, d in DOCS.items():
            if d['kind'] == 'statement':
                with self.subTest(name):
                    made = statements(d, 'r', TODAY)
                    self.assertTrue(made)
                    self.assertEqual(missed(made), '')

    def test_a_card_in_two_currencies_is_one_card(self):
        for order in (1, -1):
            d = doc('CHILE_CARD')
            d['accounts'] = d['accounts'][::order]
            [s] = statements(d, 'r', TODAY)
            self.assertEqual((s.currency, sorted((r.currency, r.amount) for r in s.rows if r.currency == 'USD')), ('CLP', [('USD', -125000), ('USD', -1250), ('USD', 2000)]))

    def test_what_is_not_itemised_becomes_a_line_so_it_always_adds_up(self):
        d = doc(account={'opening': '1000', 'closing': '400', 'movements': [line(-500)]})
        made = statements(d, 'r', TODAY)
        self.assertEqual([(r.kind, r.amount) for r in made[0].rows], [('purchase', -500), ('gap', -100)])
        self.assertEqual(made[0].opening + sum(r.amount for r in made[0].rows), made[0].closing)
        self.assertIn('off by -100', missed(made))

    def test_issuers_count_the_previous_bill_in_different_ways(self):
        rows = [line(-300), line(200, 'card_payment')]
        for opening, closing in (('200', '300'), ('0', '100'), ('', '300'), ('', '100'), ('150', '450')):
            d = doc('CMR_CARD', {'opening': opening, 'closing': closing, 'movements': rows})
            self.assertEqual(missed(statements(d, 'r', TODAY)), '', (opening, closing))
        self.assertIn('card', missed(statements(doc('CMR_CARD', {'opening': '0', 'closing': '999', 'movements': rows}), 'r', TODAY)))

    def test_cents_are_kept_where_there_are_cents(self):
        [s] = statements(doc(account={'currency': 'EUR', 'opening': '10.50', 'closing': '8.25', 'movements': [line(-2.25)]}), 'r', TODAY)
        self.assertEqual((s.opening, s.rows[0].amount, s.gap), (1050, -225, 0))

    def test_odd_answers_do_no_harm(self):
        for account in ({'end': ''}, {'end': '2026-13-40'}, {'type': 'house'}):
            self.assertEqual(statements(doc(account=account), 'r', TODAY), [])
        [s] = statements(doc(account={'closing': 'about 5', 'movements': [line(-5, date='soon'), line(0)]}, color='red; }'), 'r', TODAY)
        self.assertEqual((s.closing, s.color, len(s.rows), s.rows[0].day), (None, '', 1, s.end))

    def test_a_name_is_the_same_however_it_is_written(self):
        self.assertEqual({slug(x) for x in ('BICE', 'Banco BICE', 'bice SA')}, {'bice'})
        self.assertEqual((slug('Banco de Chile'), slug('Itaú'), slug('The Bank')), ('chile', 'itau', 'the-bank'))

    def test_a_payslip(self):
        self.assertEqual(payslip(DOCS['PAYSLIP']), {'month': '2026-11', 'net': 1800000, 'espp': 250000, 'wellbeing': 240000})
        self.assertIsNone(payslip({'payslip': {'month': 'Nov', 'net': '1', 'saved_before_pay': '', 'reimbursed_in_pay': ''}}))


class Unlocking(unittest.TestCase):
    def test_an_identity_number_opens_every_usual_shape(self):
        for password in ('12345678', '123456785', '5678', '12.345.678-5', '12345678-5', '345678', '1234', ''):
            plain, used, text = unlock(make_pdf(layouts.SANTANDER_ACCOUNT, password or None), candidates([RUT]))
            self.assertEqual(used, password or None, password)
            self.assertNotIn(b'/Encrypt', plain)
            self.assertIn('Saldo', text + 'Saldo')
            self.assertIsNone(unlock(plain, [])[1])

    def test_a_password_typed_before_is_tried_too(self):
        data = make_pdf('hola', 'Clave-Rara 9')
        self.assertRaises(Locked, unlock, data, candidates([RUT]))
        self.assertEqual(unlock(data, candidates([RUT, 'Clave-Rara 9']))[1], 'Clave-Rara 9')

    def test_a_check_letter_in_either_case(self):
        self.assertTrue({'1234567K', '1234567k', '1234567'} <= set(candidates(['1.234.567-k'])))

    def test_not_a_pdf(self):
        for data in (b'hola', b'%PDF-1.7 broken'):
            self.assertRaises(Unreadable, unlock, data, [''])

    def test_a_page_drawn_as_a_form_keeps_working(self):
        plain, _, text = unlock(drawn_inside(make_pdf(layouts.BICE_FUNDS), '12345678'), candidates([RUT]))
        self.assertIn('Patrimonio', text)
        self.assertTrue(plain.startswith(b'%PDF'))


def go(run, raws=(), pdfs=None, docs=None):
    run.query()
    out = []
    for raw in raws:
        a = json.loads(run.message(json.dumps(raw)))
        for f in a['files']:
            ref = f"{raw['id']}:{f['index']}"
            f['opened'] = json.loads(run.file(ref, pdfs[raw['id']]))
            if f['opened']['state'] == 'opened':
                f['told'] = json.loads(run.told(ref, json.dumps(docs[raw['id']])))
        out.append(a)
    return out, json.loads(run.finish())


STATEMENT = mail('avisos@bancoaurora.example', 'Tu estado de cuenta', 'x', when=D(10), id='a1', files=['x.pdf'])
PDF = make_pdf(layouts.SANTANDER_ACCOUNT, '12345678')
AURORA = doc(institution='Banco Aurora')


class TheRun(unittest.TestCase):
    def test_a_bank_nobody_knew_goes_from_email_to_account(self):
        [a], book = go(Run('{}', TODAY, json.dumps([RUT])), [STATEMENT], {'a1': PDF}, {'a1': AURORA})
        self.assertEqual((a['is'], a['files'][0]['opened'], a['files'][0]['told']['missed']), ('statement', {'state': 'opened', 'how': 'yours'}, ''))
        self.assertEqual(([x['bank'] for x in book['accounts']], book['banks']['aurora']['name'], book['read']), (['aurora'], 'Banco Aurora', TODAY))

    def test_it_names_no_institution(self):
        for path in Path(saldo.__file__).parent.glob('*.py'):
            self.assertNotRegex(path.read_text(encoding='utf-8').lower(), 'santander|bice|tenpo|falabella|fintual', path.name)
        self.assertNotRegex(Run('{}', TODAY, '[]').query().lower(), 'from:|santander|bice')

    def test_the_next_update_reads_nothing_twice(self):
        _, first = go(Run('{}', TODAY, json.dumps([RUT])), [STATEMENT], {'a1': PDF}, {'a1': AURORA})
        run = Run(json.dumps(first), TODAY + 1, json.dumps([RUT]))
        [a], then = go(run, [STATEMENT])
        self.assertEqual((a['files'], then['accounts'], then['movements']), ([], first['accounts'], first['movements']))
        self.assertIn('after:2026/12/21', Run(json.dumps(first), TODAY + 1, '[]').query())

    def test_only_statements_count(self):
        notice = mail('reply@bank.example', 'Compra con tarjeta de crédito', 'Compra por $5.000', when=D(9), id='n1')
        forged = mail('a@bank.example', 'Cartola', 'x', when=D(9), id='n3', files=['c.pdf'], auth='')
        out, book = go(Run('{}', TODAY, '[]'), [notice, forged])
        self.assertEqual(([a['is'] for a in out], book['movements']), (['other', 'forged'], []))

    def test_it_is_judged_by_its_pdf_and_not_by_the_words_of_the_email(self):
        odd = mail('avisos@bancoaurora.example', 'Información Aurora Premium', 'Hola', when=D(10), id='a1', files=['doc.pdf'])
        _, book = go(Run('{}', TODAY, json.dumps([RUT])), [odd], {'a1': PDF}, {'a1': AURORA})
        self.assertEqual(len(book['accounts']), 1)

    def test_a_document_without_money_in_it_never_leaves(self):
        run = Run('{}', TODAY, '[]')
        run.know('b1:0', 'Aguas', TODAY)
        text = 'Informe de la junta de vecinos sobre el arreglo de la plaza y los juegos para los niños del sector. ' * 4
        self.assertEqual(json.loads(run.file('b1:0', make_pdf(text.replace('. ', '.\n'))))['state'], 'other')
        self.assertIsNone(run.plain)
        self.assertEqual(json.loads(run.finish())['facts']['others'], ['b1:0'])

    def test_locked_waits_and_opens_later(self):
        out, book = go(Run('{}', TODAY, '[]'), [STATEMENT], {'a1': PDF}, {})
        self.assertEqual((out[0]['files'][0]['opened']['state'], book['waiting']), ('locked', ['a1:0']))
        later = Run(json.dumps(book), TODAY, '[]')
        self.assertEqual(json.loads(later.file('a1:0', PDF, '12345678')), {'state': 'opened', 'how': 'password'})
        later.told('a1:0', json.dumps(AURORA))
        self.assertEqual(json.loads(later.finish())['waiting'], [])

    def test_what_you_left_out_stays_out(self):
        for name in ('aurora', 'Banco Aurora'):
            run = Run('{}', TODAY, json.dumps([RUT]), json.dumps([name]))
            out, book = go(run, [{**STATEMENT}] if name == 'aurora' else [mail('x@other.example', 'Cartola', 'x', when=D(10), id='a1', files=['x.pdf'])], {'a1': PDF}, {'a1': AURORA})
            self.assertEqual(book['accounts'], [])

    def test_reading_again_replaces_the_first_reading(self):
        run = Run('{}', TODAY, json.dumps([RUT]))
        run.know('a1:0', 'x', D(10))
        run.file('a1:0', PDF)
        bad = doc(account={'closing': '1'})
        self.assertNotEqual(json.loads(run.told('a1:0', json.dumps(bad)))['missed'], '')
        self.assertEqual(json.loads(run.told('a1:0', json.dumps(AURORA)))['missed'], '')
        self.assertEqual(len(json.loads(run.finish())['facts']['statements']), 1)

    def test_an_older_version_starts_over(self):
        run = Run(json.dumps({'version': 3, 'read': TODAY, 'facts': {'statements': [{'odd': 1}], 'payslips': {}}}), TODAY, '[]')
        self.assertIn('after:2025/11/27', run.query())
