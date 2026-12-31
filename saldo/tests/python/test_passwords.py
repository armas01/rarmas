import unittest
from saldo.passwords import password, rule, valid_rut

CASES = {
    'Usa como contraseña tu RUT sin guión ni dígito verificador. También puedes': 'body',
    'ingresar tu rut sin puntos ni d&iacute;gito verificador.': 'body',
    'utiliza como clave tu RUT sin puntos y sin el dígito verificador.': 'body',
    'como contraseña tu RUT\n (sin dígito verificador)\n\nEjemplo:': 'body',
    'ingresar tu RUT como clave, sin guión ni dígito verificador.': 'body',
    'tu Rut sin gui&oacute;n ni d&iacute;gito verificador. Ej: Si tu Rut es 12.345.678-9, la contraseña es 12345678': 'body',
    'una contrasena que corresponde a tu rut, sin puntos ni guion. Ademas': 'full',
    'una clave que corresponde a los 4 últimos dígitos de tu Rut (sin dígito verificador).': 'last4',
    'los últimos cuatro dígitos de su RUT sin dígito verificador': 'last4',
    'nunca compartas tu RUT ni tu clave': '',
    'ingresando con tu RUT y clave': '',
}


class Passwords(unittest.TestCase):
    def test_every_wording(self):
        for text, expected in CASES.items():
            with self.subTest(text):
                self.assertEqual(rule(text), expected)

    def test_password_from_the_rut(self):
        self.assertEqual(password('body', '123456785'), '12345678')
        self.assertEqual(password('full', '123456785'), '123456785')
        self.assertEqual(password('last4', '123456785'), '5678')
        self.assertEqual(password('', '123456785'), '')

    def test_valid_rut(self):
        self.assertTrue(valid_rut('123456785'))
        self.assertTrue(valid_rut('10000013K'))
        for bad in ('123456784', '1234', 'abcdefghi', ''):
            self.assertFalse(valid_rut(bad))
