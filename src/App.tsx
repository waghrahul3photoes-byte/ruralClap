import { useEffect } from "react";
import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import { useAuth } from "./context/AuthContext";
import { initAnalytics, trackPage, trackUser } from "./lib/analytics";
import Landing from "./pages/Landing";
import Services from "./pages/Services";
import ServiceDetail from "./pages/ServiceDetail";
import ProProfile from "./pages/ProProfile";
import Booking from "./pages/Booking";
import Bookings from "./pages/Bookings";
import Notifications from "./pages/Notifications";
import AuthPage from "./pages/Auth";
import BecomePro from "./pages/BecomePro";
import Dashboard from "./pages/Dashboard";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** GA4 — loads gtag once, fires a page_view per route change, links user id. */
function Analytics() {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  useEffect(() => {
    initAnalytics();
    trackPage(pathname, search);
  }, [pathname, search]);
  useEffect(() => {
    if (user) trackUser(user.id);
  }, [user]);
  return null;
}

function FullPageLoader() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-200 border-t-brand-700" />
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageLoader />;
  if (!user) {
    return <Navigate to={`/auth?returnTo=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <ScrollToTop />
      <Analytics />
      <Navbar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/services" element={<Services />} />
          <Route path="/service/:slug" element={<ServiceDetail />} />
          <Route path="/pro/:id" element={<ProProfile />} />
          <Route
            path="/book/:slug"
            element={
              <RequireAuth>
                <Booking />
              </RequireAuth>
            }
          />{" "}
          <Route
            path="/bookings"
            element={
              <RequireAuth>
                <Bookings />
              </RequireAuth>
            }
          />
          <Route
            path="/notifications"
            element={
              <RequireAuth>
                <Notifications />
              </RequireAuth>
            }
          />
          <Route
            path="/dashboard"
            element={
              <RequireAuth>
                <Dashboard />
              </RequireAuth>
            }
          />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/become-pro" element={<BecomePro />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
