"""An invented Gmail mailbox for the browser tests. Run: node saldo/tests/make-mailbox.mjs"""
import base64
import json
from pathlib import Path
import layouts as L
from docs import as_template
from mails import RUT, RUT_DOTS, day, mail
from pdfs import make_pdf

BODY, FULL = RUT[:-1], RUT
D = lambda d, m=12: day(2026, m, d)
SIN = 'Usa como contraseña tu RUT sin guión ni dígito verificador.'
statements = [
    ('mensajeria@santander.cl', 'Tarjetas Crédito Nacional Personas', SIN, D(22), L.SANTANDER_CARD, BODY),
    ('mensajeria@santander.cl', 'Cuenta Corriente Persona', SIN, D(10), L.SANTANDER_ACCOUNT, BODY),
    ('mensajeria@santander.cl', 'Cuenta Corriente Persona', SIN, D(7), L.SANTANDER_FOREIGN, BODY),
    ('enviodigital@bancochile.cl', 'Cartola Cuenta Corriente', 'los 4 últimos dígitos de tu Rut (sin dígito verificador).', D(5), L.CHILE_ACCOUNT, BODY[-4:]),
    ('enviodigital@bancochile.cl', 'Cartola Línea de Crédito Mensual', 'los 4 últimos dígitos de tu Rut (sin dígito verificador).', D(5), L.CHILE_LINE, BODY[-4:]),
    ('enviodigital@bancochile.cl', 'Estado de Cuenta Tarjeta de Crédito', 'los 4 últimos dígitos de tu Rut (sin dígito verificador).', D(24), L.CHILE_CARD, BODY[-4:]),
    ('enviodigital@bancochile.cl', 'Estado de Cuenta Tarjeta de Crédito', 'los 4 últimos dígitos de tu Rut (sin dígito verificador).', D(24, 11),
     L.CHILE_CARD.replace('0000', '9090').replace('23/12/2026', '23/11/2026').replace('24/11/2026', '24/10/2026').replace('25/11/26', '25/10/26'), BODY[-4:]),
    ('reply@info.bice.cl', 'Tu Cartola de Cuenta Corriente Banco BICE', 'una contrasena que corresponde a tu rut, sin puntos ni guion.', D(10), L.BICE_ACCOUNT, FULL),
    ('no-reply@tenpo.cl', 'Estado de cuenta-Tarjeta de Crédito', 'tu RUT (sin dígito verificador)', D(21), L.TENPO_CARD, BODY),
    ('EstadodeCuenta@cmr.cl', 'Información CMR Mastercard Premium Vencimiento 10 Noviembre 2026', 'tu RUT sin puntos y sin el dígito verificador.', D(28, 10), L.CMR_CARD, BODY),
    ('cartola@copecpay.cl', 'Cartola Mensual', 'tu Rut sin guión ni dígito verificador.', D(3), L.COPEC_ACCOUNT, BODY),
    ('no-reply@prexcard.cl', 'Estado de cuenta Prex', 'tu RUT como clave, sin guión ni dígito verificador.', D(8), L.PREX_ACCOUNT, 'otra-clave'),
    ('no-reply@tenpo.cl', 'Este es tu estado de cuenta en Tenpo', 'tu RUT (sin dígito verificador)', D(8), L.TENPO_ACCOUNT, 'otra-clave'),
    ('biceinversiones@info.bice.cl', 'Cartola Mensual BICE Inversiones', 'tu rut sin puntos ni digito verificador.', D(11), L.BICE_FUNDS, BODY),
]
notices = [
    ('info@mercadopago.cl', 'Pago aprobado en TIENDA UNO', 'Pagaste $ 45.990 con tu tarjeta de crédito', D(2)),
    ('reply@info.bice.cl', 'Hicimos la transferencia', 'Monto $5.000 desde tu cuenta corriente', D(17)),
]
# What shops email. Only found by the amount of a purchase.
receipts = [
    ('pedidos@tiendauno.cl', 'Tu pedido 1001 está confirmado', '<h2>Tu pedido</h2><p>Lámpara de mesa</p><p>Cantidad: 1</p><p>$30.000</p><p>Ampolleta cálida</p><p>Cantidad: 2</p><p>$12.000</p><p>Subtotal $42.000</p><p>Envío $3.990</p><p>Total $45.990</p>', D(2)),
    ('ofertas@otra.cl', 'Zapatillas', '<p>Zapatillas desde $45.990</p>', D(3)),
    ('pedidos@falsa.cl', 'Tu pedido', '<p>Otra cosa</p><p>$45.990</p><p>Total</p><p>$45.990</p>', D(2)),
]
# A layout nobody has seen before, a bill from a sender that is not an institution, and a market report from one that is.
AURORA = '\n'.join(['BANCO AURORA DEL SUR', 'ESTADO DE CUENTA   CUENTA VISTA DIGITAL', 'Titular: Ana Soto Prueba      N cuenta 00-123-98765', 'Periodo: 01/11/2026 - 30/11/2026', 'Saldo inicial      250.000',
                    'Fecha   Detalle                         Cargo        Abono       Saldo', '03/11   COMPRA JUMBO BILBAO             45.300                   204.700', '07/11   TRANSFERENCIA DE PEDRO ROJAS                 80.000      284.700',
                    '15/11   PAGO TARJETA CREDITO            100.000                  184.700', '30/11   INTERESES GANADOS                            312         185.012', 'Saldo final        185.012'])
