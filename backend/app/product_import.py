"""Week 5: turn a pasted shopping link into product details.

Most retailers publish machine-readable product data for search engines:
schema.org `Product` JSON-LD and Open Graph `<meta>` tags. We read those instead
of scraping each store's HTML, so one parser covers most sites. Anything we can't
read is left empty and the user can fill it in (import_status = "failed").
"""

from __future__ import annotations

import ipaddress
import json
import re
import socket
from dataclasses import dataclass, field
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

from app.size_recommender import ordered_sizes

FETCH_TIMEOUT_SECONDS = 8
MAX_HTML_BYTES = 3 * 1024 * 1024
MAX_REDIRECTS = 4
# Some stores return 403 to obvious bots; a normal browser UA gets the public page.
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)

CATEGORY_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    # checked in order, so "sneaker" wins over a generic word later in the title
    ("shoes", ("sneaker", "shoe", "boot", "loafer", "sandal", "heel", "slipper", "trainer", "mule", "clog")),
    ("dress", ("dress", "gown", "jumpsuit", "romper")),
    ("layer", ("jacket", "coat", "blazer", "cardigan", "parka", "vest", "puffer", "fleece", "windbreaker", "overshirt")),
    ("bottom", ("jean", "pant", "trouser", "short", "skirt", "legging", "chino", "jogger", "sweatpant", "cargo")),
    ("accessory", ("hat", "cap", "beanie", "bag", "belt", "scarf", "sock", "watch", "sunglass", "necklace", "wallet")),
    ("top", ("shirt", "tee", "t-shirt", "top", "blouse", "sweater", "hoodie", "sweatshirt", "polo", "tank", "knit", "pullover")),
]


class ProductImportError(Exception):
    """The page could not be fetched or is not allowed (shown to the user)."""


@dataclass
class ImportedProduct:
    name: str | None = None
    brand: str | None = None
    category: str | None = None
    image_url: str | None = None
    price: float | None = None
    currency: str | None = None
    available_sizes: list[str] = field(default_factory=list)

    @property
    def found_anything(self) -> bool:
        return bool(self.name or self.image_url or self.price is not None)


# ---------------------------------------------------------------------------
# Fetching
# ---------------------------------------------------------------------------

