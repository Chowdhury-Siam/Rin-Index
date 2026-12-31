import { fade, scale, type TransitionConfig } from 'svelte/transition';
import { cubicIn, cubicOut } from 'svelte/easing';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function pop(node: Element): TransitionConfig {
  return reducedMotion()
    ? fade(node, { duration: 100 })
    : scale(node, { duration: 180, start: 0.97, easing: cubicOut });
}

export function shrink(node: Element): TransitionConfig {
  return reducedMotion()
    ? fade(node, { duration: 80 })
    : scale(node, { duration: 120, start: 0.98, easing: cubicIn });
}
