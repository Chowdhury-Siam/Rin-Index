<script lang="ts">
  import Icon from '../../../../ui/src/ui/Icon.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import { form, verified, toast, newDrive, type DriveRow } from '../lib/state.svelte';
  import { sharedDrives, folder, driveIdFrom } from '../lib/google';
  import { connect } from '../lib/connection';

  let shared = $state<{ id: string; name: string }[] | null>(null), busy = $state(''), error = $state('');
  const multi = $derived(form.drives.length > 1);
  const rowError = (row: DriveRow) => { try { driveIdFrom(row.input); return ''; } catch (e) { return (e as Error).message; } };

  async function listShared() {
    busy = 'list'; error = '';
    try { shared = await sharedDrives(await connect()); if (!shared.length) toast('This account has no shared drives.', 'info'); }
    catch (e) { error = (e as Error).message; } finally { busy = ''; }
  }
  function addShared(d: { id: string; name: string }) {
    if (form.drives.some(r => { try { return driveIdFrom(r.input) === d.id; } catch { return false; } })) { toast(`“${d.name}” is already in the list.`, 'info'); return; }
    // Replace the untouched starting row, otherwise add another drive.
    const only = form.drives.length === 1 && form.drives[0].input.trim() === 'root' && !form.drives[0].checked && form.auth === 'service';
    const row = newDrive(d.name, d.id); row.checked = d.name;
    form.drives = only ? [row] : [...form.drives, row];
  }
  async function check(row: DriveRow) {
    if (rowError(row)) return;
    busy = 'check-' + row.key; error = '';
    try {
      const item = await folder(driveIdFrom(row.input), await connect());
      if (item.mimeType !== 'application/vnd.google-apps.folder') throw new Error('“' + item.name + '” is a file, not a folder.');
      row.checked = item.name; if (!row.name.trim()) row.name = item.name;
      toast('Found “' + item.name + '”.');
    } catch (e) { row.checked = ''; error = (e as Error).message; } finally { busy = ''; }
  }
  function move(index: number, by: number) { const list = [...form.drives]; const [row] = list.splice(index, 1); list.splice(index + by, 0, row); form.drives = list; }
</script>
<section id="drives" class="gen-section" aria-labelledby="drives-heading">
  <header class="section-head"><span class="section-index numeric" aria-hidden="true">2</span><div><h2 id="drives-heading" tabindex="-1">Drives</h2><p>Choose what the index shows. Add several drives or folders to show them side by side.</p></div></header>
  <section class="panel" aria-labelledby="drive-list-title">
    <div class="panel-head"><h3 id="drive-list-title" class="panel-title">Drives and folders</h3><span class="pill numeric">{form.drives.length} {form.drives.length === 1 ? 'drive' : 'drives'}</span></div>
    <div class="panel-body">
      {#each form.drives as row, i (row.key)}
        {@const invalid = row.input.trim() ? rowError(row) : ''}
        <div class="drive-row inset">
          <div class="form-row drive-fields">
            <div class="field"><label for={'drive-name-' + row.key}>Name</label><input id={'drive-name-' + row.key} bind:value={row.name} placeholder={i === 0 ? 'My Drive' : 'Team files'} /></div>
            <div class="field"><label for={'drive-id-' + row.key}>Folder, shared drive or <code>root</code></label><input id={'drive-id-' + row.key} bind:value={row.input} oninput={() => row.checked = ''} placeholder="Paste a Drive link or ID" spellcheck="false" aria-invalid={!!invalid} /></div>
          </div>
          <div class="drive-tools">
            {#if row.checked}<span class="pill" data-tone="success"><Icon name="check" size={13} />{row.checked}</span>{/if}
            <button class="btn-quiet" type="button" disabled={!verified() || !!busy || !!invalid} onclick={() => check(row)}><Icon name="search" size={16} />{busy === 'check-' + row.key ? 'Checking…' : 'Check'}</button>
            {#if multi}
              <button class="btn-icon" type="button" aria-label={'Move ' + (row.name || 'drive') + ' up'} disabled={i === 0} onclick={() => move(i, -1)}><Icon name="chevron" size={16} class="rotate-up" /></button>
              <button class="btn-icon" type="button" aria-label={'Move ' + (row.name || 'drive') + ' down'} disabled={i === form.drives.length - 1} onclick={() => move(i, 1)}><Icon name="chevron-down" size={16} /></button>
              <button class="btn-icon danger-text" type="button" aria-label={'Remove ' + (row.name || 'drive')} onclick={() => form.drives = form.drives.filter(r => r.key !== row.key)}><Icon name="trash" size={16} /></button>
            {/if}
          </div>
          {#if invalid}<p class="feedback" data-tone="danger" role="alert">{invalid}</p>{/if}
        </div>
      {/each}
      {#if error}<p class="feedback" data-tone="danger" role="alert">{error}</p>{/if}
      <div class="cluster">
        <button class="btn-quiet" type="button" disabled={form.drives.length >= 25} onclick={() => form.drives = [...form.drives, newDrive()]}><Icon name="plus" size={16} />Add a drive or folder</button>
        <button class="btn-quiet" type="button" disabled={!verified() || !!busy} onclick={listShared}><Icon name="drive" size={16} />{busy === 'list' ? 'Loading…' : 'Find shared drives'}</button>
        {#if !verified()}<span class="small muted">Test your Google connection in step 1 to check drives and find shared drives.</span>{/if}
      </div>
      {#if shared?.length}
        <div class="drive-list" role="group" aria-label="Shared drives">
          {#each shared as d (d.id)}<button type="button" class="drive-option inset" onclick={() => addShared(d)}><span class="tile tile-sm"><Icon name="drive" size={15} /></span><span class="grow truncate">{d.name}</span><Icon name="plus" size={16} /></button>{/each}
        </div>
      {/if}
    </div>
  </section>
  {#if multi}
    <section class="panel" aria-labelledby="multi-title">
      <div class="panel-head"><h3 id="multi-title" class="panel-title">With several drives</h3></div>
      <div class="panel-body">
        <div class="field"><label for="top-label">Name of the top level</label><input id="top-label" bind:value={form.topLabel} placeholder="All drives" /><p class="note small muted">Visitors start here and pick a drive. It is also the first breadcrumb.</p></div>
        <Toggle bind:checked={form.searchAll} title="Search every drive at once" text="The search box looks through all drives and their subfolders, not just the open folder." />
      </div>
    </section>
  {:else}
    <Toggle bind:checked={form.searchAll} title="Search the whole drive at once" text="The search box looks through every subfolder, not just the open folder. Fastest when the drive is My Drive or a whole shared drive." />
  {/if}
</section>
