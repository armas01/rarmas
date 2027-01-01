import json
import unittest
import layouts
from mails import RUT, day, mail
from saldo.run import VERSION, Run
from test_statements import make_pdf

TODAY = day(2026, 12, 24)
RULE = 'Usa como contraseña tu RUT sin guión ni dígito verificador.'
RECEIPT = ('info@mercadopago.cl', 'Pago aprobado en TIENDA UNO', 'Pagaste $ 45.990 Santander Crédito **** 0000')


def statement_mail(id='c1', when=day(2026, 12, 22)):
    return mail('mensajeria@santander.cl', 'Tarjetas Crédito Nacional Personas', RULE, when=when, id=id, files=['80_1.pdf'])


def go(run, raws, files=None, links='{}'):
    run.query()
    answers = [json.loads(run.message(json.dumps(r))) for r in raws]
    for a, r in zip(answers, raws):
        for f in a['files']:
            f['result'] = json.loads(run.file(r['id'], f['index'], (files or {}).get(r['id'], b'')))
    return answers, json.loads(run.finish(links))


CARD_PDF = make_pdf(layouts.SANTANDER_CARD, '12345678')


class TheRun(unittest.TestCase):
    def test_from_emails_to_accounts(self):
        answers, book = go(Run('{}', TODAY, RUT), [mail(*RECEIPT, when=day(2026, 12, 2), id='r1'), statement_mail()], {'c1': CARD_PDF})
        self.assertEqual(answers[1]['files'][0]['result']['state'], 'opened')
        [a] = book['accounts']
        self.assertEqual((a['key'], a['available'], a['basis']), ('santander:card:0000', 800000, 'statement'))
        self.assertEqual(book['joined'], 1)
        self.assertIn('TIENDA UNO', [m['shop'] for m in book['movements']])
        self.assertEqual(book['read'], TODAY)

    def test_running_again_changes_nothing(self):
        raws = [mail(*RECEIPT, when=day(2026, 12, 2), id='r1'), statement_mail()]
        _, first = go(Run('{}', TODAY, RUT), raws, {'c1': CARD_PDF})
        _, again = go(Run(json.dumps(first), TODAY, RUT), raws, {'c1': CARD_PDF})
        self.assertEqual(first, again)

    def test_a_later_run_builds_on_the_last(self):
        _, first = go(Run('{}', TODAY, RUT), [statement_mail()], {'c1': CARD_PDF})
        _, then = go(Run(json.dumps(first), TODAY + 2, RUT), [mail(*RECEIPT, when=TODAY + 1, id='r2')])
        self.assertEqual((then['accounts'][0]['available'], then['accounts'][0]['basis']), (800000, 'statement'))

    def test_a_rut_given_halfway_counts_for_the_emails_already_read(self):
        own = mail('mensajeria@santander.cl', 'Comprobante Transferencia de fondos', 'Monto transferido $ 28.000 Datos de origen Tipo de cuenta Cuenta Corriente Nº de cuenta 0-000-11-22334-4 '
                   'Datos de destino Nombre ANA RUT 12.345.678-5 Banco Banco BICE Tipo de cuenta Cuenta Corriente Nº de cuenta 1234567', id='t1')
        run = Run('{}', TODAY, '')
        run.message(json.dumps(own))
        run.rut = RUT
        self.assertEqual([m['amount'] for m in json.loads(run.finish('{}'))['movements']], [28000, -28000])

    def test_after_a_run_without_rut_the_next_one_with_it_reads_everything_again(self):
        _, first = go(Run('{}', TODAY, ''), [])
        self.assertIn('after:2026/12/17', Run(json.dumps(first), TODAY, '').query())
        self.assertIn('after:2025/11/23', Run(json.dumps(first), TODAY, RUT).query())

    def test_an_answer_does_not_count_as_reading_with_the_rut(self):
        _, first = go(Run('{}', TODAY, ''), [])
        answered = json.loads(Run(json.dumps(first), TODAY, RUT).finish('{"a:card:1": "different"}'))
        self.assertIn('after:2025/11/23', Run(json.dumps(answered), TODAY, RUT).query())

    def test_answers_are_remembered(self):
        _, first = go(Run('{}', TODAY, RUT), [], links='{"a:card:1": "different"}')
        self.assertEqual(json.loads(Run(json.dumps(first), TODAY, RUT).finish('{}'))['links'], {'a:card:1': 'different'})


