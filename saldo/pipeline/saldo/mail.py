"""A Gmail message to a Message, and whether it really comes from who it says."""
import base64
import re
from .model import File, Message
from .text import flat

CHILE = -3 * 3600


def _parts(p):
    yield p
    for child in p.get('parts') or []:
        yield from _parts(child)


def _decode(data):
    return base64.urlsafe_b64decode(data + '=' * (-len(data) % 4)).decode('utf-8', 'replace')


def _aligned(found, domain):
    """Same rule as DMARC: one is the other, or a subdomain of it."""
    found, domain = found.strip('.'), domain.strip('.')
    short, long = sorted((found, domain), key=len)
    return short == long or (short.count('.') >= 1 and len(short.split('.')[0]) > 3 and long.endswith('.' + short))


def genuine(headers, domain):
    if '.' not in domain:
        return False
    # Gmail puts its own verdict first. Anything below it could have been written by the sender.
    auth = next((h['value'] for h in headers if h['name'].lower() == 'authentication-results'), '').lower()[:20_000]
    # Quoted text and comments repeat what the sender wrote, so they are not part of the verdict.
    auth = re.sub(r'"[^"]*"', '', auth)
    while auth != (auth := re.sub(r'\([^()]*\)', '', auth)):
        pass
    if '"' in auth or '(' in auth:
        return False
    if not re.match(r'\s*mx\.google\.com\s*;', auth):
        return False
    results = [part.strip() for part in auth.split(';')[1:]]
    verdicts = [r for r in results if r.startswith('dmarc=')]
    if verdicts:
        source = re.search(r'\sheader\.from=([\w.-]+)', verdicts[0])
        return len(verdicts) == 1 and verdicts[0].startswith('dmarc=pass') and bool(source) and _aligned(source[1], domain)
    signed = [re.search(r'\sheader\.[di]=@?([\w.-]+)', r) for r in results if re.match(r'dkim=pass\b', r)]
    signed += [re.search(r'\ssmtp\.mailfrom=(?:[^\s@]*@)?([\w.-]+)', r) for r in results if re.match(r'spf=pass\b', r)]
    return any(m and _aligned(m[1], domain) for m in signed)


def parse_message(raw):
    """None when the message is too broken to read."""
    try:
        payload, headers = raw['payload'], raw['payload']['headers']
        def header(name):
            return next((h['value'] for h in headers if h['name'].lower() == name), '')
        sender = header('from')
        address = re.search(r'@([a-z0-9.-]+)>?\s*$', sender.lower())
        domain = address[1] if address else ''
        texts, plain, files = [], [], []
        for p in _parts(payload):
            body, mime, name = p.get('body') or {}, p.get('mimeType', ''), p.get('filename') or ''
            if mime == 'text/html' and body.get('data') and not name:
                texts.append(_decode(body['data']))
            elif mime == 'text/plain' and body.get('data') and not name:
                plain.append(_decode(body['data']))
            elif name.lower().endswith('.pdf') or mime == 'application/pdf':
                files.append(File(len(files), name, int(body.get('size') or 0), body.get('attachmentId') or ''))
        real = genuine(headers, domain)
        return Message(id=raw['id'], domain=domain, sender=flat(re.sub(r'\s*<[^<>]*>\s*$', '', sender)).strip(' "')[:60], subject=flat(header('subject')),
                       day=(int(raw['internalDate']) // 1000 + CHILE) // 86400,
                       text=flat(' '.join(texts or plain)) if real else '', genuine=real, files=files)
    except (KeyError, TypeError, ValueError, AttributeError):
        return None