def _assert_public_host(url: str) -> None:
    """Refuse links that point at our own network (localhost, 10.x, cloud metadata...)."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ProductImportError("Only http(s) links are supported")
    try:
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise ProductImportError("Couldn't find that website") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            raise ProductImportError("That link points to a private address")


def _fetch(url: str, accept: str) -> tuple[str, str]:
    """Return (final_url, body). Redirects are followed by hand so every hop is checked."""
    headers = {"User-Agent": USER_AGENT, "Accept": accept, "Accept-Language": "en-US,en"}
    with httpx.Client(timeout=FETCH_TIMEOUT_SECONDS, headers=headers, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            _assert_public_host(url)
            try:
                with client.stream("GET", url) as res:
                    if res.is_redirect and res.headers.get("location"):
                        url = urljoin(url, res.headers["location"])
                        continue
                    if res.status_code >= 400:
                        raise ProductImportError(f"The store blocked or rejected the request ({res.status_code})")
                    chunks, size = [], 0
                    for chunk in res.iter_bytes():
                        chunks.append(chunk)
                        size += len(chunk)
                        if size > MAX_HTML_BYTES:
                            break
                    body = b"".join(chunks)
                    return url, body.decode(res.encoding or "utf-8", errors="replace")
            except httpx.HTTPError as exc:
                raise ProductImportError("Couldn't load that page") from exc
    raise ProductImportError("Too many redirects")


def fetch_html(url: str) -> tuple[str, str]:
    return _fetch(url, "text/html,application/xhtml+xml")


# ---------------------------------------------------------------------------
# Parsing
# ---------------------------------------------------------------------------

class _HeadParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.meta: dict[str, str] = {}
        self.json_ld: list[str] = []
        self.title = ""
        self._in_ld = False
        self._in_title = False
        self._buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or a.get("itemprop") or "").lower()
            if key and a.get("content") and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "script" and "ld+json" in a.get("type", "").lower():
            self._in_ld, self._buf = True, []
        elif tag == "title":
            self._in_title = True

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self._in_ld:
            self.json_ld.append("".join(self._buf))
            self._in_ld = False
        elif tag == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        if self._in_ld:
            self._buf.append(data)
        elif self._in_title:
            self.title += data


def _walk(node: Any):
    """Yield every dict inside a JSON-LD blob (handles @graph, lists, nesting)."""
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from _walk(v)
    elif isinstance(node, list):
        for v in node:
            yield from _walk(v)


def _is_type(node: dict, *names: str) -> bool:
    t = node.get("@type")
    types = t if isinstance(t, list) else [t]
    return any(isinstance(x, str) and x.split("/")[-1] in names for x in types)


def _text(value: Any) -> str | None:
    if isinstance(value, dict):
        value = value.get("name")
    if isinstance(value, list):
        value = value[0] if value else None
    if isinstance(value, (str, int, float)):
        s = re.sub(r"\s+", " ", str(value)).strip()
        return s or None
    return None


def _image(value: Any) -> str | None:
    if isinstance(value, list):
        value = value[0] if value else None
    if isinstance(value, dict):
        value = value.get("url") or value.get("contentUrl")
    return value if isinstance(value, str) and value.strip() else None


def _price(value: Any) -> float | None:
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        m = re.search(r"\d[\d,]*(?:\.\d+)?", value)
        if m:
            try:
                return float(m.group().replace(",", ""))
            except ValueError:
                return None
    return None


def _offers(product: dict) -> list[dict]:
    offers = product.get("offers")
    out = [o for o in _walk(offers) if isinstance(o, dict)] if offers else []
    return out


SIZE_PATTERN = re.compile(r"^(XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|\d{1,2}(\.5)?(W)?|\d{2}\s?[xX/]\s?\d{2}|OS|ONE SIZE)$", re.I)


def _sizes_from_product(product: dict) -> list[str]:
    found: list[str] = []

    def add(value: Any) -> None:
        s = _text(value)
        if s and s not in found and len(s) <= 12:
            found.append(s)

    add_raw = product.get("size")
    if isinstance(add_raw, list):
        for x in add_raw:
            add(x)
    elif add_raw:
        add(add_raw)
    for variant in product.get("hasVariant") or []:
        if not isinstance(variant, dict):
            continue
        if variant.get("size"):
            add(variant["size"])
        else:
            # Shopify themes often only put it in the name: "Organic Crew | White - XS"
            tail = re.split(r"\s[-/|]\s", _text(variant.get("name")) or "")[-1]
            if SIZE_PATTERN.match(tail):
                add(tail)
    for offer in _offers(product):
        for key in ("size", "name", "sku"):
            v = _text(offer.get(key))
            if v and key == "size":
                add(v)
            elif v and SIZE_PATTERN.match(v):
                add(v)
    return found


def guess_category(*texts: str | None) -> str | None:
    """Check each text in priority order (product name first). Within a text the
    *last* garment word wins, since English names end in the noun:
    "Short Sleeve Shirt" -> top, "Shirt Dress" -> dress."""
    for text in texts:
        if not text:
            continue
        words = text.lower()
        best: tuple[int, str] | None = None
        for category, keys in CATEGORY_KEYWORDS:
            for k in keys:
                for m in re.finditer(rf"\b{re.escape(k)}(?:e?s)?\b", words):
                    if best is None or m.start() > best[0]:
                        best = (m.start(), category)
        if best:
            return best[1]
    return None


def parse_product(html: str, page_url: str) -> ImportedProduct:
    parser = _HeadParser()
    try:
        parser.feed(html)
    except Exception:  # malformed HTML: keep whatever was parsed
        pass

    product: dict | None = None
    group: dict | None = None
    for raw in parser.json_ld:
        try:
            data = json.loads(raw.strip())
        except json.JSONDecodeError:
            continue
        for node in _walk(data):
            if product is None and _is_type(node, "Product"):
                product = node
            if group is None and _is_type(node, "ProductGroup"):
                group = node
    # A ProductGroup (one listing, many variants) describes the item as a whole; its
    # first variant Product fills in anything the group leaves out.
    variant = product if group is not None else None
    product = group or product or {}
    if variant:
        product = {**variant, **{k: v for k, v in product.items() if v not in (None, "", [], {})}}
        if not product.get("offers") and variant.get("offers"):
            product["offers"] = variant["offers"]

    m = parser.meta
    result = ImportedProduct()
    result.brand = _text(product.get("brand")) or m.get("product:brand") or m.get("og:brand") or m.get("og:site_name")
    result.name = _clean_title(
        _text(product.get("name")) or m.get("og:title") or m.get("twitter:title") or _text(parser.title),
        m.get("og:site_name"),
        result.brand,
    )
    image = _image(product.get("image")) or m.get("og:image") or m.get("og:image:secure_url") or m.get("twitter:image")
    result.image_url = urljoin(page_url, image) if image else None

    offers = _offers(product)
    for offer in offers:
        price = _price(offer.get("price") or offer.get("lowPrice"))
        if price is not None:
            result.price = price
            result.currency = _text(offer.get("priceCurrency"))
            break
    if result.price is None:
        result.price = _price(m.get("product:price:amount") or m.get("og:price:amount"))
        result.currency = m.get("product:price:currency") or m.get("og:price:currency")
    if result.price is not None and not result.currency:
        result.currency = "USD"

    result.available_sizes = _sizes_from_product(product)
    if group and group is not product:
        for s in _sizes_from_product(group):
            if s not in result.available_sizes:
                result.available_sizes.append(s)

    result.category = guess_category(
        result.name, _text(product.get("category")), m.get("product:category"), urlparse(page_url).path.replace("-", " ")
    )
    return result


def _clean_title(name: str | None, *site_names: str | None) -> str | None:
    """'Unisex Crew Neck T-Shirt | UNIQLO US' -> 'Unisex Crew Neck T-Shirt'."""
    if not name:
        return name
    parts = re.split(r"\s+[|\u2013\u2014-]\s+", name)
    sites = [x.lower() for x in site_names if x]
    while len(parts) > 1 and any(site in parts[-1].lower() for site in sites):
        parts.pop()
    return " - ".join(parts).strip() or name


# ---------------------------------------------------------------------------
# Shopify: many fashion brands run on it, and every Shopify store serves the
# product's full data (variants with sizes, price in cents) at /products/<handle>.js
# ---------------------------------------------------------------------------

SHOPIFY_MARKERS = ("cdn.shopify.com", "/cdn/shop/", "Shopify.shop", "shopify-section")


def looks_like_shopify(html: str) -> bool:
    return any(marker in html for marker in SHOPIFY_MARKERS)


def shopify_product_url(page_url: str) -> str | None:
    parsed = urlparse(page_url)
    m = re.search(r"/products/([^/?#.]+)", parsed.path)
    return f"{parsed.scheme}://{parsed.netloc}/products/{m.group(1)}.js" if m else None


def merge_shopify(result: ImportedProduct, data: dict) -> None:
    result.name = result.name or _text(data.get("title"))
    result.brand = result.brand or _text(data.get("vendor"))
    if not result.image_url:
        img = _image(data.get("featured_image") or data.get("images"))
        result.image_url = ("https:" + img) if img and img.startswith("//") else img
    if isinstance(data.get("price"), int):
        result.price = data["price"] / 100  # Shopify prices are in cents
        result.currency = result.currency or "USD"
    options = data.get("options") or []
    for opt in options:
        if isinstance(opt, dict) and str(opt.get("name", "")).lower() in ("size", "sizes", "shoe size", "waist"):
            sizes = [str(v) for v in opt.get("values", []) if isinstance(v, (str, int, float))]
            if sizes:
                result.available_sizes = sizes
            break
    result.category = result.category or guess_category(_text(data.get("type")), _text(data.get("title")))


def import_product(url: str) -> ImportedProduct:
    final_url, html = fetch_html(url)
    result = parse_product(html, final_url)
    js_url = shopify_product_url(final_url) if looks_like_shopify(html) else None
    if js_url:
        try:
            _, body = _fetch(js_url, "application/json")
            merge_shopify(result, json.loads(body))
        except (ProductImportError, json.JSONDecodeError, TypeError):
            pass  # the page's own metadata is still good enough
    result.available_sizes = ordered_sizes(result.available_sizes)
    return result
