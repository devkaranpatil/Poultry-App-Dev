import { Suspense, lazy } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation, type Location } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { I18nProvider, useI18n } from "@/context/I18nContext";
import { ThemeProvider } from "@/components/theme-provider";
import { RouteNavigationManager } from "@/components/RouteNavigationManager";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { safeRedirectPath } from "@/lib/utils";
import { legacyVisualizerTarget } from "@/lib/farmPaths";
import { CommandPalette } from "@/components/CommandPalette";
import { LoadingScreen } from "@/app/intro/LoadingScreen";
import { PageChange } from "@/app/motion/PageChange";
import { useNewLook } from "./app/theme/useNewLook";
import { InstallAppPrompt } from "@/components/InstallAppPrompt";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const HomeScreen = lazy(() => import("./app/screens/home/HomeScreen"));
const Start = lazy(() => import("./pages/Start"));
const StartResult = lazy(() => import("./pages/StartResult"));
const FarmLayout = lazy(() => import("./pages/farm/FarmLayout"));
const FarmPage = lazy(() => import("./pages/farm/FarmPage"));
const ShedsRedirect = lazy(() => import("./pages/farm/FarmPage").then((m) => ({ default: m.ShedsRedirect })));
const PayPage = lazy(() => import("./pages/farm/PayPage"));
const TodayScreen = lazy(() => import("./app/screens/work/TodayScreen"));
const JoinScreen = lazy(() => import("./app/screens/work/WorkerScreens").then((m) => ({ default: m.JoinScreen })));
const WorkerScreen = lazy(() => import("./app/screens/work/WorkerScreens").then((m) => ({ default: m.WorkerScreen })));
const FarmOpen = lazy(() => import("./pages/farm/FarmOpen"));
const FarmStep = lazy(() => import("./pages/farm/FarmStep"));
const NotFound = lazy(() => import("./pages/NotFound"));
const LoginPage = lazy(() => import("./pages/auth/LoginPage"));
const SignupPage = lazy(() => import("./pages/auth/SignupPage"));
const ForgotPasswordPage = lazy(() => import("./pages/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/auth/ResetPasswordPage"));
const GoogleCallbackPage = lazy(() => import("./pages/auth/GoogleCallbackPage"));
const AccountPage = lazy(() => import("./pages/auth/AccountPage"));
const PrivacyScreen = lazy(() => import("./app/screens/info/PolicyScreens").then((m) => ({ default: m.PrivacyScreen })));
const TermsScreen = lazy(() => import("./app/screens/info/PolicyScreens").then((m) => ({ default: m.TermsScreen })));
const CookiesScreen = lazy(() => import("./app/screens/info/PolicyScreens").then((m) => ({ default: m.CookiesScreen })));
const SupportScreen = lazy(() => import("./app/screens/info/SupportScreen").then((m) => ({ default: m.SupportScreen })));
const AdminPage = lazy(() => import("./pages/AdminPage"));

/** The old workspace's address: the same screen of the farm, keeping a share link's setup. */
const LegacyVisualizer = () => {
  const { search } = useLocation();
  return <Navigate to={legacyVisualizerTarget(search)} replace />;
};

