import { authFetch } from "./authApi";
import { normalizeBreedingAnimal } from "./listingsApi";

// The signed-in seller's own shop page settings (backend shop app, /api/v1/account/shop/).

function normalizeShop(shop) {
  return { story: shop.story || "", bannerUrl: shop.banner_url || "" };
}

export async function getMyShop() {
  return normalizeShop(await authFetch("/account/shop/", { method: "GET" }));
}

export async function saveShopStory(story) {
  return normalizeShop(await authFetch("/account/shop/", { method: "PATCH", body: JSON.stringify({ story }) }));
}

export async function uploadShopBanner(file) {
  const body = new FormData();
  body.append("banner", file);
  return normalizeShop(await authFetch("/account/shop/banner/", { method: "POST", body }));
}

export async function removeShopBanner() {
  return normalizeShop(await authFetch("/account/shop/banner/", { method: "DELETE" }));
}

export async function getMyBreedingAnimals() {
  return (await authFetch("/account/shop/animals/", { method: "GET" })).map(normalizeBreedingAnimal);
}

// `photo` is a File to upload, or null to keep the current one; `removePhoto` drops it.
function animalForm({ name, species, morph, sex, note }, photo, removePhoto) {
  const body = new FormData();
  body.append("name", name);
  body.append("species", species);
  body.append("morph", morph);
  body.append("sex", sex);
  body.append("note", note);
  if (photo) body.append("photo", photo);
  else if (removePhoto) body.append("remove_photo", "true");
  return body;
}

export async function addBreedingAnimal(fields, photo) {
  const body = animalForm(fields, photo, false);
  return normalizeBreedingAnimal(await authFetch("/account/shop/animals/", { method: "POST", body }));
}

export async function updateBreedingAnimal(id, fields, photo, removePhoto) {
  const body = animalForm(fields, photo, removePhoto);
  return normalizeBreedingAnimal(await authFetch(`/account/shop/animals/${id}/`, { method: "PATCH", body }));
}

export async function deleteBreedingAnimal(id) {
  return authFetch(`/account/shop/animals/${id}/`, { method: "DELETE" });
}

export async function reorderBreedingAnimals(ids) {
  const animals = await authFetch("/account/shop/animals/order/", { method: "POST", body: JSON.stringify({ ids }) });
  return animals.map(normalizeBreedingAnimal);
}
