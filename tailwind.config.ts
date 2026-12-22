import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        // Both families cover Latin and Devanagari (Hindi, Marathi); self-hosted from @fontsource in main.tsx.
        sans: ['Mukta', 'system-ui', 'sans-serif'],
        // Martel on the old screens, Baloo 2 on the new ones (src/app/theme/theme.css).
        display: ['var(--font-display)', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // The named type scale (audit F14): use these instead of one-off text-[NNpx] sizes; a test fails on new ones.
      // Each sets the font size only, as the one-off classes did, so line height still comes from `leading-*`.
      // Names follow Geist's role-and-size style. Keep TYPE_SCALE in src/lib/utils.ts in step for class merging.
      fontSize: {
        "label-11": "11px",
        "label-12": "12px",
        "label-13": "13px",
        "copy-14": "14px",
        "copy-15": "15px",
        body: "15.5px",
        "copy-16": "16px",
        "copy-17": "17px",
        "heading-28": "1.75rem",
        "heading-32": "2rem",
        "heading-35": "2.2rem",
        "heading-40": "2.5rem",
        "heading-42": "2.6rem",
        "heading-45": "2.8rem",
        "heading-49": "3.05rem",
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        daylight: "hsl(var(--daylight))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        straw: {
          DEFAULT: "hsl(var(--straw))",
          foreground: "hsl(var(--straw-foreground))",
          // The gold dark enough for text on the page background (3:1 or more for large text).
          ink: "hsl(var(--straw-ink))",
        },
        soil: "hsl(var(--soil))",
        success: "hsl(var(--success))",
        warning: "hsl(var(--warning))",
        info: "hsl(var(--info))",
        panel: {
          left: "hsl(var(--panel-left))",
          middle: "hsl(var(--panel-middle))",
          right: "hsl(var(--panel-right))",
        },
        scene: {
          ground: "hsl(var(--scene-ground))",
          structure: "hsl(var(--scene-structure))",
          cover: "hsl(var(--scene-cover))",
        },
      },
      borderRadius: {
        card: "var(--radius-card)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      boxShadow: {
        soft: "var(--shadow-soft)",
        card: "var(--shadow-card)",
        elevated: "var(--shadow-elevated)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in-right": {
          from: { opacity: "0", transform: "translateX(16px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.95)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "spin-slow": {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.4s ease-out",
        "slide-in-right": "slide-in-right 0.3s ease-out",
        "scale-in": "scale-in 0.2s ease-out",
        "spin-slow": "spin-slow 20s linear infinite",
      },
    },
  },
  plugins: [
    tailwindcssAnimate,
    // `coarse:` styles apply on touch screens only, so controls can grow to a 44 px finger target there without
    // changing the compact desktop layout (audit F11).
    ({ addVariant }: { addVariant: (name: string, definition: string) => void }) => addVariant("coarse", "@media (pointer: coarse)"),
  ],
} satisfies Config;
