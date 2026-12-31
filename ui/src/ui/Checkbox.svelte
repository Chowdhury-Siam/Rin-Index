<script lang="ts">
  import Icon from './Icon.svelte';
  let { checked, indeterminate = false, label, text = '', onchange, class: className = '' }: { checked: boolean; indeterminate?: boolean; label: string; text?: string; onchange: (checked: boolean) => void; class?: string } = $props();
</script>
<label class="selection-check {className}">
  <input class="file-check" type="checkbox" aria-label={label} {checked} {indeterminate} onchange={(event) => onchange(event.currentTarget.checked)} />
  <span class="check-box" class:marked={checked || indeterminate} aria-hidden="true"><Icon name={indeterminate ? 'minus' : 'check'} size={13} /></span>
  {#if text}<span>{text}</span>{/if}
</label>
<style>
  .selection-check { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); min-width: 2.375rem; min-height: 2.375rem; margin: 0; border-radius: var(--radius-sm); cursor: pointer; color: var(--text-secondary); font-size: var(--text-small); flex-shrink: 0; }
  .selection-check > input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; margin: 0; z-index: 1; cursor: pointer; }
  .check-box { display: grid; place-items: center; width: 1.125rem; height: 1.125rem; flex-shrink: 0; border: 1px solid var(--border); border-radius: var(--radius-xs); background: var(--inset-fill); color: var(--button-text); transition: background-color var(--transition-fast), border-color var(--transition-fast); }
  .check-box :global(svg) { opacity: 0; }
  .check-box.marked { background: var(--accent); border-color: var(--accent); }
  .check-box.marked :global(svg) { opacity: 1; }
  input:focus-visible + .check-box { outline: none; box-shadow: var(--control-focus-shadow); }
  .selection-check:hover .check-box:not(.marked) { border-color: var(--text-secondary); }
  @media (pointer: coarse), (max-width: 40rem) { .selection-check { min-width: 2.75rem; min-height: 2.75rem; } }
  @media (forced-colors: active) { .check-box { background: Canvas; border-color: ButtonText; color: HighlightText; forced-color-adjust: none; }.check-box.marked { background: Highlight; border-color: Highlight; }input:focus-visible + .check-box { outline: 2px solid Highlight; outline-offset: 2px; } }
</style>
