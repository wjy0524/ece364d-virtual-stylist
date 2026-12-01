"""Week 6: which size of a linked product should this user buy?

Three sources, best first:
1. size_chart   - the store's chart vs. the user's body measurements.
2. closet       - sizes the user already owns in the same category, nudged by their
                  fit feedback ("M was too tight" -> L).
3. general_guide- a generic chest/waist chart, when we only have measurements.
Pure functions, no database access, so it is easy to unit test.
"""

from __future__ import annotations

import re
from collections import Counter
from statistics import mean
from typing import Any

CM_PER_INCH = 2.54
LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"]
LETTER_ALIASES = {
    "XXSMALL": "XXS", "XXS": "XXS",
    "XSMALL": "XS", "EXTRASMALL": "XS", "XS": "XS",
    "SMALL": "S", "S": "S",
    "MEDIUM": "M", "MED": "M", "M": "M",
    "LARGE": "L", "L": "L",
    "XLARGE": "XL", "EXTRALARGE": "XL", "XL": "XL",
    "XXLARGE": "XXL", "2XL": "XXL", "XXL": "XXL", "2X": "XXL",
    "XXXLARGE": "XXXL", "3XL": "XXXL", "XXXL": "XXXL", "3X": "XXXL",
}
# + means "this size was too small, go bigger"
FIT_SHIFT = {
    "too_small": 1.0,
    "slightly_tight": 0.5,
    "fits_as_desired": 0.0,
    "fits_well": 0.0,
    "slightly_loose": -0.5,
    "too_large": -1.0,
}
# Generic unisex guide in inches; only used when the store gives no chart.
GENERAL_GUIDE = {
    "top": ("chest", {"XS": (32, 34), "S": (35, 37), "M": (38, 40), "L": (41, 43), "XL": (44, 46), "XXL": (47, 49)}),
    "layer": ("chest", {"XS": (32, 34), "S": (35, 37), "M": (38, 40), "L": (41, 43), "XL": (44, 46), "XXL": (47, 49)}),
    "bottom": ("waist", {"XS": (26, 27), "S": (28, 30), "M": (31, 33), "L": (34, 36), "XL": (37, 39), "XXL": (40, 42)}),
}


# ---------------------------------------------------------------------------
# Size labels
# ---------------------------------------------------------------------------

def letter(label: str | None) -> str | None:
    if not label:
        return None
    key = re.sub(r"[\s\-_.]", "", label.upper())
    if key in LETTER_ALIASES:
        return LETTER_ALIASES[key]
    # "XS - 36", "M (8-10)", "L/G": the size letter comes first
    head = re.match(r"\s*([A-Za-z0-9]+)", label)
    return LETTER_ALIASES.get(head.group(1).upper()) if head else None


def number(label: str | None) -> float | None:
    """'32', '32x30', 'US 9.5', 'W32 L30' -> first number."""
    if not label:
        return None
    m = re.search(r"\d+(?:\.\d+)?", label)
    return float(m.group()) if m else None


def _position(label: str, scale: list[str]) -> float | None:
    """Where an owned size sits on the product's scale (may be fractional for numbers)."""
    if label in scale:
        return float(scale.index(label))
    if letter(label):
        letters = [letter(s) for s in scale]
        if letter(label) in letters:
            return float(letters.index(letter(label)))
        if all(letters):  # letter scale missing this size: place it by letter order
            target = LETTERS.index(letter(label))
            order = [LETTERS.index(x) for x in letters]  # type: ignore[arg-type]
            return _interpolate(target, order)
        return None
    value = number(label)
    nums = [number(s) for s in scale]
    if value is None or not all(n is not None for n in nums) or letter(scale[0]) is not None:
        return None
    return _interpolate(value, nums)  # type: ignore[arg-type]


def _interpolate(value: float, points: list[float]) -> float:
    if value <= points[0]:
        return 0.0
    for i in range(1, len(points)):
        if value <= points[i]:
            lo, hi = points[i - 1], points[i]
            return i - 1 + (value - lo) / (hi - lo if hi != lo else 1)
    return float(len(points) - 1)


def ordered_sizes(sizes: list[str]) -> list[str]:
    if sizes and all(letter(s) for s in sizes):
        return sorted(dict.fromkeys(sizes), key=lambda s: LETTERS.index(letter(s)))  # type: ignore[arg-type]
    if sizes and all(number(s) is not None for s in sizes):
        return sorted(dict.fromkeys(sizes), key=lambda s: number(s))  # type: ignore[arg-type, return-value]
    return list(dict.fromkeys(sizes))


# ---------------------------------------------------------------------------
# 1. Store size chart vs. body measurements
# ---------------------------------------------------------------------------

def _range(value: Any) -> tuple[float, float] | None:
    if isinstance(value, (int, float)):
        return float(value), float(value)
    if isinstance(value, (list, tuple)) and len(value) == 2 and all(isinstance(v, (int, float)) for v in value):
        return float(min(value)), float(max(value))
    return None


