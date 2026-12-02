# Backend (Jaeyeon)

FastAPI + Supabase (Postgres, Auth, private Storage).

## Setup

macOS:

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in values from Supabase → Project Settings → API
uvicorn app.main:app --host 0.0.0.0 --port 8000   # 0.0.0.0 so a phone on the same Wi-Fi can reach it
```

Windows:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env # fill in values from Supabase → Project Settings → API
uvicorn app.main:app --reload
```

- Health check: http://localhost:8000/health
- Interactive API docs: http://localhost:8000/docs
- Tests: `pytest`
- The requirements install the local `ai/` package, PyTorch, Transformers and Pillow. The first backend startup downloads FashionCLIP from Hugging Face in the background and caches it outside the repository. The API is available while it loads; image classification returns a temporary `503` until the model is ready.
- CPU inference works by default. If a CUDA-enabled PyTorch build is installed and a CUDA GPU is available, FashionCLIP uses it automatically.
- Online item creation and photo storage require a signed-in Supabase session. Classification also requires a session unless the local demo setting below is enabled. No Google Cloud credentials are used.
- For local demo-mode prediction without signing in, set `ALLOW_DEMO_CLASSIFICATION=true` in `.env` and restart the backend. This only permits anonymous classification; item creation and storage uploads remain authenticated. Keep the setting false outside local testing.
- On macOS/Linux, use `python3 -m venv .venv`, `source .venv/bin/activate`, and `cp .env.example .env` for the corresponding setup commands.

## Supabase (one-time)

1. Create a project at supabase.com.
2. SQL Editor → paste and run `supabase/migrations/0001_init.sql`. This creates the tables, RLS policies, sign-up trigger and the private `closet-images` bucket.
3. Run `supabase/migrations/0002_fit_feedback_details.sql` to add garment cut and the expanded fit-feedback scale.
4. Run `supabase/migrations/0003_recommendations.sql` to create the user-owned saved-outfit and recommendation-feedback tables.
5. Authentication → Providers → Email: enabled (turn off "Confirm email" while developing).
6. Copy the project URL and anon key into `.env` (and share them with the frontend).

## Data model

```
auth.users ─1:1─ profiles ─1:1─ style_preferences
                    │
                    ├─1:N─ clothing_items ─1:N─ fit_feedback
                    └─1:N─ linked_products
```

| Table | Purpose |
|---|---|
| `profiles` | display name, optional measurements (cm). Created automatically on sign-up |
| `style_preferences` | onboarding answers: aesthetics, preferred fits, occasions, disliked items |
| `clothing_items` | closet: category, subcategory, brand, labeled size, garment cut (fitted / slim / regular / relaxed / oversized), color, pattern, style tags, image path, raw AI tags |
| `fit_feedback` | per-garment fit history: overall fit (too_small / slightly_tight / fits_as_desired / slightly_loose / too_large; legacy `fits_well` is retained) + structured area/issue pairs and optional notes |
| `linked_products` | pasted shopping links + imported product data and size chart |
| `saved_outfits` | user-owned outfit combinations assembled from clothing item IDs |
| `recommendation_feedback` | helpful/not-helpful responses for outfit recommendations |

Every table has RLS `user_id = auth.uid()`. Images are stored at `closet-images/<user_id>/<item_id>.<ext>` and only the owner can read them.

## API

All `/api/*` routes need `Authorization: Bearer <supabase access token>`.

| Method | Path | Description |
|---|---|---|
| GET | `/health` | liveness |
| GET | `/api/me` | profile + style preferences |
| PATCH | `/api/me` | update display name / measurements |
| PUT | `/api/me/preferences` | save onboarding answers |
| GET | `/api/items` | list closet (with signed image URLs) |
| GET | `/api/items/fit-feedback/history` | list the signed-in user's fit feedback across items, including garment details |
| POST | `/api/items` | add item |
| POST | `/api/items/classify` | classify an uploaded image (multipart `file`; returns top two FashionCLIP predictions) |
| GET / PATCH / DELETE | `/api/items/{id}` | read / edit / delete item |
| POST | `/api/items/{id}/image` | upload photo (multipart `file`, ≤10 MB) |
| GET / POST | `/api/items/{id}/fit-feedback` | read fit history for an item / add feedback |
| PUT | `/api/items/{id}/fit-feedback/{feedback_id}` | edit an existing fit feedback entry |
| GET / POST | `/api/products` | list links / paste a link: the page is fetched and its name, brand, image, price, sizes and category are imported. If nothing can be read (store blocks it, no product data), nothing is saved and it returns 422 `{code: "import_failed", message}`. Send `manual: true` with `name` (plus optional brand, category, sizes, price) to save it without fetching (`import_status` = `manual`) |
| GET / PATCH / DELETE | `/api/products/{id}` | read / fix details by hand (name, brand, category, sizes, price, size chart) / remove |
| POST | `/api/products/{id}/reimport` | try the import again |
| GET | `/api/products/{id}/size-recommendation` | recommended size + confidence + one-line reason |
| GET | `/api/recommendations?occasion=Everyday` | rank up to three outfits using the signed-in user's owned items and saved preferences |
| GET / POST | `/api/recommendations/saved` | list or save owned-wardrobe outfit combinations |
| DELETE | `/api/recommendations/saved/{outfit_key}` | unsave an owned outfit |
| POST | `/api/recommendations/feedback` | save helpful/not-helpful feedback for a recommendation |

### Product import (`app/product_import.py`)

Reads the metadata stores publish for search engines: schema.org `Product` /
`ProductGroup` JSON-LD first, then Open Graph tags. Shopify stores (Everlane,
Allbirds, Kotn, Outdoor Voices, Taylor Stitch, ...) also expose
`/products/<handle>.js`, which gives exact sizes and price. Links that resolve
to private/local addresses are refused, every redirect is re-checked, and pages
are capped at 3 MB / 8 s. Some large retailers (e.g. Levi's, Madewell) block
automated requests; for those, nothing is saved and the app offers to enter the
details by hand (`manual: true`).

### Size recommendation (`app/size_recommender.py`)

Pure functions, tried in order:

1. **Store size chart** vs. the user's measurements (cm in `profiles.measurements`) - `high` when every measurement falls inside the size's range, otherwise `medium` for the closest size.
2. **Closet** - sizes the user owns in the same category, shifted by the item's newest fit note (`too_small` +1 size, `slightly_tight` +½, `slightly_loose` -½, `too_large` -1). Works for letter sizes (XS-XXXL, "Medium", "XS - 36") and numeric ones (waist 32, shoe 9.5). `medium` with feedback, `low` without.
3. **General guide** - a generic chest/waist chart when only measurements exist (`low`).

Otherwise it returns `recommended_size: null` and tells the user what to add.

### Photos

Uploads are shrunk on the server to at most 1280 px JPEG (EXIF rotation applied)
before storage. Phone originals were 3-5 MB each and made the closet grid slow
to load on mobile.

Recommendations are generated by deterministic rules in
`app/recommendation_engine.py`; no new model is trained or used. The ranker
uses occasion compatibility (40%), saved aesthetic/fit preferences (30%),
recorded color compatibility (20%), and diversity from already-selected looks
(10%). It uses available clothing fields (`category`, `subcategory`, `color`,
`pattern`, `style_tags`, `garment_cut`, and the private image path); missing
metadata is reported to the frontend and receives a neutral score rather than
blocking recommendations. The onboarding page saves aesthetics and occasions
to `style_preferences`; its size and favorite-color answers remain browser-only
because those fields are not currently in the database schema.
