"""PDFs made on the spot from the layouts."""
import io


def make_pdf(text, password=None, algorithm='RC4-40', pages=1, title=''):
    """A PDF in a fixed-width font, so the text keeps its columns."""
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject
    w = PdfWriter()
    for _ in range(pages):
        page = w.add_blank_page(1400, 1000)
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'),
                                 NameObject('/BaseFont'): NameObject('/Courier'), NameObject('/Encoding'): NameObject('/WinAnsiEncoding')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): font})})
        out = []
        for i, line in enumerate(text.splitlines()):
            for start, piece in ((m.start(), m.group()) for m in __import__('re').finditer(r'\S+(?:[ \t]\S+)*', line)):
                safe = piece.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
                out.append(f'BT /F1 8 Tf {20 + start * 4.8:.1f} {970 - i * 12} Td ({safe}) Tj ET')
        stream = DecodedStreamObject()
        stream.set_data('\n'.join(out).encode('cp1252', 'replace'))
        page[NameObject('/Contents')] = w._add_object(stream)
    if title:  # says which invented document it is, for the tests that answer as Claude would
        w.add_metadata({'/Title': title})
    if password:
        w.encrypt(password, algorithm=algorithm)
    buffer = io.BytesIO()
    w.write(buffer)
    return buffer.getvalue()


def drawn_inside(data, password=None, matrix=(1, 0, 0, 1, 0, 0)):
    """The same PDF with every page drawn as one embedded form, as BICE Inversiones does."""
    from pypdf import PdfReader, PdfWriter
    from pypdf.generic import ArrayObject, DecodedStreamObject, DictionaryObject, FloatObject, NameObject
    w = PdfWriter(clone_from=PdfReader(io.BytesIO(data)))
    for page in w.pages:
        form = DecodedStreamObject()
        form.set_data(page['/Contents'].get_object().get_data())
        form.update({NameObject('/Type'): NameObject('/XObject'), NameObject('/Subtype'): NameObject('/Form'), NameObject('/Resources'): page['/Resources'],
                     NameObject('/BBox'): ArrayObject(FloatObject(x) for x in (0, 0, 1400, 1000)), NameObject('/Matrix'): ArrayObject(FloatObject(x) for x in matrix)})
        stream = DecodedStreamObject()
        stream.set_data(b'q 1 0 0 1 0 0 cm /Fm0 Do Q')
        page[NameObject('/Contents')] = w._add_object(stream)
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/XObject'): DictionaryObject({NameObject('/Fm0'): w._add_object(form)})})
    if password:
        w.encrypt(password, algorithm='RC4-128')
    out = io.BytesIO()
    w.write(out)
    return out.getvalue()