def from_size_chart(chart: dict | None, measurements_cm: dict[str, float]) -> dict | None:
    if not chart or not measurements_cm or not isinstance(chart.get("sizes"), dict):
        return None
    to_chart_unit = 1 / CM_PER_INCH if str(chart.get("unit", "cm")).lower().startswith("in") else 1.0
    body = {k.lower(): float(v) * to_chart_unit for k, v in measurements_cm.items() if isinstance(v, (int, float))}

    best: tuple[float, str, list[str]] | None = None
    for size, spec in chart["sizes"].items():
        if not isinstance(spec, dict):
            continue
        miss, compared = 0.0, []
        for area, raw in spec.items():
            rng = _range(raw)
            if rng is None or area.lower() not in body:
                continue
            v = body[area.lower()]
            lo, hi = rng
            width = max(hi - lo, 1.0)
            miss += max(lo - v, 0, v - hi) / width  # 0 when inside the range
            compared.append(area.lower())
        if compared and (best is None or miss < best[0]):
            best = (miss, size, compared)
    if best is None:
        return None
    miss, size, compared = best
    return {
        "recommended_size": size,
        "confidence": "high" if miss == 0 else "medium",
        "method": "size_chart",
        "reason": f"Your {', '.join(compared)} {'fall' if len(compared) > 1 else 'falls'} "
        f"{'within' if miss == 0 else 'closest to'} this store's {size} range.",
    }


# ---------------------------------------------------------------------------
# 2. Sizes already in the closet + fit feedback
# ---------------------------------------------------------------------------

def from_closet(
    category: str | None,
    available_sizes: list[str],
    owned_items: list[dict],
    feedback_by_item: dict[str, list[dict]],
) -> dict | None:
    if not category:
        return None
    same = [i for i in owned_items if i.get("category") == category and (i.get("size_label") or "").strip()]
    if not same:
        return None

    scale = ordered_sizes(available_sizes)
    if not scale:  # store listed no sizes: reason on the owned sizes themselves
        labels = [i["size_label"].strip() for i in same]
        scale = ordered_sizes(list(dict.fromkeys(labels)))
        if all(letter(s) for s in scale):
            scale = LETTERS

    points: list[float] = []
    shifts: list[float] = []
    used_feedback = False
    for item in same:
        pos = _position(item["size_label"].strip(), scale)
        if pos is None:
            continue
        fb = feedback_by_item.get(item["id"], [])
        # Newest note wins: "Update fit" in the app replaces how the item fits now
        # (e.g. it shrank), so older notes shouldn't outvote it.
        latest = max(fb, key=lambda f: f.get("created_at") or "") if fb else None
        shift = FIT_SHIFT.get(latest.get("overall_fit"), 0.0) if latest else 0.0
        used_feedback = used_feedback or bool(fb)
        points.append(pos + shift)
        shifts.append(shift)
    if not points:
        return None

    target = mean(points)
    index = min(max(int(round(target + 1e-9)), 0), len(scale) - 1)
    size = scale[index]

    usual = Counter(i["size_label"].strip() for i in same).most_common(1)[0][0]
    avg_shift = mean(shifts)
    if avg_shift >= 0.25:
        why = f"You usually wear {usual} in {category}s, but your fit notes say it runs small on you."
    elif avg_shift <= -0.25:
        why = f"You usually wear {usual} in {category}s, but your fit notes say it runs big on you."
    else:
        why = f"You usually wear {usual} in {category}s" + (" and it fits well." if used_feedback else ".")
    return {
        "recommended_size": size,
        "confidence": "medium" if used_feedback else "low",
        "method": "closet",
        "reason": why,
    }


# ---------------------------------------------------------------------------
# 3. Generic guide from measurements only
# ---------------------------------------------------------------------------

def from_general_guide(category: str | None, available_sizes: list[str], measurements_cm: dict[str, float]) -> dict | None:
    if category not in GENERAL_GUIDE:
        return None
    area, guide = GENERAL_GUIDE[category]  # type: ignore[index]
    value_cm = measurements_cm.get(area)
    if not isinstance(value_cm, (int, float)):
        return None
    inches = float(value_cm) / CM_PER_INCH

    scale = ordered_sizes(available_sizes)
    # Waist-sized bottoms (28, 30, 32...) are simply the waist in inches.
    if category == "bottom" and scale and all(number(s) is not None and not letter(s) for s in scale):
        size = min(scale, key=lambda s: abs((number(s) or 0) - inches))
        return {
            "recommended_size": size,
            "confidence": "low",
            "method": "general_guide",
            "reason": f"Your waist is about {inches:.0f} in. The store had no size chart, so this is a general guide.",
        }

    best = min(guide, key=lambda s: max(guide[s][0] - inches, 0, inches - guide[s][1]))
    if scale and all(letter(s) for s in scale) and best not in [letter(s) for s in scale]:
        pos = _position(best, scale)
        best = scale[int(round(pos))] if pos is not None else best
    elif scale and best in [letter(s) for s in scale]:
        best = scale[[letter(s) for s in scale].index(best)]
    return {
        "recommended_size": best,
        "confidence": "low",
        "method": "general_guide",
        "reason": f"Your {area} is about {inches:.0f} in. The store had no size chart, so this is a general guide.",
    }


def recommend_size(
    product: dict,
    measurements_cm: dict[str, float] | None,
    owned_items: list[dict],
    feedback_by_item: dict[str, list[dict]],
) -> dict:
    measurements_cm = measurements_cm or {}
    sizes = list(product.get("available_sizes") or [])
    category = product.get("category")
    result = (
        from_size_chart(product.get("size_chart"), measurements_cm)
        or from_closet(category, sizes, owned_items, feedback_by_item)
        or from_general_guide(category, sizes, measurements_cm)
    )
    if result is None:
        if not category:
            hint = "Set this product's category so we can compare it with your closet."
        else:
            hint = f"Add the tag size to a {category} you own, or add your measurements."
        result = {"recommended_size": None, "confidence": "none", "method": "none", "reason": hint}
    result["available_sizes"] = sizes
    return result
