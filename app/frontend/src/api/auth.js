import { get, post } from "./client";
export const me = () => get("/auth/me");
export const login = (body) => post("/auth/login", body);
export const logout = () => post("/auth/logout");
