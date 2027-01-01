import unittest
from mails import RUT, RUT_DOTS, day, mail
from saldo.alerts import read_alert
from saldo.mail import parse_message

TENTH = day(2026, 12, 10)


def read(sender, subject, body, **kw):
    return read_alert(parse_message(mail(sender, subject, body, **kw)), RUT)


def short(moves):
    return [(m.bank, m.type, m.last4, m.kind, m.amount) for m in moves]


class Purchases(unittest.TestCase):
    def test_mercado_pago_receipt_names_the_card_that_paid(self):
        [m] = read('info@mercadopago.cl', 'Pago aprobado en TIENDA UNO',
                   '<p>Le compraste a TIENDA UNO</p>Tu pago fue aprobado <h1>Pagaste $ 45.990</h1>Santander Crédito **** 0000<p>1 cuota de $ 45.990</p>')
        self.assertEqual(short([m]), [('santander', 'card', '0000', 'purchase', -45990)])
        self.assertEqual((m.shop, m.day), ('TIENDA UNO', TENTH))

    def test_mercado_pago_in_instalments_keeps_the_whole_amount(self):
        [m] = read('info@mercadopago.cl', 'Pago aprobado en TIENDA', 'Pagaste $ 90.000 Santander Crédito **** 0000 3 cuotas de $ 30.000')
        self.assertEqual((m.amount, m.total), (-90000, 90000))

    def test_mercado_pago_paid_with_its_own_balance_or_a_debit_card(self):
        self.assertEqual(short(read('info@mercadopago.cl', 'Pago aprobado en X', 'Pagaste $ 1.000 Dinero disponible')), [('mercado', 'prepaid', '', 'purchase', -1000)])
        self.assertEqual(short(read('info@mercadopago.cl', 'Pago aprobado en X', 'Pagaste $ 1.000 Santander Débito **** 1111')), [('santander', 'checking', '', 'purchase', -1000)])

    def test_tenpo(self):
        [m] = read('no-reply@tenpo.cl', 'Comprobante de compra con tu tarjeta de crédito 🛍',
                   'La compra por $12.500 con tu tarjeta de crédito Tenpo fue exitosa. Monto transacción: $12.500 Comercio: CAFE *CAFE NORTE SANTIAGO CHL Cuotas: 1 Fecha: 08-12-2026 Hora: 19:01:00')
        self.assertEqual(short([m]), [('tenpo', 'card', '', 'purchase', -12500)])
        self.assertEqual((m.shop, m.day), ('CAFE *CAFE NORTE SANTIAGO CHL', day(2026, 12, 8)))

    def test_banco_de_chile(self):
        [m] = read('enviodigital@bancochile.cl', 'Compra con Tarjeta de Crédito',
                   'Te informamos que se ha realizado una compra por $6.500 con Tarjeta de Crédito ****0000 en LIBRERIA SUR el 09/12/2026 23:54. Revisa Saldos')
        self.assertEqual(short([m]), [('chile', 'card', '0000', 'purchase', -6500)])
        self.assertEqual((m.shop, m.day), ('LIBRERIA SUR', day(2026, 12, 9)))

    def test_a_purchase_in_dollars_is_never_pesos(self):
        [m] = read('enviodigital@bancochile.cl', 'Compra con Tarjeta de Crédito',
                   'se ha realizado una compra por US$12,50 con Tarjeta de Crédito ****0000 en SHOP el 09/12/2026 23:54.')
        self.assertEqual((m.currency, m.amount), ('USD', -1250))

    def test_a_declined_purchase_is_not_counted(self):
        self.assertEqual(read('no-reply@tenpo.cl', 'Compra rechazada con tu tarjeta de crédito', 'La compra por $12.500 fue rechazada'), [])
        self.assertEqual(read('info@mercadopago.cl', 'Tu pago fue rechazado en X', 'Pagaste $ 1.000'), [])


