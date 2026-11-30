<script lang="ts">
  let { size = 32 }: { size?: number } = $props();
</script>

<img class="brand-mark" src="/brand/rin-index.png" alt="" aria-hidden="true" width={size} height={size} />

<style>
  .brand-mark {
    display: block;
    flex: none;
  }
</style>
