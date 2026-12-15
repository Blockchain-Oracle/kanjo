'use strict';

// Share a single, keyboard-accessible currency list across the page. The dialog
// sits in the browser's top layer, outside the posters' clipping boundaries.
function currencyPicker(currencies, onChange, flagSource) {
  const buttons = [...document.querySelectorAll('[data-currency]')];
  const dialog = document.createElement('dialog');
  dialog.id = 'currency-picker';
  dialog.setAttribute('aria-labelledby', 'currency-title');
  dialog.innerHTML =
    '<div class="currency-head"><span id="currency-title">Choose currency</span>' +
    '<button type="button" aria-label="Close currencies">×</button></div>' +
    '<div class="currency-options" role="listbox" aria-labelledby="currency-title" tabindex="0" autofocus></div>';
  document.body.append(dialog);
  const list = dialog.querySelector('[role=listbox]');
  const rows = currencies.map((unit, i) => {
    const row = document.createElement('div');
    row.id = 'currency-option-' + unit.code;
    row.setAttribute('role', 'option');
    row.innerHTML =
      '<img alt="" width="24" height="24"><span></span><small></small>' +
      '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12.5 9.5 18 20 6"/></svg>';
    row.querySelector('img').src = flagSource(unit.flag);
    row.querySelector('span').textContent = unit.name;
    row.querySelector('small').textContent = unit.code;
    row.addEventListener('click', () => commit(i));
    list.append(row);
    return row;
  });
  let selected = 0,
    active = 0,
    opener,
    prefix = '',
    lastKey = 0;
  const phone = matchMedia('(max-width: 600px)');
  function reflect(i) {
    selected = i;
    rows.forEach((row, k) => row.setAttribute('aria-selected', i === k));
    for (const btn of buttons) {
      btn.setAttribute(
        'aria-label',
        btn.dataset.currency + ', ' + currencies[i].name + ' (' + currencies[i].code + ')',
      );
      btn.dataset.code = currencies[i].code;
    }
  }
  function highlight(i) {
    rows[active].classList.remove('pointed');
    active = (i + rows.length) % rows.length;
    const row = rows[active];
    list.setAttribute('aria-activedescendant', row.id);
    row.classList.add('pointed');
    const item = row.getBoundingClientRect(),
      view = list.getBoundingClientRect();
    if (item.top < view.top) list.scrollTop -= view.top - item.top;
    if (item.bottom > view.bottom) list.scrollTop += item.bottom - view.bottom;
  }
  function position() {
    if (!dialog.open) return;
    dialog.removeAttribute('style');
    if (!phone.matches) {
      const rect = opener.getBoundingClientRect();
      const gap = 10,
        margin = 14;
      const below = innerHeight - rect.bottom - gap - margin;
      const above = rect.top - gap - margin;
      const down = below >= dialog.offsetHeight || below >= above;
      // Tighten the rows before scrolling. Keep the trigger clear on short screens.
      const room = Math.floor(down ? below : above);
      if (room < 180) {
        highlight(active);
        return;
      }
      const header = dialog.offsetHeight - list.offsetHeight;
      const rowHeight = Math.floor((room - header) / rows.length);
      dialog.style.setProperty('--row-height', Math.max(40, Math.min(46, rowHeight)) + 'px');
      dialog.style.maxHeight = room + 'px';
      const top = down ? rect.bottom + gap : rect.top - gap - dialog.offsetHeight;
      const left = opener.classList.contains('select-unit')
        ? (rect.left + rect.right - dialog.offsetWidth) / 2
        : rect.left;
      dialog.style.top = Math.max(margin, Math.min(innerHeight - dialog.offsetHeight - margin, top)) + 'px';
      dialog.style.left = Math.max(margin, Math.min(innerWidth - dialog.offsetWidth - margin, left)) + 'px';
      dialog.style.margin = '0';
    }
    highlight(active);
  }
  function show(btn) {
    opener = btn;
    prefix = '';
    active = selected;
    dialog.classList.toggle('ivory', !!btn.closest('.paper'));
    btn.setAttribute('aria-expanded', 'true');
    dialog.showModal();
    position();
    list.focus({ preventScroll: true });
  }
  function commit(i) {
    dialog.close();
    if (i !== selected) onChange(i);
  }
  for (const btn of buttons) {
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-controls', dialog.id);
    btn.setAttribute('aria-expanded', 'false');
    btn.onclick = () => show(btn);
    btn.onkeydown = (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        show(btn);
      }
    };
  }
  list.onkeydown = (event) => {
    const key = event.key;
    if (key === 'ArrowUp') highlight(active - 1);
    else if (key === 'ArrowDown') highlight(active + 1);
    else if (key === 'Home') highlight(0);
    else if (key === 'End') highlight(rows.length - 1);
    else if (key === 'Enter' || key === ' ') commit(active);
    else if (/^[A-Za-z]$/.test(key) && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const now = performance.now();
      prefix = (now - lastKey < 750 ? prefix : '') + key.toLowerCase();
      lastKey = now;
      const match = currencies.findIndex(
        (c) => c.code.toLowerCase().startsWith(prefix) || c.name.toLowerCase().startsWith(prefix),
      );
      if (match !== -1) highlight(match);
    } else return;
    event.preventDefault();
  };
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclick = (event) => {
    const rect = dialog.getBoundingClientRect();
    if (
      event.target === dialog &&
      (event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom)
    )
      dialog.close();
  };
  dialog.onclose = () => {
    opener.setAttribute('aria-expanded', 'false');
    opener.focus({ preventScroll: true });
    rows[active].classList.remove('pointed');
  };
  window.addEventListener('resize', position);
  return reflect;
}
