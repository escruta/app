import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

// Requests go through the Rust HTTP client so the local core does not need CORS.
export const appFetch: typeof fetch = async (input, init) => {
  const headers = new Headers(init?.headers);
  if (!headers.has("User-Agent")) {
    headers.set("User-Agent", navigator.userAgent);
  }

  return tauriFetch(input, { ...init, headers });
};
