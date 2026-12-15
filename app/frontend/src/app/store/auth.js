import { atom } from "jotai";
export const authAtom = atom({ status: "loading", user: null });
export const isLoginAtom = atom((get) => get(authAtom).status === "authenticated");
export const currentUserAtom = atom((get) => get(authAtom).user);