class Fintual(unittest.TestCase):
    def test_its_certificates_are_read_and_an_unknown_email_is_said(self):
        run = Run('{}', TODAY, RUT)
        self.assertRegex(run.query(), r'\{[^}]*subject:cartola[^}]*from:fintual\.cl from:fintual\.com\}')
        say = lambda subject: json.loads(run.message(json.dumps(mail('hola@fintual.com', subject, 'Hola', when=TODAY))))['is']
        self.assertEqual([say(x) for x in ('Recibimos tu depósito', 'Invertimos tu plata en Viaje', 'Tus dólares generaron intereses', 'Algo distinto')], ['other', 'other', 'other', 'new'])
        raws = [mail('hola@fintual.com', f'Certificado de {x}', 'Te envío el certificado que pediste.', when=TODAY, id=id, files=['c.pdf']) for id, x in (('c1', 'Inversión'), ('c2', 'Transacciones'))]
        answers, book = go(Run('{}', TODAY, RUT), raws, {'c1': make_pdf(layouts.FINTUAL_VALUE), 'c2': make_pdf(layouts.FINTUAL_MOVES)})
        self.assertEqual([a['files'][0]['result']['state'] for a in answers], ['opened', 'opened'])
        [a] = book['accounts']
        self.assertEqual((a['key'], a['balance'], a['put_in'], a['gain']), ('fintual:investment:', 1260600, 910000, 350600))


class Files(unittest.TestCase):
    def test_one_locked_file_does_not_stop_the_others(self):
        other = make_pdf(layouts.SANTANDER_CARD.replace('0000', '7777'), 'something-else')
        run = Run('{}', TODAY, RUT)
        answers, book = go(run, [statement_mail(), statement_mail('c2')], {'c1': CARD_PDF, 'c2': other})
        self.assertEqual([a['files'][0]['result']['state'] for a in answers], ['opened', 'locked'])
        self.assertEqual((len(book['accounts']), book['waiting']), (1, ['c2:0']))
        # Later, in another run, with the password typed in.
        run = Run(json.dumps(book), TODAY, RUT)
        self.assertEqual(json.loads(run.file('c2', 0, other, 'something-else'))['state'], 'opened')
        book = json.loads(run.finish('{}'))
        self.assertEqual((len(book['accounts']), book['waiting']), (2, []))

    def test_once_opened_with_a_typed_password_it_stays_open(self):
        other = make_pdf(layouts.SANTANDER_CARD, 'something-else')
        run = Run('{}', TODAY, RUT)
        go(run, [statement_mail()], {'c1': other})
        run.file('c1', 0, other, 'something-else')
        answers, again = go(Run(run.finish('{}'), TODAY, RUT), [statement_mail()], {'c1': other})
        self.assertEqual((answers[0]['files'][0]['result']['state'], again['waiting'], len(again['accounts'])), ('opened', [], 1))

    def test_without_a_rut_it_asks_for_it(self):
        answers, _ = go(Run('{}', TODAY, ''), [statement_mail()], {'c1': CARD_PDF})
        self.assertEqual(answers[0]['files'][0]['result']['state'], 'rut')

    def test_damaged_and_unknown_files_say_which(self):
        answers, book = go(Run('{}', TODAY, RUT), [statement_mail(), statement_mail('c2')], {'c1': b'junk', 'c2': make_pdf('Una cartola nueva', '12345678')})
        self.assertEqual([a['files'][0]['result']['state'] for a in answers], ['unreadable', 'unknown'])
        self.assertEqual(book['accounts'], [])

    def test_the_rut_is_never_in_the_result(self):
        _, book = go(Run('{}', TODAY, RUT), [statement_mail()], {'c1': CARD_PDF})
        self.assertNotIn('12345678', json.dumps(book))