// The farm's pages, shared by the farmer's own farm (/farm, signed in) and the sample farm (/demo, no account).
const farmPages = (
  <>
    <Route index element={<FarmPage />} />
    <Route path="today" element={<TodayScreen />} />
    <Route path="pay" element={<PayPage />} />
    <Route path="design" element={<ShedsRedirect />} />
    <Route path="sheds/site" element={<ShedsRedirect />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path=":param" element={<FarmPage />} />
  </>
);

const queryClient = new QueryClient();

const RequireAuth = ({ children }: { children: JSX.Element }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (isLoading) {
    return (
        <div data-page-loading className="h-screen w-full flex items-center justify-center text-sm text-muted-foreground">
          {t("common.loading")}
        </div>
      );
  }

  if (!isAuthenticated) {
    const redirectTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" replace state={{ from: redirectTo }} />;
  }

  return children;
};

const GuestOnly = ({ children }: { children: JSX.Element }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (isLoading) {
    return (
        <div data-page-loading className="h-screen w-full flex items-center justify-center text-sm text-muted-foreground">
          {t("common.loading")}
        </div>
      );
  }

  if (isAuthenticated) {
    // This fires the moment login succeeds, so it must honour the page the user
    // was sent here from (e.g. a share link), not always the bare workspace.
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={safeRedirectPath(from)} replace />;
  }

  return children;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <Sonner position="top-center" closeButton />
          <BrowserRouter>
            <CommandPalette />
            <PageChange>
              {(shown) => (
                <>
                  <RouteNavigationManager location={shown} />
                  <AppRoutes location={shown} />
                </>
              )}
            </PageChange>
            <InstallAppPrompt />
            <LoadingScreen />
          </BrowserRouter>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

/** `location` trails the address bar while the panel between pages drops. */
const AppRoutes = ({ location }: { location: Location }) => {
  // One look on every page (src/app/theme/theme.css).
  useNewLook();
  const { t } = useI18n();

  return (
    <ErrorBoundary
      fallback={() => (
        <div className="h-screen w-full flex flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
          <p>{t("app.pageError")}</p>
          <button type="button" className="text-primary hover:underline" onClick={() => window.location.reload()}>
            {t("app.reload")}
          </button>
        </div>
      )}
    >
    <Suspense
      fallback={
        <div data-page-loading className="h-screen w-full flex items-center justify-center text-sm text-muted-foreground">
          {t("common.loading")}
        </div>
      }
    >
      <Routes location={location}>
        <Route path="/" element={<HomeScreen startPath="/start" farmPath="/demo" />} />
        <Route path="/estimate" element={<Navigate to="/start" replace />} />
        {/* The trial of the new look: its farm is the demo farm now. */}
        <Route path="/new/farm/*" element={<Navigate to="/demo" replace />} />
        <Route path="/new/*" element={<Navigate to="/" replace />} />
        {/* Planning a farm needs an account; the login page sends the farmer back here. */}
        <Route
          path="/start"
          element={
            <RequireAuth>
              <Start />
            </RequireAuth>
          }
        />
        <Route
          path="/start/result"
          element={
            <RequireAuth>
              <StartResult />
            </RequireAuth>
          }
        />
        {/* The farm from the setup questions, kept on the device. Open without signing in, so farms planned before
            an account was needed can still be reached and saved. */}
        <Route path="/start/farm" element={<FarmLayout base="/start/farm" />}>
          {farmPages}
        </Route>
        {/* "Try demo": the sample farm on the farm pages, no sign-in, nothing saved. */}
        <Route path="/demo" element={<FarmLayout base="/demo" />}>
          {farmPages}
        </Route>
        <Route path="/visualizer" element={<LegacyVisualizer />} />
        <Route
          path="/farm/open/:projectId"
          element={
            <RequireAuth>
              <FarmOpen />
            </RequireAuth>
          }
        />
        <Route
          path="/farm"
          element={
            <RequireAuth>
              <FarmLayout />
            </RequireAuth>
          }
        >
          {farmPages}
        </Route>
        <Route
          path="/dashboard"
          element={
            <RequireAuth>
              <Dashboard />
            </RequireAuth>
          }
        />
        <Route
          path="/account"
          element={
            <RequireAuth>
              <AccountPage />
            </RequireAuth>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireAuth>
              <AdminPage />
            </RequireAuth>
          }
        />
        <Route
          path="/login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />
        <Route
          path="/signup"
          element={
            <GuestOnly>
              <SignupPage />
            </GuestOnly>
          }
        />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/oauth/google/callback" element={<GoogleCallbackPage />} />
        {/* A worker joins with a one-time link and needs no account. */}
        <Route path="/join" element={<JoinScreen />} />
        <Route path="/work" element={<WorkerScreen />} />
        <Route path="/privacy" element={<PrivacyScreen />} />
        <Route path="/terms" element={<TermsScreen />} />
        <Route path="/cookies" element={<CookiesScreen />} />
        <Route path="/support" element={<SupportScreen />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
};

export default App;
