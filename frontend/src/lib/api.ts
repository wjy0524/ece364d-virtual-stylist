import { Platform } from 'react-native';
import { File as DeviceFile } from 'expo-file-system';
import { supabase } from './supabase';

type Photo = { uri: string; name?: string | null; mimeType?: string | null };
// Expo's fetch (SDK 52+) rejects React Native's old {uri, name, type} parts with
// "Unsupported FormDataPart implementation"; it needs a part exposing bytes().
// Browsers need a real File built from the picked image's Blob.
async function photoForm(photo: Photo) {
  const name = photo.name || `garment-${Date.now()}.jpg`;
  const type = photo.mimeType || 'image/jpeg';
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(photo.uri)).blob();
    form.append('file', new File([blob], name, { type: blob.type || type }));
  } else {
    form.append('file', { name, type, bytes: () => new DeviceFile(photo.uri).bytes() } as any);
  }
  return form;
}
export type Category = 'top' | 'bottom' | 'dress' | 'layer' | 'shoes' | 'accessory';
export type ClosetItem = {
  id: string; category: Category; subcategory?: string | null;
  color?: string | null; brand?: string | null;
  size?: string | null; tag_size?: string | null; size_label?: string | null;
  image_url?: string | null; signed_image_url?: string | null;
  image_signed_url?: string | null; image_path?: string | null;
  created_at?: string;
  [key: string]: unknown;
};
const base = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');
export const apiBase = base;

