// Execute in a signed-in administrator tab using the synthetic fixture (test/serve-fixture.ts).
// Repeat with viewport widths 320, 390, 640, 720, 768, 1024, 1440 in both list and grid views.
(async () => {
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const rect = el => el.getBoundingClientRect();
  const visible = el => !!el?.getClientRects().length;
  const config = await (await fetch('/api/config')).json();
  assert(config.siteName.includes('local fixture') && config.admin, 'Use a signed-in synthetic Drive fixture.');
  const rows = [...document.querySelectorAll('.file-row')];
  assert(rows.length, 'Open a file listing before running this check.');
  for (const row of rows) {
    const size = row.querySelector('.file-size'), actions = row.querySelector('.file-row-actions');
    assert(visible(actions), 'Actions must remain available.');
    const buttons = [...actions.querySelectorAll('a,button')].filter(visible);
    assert(buttons.length <= 3, 'Too many visible row actions.');
    assert(rect(actions).right <= rect(row).right + 1 && actions.scrollWidth <= actions.clientWidth + 1, 'Action overflow.');
    if (visible(size)) {
      const a = rect(actions), b = rect(size);
      assert(b.right <= a.left + 1 || b.bottom <= a.top + 1 || a.bottom <= b.top + 1, 'File size overlaps actions.');
      assert(size.scrollWidth <= size.clientWidth + 1, 'File size clipped.');
    }
  }
  const controls = [...document.querySelector('.topbar-actions').children];
  const center = el => rect(el).top + rect(el).height / 2;
  assert(controls.every(el => Math.abs(center(el) - center(controls[0])) <= 2), 'Header controls are not aligned.');
  assert(rect(controls.at(-1)).right <= innerWidth, 'Header overflow.');
  const trigger = rows.find(row => row.textContent.includes('Project archive.zip'))?.querySelector('.file-more-actions button');
  assert(trigger, 'Fixture file action menu not found.');
  trigger.click();
  await new Promise(resolve => setTimeout(resolve, 250));
  const menu = document.querySelector('.file-menu');
  assert(menu && [...menu.querySelectorAll('[role="menuitem"]')].some(el => el.textContent.includes('Rename')), 'Management actions missing.');
  menu.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true}));
  return { passed: true, width: innerWidth, rows: rows.length };
})()
