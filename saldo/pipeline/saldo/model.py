"""What the pipeline works with. Amounts are whole pesos, days count from 1970-01-01."""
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
    bank: str | None
    domain: str
    subject: str
    day: int
    text: str
    genuine: bool
    files: list = field(default_factory=list)


@dataclass
class Movement:
    """One effect on one account. A positive amount is money in, or credit freed on a card."""
    key: str
    bank: str
    type: str  # checking, sight, savings, prepaid, card, line, investment, or '' when the email does not say
    last4: str
    day: int
    kind: str  # purchase, credit, transfer, payment, refund, fee, interest, limit, invest, divest, value
    amount: int
    currency: str = 'CLP'
    shop: str = ''
    source: str = 'mail'
    via: str = ''  # the kind of email, so that two different notices of one event can be joined
    total: int | None = None  # whole purchase, when `amount` is one instalment of it
    product: str = ''
    other: str = ''  # where invested money went or came from: 'bice' or 'fintual'
    sure: bool = True  # False when the account may belong to someone else


@dataclass
class Statement:
    bank: str
    type: str
    last4: str
    end: int
    start: int | None = None
    product: str = ''
    opening: int | None = None
    closing: int | None = None
    limit: int | None = None
    used: int | None = None
    billed: int | None = None
    due: int | None = None
    rows: list = field(default_factory=list)
    adds_up: bool | None = None  # None when the statement does not print enough to tell
    also: list = field(default_factory=list)  # other endings of the same card, such as the digital one
    ref: str = ''
    received: int = 0
    added: int | None = None  # investments: money put in less money taken out in the period
    currency: str = 'CLP'  # with any other, amounts are cents
    abroad: bool | None = None  # cards: whether the page in dollars adds up
    fx: int | None = None  # investments: tenths of a peso for one dollar, at the close


def pack(x):
    return asdict(x)


def unpack_movement(d):
    return Movement(**d)


def unpack_statement(d):
    return Statement(**{**d, 'rows': [Movement(**r) for r in d['rows']]})
