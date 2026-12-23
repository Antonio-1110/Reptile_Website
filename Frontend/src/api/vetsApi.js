import { API_URL, apiFetch, requestFailedMessage } from "./http";

// The public list of clinics that treat reptiles (/vets). Staff keep it in the admin.
export async function getVetClinics() {
  const response = await apiFetch(`${API_URL}/vet-clinics/`, { method: "GET" });
  if (!response.ok) {
    const error = new Error(requestFailedMessage(response.status));
    error.status = response.status;
    throw error;
  }
  return response.json();
}