class Transfers(unittest.TestCase):
    def test_santander_to_someone_else(self):
        moves = read('mensajeria@santander.cl', 'Comprobante Transferencia de fondos',
                     f'Te enviamos el detalle de la transferencia realizada el 09/12/2026. <td>Monto transferido</td><td>$ 28.000</td> Datos de origen Tipo de cuenta Cuenta Corriente Nº de cuenta 0-000-11-22334-4 RUT {RUT_DOTS} Nombre ANA Datos de destino Nombre PEDRO RUT 9.999.999-3 Banco Banco Estado Tipo de cuenta Cuenta Vista Nº de cuenta 5-555-00-99999-9')
        self.assertEqual(short(moves), [('santander', 'checking', '3344', 'transfer', -28000)])
        self.assertEqual((moves[0].shop, moves[0].day), ('PEDRO', day(2026, 12, 9)))

    def test_santander_to_an_own_account_moves_both(self):
        moves = read('mensajeria@santander.cl', 'Comprobante Transferencia de fondos',
                     f'Monto transferido $ 28.000 Datos de origen Tipo de cuenta Cuenta Corriente Nº de cuenta 0-000-11-22334-4 RUT {RUT_DOTS} Datos de destino Nombre ANA RUT {RUT_DOTS} Banco Banco BICE Tipo de cuenta Cuenta Corriente Nº de cuenta 1234567')
        self.assertEqual(short(moves), [('santander', 'checking', '3344', 'transfer', -28000), ('bice', 'checking', '4567', 'transfer', 28000)])

    def test_paying_the_tenpo_card_by_transfer(self):
        moves = read('mensajeria@santander.cl', 'Comprobante Transferencia de fondos',
                     f'Monto transferido $ 12.500 Datos de origen Tipo de cuenta Cuenta Corriente Nº de cuenta 0-000-11-22334-4 RUT {RUT_DOTS} Datos de destino Nombre TARJETA DE CRÉDITO TENPO RUT {RUT_DOTS} Banco Tenpo Prepago Tipo de cuenta Cuenta Vista Nº de cuenta 5-555-12-34567-8')
        self.assertEqual(short(moves), [('santander', 'checking', '3344', 'payment', -12500), ('tenpo', 'card', '', 'payment', 12500)])

    def test_santander_between_products(self):
        moves = read('mensajeria@santander.cl', 'Transferencia entre productos',
                     'transferencia realizada entre productos con fecha 09/12/2026. Monto transferido $ 14.000 Datos de origen Tipo de cuenta: Cuenta Corriente Nº de cuenta: 0-000-11-22334-4 Datos de destino Tipo de cuenta: Tarjeta de Crédito Nº de cuenta: 8-000-00-11111-0')
        self.assertEqual(short(moves), [('santander', 'checking', '3344', 'payment', -14000), ('santander', 'card', '', 'payment', 14000)])

    def test_money_received_belongs_to_the_account_named_not_to_the_sender(self):
        body = 'Recibiste una transferencia por: Monto $4.200 Cuenta de origen Nombre Juana Soto Banco Banco BICE Cuenta de destino Banco Banco Santander Santiago Tipo de cuenta CUENTA CORRIENTE Número de cuenta 11223344 Mensaje Operación Número de operación 264000000 09 dic 2026 - 11:19 h'
        [m] = read('reply@info.bice.cl', 'Recibiste una transferencia', body)
        self.assertEqual(short([m]), [('santander', 'checking', '3344', 'credit', 4200)])
        self.assertEqual((m.shop, m.day), ('Juana Soto', day(2026, 12, 9)))

    def test_bice_sends(self):
        moves = read('reply@info.bice.cl', 'Hicimos la transferencia',
                     'Hicimos la transferencia que nos pediste por: Monto $1.000.000 Cuenta de origen Tipo de cuenta CUENTA CORRIENTE Número de cuenta 1234567 Cuenta de destino Nombre Comercio RUT 76.000.000-0 Banco Banco Itaú Tipo de cuenta CUENTA VISTA Número de cuenta 12345678 Email a@b.cl Mensaje Operación Número de operación 261000000 09 dic 2026 - 21:17 h Costo Total del Crédito de $300.594')
        self.assertEqual(short(moves), [('bice', 'checking', '4567', 'transfer', -1000000)])

    def test_money_sent_to_fintual_is_invested(self):
        for sender, subject, last4 in (('reply@info.bice.cl', 'Hicimos la transferencia', '4567'), ('mensajeria@santander.cl', 'Comprobante Transferencia de fondos', '4567')):
            [m] = read(sender, subject, 'Monto $ 90.000 Cuenta de origen Tipo de cuenta CUENTA CORRIENTE Número de cuenta 1234567 Cuenta de destino Nombre Fintual RUT 76.000.000-0 Banco Fintual Tipo de cuenta CUENTA VISTA Número de cuenta 12345678')
            self.assertEqual((m.kind, m.amount, m.last4, m.other), ('invest', -90000, last4, 'fintual'))

    def test_fintual_says_what_it_is_worth(self):
        for subject, body in (('Tu resumen de noviembre', 'Hola Ana. Saldo total $ 1.250.000 Este mes depositaste $ 90.000'),
                              ('Tu cartola mensual', 'El valor total de tus inversiones es de $1.250.000. Ganaste $10.000')):
            [m] = read('hola@fintual.com', subject, body)
            self.assertEqual((m.bank, m.type, m.kind, m.amount), ('fintual', 'investment', 'value', 1250000))

    def test_fintual_never_guesses(self):
        for subject, body in (('Invierte desde $1.000', 'Saldo total $ 1.250.000'), ('Tu resumen', 'Invierte desde $ 1.000'),
                              ('Tu resumen', 'Jubilación: saldo total $ 1.000.000 Viaje: saldo total $ 250.000'), ('Tu resumen', 'Saldo total US$ 1.250,00')):
            self.assertEqual(read('hola@fintual.com', subject, body), [], body)

    def test_a_deposit_confirmed_by_bice(self):
        [m] = read('biceinversiones@info.bice.cl', 'Confirmación de aporte', 'Tu dinero invertido. Invertiste $1.000.000 Pesos Chilenos 631,2613 cuotas compradas a $1.584,1301 Pesos Chilenos cada una. Fecha solicitud de aporte: 09-12-2026 - 09:00 horas.')
        self.assertEqual((m.bank, m.type, m.kind, m.amount, m.day), ('bice', 'investment', 'invest', 1000000, day(2026, 12, 9)))
        self.assertEqual(read('biceinversiones@info.bice.cl', 'Solicitud de aporte', 'Recibimos tu solicitud de aporte por $1.000.000 Pesos Chilenos.'), [])

    def test_bice_plain_notices_use_american_amounts(self):
        head = 'Comunico a Usted que se ha realizado '
        self.assertEqual(short(read('transferenciadefondos@bice.cl', 'Aviso de Transferencia de Fondos',
            head + 'un abono a la cuenta 1234567 del Banco BICE. Resultado de la transferencia : Realizado Titular de la Cuenta de Origen : ANA Banco de Origen : BANCO BICE Monto : $ 47,000.00 Fecha Abono : 09-12-2026')),
            [('bice', '', '4567', 'credit', 47000)])
        self.assertEqual(short(read('transferenciadefondos@bice.cl', 'Aviso de Transferencia de Fondos',
            head + 'el cargo de la transferencia a la cuenta 150009999 del Banco BICE. Resultado de la transferencia : Realizado Titular de la Cuenta de Abono : ANA Cuenta Abono : 1234567 Banco de Abono : Banco BICE Monto : $ 47,000.00 Fecha del Cargo : 09-12-2026')),
            [('bice', '', '9999', 'transfer', -47000)])

    def test_received_from_banco_de_chile_and_security(self):
        self.assertEqual(short(read('serviciodetransferencias@bancochile.cl', 'Aviso de transferencia de fondos',
            f'nuestro(a) cliente Luis Rojas ha efectuado una transferencia de fondos a tu cuenta con el siguiente detalle: Datos de cuenta Fecha 10/12/2026 Datos de destinatario Nombre y Apellido Ana Rut {RUT_DOTS} Banco Banco Santander Cuenta destino Cuenta Corriente 00-001-12233-44 Monto $5.400 Número de comprobante TEFMBCO2612 Casa Matriz: Santiago de Chile')),
            [('santander', 'checking', '3344', 'credit', 5400)])
        self.assertEqual(short(read('noresponder@bancosecurity.cl', 'Aviso de transferencia desde Banco Security',
            'Nuestro(a) cliente Luis Rojas le ha transferido fondos a su cuenta. Datos de Transferencia Monto: $ 6.100 Motivo: Regalo Cuenta de destino: 11223344 Banco: Santander Fecha y hora: 09/12/2026 10:13 hrs.')),
            [('santander', '', '3344', 'credit', 6100)])

    def test_mercado_pago_transfer_to_an_account_that_may_be_yours(self):
        moves = read('info@mercadopago.cl', '¡Enviamos tu transferencia!', 'Ya enviamos tu transferencia de $ 2.300 Datos del beneficiario Nombre y apellido: Ana Entidad: Santander Número de cuenta: 11223344 Si no hiciste')
        self.assertEqual([(m.bank, m.last4, m.amount, m.sure) for m in moves], [('mercado', '', -2300, True), ('santander', '3344', 2300, False)])