class ByHand(unittest.TestCase):
    """PDFs you add yourself: a statement your bank does not email, or a payslip."""

    def add(self, run, data, id='ab12', bank=''):
        run.know(f'{id}:0', bank, TODAY, True)
        return json.loads(run.file(id, 0, data))

    def test_a_payslip(self):
        run = Run('{}', TODAY, RUT)
        self.assertEqual(self.add(run, make_pdf(layouts.PAYSLIP))['type'], 'payslip')
        self.add(run, make_pdf(layouts.PAYSLIP + '\n '), 'cd34')  # the same one, downloaded twice
        [slip] = json.loads(run.finish('{}'))['facts']['payslips'].values()
        self.assertEqual({k: slip[k] for k in ('month', 'net', 'espp', 'wellbeing', 'employer')},
                         {'month': '2026-11', 'net': 1800000, 'espp': 250000, 'wellbeing': 240000, 'employer': 'Empresa Inventada SpA'})

    def test_a_payslip_without_the_extras(self):
        run = Run('{}', TODAY, RUT)
        self.add(run, make_pdf('\n'.join(l for l in layouts.PAYSLIP.replace('Wellbeing Gimnasio', 'Bono').splitlines()).replace('Espp B', 'Prestamo')))
        [slip] = json.loads(run.finish('{}'))['facts']['payslips'].values()
        self.assertEqual((slip['espp'], slip['wellbeing']), (0, 0))

    def test_a_statement_finds_its_bank_or_asks(self):
        run = Run('{}', TODAY, RUT)
        self.assertEqual(self.add(run, make_pdf(layouts.SANTANDER_CARD + '\nBanco Santander-Chile'))['state'], 'opened')
        nameless = make_pdf(layouts.SANTANDER_CARD.replace('0000', '7777'))
        self.assertEqual(self.add(run, nameless, 'cd34')['state'], 'bank')
        self.assertEqual(self.add(run, nameless, 'cd34', 'bice')['bank'], 'bice')
        self.assertEqual({a['key'] for a in json.loads(run.finish('{}'))['accounts']}, {'santander:card:0000', 'bice:card:7777'})

    def test_adding_one_does_not_count_as_reading_the_mail(self):
        run = Run('{}', TODAY, RUT)
        self.add(run, make_pdf(layouts.PAYSLIP))
        self.assertIn('after:2025/11/23', Run(run.finish('{}'), TODAY, RUT).query())

    def test_a_file_already_read_is_skipped(self):
        run = Run('{}', TODAY, RUT)
        data = make_pdf(layouts.PAYSLIP)
        self.add(run, data)
        self.assertEqual(self.add(Run(run.finish('{}'), TODAY, RUT), data)['state'], 'skipped')

    def test_the_same_file_twice_in_one_go(self):
        run, data = Run('{}', TODAY, RUT), make_pdf(layouts.PAYSLIP)
        self.assertEqual([self.add(run, data)['state'] for _ in range(2)], ['opened', 'skipped'])

    def test_it_says_what_opened_each_one(self):
        run = Run('{}', TODAY, RUT)
        answers, _ = go(run, [statement_mail()], {'c1': CARD_PDF})
        self.assertEqual((answers[0]['files'][0]['result']['with'], self.add(run, make_pdf(layouts.PAYSLIP))['with']), ('rut', 'nothing'))

    def test_something_else(self):
        self.assertEqual(self.add(Run('{}', TODAY, RUT), make_pdf('Una carta de BICE'))['state'], 'unknown')


class NewVersion(unittest.TestCase):
    def before(self):
        _, first = go(Run('{}', TODAY, RUT), [statement_mail()], {'c1': CARD_PDF})
        return json.dumps({**first, 'version': VERSION - 1})

    def test_an_answer_before_the_first_update_forgets_nothing(self):
        book = json.loads(Run(self.before(), TODAY, RUT).finish('{"a:card:1": "different"}'))
        self.assertEqual((len(book['accounts']), book['version']), (1, VERSION - 1))
        self.assertIn('after:2025/11/23', Run(json.dumps(book), TODAY, RUT).query())

    def test_the_first_update_starts_over(self):
        _, book = go(Run(self.before(), TODAY, RUT), [])
        self.assertEqual((book['accounts'], book['version']), ([], VERSION))


class LeftOut(unittest.TestCase):
    PREX = mail('no-reply@prexcard.cl', 'Estado de cuenta Prex', RULE, id='p1', files=['c.pdf'])

    def test_their_statements_are_not_opened(self):
        run = Run('{}', TODAY, RUT)
        for sender in ('no-reply@prexcard.cl', 'cartola@copecpay.cl', 'info@mercadopago.cl'):
            answer = json.loads(run.message(json.dumps(mail(sender, 'Cartola Mensual', RULE, files=['c.pdf']))))
            self.assertEqual((answer['is'], answer['files']), ('other', []))
        self.assertNotIn('from:prexcard.cl', run.query())
        self.assertNotIn('from:copecpay.cl', run.query())

    def test_a_receipt_still_names_the_shop_but_makes_no_account(self):
        run = Run('{}', TODAY, RUT)
        run.message(json.dumps(mail(*RECEIPT, when=TODAY, id='r1')))
        run.message(json.dumps(mail('info@mercadopago.cl', 'Pago aprobado en OTRA', 'Pagaste $ 1.000 Dinero disponible', when=TODAY, id='r2')))
        run.message(json.dumps(mail('info@mercadopago.cl', '¡Enviamos tu transferencia!', 'Ya enviamos tu transferencia de $ 2.300 Datos del beneficiario Nombre: Ana Entidad: BICE Número de cuenta: 11223344', when=TODAY, id='r3')))
        book = json.loads(run.finish('{}'))
        self.assertEqual([a['key'] for a in book['accounts']], ['santander:card:0000'])
        self.assertEqual([m['shop'] for m in book['movements']], ['TIENDA UNO'])

    def test_what_earlier_updates_saved_goes_too(self):
        from saldo.model import pack
        from saldo.statements import read_statement
        from saldo.mail import parse_message
        s = read_statement(layouts.PREX_ACCOUNT.splitlines(), parse_message(self.PREX))
        s.ref = 'p1:0'
        about = {'bank': 'copec', 'domain': '', 'subject': '', 'day': 1, 'rule': 'body'}
        before = {'version': VERSION, 'read': TODAY, 'links': {}, 'facts': {'movements': [], 'statements': [pack(s)], 'pending': {'k1:0': about}}}
        run = Run(json.dumps(before), TODAY, RUT)
        self.assertEqual(json.loads(run.file('k1', 0, b'%PDF'))['state'], 'skipped')
        run.know('k2:0', 'prex', 1)
        self.assertEqual(json.loads(run.file('k2', 0, b'%PDF'))['state'], 'skipped')
        book = json.loads(run.finish('{}'))
        self.assertEqual((book['accounts'], book['movements'], book['waiting']), ([], [], []))


