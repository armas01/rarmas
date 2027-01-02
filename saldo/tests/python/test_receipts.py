import json
import unittest
from mails import mail
from saldo.receipts import read_receipt

ORDER = '''<head><style>.a{color:red}</style></head><h1>¡Gracias por tu compra!</h1><p>Envío gratis sobre $50.000.</p><p>Estamos preparando tu pedido.</p><h2>Tu pedido</h2>
<table><tr><td><a href="https://x.cl/f">FILAMENTO NEGRO 1KG</a><br>| Filamentos</td></tr><tr><td>Cantidad: 1</td><td>$18.414</td></tr>
<tr><td>Filamento blanco<br>| Filamentos</td></tr><tr><td>Cantidad: 1</td><td>$16.986</td></tr></table>
<table><tr><td>Subtotal</td><td>$35.400</td></tr><tr><td>Envío</td><td>$2.990</td></tr><tr><td>Descuento</td><td>-$10.620</td></tr><tr><td>Total</td><td>$27.770</td></tr></table>'''
FUEL = '''<h3>El total de tu compra fue:</h3><h3><span>$106.432</h3><table><tr><td><p>Diesel</p><p>$1.472</p></td><td><span>71,965 Lt</span></td><td>$105.932</td></tr></table>
<table><tr><td>Subtotal</td><td>$105.932</td></tr><tr><td>Compensación huella de carbono</td><td>$0</td></tr><tr><td>Propina</td><td>$500</td></tr><tr><td>Descuento total</td><td>$0</td></tr><tr><td>Total</td><td>$106.432</td></tr></table>'''
COVER = '''<p>Te enviaremos el número de seguimiento.</p><p>Funda para Moto - Deluxe</p><p>Modelo 2024 · Talla L</p><p>Cantidad: 1 $81.990</p><p>Subtotal$81.990</p><p>Envío$4.990</p><p>Total$86.980</p><p>Precios con IVA incluido.</p>'''
PAID = '<p>Le compraste a Tienda Inventada.</p><h1>Pagaste $ 27.770</h1><p>Tarjeta **** 0000</p><p>1 cuota de $ 27.770</p>'
CLOUD = '<h1>Receipt</h1><p>Plan 2 TB (Monthly)<br>Renews December 26, 2026</p><p>$9.99</p><p>Subtotal</p><p>$9.99</p><p>Total</p><p>$9.99</p>'


def read(html, amount, currency='CLP', sender='ventas@tienda.cl', subject='Tu pedido', **more):
    return read_receipt(mail(f'{sender}', subject, html, **more), amount, currency)


def names(r):
    return [(i['name'], i['price']) for i in r['items']]


class Receipts(unittest.TestCase):
    def test_what_was_bought_and_what_was_added_or_taken_off(self):
        r = read(ORDER, 27770)
        self.assertEqual(names(r), [('FILAMENTO NEGRO 1KG', 18414), ('Filamento blanco', 16986)])
        self.assertEqual([(i['name'], i['price']) for i in r['more']], [('Envío', 2990), ('Descuento', -10620)])
        self.assertEqual((r['subject'], r['domain']), ('Tu pedido', 'tienda.cl'))

    def test_a_quantity_with_its_price_each(self):
        r = read(FUEL, 106432)
        self.assertEqual(names(r), [('Diesel', 105932)])
        self.assertEqual(r['items'][0]['detail'], '71,965 Lt, $1.472 each')
        self.assertEqual([(i['name'], i['price']) for i in r['more']], [('Propina', 500)])

    def test_the_name_is_the_first_line_and_the_rest_is_its_detail(self):
        r = read(COVER, 86980)
        self.assertEqual((names(r), r['items'][0]['detail']), ([('Funda para Moto - Deluxe', 81990)], 'Modelo 2024 · Talla L'))

    def test_dollars(self):
        self.assertEqual(names(read(CLOUD, 9.99, 'USD')), [('Plan 2 TB (Monthly)', 9.99)])
        self.assertIsNone(read(CLOUD, 999, 'CLP'))

    def test_one_that_lists_nothing_still_says_who_was_paid(self):
        r = read(PAID, 27770, subject='Pago aprobado en Tienda Inventada')
        self.assertEqual((r['items'], r['subject']), ([], 'Pago aprobado en Tienda Inventada'))

    def test_what_does_not_add_up_is_not_listed(self):
        self.assertEqual(read(ORDER.replace('$16.986', '$16.000'), 27770)['items'], [])

    def test_two_units_and_a_crossed_out_price(self):
        two = '<p>Taza azul</p><p>2 x $5.000</p><p>$10.000</p><p>Plato</p><p>$9.000</p><p>$7.000</p><p>Total</p><p>$17.000</p>'
        self.assertEqual(names(read(two, 17000)), [('Taza azul', 10000), ('Plato', 7000)])
        each = '<p>Taza azul</p><p>Cantidad: 2</p><p>$5.000</p><p>Total</p><p>$10.000</p>'
        self.assertEqual(names(read(each, 10000)), [('Taza azul', 10000)])

    def test_an_amount_that_is_not_the_total_is_not_a_receipt(self):
        self.assertIsNone(read(ORDER, 18414))
        self.assertIsNone(read('<p>Zapatillas desde $27.770</p>', 27770))
        self.assertIsNone(read('<p>Nothing</p>', 27770))

    def test_a_sender_that_is_not_who_it_says(self):
        self.assertIsNone(read(ORDER, 27770, auth='mx.google.com; dmarc=fail header.from=tienda.cl'))

    def test_hostile_mail_is_only_text_and_takes_no_time(self):
        r = read('<p><img src=x onerror=alert(1)>&lt;b&gt;Taza&lt;/b&gt;</p><p>$5.000</p><p>Total</p><p>$5.000</p>', 5000)
        self.assertEqual(names(r), [('<b>Taza</b>', 5000)])
        self.assertIsNone(read('<p>$1.000</p>' * 50000, 77777))
        self.assertIsNone(read('<' * 300000, 5000))
        self.assertIsNone(read_receipt({'id': 'x'}, 5000, 'CLP'))
        json.dumps(r)


if __name__ == '__main__':
    unittest.main()
