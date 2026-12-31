// Floating panels (menus, pickers): rendered at the end of <body> so no
// scroll container, mask or stacking context can clip them, positioned
// against their trigger, and flipped above it when there is no room below.
import type { Action } from "svelte/action";

export interface FloatingOptions {
  anchor: HTMLElement | null;
  align?: "start" | "end";
  /** Match the trigger's width (field menus) instead of sizing to content. */
  matchWidth?: boolean;
  gap?: number;
  onclose?: () => void;
}

export const floating: Action<HTMLElement, FloatingOptions> = (
  node,
  initial,
) => {
  let opts = initial;
  document.body.appendChild(node);
  node.style.position = "fixed";
  node.style.top = "0px";
  node.style.left = "0px";

  function place() {
    const anchor = opts.anchor;
    if (!anchor || !anchor.isConnected) return;
    const a = anchor.getBoundingClientRect();
    const gap = opts.gap ?? 6;
    const margin = 8;
    const viewport = window.visualViewport;
    const vx = viewport?.offsetLeft ?? 0;
    const vy = viewport?.offsetTop ?? 0;
    const vw = viewport?.width ?? window.innerWidth;
    const vh = viewport?.height ?? window.innerHeight;

    if (opts.matchWidth) node.style.minWidth = `${Math.min(a.width, vw - margin * 2)}px`;
    node.style.maxWidth = `${vw - margin * 2}px`;
    node.style.maxHeight = `${Math.max(0, vh - margin * 2)}px`;
    const w = node.offsetWidth;
    const h = node.offsetHeight;

    let left = opts.align === "end" ? a.right - w : a.left;
    left = Math.max(vx + margin, Math.min(left, vx + vw - w - margin));

    const below = Math.max(0, vy + vh - a.bottom - gap - margin);
    const above = Math.max(0, a.top - vy - gap - margin);
    const flip = h > below && above > below;
    const top = flip ? a.top - gap - Math.min(h, above) : Math.max(vy + margin, a.bottom + gap);
    node.style.maxHeight = `${flip ? above : below}px`;
    const originX = Math.max(0, Math.min(w, a.left + a.width / 2 - left));
    node.style.transformOrigin = `${Math.round(originX)}px ${flip ? "100%" : "0"}`;
    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(top)}px`;
  }

  function onPointerDown(e: PointerEvent) {
    const t = e.target as Node;
    if (node.contains(t) || opts.anchor?.contains(t)) return;
    opts.onclose?.();
  }

  place();
  const raf = requestAnimationFrame(place);
  const observer = new ResizeObserver(place);
  observer.observe(node);
  if (opts.anchor) observer.observe(opts.anchor);
  window.visualViewport?.addEventListener("resize", place);
  window.visualViewport?.addEventListener("scroll", place);
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, true);
  document.addEventListener("pointerdown", onPointerDown, true);

  return {
    update(next) {
      if (opts.anchor !== next.anchor) {
        if (opts.anchor) observer.unobserve(opts.anchor);
        if (next.anchor) observer.observe(next.anchor);
      }
      opts = next;
      place();
    },
    destroy() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      node.remove();
    },
  };
};

let counter = 0;
export const uid = (prefix: string) => `${prefix}-${++counter}`;
