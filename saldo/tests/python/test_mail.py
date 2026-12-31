import unittest
from mails import mail, day
from saldo.mail import parse_message
from saldo.text import clean, flat, pesos, find_day


class Text(unittest.TestCase):
    def test_pesos_reads_every_way_the_banks_write_them(self):
        for text, value in {
            '$ 1.234.567': 1234567, '$2500000': 2500000, '$-99.999': -99999, '$ -999': -999,
            '47,000.00': 47000, '999.999,00': 999999, '1.234,56': 1235, '$999,999': 999999, '0': 0,
            'US$ 12,50': None, 'US$24.79': None, 'hola': None, '': None,
        }.items():
            with self.subTest(text):
                self.assertEqual(pesos(text), value)

    def test_find_day_reads_every_date_format(self):
        for text in ('el 26/12/2026', '26-12-2026', '26/12/26', '2026-12-26', '26 dic 2026 - 11:19 h', 'sábado 26 de diciembre de 2026'):
            with self.subTest(text):
                self.assertEqual(find_day(text), day(2026, 12, 26))
        self.assertIsNone(find_day('31/02/2026'))
        self.assertIsNone(find_day('sin fecha'))

    def test_flat_drops_code_and_keeps_words_apart(self):
        html = '<style>p{}</style><td>Monto</td><td>$&nbsp;1.000</td><script>x()</script>Informaci&oacute;n\u034f'
        self.assertEqual(flat(html), 'Monto $ 1.000 Información')

    def test_clean_keeps_positions(self):
        text = 'Cuenta de ORIGEN Ñuñoa Crédito'
        self.assertEqual(clean(text), 'cuenta de origen nunoa credito')
        self.assertEqual(len(clean(text)), len(text))


class HugeOrOdd(unittest.TestCase):
    def test_unclosed_code_does_not_take_for_ever(self):
        import time
        for piece in ('<!--', '<style', '<style>', '<a ', '<script>', '&lt;', '<'):
            with self.subTest(piece):
                start = time.perf_counter()
                flat(piece * 100_000)
                self.assertLess(time.perf_counter() - start, 2)

    def test_what_comes_before_unclosed_code_is_kept(self):
        self.assertEqual(flat('Monto $ 1.000 <!-- x'), 'Monto $ 1.000')
        self.assertEqual(flat('a < b y 3 > 2'), 'a < b y 3 > 2')
        self.assertEqual(flat('<STYLE>x</STYLE >uno<br/>dos'), 'uno dos')

    def test_an_absurd_amount_is_not_an_amount(self):
        self.assertIsNone(pesos('9' * 5000))


class Genuine(unittest.TestCase):
    def check(self, expected, sender='mensajeria@santander.cl', auth=None):
        self.assertIs(parse_message(mail(sender, 'Hola', 'x', auth=auth)).genuine, expected)

    def test_a_real_bank_passes(self):
        self.check(True)
        self.check(True, 'reply@info.bice.cl', 'mx.google.com; dmarc=pass header.from=bice.cl')

    def test_a_forged_sender_fails(self):
        self.check(False, auth='mx.google.com; dkim=pass header.i=@santander.cl; dmarc=fail (p=NONE) header.from=santander.cl')
        self.check(False, auth='')
        self.check(False, auth='evil.example; dmarc=pass header.from=santander.cl')
        self.check(False, auth='mx.google.com; dmarc=pass header.from=evil.example')
        self.check(False, auth='mx.google.com; spf=pass smtp.mailfrom=x@evil.example')

    def test_a_verdict_written_by_the_sender_is_ignored(self):
        for forged in ('spf=pass (google.com: domain of "dmarc=pass header.from=santander.cl"@evil.example designates 1.1.1.1) smtp.mailfrom="dmarc=pass header.from=santander.cl"@evil.example',
                       'spf=pass (a (nested) dmarc=pass header.from=santander.cl) smtp.mailfrom=x@evil.example', 'spf=pass smtp.mailfrom="; dmarc=pass header.from=santander.cl;"@evil.example'):
            with self.subTest(forged):
                self.check(False, auth=f'mx.google.com; {forged}; dmarc=fail (p=NONE) header.from=santander.cl')

    def test_a_look_alike_domain_fails(self):
        for sender in ('a@santander.cl.evil.example', 'a@mi-santander.cl', 'a@santander.com'):
            with self.subTest(sender):
                self.check(False, sender)

    def test_without_a_verdict_an_aligned_signature_is_enough(self):
        self.check(True, 'transferencias@bice.cl', 'mx.google.com; dkim=pass header.i=@bice.cl header.s=a; spf=none')

    def test_a_second_forged_header_is_ignored(self):
        raw = mail('mensajeria@santander.cl', 'Hola', 'x', auth='mx.google.com; dmarc=fail header.from=santander.cl')
        raw['payload']['headers'].append({'name': 'Authentication-Results', 'value': 'mx.google.com; dmarc=pass header.from=santander.cl'})
        self.assertFalse(parse_message(raw).genuine)


class Message(unittest.TestCase):
    def test_reads_the_parts_that_matter(self):
        m = parse_message(mail('mensajeria@santander.cl', 'Cartola', '<b>Hola</b> mundo', files=['cartola.PDF', 'foto.png']))
        self.assertEqual((m.bank, m.subject, m.text, m.day), ('santander', 'Cartola', 'Hola mundo', day(2026, 12, 10)))
        self.assertEqual([(f.index, f.name, f.attachment) for f in m.files], [(0, 'cartola.PDF', 'att0')])

    def test_a_pdf_without_extension_counts(self):
        raw = mail('no-reply@tenpo.cl', 'Estado', 'x', files=['Estado de cuenta'])
        raw['payload']['parts'][1]['mimeType'] = 'application/pdf'
        self.assertEqual(len(parse_message(raw).files), 1)

    def test_the_day_is_the_day_in_chile(self):
        raw = mail('no-reply@tenpo.cl', 'x', 'x')
        raw['internalDate'] = str((day(2026, 12, 27) * 86400 + 3600) * 1000)  # 01:00 UTC is still the 26th
        self.assertEqual(parse_message(raw).day, day(2026, 12, 26))

    def test_a_broken_message_does_not_stop_the_run(self):
        self.assertIsNone(parse_message({'id': 'a'}))
        self.assertIsNone(parse_message({'id': 'a', 'internalDate': 'x', 'payload': {}}))
