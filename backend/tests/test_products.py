"""Product import (W5), size recommendation (W6) and photo shrinking. No network."""

import json
from io import BytesIO

import pytest
from PIL import Image

from app.image_processing import MAX_SIDE, shrink_image
from app.product_import import (
    ProductImportError,
    _assert_public_host,
    guess_category,
    merge_shopify,
    parse_product,
    shopify_product_url,
)
from app.size_recommender import ordered_sizes, recommend_size
from app.deps import get_db
from app.main import app
from tests.test_api import client, make_token

AUTH = {"Authorization": f"Bearer {make_token()}"}


# ---------------------------------------------------------------- import ---

def _page(json_ld: object | None = None, meta: str = "") -> str:
    ld = f'<script type="application/ld+json">{json.dumps(json_ld)}</script>' if json_ld else ""
    return f"<html><head><title>Fallback Title</title>{meta}{ld}</head><body></body></html>"


def test_parses_schema_org_product():
    html = _page({
        "@context": "https://schema.org",
        "@type": "Product",
        "name": "Relaxed Oxford Shirt",
        "brand": {"@type": "Brand", "name": "Uniqlo"},
        "image": ["/img/shirt.jpg"],
        "offers": [
            {"@type": "Offer", "price": "39.90", "priceCurrency": "USD", "size": "S"},
            {"@type": "Offer", "price": "39.90", "priceCurrency": "USD", "size": "M"},
            {"@type": "Offer", "price": "39.90", "priceCurrency": "USD", "size": "L"},
        ],
    })
    p = parse_product(html, "https://shop.example.com/p/123")
    assert p.name == "Relaxed Oxford Shirt"
    assert p.brand == "Uniqlo"
    assert p.image_url == "https://shop.example.com/img/shirt.jpg"
    assert p.price == 39.90 and p.currency == "USD"
    assert p.available_sizes == ["S", "M", "L"]
    assert p.category == "top"


def test_finds_product_inside_graph_and_product_group_variants():
    html = _page({
        "@graph": [
            {"@type": "WebPage", "name": "ignore me"},
            {
                "@type": "ProductGroup",
                "name": "Straight Jeans",
                "hasVariant": [{"@type": "Product", "size": "30"}, {"@type": "Product", "size": "32"}],
                "offers": {"@type": "AggregateOffer", "lowPrice": 59, "priceCurrency": "USD"},
            },
        ]
    })
    p = parse_product(html, "https://x.example.com")
    assert p.name == "Straight Jeans" and p.price == 59.0
    assert "30" in p.available_sizes and "32" in p.available_sizes
    assert p.category == "bottom"


def test_falls_back_to_open_graph_tags():
    meta = (
        '<meta property="og:title" content="Leather Chelsea Boot">'
        '<meta property="og:image" content="https://cdn.example.com/boot.jpg">'
        '<meta property="og:site_name" content="Example Store">'
        '<meta property="product:price:amount" content="1,299.00">'
        '<meta property="product:price:currency" content="EUR">'
    )
    p = parse_product(_page(meta=meta), "https://example.com/boot")
    assert p.name == "Leather Chelsea Boot"
    assert p.image_url == "https://cdn.example.com/boot.jpg"
    assert p.price == 1299.0 and p.currency == "EUR"
    assert p.category == "shoes"
    assert p.found_anything


def test_broken_json_ld_does_not_crash():
    html = '<script type="application/ld+json">{not json</script><meta property="og:title" content="Tee">'
    assert parse_product(html, "https://e.com").name == "Tee"


@pytest.mark.parametrize(
    "name, expected",
    [
        ("Short Sleeve Shirt", "top"),
        ("Shirt Dress", "dress"),
        ("Cargo Shorts", "bottom"),
        ("Wool Overcoat Jacket", "layer"),
        ("Canvas Tote Bag", "accessory"),
        ("Something Else", None),
    ],
)
def test_guess_category_uses_last_garment_word(name, expected):
    assert guess_category(name) == expected


