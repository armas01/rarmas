"""A bank's PDF to lines of text that keep their columns."""
import io
import logging
from pypdf import PdfReader

logging.getLogger('pypdf').setLevel(logging.CRITICAL)
MAX_BYTES, MAX_PAGES = 12_000_000, 60


class Locked(Exception):
    pass


class Unreadable(Exception):
    pass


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
        lines = []
        for i, page in enumerate(reader.pages):
            if i:
                lines.append(f'=== page {i + 1}')
            lines += (page.extract_text(extraction_mode='layout') or '').splitlines()
    except (Locked, Unreadable):
        raise
    except Exception as e:  # pypdf raises many kinds on a damaged file; none of them may stop the run
        raise Unreadable(type(e).__name__) from None
    if not any(line.strip() for line in lines):
        raise Unreadable('no text')
    return lines
