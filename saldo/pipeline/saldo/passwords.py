"""What opens a locked statement: the numbers that identify you, in the shapes institutions use, and passwords you typed before."""
import re


def candidates(secrets):
    out = ['']
    for secret in secrets:
        s = re.sub(r'[\s.\-/]', '', secret)
        digits = re.sub(r'\D', '', s)
        shapes = [secret, s, s.upper(), s.lower()]
        if 6 <= len(digits) <= 14:  # an identity number, with or without its check digit
            body = s[:-1]
            grouped = re.sub(r'(?<=\d)(?=(?:\d{3})+$)', '.', body)
            shapes += [digits, body, f'{body}-{s[-1]}', f'{grouped}-{s[-1]}', grouped]
            for number in (body, digits):
                shapes += [number[-n:] for n in (4, 5, 6)] + [number[:n] for n in (4, 5, 6)]
        out += shapes
    return list(dict.fromkeys(out))
