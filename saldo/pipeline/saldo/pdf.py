"""A bank's PDF to lines of text that keep their columns."""
import io
import logging
from pypdf import PdfReader
from pypdf.generic import ContentStream, DictionaryObject, NameObject

logging.getLogger('pypdf').setLevel(logging.CRITICAL)
MAX_BYTES, MAX_PAGES = 12_000_000, 60
MAX_DEPTH, MAX_OPERATIONS = 6, 400_000
ALMOST_NOTHING = 80


class Locked(Exception):
    pass


class Unreadable(Exception):
    pass


def _unfold(page):
    """Draws the page's embedded forms directly on it. Some banks draw each whole page as one form, which hides its text."""
    fonts, out = DictionaryObject(), []

    def draw(content, resources, depth):
        names = {}
        for name, font in ((resources.get('/Font') or DictionaryObject()).get_object()).items():
            names[name] = NameObject(f'/U{len(fonts)}')
            fonts[names[name]] = font
        forms = (resources.get('/XObject') or DictionaryObject()).get_object()
        for operands, operator in content.operations:
            if len(out) > MAX_OPERATIONS:
                raise Unreadable('too much on one page')
            if operator == b'Tf' and operands and operands[0] in names:
                out.append(([names[operands[0]], *operands[1:]], operator))
            elif operator == b'Do' and operands and operands[0] in forms:
                form = forms[operands[0]].get_object()
                if form.get('/Subtype') == '/Form' and depth < MAX_DEPTH:
                    out.append(([], b'q'))
                    if '/Matrix' in form:
                        out.append((list(form['/Matrix']), b'cm'))
                    inner = form.get('/Resources')
                    draw(ContentStream(form, page.pdf), inner.get_object() if inner is not None else resources, depth + 1)
                    out.append(([], b'Q'))
            else:
                out.append((operands, operator))

    content = page.get_contents()
    if content is None:
        return False
    draw(ContentStream(content, page.pdf), (page.get('/Resources') or DictionaryObject()).get_object(), 0)
    flat = ContentStream(None, page.pdf)
    flat.operations = out
    page[NameObject('/Contents')] = flat
    page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): fonts})
    return True


def _text(page):
    text = page.extract_text(extraction_mode='layout') or ''
    if len(''.join(text.split())) < ALMOST_NOTHING and _unfold(page):
        text = page.extract_text(extraction_mode='layout') or text
    return text


def read_lines(data, password):
    if len(data) > MAX_BYTES or not data[:1024].lstrip().startswith(b'%PDF'):
        raise Unreadable('not a readable PDF')
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(password):
            # A check digit K may have been typed in lower case by the bank.
            if not (password.endswith('K') and reader.decrypt(password.lower())):
                raise Locked('wrong password')
        if len(reader.pages) > MAX_PAGES:
            raise Unreadable('too many pages')
        texts = [_text(page) for page in reader.pages]
    except (Locked, Unreadable):
        raise
    except Exception as e:  # pypdf raises many kinds on a damaged file; none of them may stop the run
        raise Unreadable(type(e).__name__) from None
    if not any(text.strip() for text in texts):
        raise Unreadable('no text')
    lines = []
    for i, text in enumerate(texts):
        # Some banks put a tab or a hard space between words. Same length, so the columns stay.
        lines += [f'=== page {i + 1}'] * (i > 0) + text.replace('\t', ' ').replace('\xa0', ' ').splitlines()
    return lines
