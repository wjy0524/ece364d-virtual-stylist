<p align="center">
  <img src="frontend/assets/images/logo.png" alt="Virtual Stylist" width="240">
</p>

<p align="center">
  <b>Dress from what you own. Buy the right size.</b><br>
  A mobile app that turns your real closet into outfit ideas and size advice.<br>
  ECE 364D Senior Design · UT Austin · Fall 2026
</p>

---

## What it does

Most styling apps start from what they want to sell you. Virtual Stylist starts
from what is already in your closet.

| | Feature | How it works |
|---|---|---|
| 👕 | **Digital closet** | Snap a photo of a garment. The app suggests its type (FashionCLIP), and you confirm the brand and the size on its tag. |
| 📏 | **Fit history** | Record how each piece actually fits: overall (too small → too big) plus problem areas such as tight shoulders or short sleeves. |
| ✨ | **Outfits from your closet** | Get three ranked looks for an occasion, built only from items you own. Save the ones you like and rate whether they helped. |
| 🛍️ | **Size before you buy** | Paste a product link from an online store. The app imports the product and recommends a size, explaining why and how confident it is. |

Your measurements, photos and fit notes are private to your account.

## A quick tour

1. **Sign up** and answer a few style questions (aesthetics, fits, occasions).
2. **Closet → Add**: take a photo. The category is filled in for you; add brand and tag size.
3. Open an item and tap **How does it fit?** to record the fit.
4. **Outfits**: pick an occasion and browse three looks from your own closet.
5. **Shop**: paste a link such as `https://www.everlane.com/products/...`. You will see the price, the available sizes and **Your size**, for example:
   > **L** · Good match. *You usually wear M in tops, but your fit notes say it runs small on you.*
6. Optional: **Home → Measurements** (inches or cm) for chart-based recommendations.

## How the size recommendation works

The recommender tries the most reliable source first and always says which one it used.

| Priority | Source | Confidence |
|---|---|---|
| 1 | The store's **size chart** compared with your measurements | High when every measurement fits the size |
| 2 | Sizes you **own in the same category**, adjusted by your newest fit note (e.g. a "too small" M points to L) | Medium with fit notes, low without |
| 3 | A **general sizing guide** using your chest and waist | Low |

If none of these apply, it does not guess. It tells you what to add instead.

**Product import.** Many stores publish structured product data
(schema.org / Open Graph), and Shopify stores (Everlane, Allbirds, Kotn,
Taylor Stitch, ...) also expose exact sizes and prices. When a store blocks
automated requests, nothing is saved; the app offers to enter the details by hand.

## Architecture

```
┌──────────────────────┐   HTTPS + Supabase JWT   ┌──────────────────────┐
│  Expo app (iOS /     │ ───────────────────────▶ │  FastAPI backend     │
│  Android / web)      │                          │                      │
│  frontend/           │                          │  backend/            │
└──────────┬───────────┘                          └───┬──────────┬───────┘
           │ sign-in                                  │          │
           ▼                                          ▼          ▼
┌──────────────────────┐                ┌────────────────┐  ┌─────────────────┐
│  Supabase Auth       │                │  Supabase      │  │  FashionCLIP    │
└──────────────────────┘                │  Postgres +    │  │  classifier     │
                                        │  private       │  │  ai/            │
                                        │  Storage       │  └─────────────────┘
                                        └────────────────┘
```

- **Security by default.** The app sends the user's Supabase token with every request, and the backend queries the database *as that user*. Row Level Security on every table means one user can never read another user's closet.
- **Private photos.** Images live in a private bucket and are served through short-lived signed URLs. Uploads are resized on the server (max 1280 px) so the closet loads quickly on mobile.
- **Safe link import.** Links that point to private or local network addresses are refused, every redirect is re-checked, and pages are size- and time-limited.

| Layer | Stack |
|---|---|
| Mobile app | Expo SDK 58, React Native, Expo Router, TypeScript |
| Backend | Python 3.13, FastAPI, Pydantic, Pillow, httpx |
| Data & auth | Supabase (Postgres with RLS, Auth, Storage) |
| AI | FashionCLIP (`patrickjohncyh/fashion-clip`) via Hugging Face Transformers |

## Getting started

**You will need:** Python 3.11 or newer (we use 3.13), Node.js 20 LTS or newer, a free [Supabase](https://supabase.com)
project, and either Xcode (iOS Simulator) or the Expo Go app on your phone.

### 1. Set up Supabase (once)

In the Supabase SQL Editor, run the migrations in order:

```
backend/supabase/migrations/0001_init.sql
backend/supabase/migrations/0002_fit_feedback_details.sql
backend/supabase/migrations/0003_recommendations.sql
```

Then enable **Authentication → Providers → Email** (turn off "Confirm email" while developing).

### 2. Start the backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # add your Supabase URL and anon key
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Check http://localhost:8000/health, or browse the interactive API docs at http://localhost:8000/docs.
The first start downloads the FashionCLIP model in the background; photo classification is available once it finishes.

### 3. Start the app

```bash
cd frontend
npm install
cp .env.example .env.local  # same Supabase values + the backend URL
npx expo start --ios        # or scan the QR code with Expo Go
```

On a phone, set `EXPO_PUBLIC_API_URL` to your computer's IP address
(for example `http://192.168.1.20:8000`) instead of `localhost`.
Campus Wi-Fi blocks phone-to-laptop connections, so use a personal hotspot.

### 4. Run the tests

```bash
cd backend && pytest        # API, product import, size recommendation, photo resizing
cd frontend && npx tsc --noEmit
```

## Project structure

```
backend/     FastAPI app, database migrations, tests          → backend/README.md
frontend/    Expo mobile app                                   → frontend/README.md
ai/          FashionCLIP clothing classifier (Python package)  → ai/README.md
docs/        Product and UX notes                              → docs/README.md
```

## Roadmap

| Week | Milestone | Status |
|---|---|---|
| 1–3 | Accounts, closet, photo upload and classification, fit history | ✅ Done |
| 4 | Outfit recommendations with save and feedback | ✅ Done |
| 5 | Shopping link import | ✅ Done |
| 6 | Size recommendation and measurements | ✅ Done |
| 7 | Polish: tab navigation, item editing, launch screen | ✅ Done |
| Spring 2027 | Virtual try-on (BlazePose + VITON-HD / IDM-VTON), smarter recommendations | Planned |

Next semester adds virtual try-on, following our Prior Art report (Ch. 5). Pose
detection runs on the device and image synthesis runs on a hosted GPU, so body
photos stay on the phone as much as possible.

## Team

| Role | Member | Area |
|---|---|---|
| Product / UX | Joshua | `docs/` |
| Frontend | Yasir | `frontend/` |
| Backend | Jaeyeon | `backend/` |
| AI / Recommendations | Avery | `ai/` |

### Contributing

1. Branch off `main`: `feature/<short-name>`.
2. Open a pull request and ask a teammate for a review before merging.
3. Never commit `.env` files or keys. They are gitignored; share them privately.
