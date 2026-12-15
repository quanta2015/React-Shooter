import { useEffect, Suspense, lazy } from "react";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { me } from "@/api/auth";
import token from "@/util/token";
import Nav from "@/component/Nav";
import Sidebar from "@/component/Sidebar";
import Login from "@/app/login";
const Students = lazy(() => import("@/app/students")),
  Training = lazy(() => import("@/app/training"));
const Rankings = lazy(() => import("@/app/rankings"));
const Live = lazy(() => import("@/app/live"));
const GuestControl = lazy(() => import("@/app/guest/Control"));
const mobileGuest = () => window.matchMedia("(max-width:767px), (pointer:coarse) and (max-width:1024px)").matches;
const GuestLive = lazy(() => import("@/app/live/GuestLive"));
const Settings = lazy(() => import("@/app/settings"));
export default function App() {
  const { status, isAdmin, isGuest, set } = useAuth();
  useEffect(() => {
    let alive = true;
    me()
      .then((d) => {
        if (alive) set({ status: "authenticated", user: d.user });
      })
      .catch(() => {
        if (alive) set({ status: "anonymous", user: null });
      });
    const invalid = () => {
      token.clear();
      set({ status: "anonymous", user: null });
    };
    window.addEventListener("auth-invalid", invalid);
    return () => {
      alive = false;
      window.removeEventListener("auth-invalid", invalid);
    };
  }, [set]);
  if (status === "loading") return <div className="empty">正在验证登录…</div>;
  const logged = status === "authenticated";
  const layout = (child, showRanking = false) =>
    logged ? (
      <div className={showRanking ? "application-frame live-theme" : "application-frame"}>
      <Nav />
      <div className={showRanking ? "app-shell" : "app-shell app-shell-full"}>
        {showRanking && <Sidebar />}
        <div className="workspace">
          <main className="main">
            <Suspense fallback={<div className="empty">正在加载…</div>}>{child}</Suspense>
          </main>
        </div>
      </div>
      </div>
    ) : (
      <Navigate to="/login" replace />
    );
  return (
    <HashRouter>
      {logged && isGuest ? <Suspense fallback={<div className="empty">正在加载现场成绩…</div>}>
        <Routes><Route path="/live" element={mobileGuest() ? <Navigate to="/guest/control" replace /> : <GuestLive />} /><Route path="/guest/control" element={<GuestControl />} /><Route path="/guest/display" element={<GuestLive />} /><Route path="*" element={<Navigate to={mobileGuest()?"/guest/control":"/live"} replace />} /></Routes>
      </Suspense> : <Routes>
        <Route path="/login" element={logged ? <Navigate to="/students" replace /> : <Login />} />
        <Route path="/students" element={layout(<Students />)} />
        <Route path="/training" element={layout(<Training />)} />
        <Route path="/live" element={layout(<Live />, true)} />
        <Route path="/rankings" element={layout(<Rankings />)} />
        <Route
          path="/settings"
          element={
            isAdmin ? (
              layout(<Settings />)
            ) : (
              <Navigate to={logged ? "/students" : "/login"} replace />
            )
          }
        />
        <Route path="*" element={<Navigate to={logged ? "/students" : "/login"} replace />} />
      </Routes>}
    </HashRouter>
  );
}
