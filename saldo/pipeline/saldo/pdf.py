"""Opens a PDF and takes its lock off."""
import io
import logging
from pypdf import PdfReader, PdfWriter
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


def _open(data, passwords):
    """The PDF, and the password that opened it."""
    reader = PdfReader(io.BytesIO(data))
    if not reader.is_encrypted:
        return reader, None
    for password in passwords:
        if reader.decrypt(password):
            return reader, password
    raise Locked('none of them')


def unlock(data, passwords):
    """The same PDF without its lock, the password that opened it, and the text of its first pages."""
    if len(data) > MAX_BYTES or not data[:1024].lstrip().startswith(b'%PDF'):
        raise Unreadable('not a readable PDF')
    try:
        reader, password = _open(data, passwords)
        if len(reader.pages) > MAX_PAGES:
            raise Unreadable('too many pages')
        plain = data
        if password is not None:
            buffer = io.BytesIO()
            PdfWriter(clone_from=reader).write(buffer)
            plain = buffer.getvalue()
        try:
            text = ' '.join(_text(page) for page in reader.pages[:3])
        except Exception:  # a page that only Claude can read
            text = ''
        return plain, password, text
    except (Locked, Unreadable):
        raise
    except Exception as e:  # pypdf raises many kinds on a damaged file; none of them may stop the run
        raise Unreadable(type(e).__name__) from None
