"""An invented Gmail mailbox for the browser tests. Run: node saldo/tests/make-mailbox.mjs"""
import base64
import json
import layouts as L
from mails import RUT, RUT_DOTS, day, mail
from test_statements import make_pdf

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
alerts = [
    ('info@mercadopago.cl', 'Pago aprobado en TIENDA UNO', 'Pagaste $ 45.990 Santander Crédito **** 0000', D(2)),
    ('info@mercadopago.cl', 'Pago aprobado en &lt;img src=x onerror=alert(1)&gt;', 'Pagaste $ 7.500 Santander Crédito **** 0000', D(23)),
    ('mensajeria@santander.cl', 'Comprobante Transferencia de fondos',
     f'Monto transferido $ 20.000 Datos de origen Tipo de cuenta Cuenta Corriente Nº de cuenta 0-000-11-22334-4 RUT {RUT_DOTS} Datos de destino Nombre ANA RUT {RUT_DOTS} Banco Banco BICE Tipo de cuenta Cuenta Corriente Nº de cuenta 1234567', D(15)),
    ('reply@info.bice.cl', 'Confirmación del pago de tarjeta de crédito',
     'Pagaste tu tarjeta de crédito por: Monto $30.000 Datos del pago Tipo de tarjeta Visa Signature Número de tarjeta **** 7070 Cupo Nacional Medio de pago Cuenta corriente N° 01234567 Operación 16 dic 2026 - 10:22 h', D(16)),
    ('reply@info.bice.cl', 'Hicimos la transferencia', 'Monto $5.000 Cuenta de origen Tipo de cuenta CUENTA CORRIENTE Número de cuenta 1234567 Cuenta de destino Nombre Fintual RUT 76.000.000-0 Banco Fintual Tipo de cuenta CUENTA VISTA Número de cuenta 12345678 Operación 17 dic 2026 - 10:00 h', D(17)),
    ('biceinversiones@info.bice.cl', 'Confirmación de aporte', 'Invertiste $10.000 Pesos Chilenos 60,1 cuotas compradas a $1.584,1301 Fecha solicitud de aporte: 18-12-2026 - 09:00 horas.', D(18)),
    ('no-reply@tenpo.cl', 'Aumento de cupo exitoso', 'Nuevo cupo: $2500000 Cupo anterior: $1500000 Fecha: 22-12-2026', D(22)),
]


def make():
    messages, files = [], {}
    for i, (sender, subject, body, when, layout, key) in enumerate(statements):
        id = f'5a{i:06x}'
        messages.append(mail(sender, subject, body, when=when, id=id, files=['estado.pdf']))
        files[id] = base64.urlsafe_b64encode(make_pdf(layout, key, 'AES-128' if 'chile' in sender else 'RC4-128')).decode()
    for i, (sender, subject, body, when) in enumerate(alerts):
        messages.append(mail(sender, subject, body, when=when, id=f'a1{i:06x}'))
    messages.append(mail('mensajeria@santander.cl', 'Comprobante Transferencia de fondos', 'Monto transferido $ 9.999.999', when=D(20), id='f0000001',
                         auth='mx.google.com; dmarc=fail header.from=santander.cl'))
    # A second Tenpo card, and a purchase that does not say which of the two paid.
    old = L.TENPO_CARD.replace('1111', '3333').replace('2222', '4444')
    for a, b in (('20/12/2026', '20/11/2026'), ('21/11/2026', '21/10/2026'), ('18/12/2026', '18/11/2026'), ('05/01/2027', '05/12/2026')):
        old = old.replace(a, b)
    extra = [mail('no-reply@tenpo.cl', 'Estado de cuenta-Tarjeta de Crédito', 'tu RUT (sin dígito verificador)', when=D(21, 11), id='e0000001', files=['estado.pdf']),
             mail('no-reply@tenpo.cl', 'Comprobante de compra con tu tarjeta de crédito', 'Monto transacción: $10.000 Comercio: PANADERIA Cuotas: 1 Fecha: 27-12-2026', when=D(27), id='e0000002')]
    files['e0000001'] = base64.urlsafe_b64encode(make_pdf(old, BODY, 'RC4-128')).decode()
    # Added by hand: a payslip whose net pay is one of the deposits, and a statement that does not name its bank.
    files['payslip'] = base64.urlsafe_b64encode(make_pdf(L.PAYSLIP.replace('1.800.000', '1.250.000'))).decode()
    files['nameless'] = base64.urlsafe_b64encode(make_pdf(L.SANTANDER_CARD.replace('0000', '7070'))).decode()
    return json.dumps({'extra': extra, 'rut': RUT, 'messages': messages, 'files': files}, ensure_ascii=False)
