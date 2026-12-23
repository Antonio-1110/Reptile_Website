import { API_URL, apiFetch } from "./http";

// The notice staff can show at the top of every page (staff/views.PublicBanner). A failure just means
// no banner.
export async function getSiteBanner() {
  const response = await apiFetch(`${API_URL}/site/banner/`, { method: "GET" });
  if (!response.ok) return { active: false };
  return response.json();
}