@pytest.mark.parametrize("url", ["http://127.0.0.1/admin", "http://localhost:8000", "http://10.0.0.5/", "ftp://example.com/x"])
def test_refuses_private_or_non_http_links(url):
    with pytest.raises(ProductImportError):
        _assert_public_host(url)


def test_product_routes_require_login():
    assert client.get("/api/products").status_code == 401
    assert client.post("/api/products", json={"url": "https://example.com"}).status_code == 401
    assert client.get("/api/products/abc/size-recommendation").status_code == 401


def test_failed_import_saves_nothing(monkeypatch):
    def blocked(url):
        raise ProductImportError("The store blocked us.")

    monkeypatch.setattr("app.routers.products.import_product", blocked)
    res = client.post("/api/products", json={"url": "https://store.example.com/p/1"}, headers=AUTH)
    # db is None in tests, so reaching an insert would have crashed with a 500
    assert res.status_code == 422
    assert res.json()["detail"] == {"code": "import_failed", "message": "The store blocked us."}


def test_manual_product_needs_a_name():
    res = client.post("/api/products", json={"url": "https://store.example.com/p/1", "manual": True}, headers=AUTH)
    assert res.status_code == 422


def test_manual_product_is_saved_without_fetching(monkeypatch):
    def no_fetch(url):
        raise AssertionError("manual products must not be fetched")

    inserted = {}

    class FakeTable:
        def insert(self, row):
            inserted.update(row)
            return self

        def execute(self):
            return type("R", (), {"data": [{"id": "p1", **inserted}]})()

    class FakeDB:
        def table(self, name):
            assert name == "linked_products"
            return FakeTable()

    monkeypatch.setattr("app.routers.products.import_product", no_fetch)
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: FakeDB())
    res = client.post(
        "/api/products",
        json={"url": "https://www.levi.com/p/501", "manual": True, "name": "501 Jeans",
              "category": "bottom", "available_sizes": ["30", "32"]},
        headers=AUTH,
    )
    assert res.status_code == 201
    assert inserted["import_status"] == "manual"
    assert inserted["name"] == "501 Jeans" and inserted["available_sizes"] == ["30", "32"]
    assert inserted["retailer"] == "www.levi.com"
    assert "brand" not in inserted


def test_product_update_validates_category():
    res = client.patch("/api/products/abc", json={"category": "hat"}, headers=AUTH)
    assert res.status_code == 422


# ------------------------------------------------------------- sizing ---

def test_latest_fit_note_wins():
    owned = [{"id": "a", "category": "top", "size_label": "M"}]
    feedback = {"a": [
        {"overall_fit": "fits_well", "created_at": "2026-11-01T00:00:00Z"},
        {"overall_fit": "too_small", "created_at": "2026-11-30T00:00:00Z"},
        {"overall_fit": "fits_well", "created_at": "2026-11-02T00:00:00Z"},
    ]}
    rec = recommend_size({"category": "top", "available_sizes": ["S", "M", "L", "XL"]}, {}, owned, feedback)
    assert rec["recommended_size"] == "L"


def test_size_chart_beats_everything_else():
    product = {
        "category": "top",
        "available_sizes": ["S", "M", "L"],
        "size_chart": {"unit": "in", "sizes": {"S": {"chest": [35, 37]}, "M": {"chest": [38, 40]}, "L": {"chest": [41, 43]}}},
    }
    owned = [{"id": "1", "category": "top", "size_label": "S"}]
    rec = recommend_size(product, {"chest": 99}, owned, {})  # 99 cm = 39 in
    assert rec["recommended_size"] == "M"
    assert rec["method"] == "size_chart" and rec["confidence"] == "high"