BILL = '\n'.join(['EMPRESA DE AGUAS INVENTADA', 'Boleta electronica por suministro de agua potable y alcantarillado', 'Consumo del periodo en metros cubicos 14', 'Direccion del servicio Calle Inventada 123 Santiago', 'Gracias por preferirnos. Recuerde cuidar el agua en verano, cada gota es importante para todos los vecinos del sector'] * 2)

REPORT = '\n'.join(['YEARBOOK 2027 ACCIONES CHILENAS', 'Depositos, patrimonio y balance de la banca'] + ['Empresa inventada    12.345    67,8'] * 20)


def make():
    answers = json.loads(Path(__file__).with_name('answers.json').read_text(encoding='utf-8'))
    names = {getattr(L, n): n for n in dir(L) if n.isupper() and isinstance(getattr(L, n), str)}
    messages, files, told = [], {}, {}

    def put(id, layout, doc, key=None, algorithm='RC4-128'):
        files[id] = base64.urlsafe_b64encode(make_pdf(f'{layout}\nzq{id}qz', key, algorithm, title=f'zq{id}qz')).decode()
        if doc and doc['accounts']:
            told[f'zq{id}qz'] = as_template(doc)

    def changed(name, *pairs):
        text = json.dumps(answers[name], ensure_ascii=False)
        for a, b in pairs:
            text = text.replace(a, b)
        return json.loads(text)

    for i, (sender, subject, body, when, layout, key) in enumerate(statements):
        id = f'5a{i:06x}'
        name = names.get(layout)
        # Tenpo's card comes in a file without an extension.
        messages.append(mail(sender, subject, body, when=when, id=id, files=['Estado de cuenta' if layout is L.TENPO_CARD else 'estado.pdf']))
        doc = answers[name] if name else changed('CHILE_CARD', ('"ending": "0000"', '"ending": "9090"'), ('2026-12-23', '2026-11-23'), ('2026-11-24', '2026-10-24'), ('2026-11-25', '2026-10-25'))
        put(id, layout, doc, key, 'AES-128' if 'chile' in sender else 'RC4-128')
    messages.append(mail('avisos@tenpo.cl', 'Tu estado de cuenta de noviembre', 'Ábrelo con tu número de identidad.', when=D(4), id='b0000001', files=['aurora.pdf']))
    line = lambda date, text, amount, kind, category='Unclear': {'date': date, 'text': text, 'name': text, 'amount': amount, 'whole': abs(amount), 'kind': kind, 'category': category}
    put('b0000001', AURORA, {**answers['SANTANDER_ACCOUNT'], 'institution': 'Banco Aurora', 'color': '#7a1fa2', 'accounts': [{
        **{k: '' for k in answers['SANTANDER_ACCOUNT']['accounts'][0]}, 'type': 'sight', 'product': 'Cuenta Vista Digital', 'ending': '8765', 'other_endings': [], 'currency': 'CLP', 'start': '2026-11-01', 'end': '2026-11-30',
        'opening': '250000', 'closing': '185012', 'movements': [line('2026-11-03', 'Jumbo Bilbao', -45300, 'purchase', 'Groceries'), line('2026-11-07', 'Pedro Rojas', 80000, 'transfer'),
                                                                line('2026-11-15', 'Pago tarjeta', -100000, 'card_payment'), line('2026-11-30', 'Intereses', 312, 'interest', 'Fees')]}]}, BODY)
    messages.append(mail('boletas@aguas.example', 'Tu estado de cuenta del agua', 'Adjuntamos tu boleta.', when=D(6), id='b0000002', files=['boleta.pdf']))
    put('b0000002', BILL, {'kind': 'other', 'institution': 'Aguas', 'color': '', 'accounts': [], 'payslip': answers['PAYSLIP']['payslip'] | {'month': '', 'net': ''}})
    messages.append(mail('estudios@info.bice.cl', 'Yearbook 2027 Acciones chilenas', 'Nuestra vision del mercado.', when=D(21), id='b0000003', files=['yearbook.pdf']))
    put('b0000003', REPORT, None)
    for i, (sender, subject, body, when) in enumerate(notices):
        messages.append(mail(sender, subject, body, when=when, id=f'a1{i:06x}'))
    messages.append(mail('mensajeria@santander.cl', 'Cartola', 'Tu cartola', when=D(20), id='f0000001', auth='mx.google.com; dmarc=fail header.from=santander.cl', files=['cartola.pdf']))
    # Fintual's two certificates, which only some tests send.
    for name, layout in (('fintual1', L.FINTUAL_VALUE), ('fintual2', L.FINTUAL_MOVES)):
        put(name, layout, None)
    extra = [mail('hola@fintual.com', subject, 'Te envío el certificado que pediste.', when=day(2027, 1, 1), id=name, files=['certificado.pdf'])
             for name, subject in (('fintual1', 'Certificado de Inversión'), ('fintual2', 'Certificado de Transacciones'))]
    # And the pension fund.
    put('uno1', L.UNO_MONTH, None, BODY)
    put('uno2', L.UNO_FOUR_MONTHS, None, BODY)
    pension = [mail('noreply@unoafp.cl', subject, 'Te invitamos a revisar tu ahorro.', when=when, id=name, files=['estado.pdf'])
               for name, subject, when in (('uno1', 'Ana, revisa tu Estado de Cuenta de UNO afp', D(9)), ('uno2', 'Cartola Cuatrimestral: conoce el detalle de tu ahorro', D(27, 10)))]
    # By hand or from Drive: a payslip whose net pay is one of the deposits, and a card statement that came by no email.
    put('payslip', L.PAYSLIP.replace('1.800.000', '1.250.000').replace('2.550.000', '2.000.000'), changed('PAYSLIP', ('1800000', '1250000')))
    put('byhand', L.SANTANDER_CARD.replace('0000', '7070'), changed('SANTANDER_CARD', ('"ending": "0000"', '"ending": "7070"'), ('"Santander"', '"Banco Lejano"'), ('WorldMember Visa', 'Visa Signature')))
    shops = [mail(sender, subject, body, when=when, id=f'e{i:07x}', auth='mx.google.com; dmarc=fail header.from=falsa.cl' if 'falsa' in sender else None)
             for i, (sender, subject, body, when) in enumerate(receipts)]
    return json.dumps({'receipts': shops, 'rut': RUT, 'messages': messages, 'files': files, 'told': told, 'extra': extra, 'pension': pension}, ensure_ascii=False)
