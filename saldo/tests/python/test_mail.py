import unittest
from mails import mail, day
from saldo.mail import parse_message
from saldo.text import clean, flat


class Text(unittest.TestCase):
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
        real = 'mx.google.com; dmarc=pass header.from=santander.cl'
        for sender in ('a@santander.cl.evil.example', 'a@mi-santander.cl', 'a@santander.com'):
            with self.subTest(sender):
                self.check(False, sender, real)

    def test_any_institution_can_be_genuine(self):
        self.check(True, 'avisos@bancoaurora.example')
        self.check(True, 'x@mail.bancoaurora.example', 'mx.google.com; dmarc=pass header.from=bancoaurora.example')
        self.check(False, 'x@aurora.com.ar', 'mx.google.com; dmarc=pass header.from=com.ar')

    def test_without_a_verdict_an_aligned_signature_is_enough(self):
        self.check(True, 'transferencias@bice.cl', 'mx.google.com; dkim=pass header.i=@bice.cl header.s=a; spf=none')

    def test_a_second_forged_header_is_ignored(self):
        raw = mail('mensajeria@santander.cl', 'Hola', 'x', auth='mx.google.com; dmarc=fail header.from=santander.cl')
        raw['payload']['headers'].append({'name': 'Authentication-Results', 'value': 'mx.google.com; dmarc=pass header.from=santander.cl'})
        self.assertFalse(parse_message(raw).genuine)


class Message(unittest.TestCase):
    def test_reads_the_parts_that_matter(self):
        m = parse_message(mail('mensajeria@santander.cl', 'Cartola', '<b>Hola</b> mundo', files=['cartola.PDF', 'foto.png']))
        self.assertEqual((m.domain, m.subject, m.text, m.day), ('santander.cl', 'Cartola', 'Hola mundo', day(2026, 12, 10)))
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