class CardsPaidAndLimits(unittest.TestCase):
    def test_santander(self):
        moves = read('mensajeria@santander.cl', 'Pago Deuda Nacional TCR',
                     'pago realizado con fecha 09/12/2026 Monto del pago: 425.300 ORIGEN Tipo de cuenta: Nº de Cuenta: 0-000-11-22334-4 DESTINO Tarjeta: WorldMember Visa LATAM Pass Nº de Tarjeta: **** **** **** 0000 Tipo de pago: facturado')
        self.assertEqual(short(moves), [('santander', 'checking', '3344', 'payment', -425300), ('santander', 'card', '0000', 'payment', 425300)])
        self.assertEqual(moves[1].product, 'WorldMember Visa LATAM Pass')

    def test_bice_in_pesos_and_dollars(self):
        body = 'Pagaste tu tarjeta de crédito por: Monto {} Datos del pago Tipo de tarjeta Visa Signature Número de tarjeta **** 0000 Cupo Nacional Medio de pago Cuenta corriente N° 01234567 Operación 09 dic 2026 - 10:22 h'
        moves = read('reply@info.bice.cl', 'Confirmación del pago de tarjeta de crédito', body.format('$566.600'))
        self.assertEqual(short(moves), [('bice', 'checking', '4567', 'payment', -566600), ('bice', 'card', '0000', 'payment', 566600)])
        self.assertEqual(moves[1].product, 'Visa Signature')
        [m] = read('reply@info.bice.cl', 'Confirmación del pago de tarjeta de crédito', body.format('US$24.79'))
        self.assertEqual((m.type, m.currency, m.amount), ('card', 'USD', 2479))

    def test_banco_de_chile(self):
        moves = read('serviciodetransferencias@bancochile.cl', 'Pago de Tarjeta de Crédito Nacional',
                     'se ha efectuado el pago de la tarjeta de crédito nacional en forma exitosa Origen Tipo de cuenta Cuenta Corriente N° de cuenta 00-100-22333-44 Destino Tipo de tarjeta Tarjeta de Crédito N° de tarjeta ************0000 Utilizado $0 Monto $11.900 Fecha y Hora: miércoles 09 de diciembre de 2026 23:17')
        self.assertEqual(short(moves), [('chile', 'checking', '3344', 'payment', -11900), ('chile', 'card', '0000', 'payment', 11900)])

    def test_tenpo(self):
        self.assertEqual(short(read('no-reply@tenpo.cl', 'Recibimos con éxito el pago de tu Tarjeta de Crédito', 'El pago que realizaste por $12.500 a tu tarjeta de crédito Tenpo fue exitoso. Monto transacción: $12.500 Fecha: 09-12-2026')),
                         [('tenpo', 'card', '', 'payment', 12500)])

    def test_a_new_limit(self):
        [m] = read('no-reply@tenpo.cl', 'Aumento de cupo exitoso', 'Tu Tarjeta de Crédito black tiene un nuevo cupo. Nuevo cupo: $2500000 Cupo anterior: $1500000 Aumento de cupo: $1000000 Fecha: 09-12-2026')
        self.assertEqual((m.kind, m.amount, m.type), ('limit', 2500000, 'card'))
        self.assertEqual(read('mensajeria@santander.cl', 'Aumento de cupo', 'Tu solicitud de Aumento de Cupo se ha realizado con éxito. $ 5.000.000'), [])


