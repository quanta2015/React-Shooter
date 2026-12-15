import { useAtom } from "jotai";
import { authAtom } from "@/app/store/auth";
import * as api from "@/api/auth";
import token from "@/util/token";
export function useAuth() {
  const [state, set] = useAtom(authAtom);
  return {
    ...state,
    isGuest: state.user?.role === "guest",
    isAdmin: state.user?.role === "admin",
    isLogin: state.status === "authenticated",
    currentUser: state.user,
    async login(body) {
      const data = await api.login(body);
      token.set(data.token);
      const authoritative = await api.me();
      set({ status: "authenticated", user: authoritative.user });
    },
    async logout() {
      try {
        await api.logout();
      } finally {
        token.clear();
        set({ status: "anonymous", user: null });
      }
    },
    set
  };
}
