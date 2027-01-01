"""Invented emails in the shape Gmail's API returns them. No real person, number or amount."""
import base64
from datetime import date

RUT = '123456785'
RUT_DOTS = '12.345.678-5'


def day(y, m, d):
    return (date(y, m, d) - date(1970, 1, 1)).days


def b64(text):
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip('=')


def mail(sender, subject, html, when=None, id='aa11bb22', auth=None, files=()):
    domain = sender.split('@')[1].strip('>')
    when = when if when is not None else day(2026, 12, 10)
    if auth is None:
        auth = f'mx.google.com; dkim=pass header.i=@{domain}; spf=pass smtp.mailfrom=x@{domain}; dmarc=pass (p=REJECT) header.from={domain}'
    parts = [{'mimeType': 'text/html', 'body': {'data': b64(html), 'size': len(html)}}]
    for i, name in enumerate(files):
        parts.append({'mimeType': 'application/octet-stream' if '.' in name else 'application/pdf', 'filename': name, 'body': {'attachmentId': f'att{i}', 'size': 90000}})
    headers = [{'name': 'From', 'value': f'Bank <{sender}>'}, {'name': 'Subject', 'value': subject}]
    if auth:
        headers.append({'name': 'Authentication-Results', 'value': auth})
    # Noon in Chile.
    return {'id': id, 'internalDate': str((when * 86400 + 15 * 3600) * 1000),
            'payload': {'mimeType': 'multipart/mixed', 'headers': headers, 'body': {'size': 0}, 'parts': parts}}
