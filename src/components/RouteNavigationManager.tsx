import { useEffect, useRef } from "react";
import type { Location } from "react-router-dom";
import { applyPageMeta } from "@/lib/pageMeta";

const LANDING_HEADER_OFFSET = 96;

function scrollToHashTarget(pathname: string, hash: string, attempt = 0) {
  const targetId = decodeURIComponent(hash.replace(/^#/, ""));
  if (!targetId) return;

  const element = document.getElementById(targetId);
  if (!element) {
    if (attempt < 8) {
      window.setTimeout(() => scrollToHashTarget(pathname, hash, attempt + 1), 80);
    }
    return;
  }

  const offset = pathname === "/" ? LANDING_HEADER_OFFSET : 16;
  const targetY = Math.max(0, element.getBoundingClientRect().top + window.scrollY - offset);
  window.scrollTo({ top: targetY, behavior: "smooth" });
}

/** Scroll and page title follow the page on screen, which trails the address while one page changes to another. */
export function RouteNavigationManager({ location }: { location: Location }) {
  const previousPathRef = useRef(location.pathname);

  useEffect(() => {
    applyPageMeta(location.pathname);
  }, [location.pathname]);

  useEffect(() => {
    const pathChanged = previousPathRef.current !== location.pathname;

    if (location.hash) {
      scrollToHashTarget(location.pathname, location.hash);
    } else if (pathChanged) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }

    previousPathRef.current = location.pathname;
  }, [location.pathname, location.hash]);

  return null;
}

