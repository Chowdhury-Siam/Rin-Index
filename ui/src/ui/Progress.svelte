<script lang="ts">let { value, label, tone = '' }: { value: number; label: string; tone?: string } = $props();</script>
<div class="progress" class:quota-warning={tone === 'warning'} role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(Math.max(0, Math.min(100, value)))}><span style:width="{Math.max(0, Math.min(100, value))}%"></span></div>
