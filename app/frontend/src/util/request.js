// Legacy example pages retain envelope responses; business pages use api/client.
import * as client from "@/api/client";
export const get = async (path, params) => ({
  code: 200,
  data: await client.get(path.replace(/^\/api/, ""), params)
});
export const post = async (path, body) => ({
  code: 200,
  data: await client.post(path.replace(/^\/api/, ""), body)
});
export const put = async (path, body) => ({
  code: 200,
  data: await client.put(path.replace(/^\/api/, ""), body)
});
export const del = async (path) => ({
  code: 200,
  data: await client.request(path.replace(/^\/api/, ""), { method: "DELETE" })
});