class Nothing(unittest.TestCase):
    def test_other_emails_say_nothing_about_money(self):
        for sender, subject, body in (
            ('santander@comunicaciones.santander.cl', 'Compra con 40% dcto. con tu tarjeta', 'Paga $ 10.000'),
            ('novedades@r.mercadopago.cl', 'Tap to Pay', 'Pagaste $ 1.000'),
            ('info@mercadopago.cl', 'Solicitud de reembolso en proceso', 'devolvió el pago de $ 9.000'),
            ('enviodigital@bancochile.cl', 'Cartola Cuenta Corriente', 'Adjunto $ 1.000'),
            ('no-reply@tenpo.cl', 'El pago automático de tu tarjeta está activo', 'Monto $ 5.000'),
        ):
            with self.subTest(subject):
                self.assertEqual(read(sender, subject, body), [])

    def test_a_forged_email_says_nothing(self):
        raw = mail('info@mercadopago.cl', 'Pago aprobado en X', 'Pagaste $ 1.000 Dinero disponible', auth='mx.google.com; dmarc=fail header.from=mercadopago.cl')
        self.assertEqual(read_alert(parse_message(raw), RUT), [])

    def test_a_missing_amount_says_nothing(self):
        self.assertEqual(read('info@mercadopago.cl', 'Pago aprobado en X', 'Santander Crédito **** 0000'), [])

    def test_code_in_a_shop_name_stays_text(self):
        [m] = read('info@mercadopago.cl', 'Pago aprobado en &lt;img src=x onerror=alert(1)&gt;', 'Pagaste $ 1.000 Dinero disponible')
        self.assertEqual(m.shop, '<img src=x onerror=alert(1)>')


class SomeoneElsesTransfer(unittest.TestCase):
    def test_a_payment_in_dollars_from_an_account_leaves_a_note(self):
        body = 'Pagaste tu tarjeta de crédito por: Monto US$10.00 Datos del pago Número de tarjeta **** 0000 Medio de pago Cuenta corriente N° 01234567'
        self.assertEqual(len(read('reply@info.bice.cl', 'Confirmación del pago de tarjeta de crédito', body)), 1)
