import token from "@/util/token";
export async function request(path, { method = "GET", body, params, signal, blob = false } = {}) {
  const url = new URL("/api" + path, window.location.origin);
  for (const [k, v] of Object.entries(params || {}))
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  const headers = {};
  if (token.get()) headers.Authorization = "Bearer " + token.get();
  if (body && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch(url, {
    method,
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    signal
  });
  if (response.status === 401) {
    token.clear();
    window.dispatchEvent(new Event("auth-invalid"));
  }
  if (blob && response.ok) return response.blob();
  const result = await response.json();
  if (!response.ok) {
    const e = new Error(result.message || "请求失败");
    e.status = response.status;
    e.details = result.details;
    throw e;
  }
  return result.data;
}
export const get = (p, params, options = {}) => request(p, { params, ...options });
export const post = (p, body) => request(p, { method: "POST", body });
export const patch = (p, body) => request(p, { method: "PATCH", body });
export const put = (p, body) => request(p, { method: "PUT", body });
export const upload = (p, body) => request(p, { method: "POST", body });
export async function download(p, params) {
  const blob = await request(p, { params, blob: true });
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "students." + (params?.format || "xlsx");
  a.click();
  URL.revokeObjectURL(url);
}
