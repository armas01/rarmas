"""The banks Saldo knows. To add one: a line here and, if its emails are special, a file beside this one."""

NAMES = {
    'santander': 'Santander', 'chile': 'Banco de Chile', 'bice': 'BICE', 'tenpo': 'Tenpo', 'falabella': 'Banco Falabella',
    'mercado': 'Mercado Pago', 'copec': 'Copec Pay', 'prex': 'Prex', 'security': 'Banco Security', 'estado': 'BancoEstado',
    'bci': 'BCI', 'itau': 'Itaú', 'scotia': 'Scotiabank', 'fintual': 'Fintual',
}
DOMAINS = {
    'santander.cl': 'santander', 'bancochile.cl': 'chile', 'bancoedwards.cl': 'chile', 'bice.cl': 'bice', 'tenpo.cl': 'tenpo',
    'bancofalabella.cl': 'falabella', 'cmr.cl': 'falabella', 'mercadopago.cl': 'mercado', 'mercadopago.com': 'mercado',
    'copecpay.cl': 'copec', 'prexcard.cl': 'prex', 'bancosecurity.cl': 'security', 'security.cl': 'security',
    'bancoestado.cl': 'estado', 'bci.cl': 'bci', 'itau.cl': 'itau', 'scotiabankchile.cl': 'scotia', 'scotiabank.cl': 'scotia',
    'fintual.cl': 'fintual', 'fintual.com': 'fintual',
}

# Accounts the owner chose to leave out. Mercado Pago's receipts are still read: they name the shop of a purchase made with another bank's card.
LEFT_OUT = ('copec', 'prex', 'mercado')


# Said on the page itself, in a PDF that did not come by email.
WORDS = {'fintual': r'fintual administradora', 'santander': r'\bsantander\b', 'chile': r'banco de chile|bancochile', 'bice': r'\bbice\b', 'tenpo': r'\btenpo\b', 'falabella': r'\bcmr\b|banco falabella'}


def for_domain(domain):
    for known, bank in DOMAINS.items():
        if domain == known or domain.endswith('.' + known):
            return bank
    return None