def test_size_chart_picks_closest_when_between_sizes():
    chart = {"unit": "cm", "sizes": {"S": {"waist": [70, 74]}, "M": {"waist": [78, 82]}}}
    rec = recommend_size({"size_chart": chart}, {"waist": 77}, [], {})
    assert rec["recommended_size"] == "M" and rec["confidence"] == "medium"


def test_closet_size_moves_up_when_it_was_too_tight():
    owned = [{"id": "a", "category": "top", "size_label": "M"}]
    feedback = {"a": [{"overall_fit": "too_small"}]}
    rec = recommend_size({"category": "top", "available_sizes": ["S", "M", "L", "XL"]}, {}, owned, feedback)
    assert rec["recommended_size"] == "L"
    assert rec["method"] == "closet" and "runs small" in rec["reason"]


def test_closet_size_matches_store_spelling():
    owned = [{"id": "a", "category": "top", "size_label": "medium"}]
    rec = recommend_size({"category": "top", "available_sizes": ["Small", "Medium", "Large"]}, {}, owned, {})
    assert rec["recommended_size"] == "Medium" and rec["confidence"] == "low"


def test_understands_sizes_with_extra_text():
    owned = [{"id": "a", "category": "layer", "size_label": "M"}]
    sizes = ["XS - 36", "S - 38", "M - 40", "L - 42"]
    assert recommend_size({"category": "layer", "available_sizes": sizes}, {}, owned, {})["recommended_size"] == "M - 40"


def test_sizes_are_put_in_order():
    assert ordered_sizes(["L", "S", "XL", "M"]) == ["S", "M", "L", "XL"]
    assert ordered_sizes(["10", "8.5", "9"]) == ["8.5", "9", "10"]


def test_shopify_data_fills_sizes_and_price():
    p = parse_product("<title>Tee</title>", "https://brand.example.com/products/tee")
    merge_shopify(p, {"title": "Tee", "vendor": "Brand", "price": 4800, "type": "T-Shirts",
                      "options": [{"name": "Color", "values": ["White"]}, {"name": "Size", "values": ["S", "M"]}]})
    assert (p.price, p.available_sizes, p.brand, p.category) == (48.0, ["S", "M"], "Brand", "top")
    assert shopify_product_url("https://brand.example.com/products/tee?variant=1") == "https://brand.example.com/products/tee.js"


def test_numeric_waist_sizes_shift_by_one_step():
    owned = [{"id": "a", "category": "bottom", "size_label": "32x30"}]
    feedback = {"a": [{"overall_fit": "too_large"}]}
    rec = recommend_size({"category": "bottom", "available_sizes": ["34", "28", "30", "32"]}, {}, owned, feedback)
    assert rec["recommended_size"] == "30"


def test_ignores_other_categories_and_falls_back_to_measurements():
    owned = [{"id": "a", "category": "shoes", "size_label": "9"}]
    rec = recommend_size({"category": "bottom", "available_sizes": ["30", "32", "34"]}, {"waist": 81}, owned, {})
    assert rec["recommended_size"] == "32" and rec["method"] == "general_guide"


def test_no_data_explains_what_to_add():
    rec = recommend_size({"category": "top", "available_sizes": ["S", "M"]}, {}, [], {})
    assert rec["recommended_size"] is None and rec["confidence"] == "none"
    assert "measurements" in rec["reason"]


# -------------------------------------------------------------- photos ---

def test_large_photo_is_shrunk_to_jpeg():
    buf = BytesIO()
    Image.new("RGBA", (4032, 3024), (200, 10, 10, 128)).save(buf, "PNG")
    data, ctype, ext = shrink_image(buf.getvalue(), "image/png")
    assert (ctype, ext) == ("image/jpeg", "jpg")
    with Image.open(BytesIO(data)) as out:
        assert max(out.size) == MAX_SIDE and out.mode == "RGB"


def test_unreadable_photo_is_kept_as_is():
    assert shrink_image(b"not an image", "image/heic") == (b"not an image", "image/heic", "heic")