class SavedBefore(unittest.TestCase):
    def test_a_saved_pdf_can_be_read_again_without_its_email(self):
        for password in ('12345678', '123456785', '5678'):
            run = Run('{}', TODAY, RUT)
            run.know('old:0', 'santander', day(2026, 12, 22))
            self.assertEqual(json.loads(run.file('old', 0, make_pdf(layouts.SANTANDER_CARD, password)))['state'], 'opened')
            self.assertEqual(len(json.loads(run.finish('{}'))['accounts']), 1)

    def test_what_the_email_said_is_not_replaced(self):
        run = Run('{}', TODAY, RUT)
        run.message(json.dumps(statement_mail()))
        run.know('c1:0', 'bice', 1)
        self.assertEqual(json.loads(run.file('c1', 0, CARD_PDF))['bank'], 'santander')


class Messages(unittest.TestCase):
    def test_gmail_is_asked_for_every_subject_that_can_be_read(self):
        import make_mailbox, test_alerts, re, inspect
        from saldo.text import clean
        words = {clean(w) for w in re.findall(r'subject:(\S+?)[}\s]', Run('{}', TODAY, RUT).query())}
        subjects = [x[1] for x in make_mailbox.statements + make_mailbox.alerts]
        subjects += ['Recibiste una transferencia', 'Hicimos la transferencia', 'Confirmación del pago de tarjeta de crédito', 'Aviso de Transferencia de Fondos', 'Pago Deuda Nacional TCR',
                     'Recibimos con éxito el pago de tu Tarjeta de Crédito', 'Compra con Tarjeta de Crédito', 'Transferencia entre productos', '¡Enviamos tu transferencia!']
        for subject in subjects:
            with self.subTest(subject):
                self.assertTrue(words & set(re.findall(r'\w+', clean(subject))))

    def test_one_odd_email_does_not_stop_the_run(self):
        run = Run('{}', TODAY, RUT)
        odd = mail('info@mercadopago.cl', 'Pago aprobado en X', 'Pagaste US$ ' + '9' * 6000 + ',10 Dinero disponible')
        self.assertIn(json.loads(run.message(json.dumps(odd)))['is'], ('other', 'alert'))
        self.assertTrue(json.loads(run.finish('{}')))

    def test_forged_and_unrelated_messages_are_told_apart(self):
        run = Run('{}', TODAY, RUT)
        forged = mail(*RECEIPT, id='f1', auth='mx.google.com; dmarc=fail header.from=mercadopago.cl')
        other = mail('estudios@info.bice.cl', 'Yearbook 2027', 'Acciones', id='o1', files=['yearbook.pdf'])
        self.assertEqual([json.loads(run.message(json.dumps(r)))['is'] for r in (forged, other, {'id': 'x'}, statement_mail())], ['forged', 'other', 'other', 'statement'])
        self.assertEqual(json.loads(run.message(json.dumps(other)))['files'], [])

    def test_what_to_ask_gmail(self):
        q = Run('{}', TODAY, RUT).query()
        self.assertIn('after:2025/11/23', q)
        for word in ('from:santander.cl', 'from:tenpo.cl', 'subject:cartola', 'subject:pago'):
            self.assertIn(word, q)
        self.assertIn('after:2026/12/17', Run(json.dumps({'version': VERSION, 'read': TODAY}), TODAY, RUT).query())

    def test_an_old_format_starts_over(self):
        self.assertIn('after:2025/11/23', Run(json.dumps({'version': 0, 'read': TODAY}), TODAY, RUT).query())
