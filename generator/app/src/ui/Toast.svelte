<script lang="ts">
  import Icon from '../../../../ui/src/ui/Icon.svelte';
  import { ui } from '../lib/state.svelte';
</script>
<div class="toast-region" aria-live="polite" aria-atomic="false">{#each ui.toasts as toast (toast.id)}<div class="toast-message panel" data-tone={toast.tone}><Icon name={toast.tone === 'success' ? 'check' : 'alert'} /><span>{toast.text}</span><button class="btn-icon" type="button" aria-label="Dismiss notification" onclick={() => ui.toasts = ui.toasts.filter(t => t.id !== toast.id)}><Icon name="x" size={16} /></button></div>{/each}</div>