export class ApiError extends Error {
  constructor(message: string, public status: number, public detail: unknown) { super(message); }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}, expectedUserId?: string): Promise<T> {
  if (!base) throw new Error('Missing EXPO_PUBLIC_API_URL in frontend/.env.local');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please log in to continue.');
  // A form may have started submitting just before the account changed. Never
  // send the previous account's data with the new account's access token.
  if (expectedUserId && session.user.id !== expectedUserId)
    throw new Error('Your account changed. Please try again from the current account.');
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${session.access_token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, { ...options, headers });
  } catch (e) {
    throw new Error(`Cannot reach backend at ${base}. Check your Mac IP, Wi-Fi, and that Uvicorn uses --host 0.0.0.0. ${String(e)}`);
  }
  const raw = await response.text();
  let body: any;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
  if (!response.ok) {
    const detail = body && typeof body === 'object' ? (body.detail ?? body.message ?? body) : body;
    throw new ApiError(`API ${response.status} ${path}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`, response.status, detail);
  }
  return body as T;
}
export const getItems = async (expectedUserId?: string) => {
  const result = await apiRequest<ClosetItem[] | { items: ClosetItem[] } | { data: ClosetItem[] }>('/api/items', {}, expectedUserId);
  if (Array.isArray(result)) return result;
  if (result && 'items' in result && Array.isArray(result.items)) return result.items;
  if (result && 'data' in result && Array.isArray(result.data)) return result.data;
  return [];
};
export function getItem(id: string) { return apiRequest<ClosetItem>(`/api/items/${encodeURIComponent(id)}`); }
export function createItem({ tag_size, ...input }: { category: Category; subcategory?: string; color?: string; brand?: string; tag_size?: string }) {
  // The backend field is `size_label`; unknown fields like `tag_size` are silently dropped.
  return apiRequest<ClosetItem>('/api/items', { method: 'POST', body: JSON.stringify({ ...input, size_label: tag_size }) });
}
export type ItemChanges = { category?: Category; subcategory?: string; color?: string; brand?: string; size_label?: string };
export const updateItem = (id: string, changes: ItemChanges) =>
  apiRequest<ClosetItem>(`/api/items/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(changes) });
export const deleteItem = (id: string) => apiRequest<null>(`/api/items/${encodeURIComponent(id)}`, { method: 'DELETE' });

// ---- Fit feedback (feeds the closet-based size recommendation) ----
export type OverallFit = 'too_small' | 'slightly_tight' | 'fits_well' | 'slightly_loose' | 'too_large' | 'fits_as_desired';
export type FitIssueKind = 'tight' | 'loose' | 'short' | 'long';
export type FitIssue = { area: string; issue: FitIssueKind };
export type FitFeedback = { id: string; overall_fit: OverallFit; issues: FitIssue[]; notes?: string | null; created_at?: string };
export const getFitFeedback = (itemId: string) =>
  apiRequest<FitFeedback[]>(`/api/items/${encodeURIComponent(itemId)}/fit-feedback`);
export const addFitFeedback = (itemId: string, body: { overall_fit: OverallFit; issues: FitIssue[]; notes?: string }) =>
  apiRequest<FitFeedback>(`/api/items/${encodeURIComponent(itemId)}/fit-feedback`, { method: 'POST', body: JSON.stringify(body) });

export type Classification = { top_prediction: { category: Category; subcategory?: string | null } };
export async function classifyImage(photo: Photo) {
  return apiRequest<Classification>('/api/items/classify', { method: 'POST', body: await photoForm(photo) });
}
export async function uploadItemImage(id: string, photo: Photo) {
  return apiRequest<unknown>(`/api/items/${encodeURIComponent(id)}/image`, { method: 'POST', body: await photoForm(photo) });
}
export type Outfit = {
  id: string; occasion: string; items: ClosetItem[]; explanation: string; ranking_score: number;
  score_breakdown?: { occasion: number; style: number; color: number; diversity: number };
  feedback?: boolean | null;
};
export type RecommendationResult = {
  recommendations: Outfit[]; message: string | null;
  missing_categories: string[]; metadata_missing: string[]; occasion: string;
};
export function getRecommendations(occasion?: string, expectedUserId?: string) {
  return apiRequest<RecommendationResult>(`/api/recommendations${occasion ? `?occasion=${encodeURIComponent(occasion)}` : ''}`, {}, expectedUserId);
}
export const getSavedOutfits = (expectedUserId?: string) => apiRequest<Outfit[]>('/api/recommendations/saved', {}, expectedUserId);
export function saveOutfit(o: Outfit, expectedUserId?: string) {
  return apiRequest<unknown>('/api/recommendations/saved', { method: 'POST', body: JSON.stringify({
    item_ids: o.items.map(i => i.id), occasion: o.occasion, explanation: o.explanation, ranking_score: o.ranking_score,
  }) }, expectedUserId);
}
export const unsaveOutfit = (id: string, expectedUserId?: string) => apiRequest<null>(`/api/recommendations/saved/${encodeURIComponent(id)}`, { method: 'DELETE' }, expectedUserId);
export function rateOutfit(o: Outfit, helpful: boolean, expectedUserId?: string) {
  return apiRequest<unknown>('/api/recommendations/feedback', { method: 'POST', body: JSON.stringify({
    item_ids: o.items.map(i => i.id), occasion: o.occasion, helpful,
  }) }, expectedUserId);
}
export type StylePreferences = {
  aesthetics: string[];
  preferred_fits: string[];
  occasions: string[];
  disliked_items: string[];
};
export function savePreferences(input: StylePreferences, expectedUserId?: string) {
  return apiRequest<unknown>('/api/me/preferences', { method: 'PUT', body: JSON.stringify(input) }, expectedUserId);
}

// ---- Shopping links (W5) + size recommendation (W6) ----
export type Product = {
  id: string; url: string; retailer?: string | null;
  name?: string | null; brand?: string | null; category?: Category | null;
  image_url?: string | null; price?: number | null; currency?: string | null;
  available_sizes: string[]; size_chart?: unknown;
  import_status: 'pending' | 'imported' | 'manual' | 'failed';
  import_error?: string | null; created_at?: string;
};
export type SizeRecommendation = {
  recommended_size: string | null;
  confidence: 'high' | 'medium' | 'low' | 'none';
  method: 'size_chart' | 'closet' | 'general_guide' | 'none';
  reason: string; available_sizes: string[];
};
export function formatPrice(p: Pick<Product, 'price' | 'currency'>) {
  if (p.price == null) return null;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency || 'USD' }).format(p.price);
  } catch {
    return `${p.price} ${p.currency || ''}`.trim();
  }
}
export const getProducts = (expectedUserId?: string) => apiRequest<Product[]>('/api/products', {}, expectedUserId);
export const getProduct = (id: string, expectedUserId?: string) => apiRequest<Product>(`/api/products/${encodeURIComponent(id)}`, {}, expectedUserId);
export const addProduct = (url: string, expectedUserId?: string) => apiRequest<Product>('/api/products', { method: 'POST', body: JSON.stringify({ url }) }, expectedUserId);
export type ProductDetails = Partial<Pick<Product, 'name' | 'brand' | 'category' | 'price' | 'available_sizes'>>;
export const addManualProduct = (url: string, details: ProductDetails) =>
  apiRequest<Product>('/api/products', { method: 'POST', body: JSON.stringify({ url, manual: true, ...details }) });
/** The message when the backend couldn't read a product page (nothing was saved), else null. */
export function importFailure(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.status !== 422) return null;
  const d = e.detail as { code?: string; message?: string } | null;
  return d && typeof d === 'object' && d.code === 'import_failed' ? d.message || 'No product details found.' : null;
}
export const reimportProduct = (id: string, expectedUserId?: string) => apiRequest<Product>(`/api/products/${encodeURIComponent(id)}/reimport`, { method: 'POST' }, expectedUserId);
export function updateProduct(id: string, changes: ProductDetails, expectedUserId?: string) {
  return apiRequest<Product>(`/api/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(changes) }, expectedUserId);
}
export const deleteProduct = (id: string, expectedUserId?: string) => apiRequest<null>(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' }, expectedUserId);
export const getSizeRecommendation = (id: string, expectedUserId?: string) =>
  apiRequest<SizeRecommendation>(`/api/products/${encodeURIComponent(id)}/size-recommendation`, {}, expectedUserId);

// ---- Profile: body measurements, stored in cm ----
export type Measurements = Partial<Record<'height' | 'chest' | 'waist' | 'hips' | 'inseam' | 'shoulders' | 'sleeve' | 'foot_length', number>>;
export type CurrentUser = {
  email: string | null;
  profile: { measurements?: Measurements | null; display_name?: string | null } | null;
  style_preferences: StylePreferences | null;
};
export const getMe = (expectedUserId?: string) => apiRequest<CurrentUser>('/api/me', {}, expectedUserId);
export const saveMeasurements = (measurements: Measurements, expectedUserId?: string) =>
  apiRequest<unknown>('/api/me', { method: 'PATCH', body: JSON.stringify({ measurements }) }, expectedUserId);
