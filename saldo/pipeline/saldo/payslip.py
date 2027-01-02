"""A payslip: what reached the bank, what was invested before it did, and what was paid back inside it."""
import re
from .text import MONTHS, clean, pesos

MONTH = r'(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)'


def _amount(text, label):
    m = re.search(label + r'[^\d$]{0,40}\$?\s*([\d.]+)', text)
    return pesos(m[1].rstrip('.')) if m else None


def _in_a_row(text):
    """(earned, taken out, net) where the totals are printed in one row, under their names. What is empty is not printed."""
    m = re.search(r'total haberes\s+descuentos legales\s+descuentos varios\s+liquido a pagar((?:\s*\$\s*[\d.]+){2,4})', text)
    found = [pesos(x) for x in re.findall(r'[\d.]+', m[1])] if m else []
    return (found[0], sum(found[1:-1]), found[-1]) if found else None


def read_payslip(lines):
    """None when it is something else, and {} when its own sums do not prove what was read."""
    raw = ' '.join(' '.join(lines).split())
    text = clean(raw)
    if not re.search(r'liquidacion (?:de|del) (?:sueldo|remuneracion)', text):
        return None
    row = _in_a_row(text)
    net = row[2] if row else _amount(text, r'liquido a [a-z]+')
    when = re.search(r'\b(?:mes|periodo)\s*:?\s*(?:de\s+)?' + MONTH + r'\s+(?:de\s+|del\s+)?(\d{4})', text) or re.search(
        r'(?:sueldo|remuneraci\w+)\W+(?:de\s+|mes\s+)*' + MONTH + r'\s+(?:de\s+|del\s+)?(\d{4})', text)
    if not net or not when:
        return None
    earned, out = row[:2] if row else (_amount(text, r'total haberes'), _amount(text, r'total descuentos'))
    other = out if row else _amount(text, r'\botros descuentos') or 0
    espp = _amount(text, r'\bespp\b(?: [a-z]\b)?') or 0
    if None in (earned, out) or earned - out != net or espp > other:
        return {}
    # The reimbursement is taxed like the rest of the pay, so what reaches the bank is its share after deductions.
    gross, taxed, taken = _amount(text, r'\bwellbeing[a-z ]*') or 0, _amount(text, r'\bhaberes imponibles') or 0, _amount(text, r'\bdescuentos legales') or 0
    who = re.search(r'empleador:?\s+(.+?)\s*(?:\(|rut\b|\d{2}\.\d{3})', text) or re.search(r'reclamo alguno en contra de (.+?)\s+nombre\b', text)
    return {'month': f'{when[2]}-{MONTHS.get(when[1][:3], 9):02}', 'net': net, 'espp': espp,
            'wellbeing': round(gross * (1 - taken / taxed)) if taxed > taken else gross, 'employer': raw[who.start(1):who.end(1)][:60] if who else ''}
