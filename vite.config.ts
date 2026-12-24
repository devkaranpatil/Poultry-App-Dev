import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import app from "./shared/app.json";

const sentryUpload =
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
    ? { authToken: process.env.SENTRY_AUTH_TOKEN, org: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT }
    : null;

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
    // Not frontend source: model weights, downloaded documents, the backend and test output. Watching
    // these (the weights are gigabytes) keeps the dev server busy for no reason.
    watch: {
      ignored: [
        "**/backend/**",
        "**/datasets/**",
        "**/supabase/**",
        "**/coverage/**",
        "**/playwright-report/**",
        "**/test-results/**",
        "**/test-results-*/**",
        "**/*.log",
      ],
    },
  },
  plugins: [
    react(),
    // The page title comes from shared/app.json, like every other place the app name appears.
    { name: "app-name", transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", app.name) },
    // Last, as Sentry asks. Only in the production deploy, which sets all three (deploy-frontend.yml): the plugin turns
    // on hidden source maps, uploads them under this commit's release (VITE_RELEASE, also what src/lib/monitoring.ts
    // reports) and deletes them from dist, so the site never serves them. Elsewhere the build is unchanged.
    ...(sentryUpload
      ? [
          sentryVitePlugin({
            org: sentryUpload.org,
            project: sentryUpload.project,
            authToken: sentryUpload.authToken,
            release: { name: process.env.VITE_RELEASE || undefined },
            telemetry: false,
          }),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three") || id.includes("@react-three")) {
            return "three-core";
          }
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/scheduler/")
          ) {
            return "react-core";
          }
          if (
            id.includes("node_modules/react-router") ||
            id.includes("node_modules/@tanstack/react-query")
          ) {
            return "app-framework";
          }
          // framer-motion only animates numbers in the workspace; kept apart from the icons so the home page,
          // which needs the icons, does not download it.
          if (id.includes("node_modules/framer-motion") || id.includes("node_modules/motion-")) {
            return "motion";
          }
          if (id.includes("node_modules/lucide-react")) {
            return "icons";
          }
          // Loaded on demand by src/lib/monitoring.ts, only when a Sentry DSN is set.
          if (id.includes("node_modules/@sentry")) {
            return "monitoring";
          }
          // Everything else is split by the bundler along the lazy routes and dynamic imports. Grouping it by hand
          // (a catch-all "vendor", jsPDF with html2canvas, date-fns with recharts) put code that only the workspace
          // or a report needs into chunks the home page preloads: Lighthouse mobile performance 46 (2026-11-28).
          return undefined;
        },
      },
    },
  },
});
