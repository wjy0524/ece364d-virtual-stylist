# ECE 364D — Virtual Stylist

A mobile app (Expo / React Native) that builds a digital closet from the clothes you already own, records how they fit, suggests outfits from that closet, and recommends a size when you paste a shopping link.

**Fall 2026 MVP:** onboarding · digital closet · fit feedback · outfit recommendations · shopping link + size recommendation
**Spring 2027:** virtual try-on (BlazePose + VITON-HD / IDM-VTON), better recommendations

Scope follows the Prior Art report (Ch. 5). This semester builds Tier 2 (wardrobe + recommendation, our own contribution). Next semester adds Tier 1 try-on: BlazePose runs in the browser and synthesis runs on a hosted GPU, so user body photos stay on-device as much as possible. Out of scope: video, 3D cloth simulation, training from scratch, and layered-outfit compositing.

## Team

| Area | Owner | Folder |
|---|---|---|
| Product / UX | Joshua | `docs/` |
| Frontend | Yasir | `frontend/` |
| Backend | Jaeyeon | `backend/` |
| AI / Recommendations | Avery | `ai/` |

## Architecture

```
Expo app (frontend/)  ──REST + Supabase JWT──▶  FastAPI (backend/)  ──▶  Supabase (Postgres, Auth, private Storage)
        │                                              ├──▶  FashionCLIP image classification (ai/)
        │                                              └──▶  store product pages (link import)
        └── Supabase Auth (sign-in)
```

- The frontend signs users in with **Supabase Auth** and sends the access token to the API as `Authorization: Bearer <token>`.
- The backend talks to Supabase **as that user**, so Row Level Security guarantees nobody can read another user's closet.
- Clothing photos live in the private `closet-images` bucket; the API returns short-lived signed URLs.
- Clothing images are classified on the backend with the FashionCLIP module in `ai/`; the model is loaded once per backend process.
- Pasting a shopping link imports the product (name, image, price, sizes) and recommends a size from the store's size chart, the user's closet + fit feedback, or their measurements.

## Status (Fall 2026)

| Week | Milestone | State |
|---|---|---|
| 1-3 | Backend, auth, closet, photo upload, classification | ✅ |
| 4 | Outfit recommendations | ✅ |
| 5 | Shopping link import | ✅ |
| 6 | Size recommendation | ✅ |
| 7 | Polish: bottom tabs, restyle, smaller photos, cleanup | ✅ |

## Workflow

1. Branch off `main`: `feature/<area>-<thing>` (e.g. `feature/frontend-closet-grid`)
2. Open a pull request into `main`; get one teammate to review
3. Never commit `.env` files or keys

## Getting started

- Backend: see [`backend/README.md`](backend/README.md)
- Frontend: see [`frontend/README.md`](frontend/README.md)

Quick demo on a Mac (iOS Simulator):

```bash
# terminal 1
cd backend && source .venv/bin/activate && uvicorn app.main:app --host 0.0.0.0 --port 8000
# terminal 2
cd frontend && npm install && npx expo start -c --ios
```

`frontend/.env.local` needs `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` and
`EXPO_PUBLIC_API_URL` (`http://localhost:8000` for the simulator, `http://<your Mac's IP>:8000` for a phone).
