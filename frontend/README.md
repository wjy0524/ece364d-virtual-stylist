# Frontend (Expo / React Native)

## Run

```bash
npm install
npx expo start -c --ios      # iOS Simulator on a Mac
npx expo start -c            # then scan the QR code with Expo Go on your phone
```

Create `frontend/.env.local` (gitignored):

```
EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable key>
EXPO_PUBLIC_API_URL=http://localhost:8000          # simulator
# EXPO_PUBLIC_API_URL=http://<Mac IP>:8000         # phone on the same Wi-Fi / hotspot
```

The backend must be started with `--host 0.0.0.0` for a phone to reach it.

## Structure

```
src/app/(tabs)/        bottom tabs: Home, Closet, Outfits, Shop
src/app/*.tsx          screens opened on top of the tabs:
                       auth, onboarding, add-item, item-details,
                       edit-item, fit-feedback, product (size
                       recommendation), add-product, measurements
src/data/fit.ts        fit labels and the problem areas per category
src/components/ui.tsx  shared look: colors, Page, Heading, Button, Chip, Field
src/components/intro.tsx  launch screen: logo fades in while the saved login loads
src/lib/api.ts         every backend call
src/lib/supabase.ts    Supabase Auth client
```

Navigation rule: tabs are the base layer. Other screens open on top and close
with `router.back()`; jumping to a tab from a stacked screen uses `goToTab()` so
screens never pile up.
