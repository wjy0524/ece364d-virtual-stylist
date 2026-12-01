"""Shopping links: import product details from a pasted URL (Week 5) and
recommend a size for it (Week 6)."""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from supabase import Client

from app.deps import CurrentUser, get_current_user, get_db
from app.product_import import ImportedProduct, ProductImportError, import_product
from app.schemas import LinkedProductCreate, LinkedProductUpdate
from app.size_recommender import recommend_size

router = APIRouter(prefix="/api/products", tags=["products"])


def _get_product(db: Client, product_id: str) -> dict:
    rows = db.table("linked_products").select("*").eq("id", product_id).execute().data
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    return rows[0]


def _imported_fields(found: ImportedProduct) -> dict:
    fields = {
        "name": found.name,
        "brand": found.brand,
        "category": found.category,
        "image_url": found.image_url,
        "price": found.price,
        "currency": found.currency,
    }
    out = {k: v for k, v in fields.items() if v is not None}
    out["available_sizes"] = found.available_sizes
    return out


async def _run_import(url: str) -> tuple[dict, str | None]:
    """Returns (columns to save, error message for the user or None)."""
    try:
        found = await run_in_threadpool(import_product, url)
    except ProductImportError as exc:
        return {"import_status": "failed"}, str(exc)
    if not found.found_anything:
        return {"import_status": "failed"}, "This store doesn't share product details. Add them yourself."
    return {**_imported_fields(found), "import_status": "imported"}, None


@router.get("")
def list_products(db: Client = Depends(get_db)):
    return db.table("linked_products").select("*").order("created_at", desc=True).execute().data


@router.post("", status_code=status.HTTP_201_CREATED)
async def link_product(body: LinkedProductCreate, user: CurrentUser = Depends(get_current_user), db: Client = Depends(get_db)):
    url = str(body.url)
    if body.manual:
        details = body.model_dump(mode="json", exclude={"url", "manual"}, exclude_none=True)
        columns = {**details, "import_status": "manual"}
    else:
        columns, error = await _run_import(url)
        if error:
            # Nothing is saved; the app offers to add the details by hand instead.
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, {"code": "import_failed", "message": error}
            )
    row = {"user_id": user.id, "url": url, "retailer": body.url.host, **columns}
    saved = db.table("linked_products").insert(row).execute().data[0]
    return {**saved, "import_error": None}


@router.get("/{product_id}")
def get_product(product_id: str, db: Client = Depends(get_db)):
    return _get_product(db, product_id)


@router.patch("/{product_id}")
def update_product(product_id: str, body: LinkedProductUpdate, db: Client = Depends(get_db)):
    current = _get_product(db, product_id)
    changes = body.model_dump(mode="json", exclude_unset=True)
    if not changes:
        return current
    if current.get("import_status") in ("pending", "failed"):
        changes["import_status"] = "manual"
    return db.table("linked_products").update(changes).eq("id", product_id).execute().data[0]


@router.post("/{product_id}/reimport")
async def reimport_product(product_id: str, db: Client = Depends(get_db)):
    current = _get_product(db, product_id)
    columns, error = await _run_import(current["url"])
    if error:
        # keep what the user already typed; just report the failure
        return {**current, "import_error": error}
    saved = db.table("linked_products").update(columns).eq("id", product_id).execute().data[0]
    return {**saved, "import_error": None}


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: str, db: Client = Depends(get_db)):
    _get_product(db, product_id)
    db.table("linked_products").delete().eq("id", product_id).execute()


@router.get("/{product_id}/size-recommendation")
def size_recommendation(product_id: str, user: CurrentUser = Depends(get_current_user), db: Client = Depends(get_db)):
    product = _get_product(db, product_id)
    profile = db.table("profiles").select("measurements").eq("id", user.id).execute().data
    measurements = (profile[0].get("measurements") if profile else None) or {}

    owned: list[dict] = []
    feedback: dict[str, list[dict]] = {}
    if product.get("category"):
        owned = (
            db.table("clothing_items")
            .select("id, category, size_label, brand")
            .eq("category", product["category"])
            .execute()
            .data
        )
        ids = [i["id"] for i in owned if i.get("size_label")]
        if ids:
            rows = db.table("fit_feedback").select("item_id, overall_fit, created_at").in_("item_id", ids).execute().data
            for r in rows:
                feedback.setdefault(r["item_id"], []).append(r)
    return recommend_size(product, measurements, owned, feedback)
