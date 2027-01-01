"""What the pipeline works with. Amounts are whole pesos, or cents in currencies that have them. Days count from 1970-01-01."""
from dataclasses import asdict, dataclass, field


@dataclass
class File:
    index: int
    name: str
    size: int
    attachment: str = ''


@dataclass
class Message:
    id: str
    domain: str
    sender: str
    subject: str
    day: int
    text: str
    genuine: bool
    files: list = field(default_factory=list)


@dataclass
class Movement:
    """One line of a statement. A positive amount is money in, or debt paid off."""
    day: int
    kind: str  # purchase, credit, transfer, payment, refund, fee, interest, invest, divest, gap
    amount: int
    shop: str = ''
    category: str = ''
    total: int | None = None  # whole purchase, when `amount` is one instalment of it
    currency: str = 'CLP'
    key: str = ''
    own: bool = False  # to or from another account of the same person, by its identity number


@dataclass
class Statement:
    bank: str
    type: str
    last4: str
    end: int
    start: int | None = None
    name: str = ''
    color: str = ''
    product: str = ''
    currency: str = 'CLP'
    opening: int | None = None
    closing: int | None = None
    limit: int | None = None
    used: int | None = None
    billed: int | None = None
    due: int | None = None
    added: int | None = None  # investments: money put in less money taken out in the period
    fx: int | None = None  # tenths of a peso for one dollar, when printed
    rows: list = field(default_factory=list)
    also: list = field(default_factory=list)  # other endings of the same card, such as the digital one
    gap: int = 0  # what its movements leave unexplained. A row of that amount makes it add up
    ref: str = ''
    received: int = 0
    holder: str = ''  # as printed, to know the transfers to yourself


def pack(x):
    return asdict(x)


def unpack_statement(d):
    return Statement(**{**d, 'rows': [Movement(**r) for r in d['rows']]})
