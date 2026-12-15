'use strict';
// All the examples run locally. The only way into the real product is a link.
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const assets = '/landing/assets/';
const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  down: 'M12 3v18m-7-7 7 7 7-7',
  up: 'M12 21V3M5 10l7-7 7 7',
  next: 'm9 5 7 7-7 7',
  check: 'm4 12 5 5L20 6',
  plus: 'M12 4v16M4 12h16',
  close: 'M5 5l14 14M5 19 19 5',
  flip: 'M7 3v18m-5-5 5 5 5-5M17 21V3m-5 5 5-5 5 5',
  edit: 'M14 5l5 5M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z',
  pause: 'M9 5v14M15 5v14',
  play: 'M6 4v16l13-8z',
  scan: 'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7zM14 14h3v3',
  card: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 10h18M6 15h3',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  tap: 'M5 9q2 3 0 6M9 6q4 6 0 12M13 4q5 8 0 16M17 2q7 10 0 20',
  bell: 'M5 10a7 7 0 1 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0',
  link: 'M9 15l6-6M8 10l-4 4a4 4 0 1 0 6 6l4-4M16 14l4-4a4 4 0 1 0-6-6l-4 4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2',
};
const icon = (name) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" style="fill:none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const brand = '<svg class="logo" aria-hidden="true"><use href="#mark"/></svg>';
const mark = (id, size = '') => {
  const file = { SOL: 'sol-disc.svg', NVDAx: 'nvda.png', TSLAx: 'tsla.png' }[id] || id.toLowerCase() + '.png';
  return `<img class="mark ${size}" src="${assets + file}" alt="">`;
};
const pair = (a, b) => `<span class="pair">${mark(a, 's')}${mark(b, 's')}</span>`;
const qr = (name, alt) => `<img class="qr" src="${assets}qr-${name}.svg" alt="${alt}">`;
const num = (x, d = 2) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const tag = (s, cls = '') => `<span class="tag ${cls}">${s}</span>`;
const paid = tag(icon('check') + ' Paid', 'paid');
const price = (s, unit = '') =>
  `<div class="price${String(s).length > 10 ? ' compact' : ''}">${s}${unit ? ' <em>' + unit + '</em>' : ''}</div>`;
const bet = (a, b) => `<div class="between"><span>${a}</span><span>${b}</span></div>`;
const label = (a, b = '') => `<span><b>${a}</b>${b ? '<small>' + b + '</small>' : ''}</span>`;
const row = (a, b, sub = '', img = '', note = '') =>
  `<div class="row">${img}${label(a, sub)}${label(b, note)}</div>`;
const group = (content) => `<div>${content}</div>`;
const inset = (content) => `<div class="inset">${content}</div>`;
const paper = (content, cls = '') => `<div class="paper ${cls}">${content}</div>`;
const rule = '<hr class="rule">';
const act = (text, id, cls = 'primary pill full') => `<button class="${cls}" data-action="${id}">${text}</button>`;
const openBtn = (text, id, cls = 'secondary pill full') =>
  `<button class="${cls}" data-open="${id}">${text}</button>`;
const select = (items, current, id, title) =>
  `<div class="seg" role="group" aria-label="${title}">${items.map((v, i) => `<button aria-pressed="${current === i}" data-action="${id}:${i}">${v}</button>`).join('')}</div>`;
const source = '<div class="source">Sample data · CoinGecko &amp; GeckoTerminal</div>';
const actions = {};
$$('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

// Local prices correspond to a small lunch. Keep the price, wallet debit and
// recipient credit separate. Only previously formatted numbers enter the HTML.
const currencies = [
  ['EUR', '€', 'eu', 0.92, 5],
  ['NGN', '₦', 'ng', 1600, 8000],
  ['USD', '$', 'us', 1, 5.4],
  ['GBP', '£', 'gb', 0.79, 4.3],
  ['CAD', 'C$', 'ca', 1.38, 7.5],
  ['MYR', 'RM', 'my', 4.45, 24],
  ['AUD', 'A$', 'au', 1.52, 8.25],
  ['PHP', '₱', 'ph', 57, 310],
].map(([code, symbol, flag, rate, amount]) => ({ code, symbol, flag, rate, amount }));
const flag = (c) => `<img class="mark s" alt="" src="${assets + c.flag}.svg">`;
const cash = (c, value = c.amount) => c.symbol + num(value, c.code === 'NGN' && Number.isInteger(value) ? 0 : 2);
const coin = {
  SOL: { name: 'Solana', value: 57.32, bal: 3.82, dp: 4 },
  JUP: { name: 'Jupiter', value: 0.1888, bal: 180, dp: 2 },
  NVDAx: { name: 'NVIDIA', value: 125.84, bal: 1.4, dp: 5 },
  USDC: { name: 'USD Coin', value: 1, bal: 2.1, dp: 2 },
  SKR: { name: 'Seeker', value: 0.021, bal: 600, dp: 2 },
  BONK: { name: 'Bonk', value: 0.0000125, bal: 850000, dp: 0 },
  TSLAx: { name: 'Tesla', value: 346.28, bal: 1, dp: 5 },
};
const payAssets = ['SOL', 'JUP', 'NVDAx', 'USDC', 'SKR', 'BONK'];
const bill = { currency: currencies[0], amount: 5, token: 'SOL' };
const total = () => cash(bill.currency, bill.amount);
const credit = () => Math.round((bill.amount / bill.currency.rate) * 100) / 100;
const received = () => num(credit()) + ' USDC';
const cost = (id) => Math.ceil((credit() / coin[id].value) * 10 ** coin[id].dp - 1e-8) / 10 ** coin[id].dp;
const spend = (id = bill.token) => num(cost(id), coin[id].dp) + ' ' + id;
const available = (id) => credit() > 0 && coin[id].bal >= cost(id);
const payable = () => available(bill.token);
function tokenRows(expanded = false) {
  const ids = expanded
    ? payAssets.slice().sort((a, b) => Number(available(b)) - Number(available(a)))
    : payAssets.slice(0, 4);
  if (!expanded && !ids.includes(bill.token)) ids[2] = bill.token;
  return ids
    .map((id) => {
      const t = coin[id],
        ok = available(id);
      const shortage = credit() > 0 && !ok ? `<small>Short ${num(cost(id) - t.bal, t.dp)}</small>` : '';
      return `<button class="token" data-action="token:${id}" aria-pressed="${ok && bill.token === id}" ${ok ? '' : 'disabled'}>
      ${mark(id)}${label(id, 'Balance ' + t.bal.toLocaleString('en-US'))}
      <span class="cost">${credit() ? spend(id) : '—'}${shortage}</span><span class="check">${icon('check')}</span>
    </button>`;
    })
    .join('');
}
const billQR = () => qr('bill', 'Sample bill QR code, fixed example');
function resizeAmount() {
  const length = $('#value').value.length;
  $('#value').style.width = length + 0.06 + 'ch';
  $('#amount').style.fontSize = length > 7 ? '32px' : length > 5 ? '40px' : '';
}
function updateBill() {
  if (!payable()) bill.token = payAssets.find(available) || 'SOL';
  resizeAmount();
  $('#recipient').innerHTML = credit()
    ? `Ada gets <b>${received()}</b>`
    : 'Enter an amount worth at least 0.01 USDC';
  $('#options').innerHTML = tokenRows();
  $('#review').innerHTML = payable() ? 'Review ' + spend() + ' ' + icon('arrow') : 'Reset sample bill';
  $('#ask-copy').innerHTML = '<b>Ada requests</b>' + price(total()) + billQR() + tag('Fixed example QR');
  $('#paid-copy').innerHTML = payable()
    ? '<b>Receipt preview</b>' +
      price(total()) +
      paid +
      rule +
      row('Tobi spent', spend()) +
      row('Ada got', received()) +
      source
    : '<b>Pay with</b>' + price('—') + tag('Check your balance');
  renderPay();
  renderActivity();
}
function setCurrency(index) {
  const c = currencies[index];
  payStep = 0;
  bill.currency = c;
  bill.amount = c.amount;
  reflectCurrency(index);
  $('#flag').innerHTML = flag(c);
  $('#code').textContent = c.code;
  $('#symbol').textContent = c.symbol;
  $('#value').value = c.amount.toFixed(c.code === 'NGN' ? 0 : 2);
  updateBill();
}
const currencyNames = new Intl.DisplayNames(['en'], {type:'currency'});
const reflectCurrency = currencyPicker(
  currencies.map(c => ({...c, name: currencyNames.of(c.code)})),
  setCurrency,
  flag => assets + flag + '.svg'
);
$('#value').oninput = (e) => {
  const value = e.target.value
    .replace(',', '.')
    .replace(/[^0-9.]/g, '')
    .match(/^\d{0,6}(?:\.\d{0,2})?/)[0];
  if (e.target.value !== value) e.target.value = value;
  payStep = 0;
  bill.amount = Number(value) || 0;
  updateBill();
};
$('#value').onblur = (e) => {
  if (bill.amount)
    e.target.value = num(
      bill.amount,
      bill.currency.code === 'NGN' && Number.isInteger(bill.amount) ? 0 : 2,
    ).replaceAll(',', '');
  resizeAmount();
};
$('#value').onkeydown = (e) => {
  if (e.key === 'Enter') $('#review').focus();
};
$('#review').onclick = () => (payable() ? show('review') : setCurrency(currencies.indexOf(bill.currency)));
actions.token = (id) => {
  if (available(id)) {
    bill.token = id;
    updateBill();
  }
};
const stream = currencies
  .map((c) => `<span class="sample">${flag(c)}${cash(c)}<small>${c.code}</small></span>`)
  .join('');
$('#stream').innerHTML = `<div class="track">${stream}</div><div class="track" aria-hidden="true">${stream}</div>`;
$('#pause').onclick = () => {
  const paused = $('.currencies').classList.toggle('paused');
  $('#pause').innerHTML = icon(paused ? 'play' : 'pause');
  $('#pause').setAttribute('aria-label', (paused ? 'Resume' : 'Pause') + ' currencies');
};

// Each chapter can be entered at any step. No autoplay or simulated network delay.
let payStep = 0,
  shopStep = 0,
  method = 0,
  route = 0,
  sale = 0,
  handed = false;
const sheets = {};
function steps(kind, names, current) {
  $('#' + kind + '-steps').innerHTML = names
    .map(
      ([long, short], i) =>
        `<button class="step" aria-controls="${kind}-view" aria-pressed="${current === i}" data-action="${kind}:${i}"><span>0${i + 1}</span><b>${matchMedia('(max-width:759px)').matches ? short : long}</b>${icon('arrow')}</button>`,
    )
    .join('');
}
function advance(kind, index) {
  const target = $('#' + kind + '-view');
  if (kind === 'pay') {
    payStep = +index;
    renderPay();
    renderActivity();
  } else {
    shopStep = +index;
    renderShop();
  }
  target.focus({ preventScroll: true });
  const box = target.getBoundingClientRect();
  if (box.top < 80 || box.bottom > innerHeight - 12) {
    const legend = $('#' + kind + '-steps');
    const fits = mobile.matches && box.bottom - legend.getBoundingClientRect().top < innerHeight - 100;
    if (fits) legend.scrollIntoView({ block: 'start' });
    else target.scrollIntoView({ block: box.height > innerHeight - 110 ? 'start' : 'center' });
  }
}
actions.pay = (i) => advance('pay', i);
actions.shop = (i) => advance('shop', i);
actions.scan = (v) => {
  method = +v;
  renderPay();
};
actions.resetBill = () => {
  setCurrency(currencies.indexOf(bill.currency));
  advance('pay', 0);
};
const editBill = () => act('Change amount', 'editBill', 'btntext');
actions.editBill = () => {
  window.scrollTo(0, 0);
  $('#value').focus({ preventScroll: true });
  $('#value').select();
};
function renderPay() {
  steps(
    'pay',
    [
      ['Ask in your currency', 'Ask'],
      ['Tap or scan', 'Tap / scan'],
      ['Choose a token', 'Pay'],
      ['Keep both copies', 'Receipts'],
    ],
    payStep,
  );
  const money = price(total());
  const title = bet('<b>Lunch with Ada</b>', tag(flag(bill.currency) + bill.currency.code));
  let body;
  if (payStep === 0) {
    body = paper(
      title +
        money +
        bet('<small>' + received() + ' · Fixed for 15 min</small>', editBill()) +
        billQR() +
        '<small class="center">Sample QR · KJ8P4M</small>' +
        '<div class="between gap">' +
        openBtn(icon('tap') + ' Tap', 'shareBill', 'tag') +
        openBtn(icon('link') + ' Link', 'shareBill', 'tag') +
        openBtn('Options', 'billOptions', 'tag') +
        '</div>' +
        '<div class="gap">' +
        act('See Tobi’s side ' + icon('arrow'), 'pay:1') +
        '</div>',
    );
  } else if (payStep === 1) {
    const scan = [
      '<div class="scan-box">' + billQR() + '</div>',
      inset(row('Android · Present', 'Ready', 'NFC', icon('tap')) + row('Android / iOS', 'Read tag')),
      inset(row('Paste link', 'KJ8P4M', 'Web · Solana Pay', icon('link'))),
      inset(row('Photo library', 'Bill QR', 'Lunch.png', icon('scan'))),
    ];
    body = paper(
      select(['Scan', 'Tap', 'Paste', 'Photo'], method, 'scan', 'Open a bill') +
        scan[method] +
        '<div class="center"><small>Ada is asking for</small>' +
        money +
        '<small>Lunch · ' +
        received() +
        '</small></div>' +
        '<div class="stack gap">' +
        act('Choose how to pay', 'pay:2') +
        openBtn('Pay from another wallet', 'other', 'btntext center') +
        openBtn('Other scan results', 'scanResults', 'btntext center') +
        '</div>',
    );
  } else if (payStep === 2) {
    body = paper(
      bet('<b>Pay Ada</b>', '<b>' + total() + '</b>') +
        tokenRows(true) +
        '<div class="gap">' +
        (payable()
          ? openBtn('Review ' + spend(), 'review', 'primary pill full')
          : act('Reset sample bill', 'resetBill')) +
        '</div>' +
        source,
    );
  } else {
    const copy = (who, amount, detail) =>
      paper(
        bet('<b>' + who + '’s copy</b>', paid) +
          price(total()) +
          row(detail, amount) +
          bet('<small>KJ8P4M · 12:43</small>', openBtn('Share receipt', 'receipt', 'btntext')),
      );
    body = copy('Tobi', spend(), 'Spent') + copy('Ada', received(), 'Received');
  }
  if (!credit() || (!payable() && payStep === 3))
    body = paper(
      '<h3>' +
        (credit() ? 'Insufficient funds' : 'Check the amount') +
        '</h3>' +
        money +
        rule +
        act('Reset sample bill', 'resetBill'),
    );
  $('#pay-view').innerHTML = body;
}
sheets.billOptions = () => [
  'Request options',
  price(total()) +
    group(
      row('Lunch', received(), 'KJ8P4M') +
        row('Rate expired', 'Renew rate', '15 min window') +
        row('Offline', 'Saved request', 'Refresh before paying'),
    ) +
    act('Request again', 'again') +
    act('Cancel example request', 'cancel', 'secondary pill full'),
];
actions.again = () => {
  closeSheet();
  advance('pay', 0);
};
actions.cancel = () => show('cancelled');
sheets.cancelled = () => [
  'Request cancelled',
  price(total()) + row('Lunch', 'Cancelled') + act('Request again', 'again'),
];
sheets.shareBill = () => [
  'Share the request',
  price(total()) +
    inset(
      row('Present by tap', 'Android', 'NFC', icon('tap')) +
        row('Share link', 'KJ8P4M', 'Sample bill', icon('link')),
    ) +
    act('Preview tap', 'tapBill'),
];
actions.tapBill = () => {
  method = 1;
  closeSheet();
  advance('pay', 1);
};
sheets.scanResults = () => [
  'Scan results',
  group(
    row('Bill', 'Review', 'KJ8P4M · Solana Pay', icon('scan')) +
      row('Wallet', 'Send USDC', '6N4t…D8XN', icon('up')) +
      row('Token mint', 'Token check', 'DezX…B263', mark('BONK')) +
      row('Wrong network', 'Switch network', 'Test money · Devnet') +
      row('Unknown code', 'Unsupported', 'Try a link instead'),
  ) + openBtn('Open token check', 'check'),
];
sheets.other = () => [
  'Pay from another wallet',
  price(total()) +
    row('Solana Pay', received(), 'Web checkout', mark('USDC')) +
    inset(row('Wallet review', 'Mainnet', 'Transaction request') + row('Recipient', 'Ada')) +
    act('Back to Kanjo', 'backPay'),
];
actions.backPay = () => {
  closeSheet();
  advance('pay', 2);
};
sheets.review = () => {
  const token = bill.token;
  const direct = token === 'USDC';
  return [
    'Review payment',
    bet(label('To Ada', 'Lunch · Mainnet'), tag('Example')) +
      price(total()) +
      inset(
        row('You spend', spend(), 'Balance ' + coin[token].bal, mark(token)) +
          row('Ada gets', received(), '', mark('USDC')),
      ) +
      group(
        (direct
          ? row('Route', 'Direct USDC')
          : row('Jupiter', token + '/USDC', 'Swap to USDC', pair(token, 'USDC')) +
            row(
              'Pool liquidity',
              { SOL: '$18.4M', JUP: '$1.4M', NVDAx: '$2.35M', SKR: '$410K', BONK: '$1.2M' }[token],
            ) +
            row(
              'vs CoinGecko',
              '+' + num(Math.max(0, ((cost(token) * coin[token].value) / credit() - 1) * 100)) + '%',
            )) +
          (token === 'NVDAx' ? row('Issuer', 'xStocks', 'Tokenized NVIDIA') : '') +
          row(
            'Network + setup',
            direct ? 'Covered' : '0.000005 SOL',
            direct ? 'Seeker · Within daily limit' : 'Paid in SOL',
          ),
      ) +
      source +
      act('Preview wallet approval', 'approve') +
      act('Change token', 'backPay', 'btntext center'),
  ];
};
actions.approve = () => show('approval');
sheets.approval = () => [
  'Wallet approval',
  tag('Example · Mainnet') +
    price(spend()) +
    row('Send to Ada', received(), 'Lunch') +
    act('Preview confirmation', 'checking') +
    act('Decline', 'backPay', 'secondary pill full'),
];
actions.checking = () => show('checking');
sheets.checking = () => [
  'Checking on Solana',
  price(total()) +
    inset(row('KJ8P4M', 'Checking', 'One payment in progress', icon('clock'))) +
    act('View sample receipts', 'receipts'),
];
actions.receipts = () => {
  closeSheet();
  advance('pay', 3);
};
sheets.receipt = () => [
  'Shared receipt',
  bet(label('Lunch', 'KJ8P4M'), paid) +
    price(total()) +
    group(
      row('Tobi spent', spend()) +
        row('Ada received', received()) +
        row('Solana Mainnet', '12:43', 'Finalized · Example'),
    ) +
    openBtn('Review a duplicate payment', 'refund'),
];

// A reusable counter resolves two distinct tickets. Funding returns to the
// customer before the separate payment. The owner sees one handover per ticket.
const orders = [
  { id: '#024', note: 'Two iced coffees', ngn: 8000 },
  { id: '#025', note: 'One espresso', ngn: 3500 },
];
let paused = false,
  funded = false;
const ticketPrice = (o) => '₦' + num(o.ngn, 0);
const ticketCredit = (o) => num(o.ngn / 1600, o.ngn % 16 ? 4 : 2) + ' USDC';
const bonk = (o) => num(o.ngn / 1600 / coin.BONK.value, 0) + ' BONK';
const counterQR = () => qr('counter', 'Example QR for Kemi’s Coffee front counter');
function renderShop() {
  steps(
    'shop',
    [
      ['Set up the counter', 'Counter'],
      ['Ring up a sale', 'Ticket'],
      ['Pay by token or card', 'Checkout'],
      ['Hand over the order', 'Hand over'],
    ],
    shopStep,
  );
  const o = orders[sale],
    total = price(ticketPrice(o));
  const top = bet(label('Kemi’s Coffee', 'Front counter'), tag(flag(currencies[1]) + ' NGN'));
  const choose = select(
    orders.map((t) => t.id + ' · ' + ticketPrice(t)),
    sale,
    'order',
    'Choose your ticket',
  );
  let body;
  if (shopStep === 0) {
    body =
      top +
      counterQR() +
      '<small class="center">Reusable counter · Sample QR</small>' +
      rule +
      row('Today', '₦48,500', '9 sales', '', '30.3125 USDC') +
      '<div class="stack gap">' +
      (paused ? act('Resume counter', 'pauseShop') : act('New sale ' + icon('arrow'), 'shop:1')) +
      openBtn('Print card or write NFC sticker', 'counter', 'btntext center') +
      '</div>';
  } else if (shopStep === 1) {
    body =
      top +
      total +
      '<small>' +
      o.id +
      ' · ' +
      o.note +
      '</small>' +
      rule +
      choose +
      row('Customer', 'Tap or scan', 'Waiting for payment', icon('tap')) +
      '<div class="stack gap">' +
      act('View checkout', 'shop:2') +
      openBtn('Find open charges', 'charges', 'btntext center') +
      '</div>';
  } else if (shopStep === 2) {
    body =
      choose +
      total +
      '<small>' +
      o.note +
      ' · Kemi’s Coffee</small>' +
      rule +
      select(['Pay with BONK', 'Pay by card'], route, 'route', 'Payment method') +
      (route
        ? row(
            'Card top-up',
            '5.00 USDC',
            'Coinbase trial · Mainnet',
            icon('card'),
            funded ? 'Delivered' : 'Before payment',
          ) + row('Network + setup', 'Covered', 'Low SOL · Within limit')
        : row('BONK', bonk(o), 'Balance 850,000', mark('BONK'))) +
      row('Kemi gets', ticketCredit(o), '', mark('USDC')) +
      '<div class="gap">' +
      (route && !funded
        ? openBtn('Preview card top-up', 'checkout', 'primary pill full')
        : openBtn('Review payment', 'orderReview', 'primary pill full')) +
      '</div>' +
      source;
  } else {
    body =
      bet(label('Kemi’s Coffee', 'Ticket ' + o.id), paid) +
      total +
      '<small>' +
      o.note +
      '</small>' +
      rule +
      row('Customer paid', route ? ticketCredit(o) : bonk(o), 'Mainnet', mark(route ? 'USDC' : 'BONK')) +
      row('Received', ticketCredit(o), 'Solana · Finalized', mark('USDC')) +
      '<div class="stack gap">' +
      (handed ? tag(icon('check') + ' Handed over', 'paid') : act('Hand over ' + o.id, 'handOver')) +
      openBtn('End of day', 'day', 'btntext center') +
      '</div>';
  }
  if (paused && shopStep < 3)
    body = top + price('Paused') + row('New charges', 'Off') + act('Resume counter', 'pauseShop');
  $('#shop-view').innerHTML = paper(body);
}
actions.order = (i) => {
  sale = +i;
  handed = false;
  funded = false;
  renderShop();
};
actions.route = (i) => {
  route = +i;
  handed = false;
  renderShop();
};
actions.handOver = () => {
  handed = true;
  renderShop();
  $('#shop-view').focus({ preventScroll: true });
};
actions.pauseShop = () => {
  paused = !paused;
  closeSheet();
  advance('shop', 0);
};
sheets.counter = () => [
  'Front counter',
  counterQR() +
    inset(
      row('Print QR card', 'Kemi’s Coffee', 'Reusable · NGN', icon('scan')) +
        row('Write NFC sticker', 'Android', 'Write and lock', icon('tap')),
    ) +
    row('Paid into', '6N4t…D8XN', 'Solana Mainnet') +
    act(paused ? 'Resume counter' : 'Pause counter', 'pauseShop'),
];
const search = (id, text) =>
  `<label class="field">${icon('search')}<input type="search" id="${id}" aria-label="${text}" placeholder="${text}" autocomplete="off"></label>`;
const matches = (data, query) => data.toLowerCase().includes(query.trim().toLowerCase());
function openOrders(query = '') {
  return (
    orders
      .map((o, i) =>
        matches(o.id + ' ' + o.note, query) ? act(row(o.id, ticketPrice(o), o.note), 'found:' + i, 'full') : '',
      )
      .join('') || '<small>No matching tickets</small>'
  );
}
sheets.charges = () => [
  'Open charges',
  search('find-ticket', 'Search tickets') +
    '<div id="match-ticket">' +
    openOrders() +
    '</div>' +
    row('One-off charge', '₦2,500', 'No counter · Waiting'),
];
actions.found = (i) => {
  actions.order(i);
  closeSheet();
  advance('shop', 1);
};
sheets.checkout = () => [
  'Add money by card',
  tag('Mainnet · Coinbase trial') +
    price('$5.00') +
    group(
      row('Debit card', '5.00 USDC', 'Example · US', icon('card')) +
        row('Payment status', 'Provider check') +
        row('Wallet credit', 'Verify on Solana') +
        row('Ticket ' + orders[sale].id, 'Still open'),
    ) +
    act('Preview delivery', 'fund') +
    openBtn('View Devnet test card', 'testCard', 'btntext center'),
];
actions.fund = () => {
  funded = true;
  closeSheet();
  advance('shop', 2);
};
sheets.testCard = () => [
  'Test card checkout',
  tag('Devnet · Test money') +
    price('$50.00') +
    group(
      row('MoonPay test', '0.80 SOL', 'Card top-up', mark('SOL')) +
        row('Raydium', 'SOL to USDC', 'Devnet swap', pair('SOL', 'USDC')) +
        row('Separate approval', ticketCredit(orders[sale]), 'Test money · ' + orders[sale].id),
    ) +
    source +
    openBtn('Back to Mainnet example', 'checkout'),
];
sheets.orderReview = () => {
  const o = orders[sale];
  return [
    'Review ' + o.id,
    price(ticketPrice(o)) +
      inset(
        row(
          'You spend',
          route ? ticketCredit(o) : bonk(o),
          route ? 'Card funded' : 'Jupiter route',
          mark(route ? 'USDC' : 'BONK'),
        ) + row('Kemi gets', ticketCredit(o), 'Mainnet', mark('USDC')),
      ) +
      row('Network fee', route ? 'Covered' : '0.000005 SOL') +
      act('See both receipts', 'saleReceipt'),
  ];
};
actions.saleReceipt = () => show('saleReceipt');
sheets.saleReceipt = () => {
  const o = orders[sale];
  return [
    'Sample receipts',
    bet(label('Kemi’s Coffee', o.note), paid) +
      price(ticketPrice(o)) +
      inset(row('Customer', route ? ticketCredit(o) : bonk(o), o.id + ' · Spent')) +
      inset(row('Front counter', ticketCredit(o), o.id + ' · Received')) +
      act('Back to Kemi', 'owner'),
  ];
};
actions.owner = () => {
  closeSheet();
  advance('shop', 3);
};
sheets.day = () => {
  const o = orders[sale];
  return [
    'Seller activity',
    price('₦' + num(48500 + o.ngn, 0)) +
      row('10 sales', num((48500 + o.ngn) / 1600, 4) + ' USDC', 'Today · Front counter') +
      group(
        row(o.id, ticketPrice(o), handed ? 'Handed over' : 'Ready') +
          row('Refunds', '1', '₦1,500') +
          row('Network fees', '0.00001 SOL', 'Covered by Kanjo'),
      ) +
      openBtn('CSV preview', 'csv'),
  ];
};

// Fixed, illustrative series. Keep chart points and displayed prices in sync.
const marketAssets = ['NVDAx', 'SOL', 'TSLAx', 'BONK'];
let market = 0,
  tradeMode = 0,
  quantity = 50,
  previousAsset = 'TSLAx';
const series = [
  [
    15, 16, 15, 13, 17, 20, 19, 24, 21, 22, 21, 16, 18, 20, 19, 23, 24, 28, 33, 32, 34, 31, 26, 29, 30, 29, 27, 30,
    32, 34, 33, 31, 32, 36, 42, 40, 43, 42, 40, 46, 49, 50, 46, 44, 43, 45, 40, 43, 46, 45, 47, 44, 45, 52, 53, 57,
    55, 61, 58, 59, 54, 57, 56, 60, 61, 63,
  ],
  [
    12, 10, 15, 17, 16, 12, 10, 9, 12, 11, 15, 14, 18, 13, 15, 19, 21, 20, 24, 27, 22, 20, 21, 24, 20, 19, 25, 34,
    31, 29, 30, 34, 33, 38, 42, 41, 47, 44, 42, 47, 49, 44, 47, 41, 39, 42, 43, 47, 45, 47, 51,
  ],
  [
    32, 27, 25, 24, 25, 21, 23, 22, 25, 28, 26, 23, 20, 22, 25, 26, 25, 22, 24, 26, 30, 32, 29, 28, 33, 29, 32, 33,
    31, 30, 28, 29, 25, 24, 27, 26, 23, 26, 29, 30, 32, 30, 28, 27, 26, 25,
  ],
  [
    10, 11, 16, 14, 15, 14, 16, 17, 12, 9, 10, 11, 12, 10, 13, 12, 18, 17, 15, 11, 10, 12, 14, 11, 12, 18, 23, 22,
    19, 17, 18, 20, 18, 19, 17, 18, 17,
  ],
];
function plot(data, description, reference = 0) {
  const min = Math.min(...data),
    range = Math.max(...data) - min;
  const x = (i) => (i / (data.length - 1)) * 395,
    y = (n) => 116 - ((n - min) / range) * 108;
  const points = data.map((n, i) => x(i) + ',' + y(n)).join(' ');
  const cross = data.findIndex((n) => n >= reference);
  return `<svg class="plot" viewBox="0 0 400 124" preserveAspectRatio="none" role="img" aria-label="${description}">
    ${reference ? `<path d="M0 ${y(reference)}H400" stroke="currentColor" opacity=".44" stroke-dasharray="4 4"/><circle cx="${x(cross)}" cy="${y(data[cross])}" r="5" />` : ''}
    <polyline points="${points}" style="fill:none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <circle cx="395" cy="${y(data.at(-1))}" r="4.5"/></svg>`;
}
const dollar = (id) => '$' + num(coin[id].value, id === 'BONK' ? 7 : 2);
const unit = (id, n) => num(n, coin[id].dp);
const activeAsset = () => marketAssets[market];
function trade() {
  const id = activeAsset();
  const from = tradeMode === 0 ? 'USDC' : id;
  const to = tradeMode === 0 ? id : tradeMode === 1 ? 'USDC' : previousAsset;
  const usd = quantity * coin[from].value;
  const out = (usd * 0.999) / coin[to].value;
  // This is the investor's portfolio, distinct from the payer's lunch wallet.
  const balance = from === 'USDC' ? 952.5 : coin[from].bal;
  return { id, from, to, usd, out, balance, valid: out >= 10 ** -coin[to].dp && quantity <= balance };
}
function renderMarket() {
  const id = activeAsset();
  $('#assets').innerHTML = marketAssets
    .map((v, i) => `<button data-action="asset:${i}" aria-pressed="${i === market}">${mark(v, 's')}${v}</button>`)
    .join('');
  $('#graph').innerHTML =
    price(dollar(id)) +
    bet(
      coin[id].name + (id.endsWith('x') ? ' · xStocks' : ''),
      ['+2.46%', '+1.82%', '−1.17%', '+3.08%'][market] + ' today',
    ) +
    plot(series[market], id + ' sample one-day price chart') +
    '<div class="between small"><span>00:00</span><span>12:00</span><span>24:00</span></div>' +
    source;
  const t = trade();
  $('#ticket').innerHTML =
    select(['Buy', 'Sell', 'Swap'], tradeMode, 'mode', 'Trade type') +
    `<div class="leg gap"><small>You pay · Balance ${t.balance}</small>
      <div class="between"><input id="quantity" type="text" inputmode="decimal" maxlength="10" value="${quantity}" aria-label="Amount of ${t.from}"><b class="with">${mark(t.from, 's')}${t.from}</b></div>
      ${bet('<small id="usd"></small>', act('Max', 'max', 'btntext'))}</div>
    <div class="flip"><button class="round" aria-label="Reverse pair" data-action="flip">${icon('flip')}</button></div>
    <div class="leg"><small>You get</small>
      <div class="between"><span id="output" class="number"></span><b class="with">${mark(t.to, 's')}${t.to}</b></div>
      <small id="worth"></small></div>
    <div class="gap small">${bet('Jupiter · Mainnet', '−0.10% vs CoinGecko')}</div>
    <div class="gap"><button class="pill full" id="trade-button" data-open="trade"></button></div>`;
  updateTrade();
}
function updateTrade() {
  const t = trade();
  $('#usd').textContent = '$' + num(t.usd);
  $('#output').textContent = t.valid ? unit(t.to, t.out) : '—';
  $('#worth').textContent = t.valid ? '$' + num(t.out * coin[t.to].value) : '—';
  $('#trade-button').disabled = !t.valid;
  $('#quantity').classList.toggle('long-number', $('#quantity').value.length > 6);
  $('#trade-button').textContent = t.valid
    ? 'Review ' + ['buy', 'sale', 'swap'][tradeMode]
    : quantity > t.balance
      ? 'Not enough ' + t.from
      : 'Enter a larger amount';
}
function chooseMarket(index, mode = 0) {
  market = +index;
  tradeMode = +mode;
  previousAsset = ['TSLAx', 'BONK', 'NVDAx', 'SOL'][market];
  quantity = tradeMode === 0 ? 50 : coin[activeAsset()].bal / 2;
  renderMarket();
}
actions.asset = (i) => chooseMarket(i, tradeMode);
actions.mode = (i) => chooseMarket(market, i);
actions.max = () => {
  quantity = trade().balance;
  renderMarket();
};
actions.flip = () => {
  const { from, to, out, valid } = trade();
  if (tradeMode === 2) {
    market = marketAssets.indexOf(to);
    previousAsset = from;
  } else tradeMode = 1 - tradeMode;
  quantity = valid ? Number(out.toFixed(coin[to].dp)) : 0;
  renderMarket();
};
sheets.trade = () => {
  const t = trade();
  return [
    'Review trade',
    tag('Mainnet · Example') +
      price(unit(t.to, t.out), t.to) +
      inset(
        row('You pay', unit(t.from, quantity) + ' ' + t.from, '$' + num(t.usd), mark(t.from)) +
          row('You receive', unit(t.to, t.out) + ' ' + t.to, '$' + num(t.out * coin[t.to].value), mark(t.to)),
      ) +
      group(
        row('Jupiter route', '−0.10%', 'vs CoinGecko', pair(t.from, t.to)) +
          row('Network fee', '0.000005 SOL') +
          row('Approval', 'In your wallet'),
      ) +
      source,
  ];
};

function tile(title, id, body, note = '') {
  return `<article class="tile" data-reveal>
    <div class="between"><h3>${title}</h3><button class="round" data-open="${id}" aria-label="Explore ${title}">${icon('plus')}</button></div>
    <div class="preview">${body}</div>${note ? '<div class="source">' + note + '</div>' : ''}</article>`;
}
const assetLine = (id, name = coin[id].name, sub = id) => row(name, dollar(id), sub, mark(id));
const treasury = () => row('Tesla treasury', '11,509 BTC', 'Company · Preview', mark('TSLAx'));
const issuerRows = () =>
  row('xStocks', '$125.84', 'NVDAx', mark('NVDAx')) + row('Ondo', '$126.17', 'NVDAon', mark('NVDAx'));
const weights = (n) =>
  row('NVIDIA', n + '%', 'NVDAx', mark('NVDAx')) + row('Tesla', 100 - n + '%', 'TSLAx', mark('TSLAx'));
const ring = (n) =>
  `<div class="ring"><svg viewBox="0 0 100 100" role="img" aria-label="${n}% NVIDIA, ${100 - n}% Tesla"><circle cx="50" cy="50" r="43" fill="none" style="fill:none" stroke="currentColor" opacity=".22" stroke-width="11"/><circle cx="50" cy="50" r="43" style="fill:none" pathLength="100" stroke="currentColor" stroke-width="11" stroke-dasharray="${n} ${100 - n}"/></svg><strong>$100</strong></div>`;
const scale = (n) =>
  `<div class="scale" aria-hidden="true">${Array.from({ length: 32 }, (_, i) => `<i class="${i < n * 32 ? 'on' : ''}"></i>`).join('')}</div>`;
const loanScale = () => scale(50 / 125.84) + bet('<small>Loan to value</small>', '39.73%');
const push = () =>
  inset(
    bet('<b class="with">' + icon('bell') + ' SOL above $57</b>', '<small>14:08</small>') +
      row('Solana', '$57.02', 'Price alert', mark('SOL')),
  );
const sample = 'Sample · CoinGecko &amp; GeckoTerminal';
function investmentCards() {
  $('#invest').innerHTML =
    tile(
      'Explore markets',
      'explore',
      inset('<div class="with small">' + icon('search') + ' Tokens, stocks or funds</div>') +
        assetLine('SKR', 'Seeker', 'SKR · Preview') +
        row('SOL / USDC', '$18.4M', 'Pool liquidity', pair('SOL', 'USDC')) +
        assetLine('TSLAx') +
        row('S&P 500', '$606.82', 'SPYx · Fund'),
      sample,
    ) +
    tile(
      'Token check',
      'check',
      bet('<b class="with">' + mark('BONK') + ' BONK</b>', '<small>30 days</small>') +
        '<div class="gap">' +
        price('984,216', 'holders') +
        '</div>' +
        plot(series[1], 'BONK holder trend, 30 days') +
        bet('Top 10 holders', '38.2%'),
      sample,
    ) +
    tile(
      'Compare issuers',
      'compare',
      price('$125.84') + '<small>0.13% below the NVIDIA token average</small>' + rule + issuerRows() + treasury(),
      'Preview · ' + sample,
    ) +
    tile('Stock basket', 'basket', ring(60) + weights(60), '2 of 5 xStocks · ' + sample) +
    tile(
      'Borrow USDC',
      'loan',
      price('50.00', 'USDC') +
        '<small>Jupiter Lend · Outstanding loan</small>' +
        loanScale() +
        rule +
        row('Collateral', '1 NVDAx', 'Locked', mark('NVDAx')) +
        row('Liquidation', '$66.67', '47.02% below example price'),
      'Mainnet · ' + sample,
    ) +
    tile(
      'Alerts',
      'alerts',
      push() + plot(series[1], 'SOL crosses $57', 42) + bet('Why it moved', icon('arrow')),
      'Sample alert · CoinGecko &amp; GeckoTerminal',
    );
}
const listings = [
  ['Seeker SKR', 'Crypto', assetLine('SKR'), 'seeker'],
  ['Solana SOL', 'Crypto', assetLine('SOL'), 'tradeSOL'],
  ['BONK', 'Crypto', assetLine('BONK'), 'check'],
  ['SOL USDC', 'Pool', row('SOL / USDC', '$18.4M', 'Pool liquidity', pair('SOL', 'USDC')), 'pool'],
  ['NVIDIA NVDAx', 'Stocks', assetLine('NVDAx'), 'compare'],
  ['Tesla TSLAx', 'Stocks', assetLine('TSLAx'), 'tesla'],
  ['S&P 500 SPYx', 'Funds', row('S&P 500', '$606.82', 'SPYx · Fund'), 'fundInfo'],
];
function results(q = '') {
  return (
    listings
      .filter(([name, kind]) => matches(name + ' ' + kind, q))
      .map(([, , line, id]) => openBtn(line, id, 'full'))
      .join('') || '<small>No matches in these examples</small>'
  );
}
sheets.explore = () => [
  'Explore',
  search('find', 'Search tokens, pools, stocks or funds') + '<div id="matches">' + results() + '</div>' + source,
];
sheets.seeker = () => [
  'Seeker',
  assetLine('SKR') + plot(series[3], 'Example SKR price') + openBtn('Seeker fee cover', 'fees') + source,
];
sheets.tradeSOL = () => [
  'Solana',
  assetLine('SOL') + plot(series[1], 'Example SOL price') + act('Review swap', 'alertSwap') + source,
];
sheets.tesla = () => [
  'Tesla token',
  assetLine('TSLAx') + treasury() + plot(series[2], 'Example Tesla token price') + source,
];
sheets.fundInfo = () => [
  'S&P 500',
  price('$606.82', 'SPYx') +
    row('Issuer', 'xStocks', 'Tokenized fund') +
    plot(series[0], 'Example SPYx price') +
    source,
];
sheets.pool = () => [
  'Pool liquidity',
  row('SOL / USDC', '$18.4M', 'Solana', pair('SOL', 'USDC')) + plot(series[1], 'Pool liquidity') + source,
];
let checkTab = 0;
actions.checkTab = (i) => {
  checkTab = +i;
  show('check');
};
sheets.check = () => [
  'BONK token check',
  bet(label('DezX…B263', 'Scanned mint · Solana'), mark('BONK')) +
    select(['Price', 'Holders', 'Trades'], checkTab, 'checkTab', 'Token facts') +
    [
      group(
        price('$0.0000125') +
          plot(series[3], 'BONK example mint price · 24 hours') +
          row('Pool liquidity', '$1.2M', 'BONK / USDC · 2 years', pair('BONK', 'USDC')) +
          row('Mint authority', 'Revoked') +
          row('Freeze authority', 'Revoked') +
          row('Sell pressure', '47%', '24h volume'),
      ) + openBtn('Why it moved', 'insight'),
      group(
        price('984,216', 'holders') +
          plot(series[1], 'Holder count, 30 days') +
          row('30 days', '+12,304') +
          row('Top 10', '38.2%') +
          row('9sKx…5LQw', '7.1%', 'Largest holder') +
          row('3TbT…87je', '5.9%', 'Second holder'),
      ),
      group(
        row('Unique buyers', '1,268', '24 hours') +
          row('Unique sellers', '982', '24 hours') +
          rule +
          row('Large buy', '$18,400', '14:16') +
          row('Large sell', '$12,200', '14:03') +
          row('Large buy', '$10,780', '13:51'),
      ),
    ][checkTab] +
    source,
];
sheets.compare = () => [
  'NVIDIA tokens',
  tag('Comparison preview') +
    price('$125.84', 'NVDAx') +
    group(row('Token average', '$126.01', 'Across issuers') + row('Difference', '−0.13%') + issuerRows()) +
    inset(
      row('Mint', 'Xsc9…qEh', 'Token-2022') +
        row('Display multiplier', '1.00282×') +
        row('Pool liquidity', '$2.35M'),
    ) +
    openBtn('Tesla treasury', 'tesla') +
    openBtn('Why it moved · Preview', 'insight', 'btntext center') +
    source,
];
let weight = 60,
  basketMode = 0,
  percent = 25;
actions.basketMode = (i) => {
  basketMode = +i;
  show('basket');
};
actions.portion = (i) => {
  percent = (+i + 1) * 25;
  show('basket');
};
function basketLegs() {
  const amount = basketMode === 1 ? percent : 100;
  const piece = (id, n) => row(id, '$' + num((amount * n) / 100), n + '% target', mark(id));
  return piece('NVDAx', weight) + piece('TSLAx', 100 - weight);
}
sheets.basket = () => [
  'Stock basket',
  select(['Buy', 'Sell', 'Rebalance'], basketMode, 'basketMode', 'Basket action') +
    [
      price('$100.00', 'USDC'),
      select(['25%', '50%', '75%', '100%'], percent / 25 - 1, 'portion', 'Portion to sell'),
      inset(row('Current weights', '55% / 45%', 'NVDAx / TSLAx')),
    ][basketMode] +
    '<div id="legs">' +
    basketLegs() +
    '</div>' +
    (basketMode !== 1
      ? '<label class="small">NVIDIA weight<input id="weight" type="range" min="1" max="99" value="' +
        weight +
        '"></label>'
      : '') +
    bet('2 of 5 xStocks', openBtn('Share link', 'basketLink', 'btntext')) +
    '<details><summary>Hypothetical history · 30 days</summary>' +
    plot(series[0], 'Hypothetical movement of the two-token basket') +
    row('Starting value', '$100.00') +
    row('Example end value', '$104.10') +
    '</details>' +
    row('Mainnet example', '1 approval', 'Jupiter · Network fee', '', '0.000005 SOL') +
    source,
];
sheets.basketLink = () => [
  'Share basket',
  inset(weights(weight)) +
    row('Shared link', '…/b/8L4', 'Preview · Revocable', icon('link')) +
    openBtn('Back to basket', 'basket'),
];
let loanAction = 0;
actions.loan = (i) => {
  loanAction = +i;
  show('loan');
};
sheets.loan = () => [
  'Stock loan',
  row('Jupiter Lend', '1 NVDAx', 'Mainnet · Locked collateral', mark('NVDAx')) +
    price('50.00', 'USDC owed') +
    group(loanScale() + row('Health factor', '1.89') + row('Liquidation price', '$66.67', '47.02% below $125.84')) +
    select(['Borrow more', 'Repay', 'Add stock', 'Withdraw'], loanAction, 'loan', 'Manage loan') +
    inset(
      row(
        ['Borrow', 'Repay', 'Add', 'Withdraw'][loanAction],
        ['5 USDC', '10 USDC', '0.1 NVDAx', '0.1 NVDAx'][loanAction],
        'Example change',
      ) +
        row(
          'New liquidation',
          ['$73.33', '$53.33', '$60.61', '$74.07'][loanAction],
          ['41.72%', '57.62%', '51.84%', '41.14%'][loanAction] + ' below price',
        ),
    ) +
    openBtn('Loan alert · Below $80', 'alerts') +
    openBtn('New loan example', 'borrow', 'btntext center') +
    source,
];
sheets.borrow = () => [
  'Borrow USDC',
  tag('Mainnet · Jupiter Lend') +
    price('50.00', 'USDC') +
    inset(
      row('Lock as collateral', '1 NVDAx', 'Wallet balance · 1.4', mark('NVDAx')) +
        row('Liquidation price', '$66.67', '47.02% below $125.84'),
    ) +
    openBtn('View loan', 'loan') +
    source,
];
let alertsOn = true;
actions.notifications = () => {
  if (!alertsOn) return show('permission');
  alertsOn = false;
  show('alerts');
};
actions.allow = () => {
  alertsOn = true;
  show('alerts');
};
sheets.permission = () => [
  'Allow notifications?',
  inset(row('SOL price alert', 'Above $57', 'Android / iOS · Preview', icon('bell'))) +
    act('Allow in preview', 'allow') +
    openBtn('Keep in-app only', 'alerts'),
];
sheets.alerts = () => [
  'Alerts',
  act(bet('Push notifications', alertsOn ? 'On' : 'Off · In-app only'), 'notifications', 'secondary pill full') +
    push() +
    group(
      plot(series[1], 'Triggered at the crossing', 42) +
        bet('14:08 · Crossed $57', openBtn('Why it moved', 'insight', 'btntext')),
    ) +
    act('Review SOL swap', 'alertSwap') +
    group(
      row('Pool liquidity', 'Below $1M', 'BONK / USDC') +
        row('Top 10 holders', 'Above 40%', 'BONK') +
        row('Loan alert', 'Below $80', 'NVDAx · Once'),
    ) +
    source,
];
sheets.insight = () => [
  'Why it moved',
  tag('CoinGecko Insights · Example') +
    inset(row('Trading volume', '+18%', '24 hours') + row('Buy volume', '53%', '24 hours')) +
    row('Market news', '14:10', 'Trading picks up as buyers return') +
    source,
];
actions.alertSwap = () => {
  closeSheet();
  chooseMarket(1, 2);
  $('#quantity').focus();
  $('#ticket').scrollIntoView({ block: 'center' });
};

// Portfolio, transfers and the record of each action.
let hidden = false,
  account = 0,
  theme = 0,
  move = 0,
  region = 0,
  provider = 0,
  widget = 0,
  activity = 0;
const holding = (id) =>
  row(coin[id].name, '$' + num(coin[id].value * coin[id].bal), coin[id].bal + ' ' + id, mark(id));
const accountSum = 952.5 + coin.SOL.bal * coin.SOL.value + coin.NVDAx.bal * coin.NVDAx.value + coin.TSLAx.value;
const balance = () => (hidden ? '••••••' : '$' + num(accountSum));
const miniBalance = () =>
  `<div class="widget night">${bet('<b>Kanjo</b>', '<small>14:12</small>')}<div class="number">${balance()}</div><small>${hidden ? 'Balances hidden' : '+$42.16 · Profit & loss'}</small></div>`;
const finished = () => payable() && payStep === 3;
const live = () =>
  `<div class="widget gap">${bet('<b>Lunch with Ada</b>', icon('clock'))}${row(finished() ? 'Paid' : 'Waiting', total(), 'iOS · Live Activity')}</div>`;
const topup = () =>
  paper(
    bet(label('Add money', 'Mainnet · Coinbase trial'), icon('card')) +
      price('$5.00') +
      row('USDC', '5.00', 'Example credit', mark('USDC')),
  );
const portfolioPreview = () =>
  price(balance()) +
  '<small>+$42.16 · Mainnet P&L</small>' +
  rule +
  holding('SOL') +
  holding('NVDAx') +
  holding('TSLAx');
function everyday() {
  $('#everyday').innerHTML =
    tile('Portfolio', 'portfolio', portfolioPreview(), sample) +
    tile('Add money', 'funding', topup() + row('Kanjo debit card', 'Coming soon', '', icon('card'))) +
    tile(
      'Send & receive',
      'move',
      price('25.00', 'USDC') +
        '<small>To Ada · Saved recipient</small>' +
        rule +
        row('Wallet', '6N4t…D8XN', 'Solana', icon('up')) +
        row('Network fee', '0.000005 SOL') +
        row('Cash out', '$24.50', 'Bank payout · Example', icon('card')),
    ) +
    tile('Widgets', 'widget', miniBalance() + live(), 'Android &amp; iOS · ' + sample) +
    tile('Activity', 'activity', '<div id="activity-view"></div>', 'Sample · CoinGecko &amp; GeckoTerminal') +
    tile(
      'Your settings',
      'settings',
      row('Personal', 'Mainnet', '6N4t…D8XN', brand) +
        row('Currency', 'EUR', '', flag(currencies[0])) +
        row('Shop wallet', 'Devnet', 'Test money') +
        paper(bet(label('Seeker', 'Android · Genesis Token'), tag('Verified', 'paid'))),
      'Android · Eligible payments only',
    );
}
const swapRow = () => row('Swap', '+1 SOL', '$57.32 at 14:08', pair('USDC', 'SOL'), '−57.32 USDC');
function renderActivity() {
  if (!$('#activity-view')) return;
  $('#activity-view').innerHTML =
    (credit() ? row('Lunch', total(), 'Ada · 12:43', mark(bill.token), finished() ? 'Paid' : 'Requested') : '') +
    swapRow() +
    row('Card top-up', '+5 USDC', 'Pending', icon('clock')) +
    row('Paid twice', '5 USDC', 'Review refund', icon('flip'));
  $('#everyday .widget.gap').outerHTML = live();
}
const dev = tag('Devnet · Test money');
const main = tag('Mainnet · Real money');
sheets.portfolio = () => [
  'Portfolio',
  bet(tag('Mainnet · Seeker'), act(hidden ? 'Show balances' : 'Hide balances', 'privacy', 'btntext')) +
    price(balance()) +
    (hidden
      ? inset('Balances hidden')
      : group(
          row('Realized', '+$12.64') +
            row('Unrealized', '+$29.52') +
            row('USD Coin', '$952.50', '952.50 USDC', mark('USDC')) +
            holding('SOL') +
            holding('NVDAx') +
            holding('TSLAx') +
            row('Stock loan', '50 USDC', 'Separate locked collateral'),
        )) +
    source +
    openBtn('Devnet portfolio', 'devPortfolio') +
    openBtn('Widget privacy', 'widget'),
];
sheets.devPortfolio = () => [
  'Test portfolio',
  dev +
    price(hidden ? '••••' : '$10.00', 'test value') +
    group(
      row('USDC', hidden ? '••••' : '10 USDC', 'Test money', mark('USDC')) +
        row('SOL', 'Price unavailable', 'Partial value · Last update 12:14', mark('SOL')),
    ) +
    openBtn('Fee cover', 'fees') +
    source,
];
function togglePrivacy() {
  hidden = !hidden;
  const card = $('[data-open="portfolio"]').closest('article').querySelector('.preview');
  card.innerHTML = hidden ? price(balance()) + '<small>Balances hidden</small>' : portfolioPreview();
  $('#everyday .widget.night').outerHTML = miniBalance();
}
actions.privacy = () => {
  togglePrivacy();
  show('portfolio');
};
const networks = ['Mainnet', 'Test money'];
actions.provider = (i) => {
  provider = +i;
  show('funding');
};
actions.region = (i) => {
  region = +i;
  show('funding');
};
sheets.funding = () => [
  'Add money',
  select(networks, provider, 'provider', 'Funding network') +
    (provider
      ? dev +
        price('$50.00') +
        group(
          row('MoonPay test', 'Card', 'Test money', icon('card')) +
            row('Wallet credit', '0.8 SOL', 'Checking delivery', mark('SOL')),
        ) +
        openBtn('Free test money', 'testFunds')
      : group(price('$5.00') + row('Coinbase trial', 'USDC', 'Eligible accounts only', mark('USDC'))) +
        select(['US', 'Canada', 'Nigeria'], region, 'region', 'Change country') +
        inset(
          [
            row('Debit card', 'Available', 'Coinbase') + row('Apple Pay', 'US', 'Supported devices'),
            row('Debit card', 'Available', 'Coinbase') + row('Apple Pay', 'Unavailable'),
            row('Card top-up', 'Unavailable', 'Nigeria · Change country') +
              row('Continue', 'Coinbase', 'Provider checks eligibility'),
          ][region],
        ) +
        row('Delivery check', '5 USDC', 'Mainnet · Sample credit')) +
    openBtn('Kanjo debit card · Coming soon', 'debit'),
];
sheets.debit = () => [
  'Kanjo debit card',
  inset(row('Debit card', 'Coming soon', 'Unavailable to order', icon('card'))) +
    openBtn('Add money with your own card', 'funding'),
];
actions.move = (i) => {
  move = +i;
  show('move');
};
sheets.move = () => [
  'Move money',
  select(['Send', 'Receive', 'Cash out'], move, 'move', 'Transfer type') +
    [
      price('25.00', 'USDC') +
        inset(row('Ada', '6N4t…D8XN', 'Saved · Solana wallet', mark('USDC'))) +
        group(
          row('New recipient', 'Address or scan') +
            row('Account setup', '0 SOL', 'Existing USDC account') +
            row('Network fee', '0.000005 SOL'),
        ) +
        openBtn('Review new recipient', 'newAddress'),
      group(
        mark('USDC', 'l') +
          price('Receive') +
          row('Personal', '6N4t…D8XN', 'Solana Mainnet') +
          row('Wallet address', 'Copy or share', 'Sample address') +
          row('From exchange', '+25 USDC', 'Confirmed credit'),
      ),
      price('$24.50', 'USD') +
        group(
          row('Coinbase', '25 USDC', 'Mainnet · Where eligible') +
            row('Provider fee', '$0.50') +
            row('Wallet transfer', 'Confirmed') +
            row('Bank payout', 'Pending', 'Account ••34'),
        ) +
        dev +
        row('Cash out', 'Unavailable', 'Switch to Mainnet'),
    ][move],
];
sheets.newAddress = () => [
  'New recipient',
  price('25.00', 'USDC') +
    group(
      row('Wallet', '7xf3…Pw3L', 'Solana') +
        row('New USDC account', '0.00204 SOL') +
        row('Network fee', '0.000005 SOL'),
    ) +
    inset(row('Mint address', 'Choose a wallet', 'Invalid recipient')),
];
actions.widget = (i) => {
  widget = +i;
  show('widget');
};
actions.widgetHide = () => {
  togglePrivacy();
  show('widget');
};
sheets.widget = () => [
  'Home screen widgets',
  select(['Android', 'iOS'], widget, 'widget', 'Device') +
    miniBalance() +
    bet(widget ? 'Medium' : '4 × 2', 'Mainnet') +
    inset(
      row(widget ? 'Small' : '2 × 2', hidden ? '••••' : '10 USDC', 'Devnet · Test money', mark('USDC')) +
        row('Last update', '12:14', 'Stale · Refresh'),
    ) +
    (widget ? live() + row('Lock Screen', hidden ? '••••' : '$57.32', 'SOL', mark('SOL')) : '') +
    act(hidden ? 'Show balances' : 'Hide balances', 'widgetHide', 'secondary pill full') +
    source,
];
function logs() {
  const lunch = finished()
    ? openBtn(row('Lunch', total(), 'Paid · View receipt', mark(bill.token)), 'receipt', 'full')
    : row('Lunch', total(), 'Waiting · Request');
  const list = [
    lunch,
    row('From Kemi', '+5 USDC', 'Received'),
    row('To Ada', '−25 USDC', 'Sent'),
    row('Card top-up', '+5 USDC', 'Pending'),
    row('Front counter', '₦48,500', '9 sales'),
    swapRow(),
  ];
  return [list.join(''), ...list];
}
actions.log = (i) => {
  activity = +i;
  show('activity');
};
sheets.activity = () => [
  'Activity',
  select(
    ['All', 'Requests', 'Received', 'Sent', 'Pending', 'Seller', 'Swaps'],
    activity,
    'log',
    'Activity filter',
  ) +
    group(logs()[activity]) +
    openBtn('Paid twice · Review refund', 'refund') +
    bet(openBtn('Weekly digest', 'digest', 'btntext'), openBtn('CSV preview', 'csv', 'btntext')) +
    source,
];
sheets.refund = () => [
  'Review refund',
  tag('Paid twice · Separate example') +
    price('5.00', 'USDC') +
    group(
      row('First transfer', '5 USDC', 'Applied once') +
        row('Duplicate', '5 USDC', 'Return to original sender') +
        row('Network fee', '0.000005 SOL'),
    ) +
    act('Preview wallet approval', 'refundSign') +
    inset(row('Short payment', 'On hold', '4 of 5 USDC · Separate bill')),
];
actions.refundSign = () => show('refundSign');
sheets.refundSign = () => [
  'Refund approval',
  price('5.00', 'USDC') +
    inset(row('Original sender', '7xf3…Pw3L', 'Mainnet') + row('Refund approval', 'Required', 'Sign separately')) +
    openBtn('Back to activity', 'activity'),
];
sheets.digest = () => [
  'Weekly digest',
  price('9', 'sales') +
    row('Kemi’s Coffee', '₦48,500', 'Front counter') +
    swapRow() +
    openBtn('Why it moved · Preview', 'insight') +
    openBtn('CSV preview', 'csv') +
    source,
];
sheets.csv = () => [
  'CSV preview',
  tag('Personal · Mainnet') +
    group(
      row('Time', '14:08', '14 Dec') +
        row('Type', 'Swap') +
        row('Amount', '+1 SOL') +
        row('Value at trade', '$57.32') +
        row('Source', 'Jupiter') +
        row('Network fee', '0.000005 SOL'),
    ) +
    source,
];
actions.account = (i) => {
  account = +i;
  show('settings');
};
actions.theme = (i) => {
  theme = +i;
  show('settings');
};
sheets.settings = () => [
  'Your settings',
  select(['Personal', 'Shop wallet'], account, 'account', 'Wallet') +
    inset(
      row(account ? 'Shop wallet' : 'Personal', account ? '4qJA…M5pK' : '6N4t…D8XN', 'Active wallet') +
        row('Network', account ? 'Devnet' : 'Mainnet', account ? 'Test money' : 'Real money') +
        row('Currency', account ? 'NGN' : 'EUR', 'Display', flag(currencies[account])),
    ) +
    openBtn('Display currencies', 'currencies', 'btntext') +
    group('<small>Theme preview</small>' + select(['Light', 'Dark'], theme, 'theme', 'Theme')) +
    '<div class="widget ' +
    (theme ? 'night' : '') +
    '">' +
    bet('Balance', hidden ? '••••' : account ? '10 test USDC' : balance()) +
    '</div>' +
    bet(openBtn('Balance privacy', 'portfolio', 'btntext'), openBtn('Notifications', 'alerts', 'btntext')) +
    openBtn('Seeker check', 'fees'),
];
sheets.currencies = () => [
  'Display currencies',
  group(currencies.map((c) => row(c.code, cash(c), 'Sample bill', flag(c))).join('')) + source,
];
sheets.fees = () => [
  'Fee cover',
  tag('Seeker · Android') +
    row('Genesis Token', 'Verified', 'Mainnet example') +
    inset(
      row('Payment', '5 USDC', 'Kanjo request') +
        row('Network fee', 'Covered') +
        row('USDC account', 'Setup covered'),
    ) +
    group(
      row('Eligible wallets', 'Seeker or low SOL') +
        row('Daily limit', '20 per wallet', 'Subject to daily budget') +
        row('Cover used up', 'Wallet pays'),
    ) +
    dev +
    row('Test USDC', '10.00', 'SOL balance · 0') +
    row('Network fee', 'Covered', 'Devnet · Test money'),
];
// This changes only the local setup illustration. Opening the app preserves the visitor’s network.
let startNetwork = 1;
actions.start = (i) => {
  startNetwork = +i;
  provider = 0;
  renderStart();
};
function renderStart() {
  $('#setup').innerHTML =
    '<div class="stack">' +
    bet('<h3>Set up a wallet</h3>', brand) +
    select(['Test money', 'Real money'], startNetwork, 'start', 'Choose a network') +
    (startNetwork
      ? row('Mainnet', 'Real money', 'Solana', mark('SOL'))
      : row('Devnet', '10 test USDC', 'Test money', mark('USDC'))) +
    openBtn('Preview wallet setup', 'connect', 'primary pill full') +
    openBtn(
      startNetwork ? 'See funding options' : 'Get test money',
      startNetwork ? 'funding' : 'testFunds',
      'btntext center',
    ) +
    '</div>';
}
sheets.connect = () => [
  'Connect wallet',
  (startNetwork ? main : dev) +
    act('Use Seeker Wallet', 'connect') +
    act('Use another wallet', 'connect', 'secondary pill full') +
    act('Create with Google', 'create', 'secondary pill full') +
    openBtn('Look around first', 'explore', 'btntext center'),
];
actions.create = () => show('created');
actions.connect = () => show('connecting');
sheets.connecting = () => [
  'Connecting…',
  row('Wallet', '6N4t…D8XN', 'Approval requested') +
    act('Preview connection', 'create') +
    openBtn('Decline', 'rejected'),
];
sheets.rejected = () => ['Connection declined', inset('Nothing was shared.') + openBtn('Try again', 'connect')];
sheets.created = () => [
  'Wallet connected',
  tag(icon('check') + ' Example connection', 'paid') +
    row('Personal', '6N4t…D8XN', 'Solana') +
    (startNetwork ? openBtn('Add money', 'funding') : openBtn('Get test money', 'testFunds')),
];
sheets.testFunds = () => [
  'Get test money',
  dev +
    group(
      row('Circle faucet', '10 USDC', 'Arrived', mark('USDC')) +
        row('Solana faucet', '1 SOL', 'Checking', mark('SOL')),
    ) +
    openBtn('Preview a covered payment', 'fees'),
];
sheets.phone = () => [
  'Open on your phone',
  '<img class="qr" src="/open-kanjo.svg" alt="Open Kanjo on your phone">' +
    '<a class="primary pill full" href="' + $('#mast a.pill').getAttribute('href').replaceAll('&', '&amp;') + '">Open Kanjo</a>',
];

// Reuse a native dialog, including focus containment, Escape and return focus.
const dialog = $('#detail');
let opener = null;
function show(id) {
  const [title, body] = sheets[id]();
  $('#sheet-title').textContent = title;
  $('#sheet').innerHTML = body;
  if (!dialog.open) {
    opener = document.activeElement;
    dialog.showModal();
  }
  dialog.scrollTop = 0;
  $('#close').focus({ preventScroll: true });
}
function closeSheet() {
  if (!dialog.open) return;
  dialog.close();
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}
$('#close').onclick = closeSheet;
dialog.addEventListener('click', (e) => {
  if (e.target !== dialog) return;
  const b = dialog.getBoundingClientRect();
  if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeSheet();
});
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action],[data-open]');
  if (!el || el.disabled) return;
  if (el.dataset.open) {
    show(el.dataset.open);
    return;
  }
  const [name, value] = el.dataset.action.split(':');
  const parent = el.closest('#calculator,.screen,dialog,.ticket,.assets,#setup,.steps');
  const focused = el === document.activeElement;
  actions[name](value);
  if (focused && !el.isConnected && parent?.isConnected && (parent !== dialog || dialog.open)) {
    const next = parent.querySelector('[data-action="' + el.dataset.action + '"]');
    if (parent.classList.contains('steps') && matchMedia('(max-width:759px)').matches) return;
    next?.focus({ preventScroll: true });
  }
});
document.addEventListener('input', (e) => {
  const field = e.target;
  switch (field.id) {
    case 'find':
      $('#matches').innerHTML = results(field.value);
      break;
    case 'find-ticket':
      $('#match-ticket').innerHTML = openOrders(field.value);
      break;
    case 'quantity': {
      const s = field.value
        .replace(',', '.')
        .replace(/[^0-9.]/g, '')
        .match(/^\d*(?:\.\d{0,6})?/)[0];
      if (field.value !== s) field.value = s;
      quantity = Number(s) || 0;
      updateTrade();
      break;
    }
    case 'weight':
      weight = Number(field.value);
      $('#legs').innerHTML = basketLegs();
      break;
  }
});
const mobile = matchMedia('(max-width:759px)');
function menu(open) {
  $('#mast').classList.toggle('open', open);
  $('#menu').setAttribute('aria-expanded', String(open));
}
$('#menu').onclick = () => {
  const open = !$('#mast').classList.contains('open');
  menu(open);
  if (open) $('nav a').focus({ preventScroll: true });
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('#menu')) menu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#mast').classList.contains('open')) {
    menu(false);
    $('#menu').focus();
  }
});
$('#mast').addEventListener('focusout', (e) => {
  if (e.relatedTarget && !$('#mast').contains(e.relatedTarget)) menu(false);
});
mobile.addEventListener('change', () => {
  menu(false);
  renderPay();
  renderShop();
});

// A split disc built from the two halves of the Kanjo mark. Each arc is fixed.
$('#grooves').innerHTML = Array.from({ length: 67 }, (_, i) => {
  const r = 326 - 4.8 * i,
    opacity = 0.085 + 0.28 * (1 - i / 67) ** 3;
  return `<path d="M323 ${330 - r}a${r} ${r} 0 0 0 0 ${r * 2}zM377 ${330 - r}a${r} ${r} 0 0 1 0 ${r * 2}z" stroke="white" stroke-opacity="${opacity}" stroke-width=".85" style="fill:none"/>`;
}).join('');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
const desktop = matchMedia('(min-width:1000px) and (min-height:750px)');
const scene = $('#scene'),
  panel = $('.frame'),
  center = $('.centerpiece'),
  intro = $('.intro'),
  disc = $('#grooves');
const wings = $$('.wing'),
  navLinks = $$('#links a[href^="#"]');
const clamp = (n) => Math.min(1, Math.max(0, n));
const smooth = (n) => {
  n = clamp(n);
  return n * n * (3 - 2 * n);
};
let pending = false,
  linked = false,
  travel = 1,
  offset = 0,
  side = 0,
  pinHeight = 0,
  wingWidth = 0,
  lastPosition = -1;
function measure() {
  linked = desktop.matches && !reduced.matches;
  scene.classList.toggle('linked', linked);
  lastPosition = -1;
  pinHeight = $('.pin').offsetHeight;
  wingWidth = wings[0].offsetWidth;
  travel = Math.max(1, scene.offsetHeight - pinHeight - $('.currencies').offsetHeight);
  offset = Math.min(innerWidth * 0.241, 348);
  side = Math.min(innerWidth * 0.307, 444);
  if (!linked) $('.intro .pill').removeAttribute('tabindex');
  if (!linked) [center, intro, panel, disc, ...wings].forEach((el) => el.removeAttribute('style'));
  draw();
}
function draw() {
  pending = false;
  const y = window.scrollY;
  const p = linked ? clamp(y / travel) : 0;
  $('#mast').classList.toggle('light', linked ? p > 0.16 : y > 18);
  let current = null;
  for (const a of navLinks) if ($(a.hash).getBoundingClientRect().top < innerHeight * 0.32) current = a;
  navLinks.forEach((a) => {
    if (a === current && !a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'location');
    else if (a !== current) a.removeAttribute('aria-current');
  });
  if (!linked) {
    if (!reduced.matches) {
      // Short screens keep native scrolling. The same frame closes to the safe gutter.
      const edge = 10 * smooth(y / (pinHeight * 0.5));
      panel.style.clipPath = `inset(0 ${edge}px 0 round 0 0 32px 32px)`;
    }
    return;
  }
  if (p === lastPosition) return;
  lastPosition = p;
  const exit = smooth(p / 0.36),
    shrink = smooth((p - 0.1) / 0.85),
    fan = smooth((p - 0.46) / 0.54);
  intro.style.opacity = 1 - exit;
  intro.style.translate = '0 ' + -22 * exit + 'px';
  $('.intro .pill').tabIndex = exit === 1 ? -1 : 0;
  panel.style.clipPath = `inset(${22 * shrink}% ${31 * shrink}% ${10 * shrink}% round ${32 * shrink}px ${32 * shrink}px 32px 32px)`;
  center.style.transform = `translate(${offset * (1 - shrink)}px,${shrink * 16}px) scale(${1 - shrink * 0.07})`;
  disc.style.left = 'calc(50% + ' + offset * (1 - shrink) + 'px)';
  wings.forEach((wing, i) => {
    wing.style.opacity = fan;
    wing.style.transform = `translate(${(i ? 1 : -1) * (side + (1 - fan) * wingWidth * 0.34)}px,${16 + 40 * (1 - fan)}px) scale(${0.96 + 0.04 * fan})`;
    wing.style.visibility = fan ? 'visible' : 'hidden';
  });
}
addEventListener(
  'scroll',
  () => {
    if (!pending) {
      pending = true;
      requestAnimationFrame(draw);
    }
  },
  { passive: true },
);
addEventListener('resize', measure);
function reveals() {
  const nodes = $$('[data-reveal]');
  if (reduced.matches || !window.IntersectionObserver) {
    nodes.forEach((node) => node.classList.remove('ready'));
    return;
  }
  const seen = (entries) =>
    entries.forEach((entry) => {
      if (!entry.isIntersecting || (entry.target.offsetHeight <= innerHeight && entry.intersectionRatio < 0.15))
        return;
      entry.target.classList.replace('ready', 'seen');
      observer.unobserve(entry.target);
      tall.unobserve(entry.target);
    });
  const observer = new IntersectionObserver(seen, { threshold: 0.15 });
  const tall = new IntersectionObserver(seen, { threshold: [0, 0.15] });
  for (const node of nodes) {
    if (node.classList.contains('seen')) continue;
    node.classList.add('ready');
    (node.offsetHeight > innerHeight ? tall : observer).observe(node);
  }
}
document.addEventListener('focusin', (e) => {
  const group = e.target.closest('[data-reveal]');
  group?.classList.remove('ready', 'seen');
});
reduced.addEventListener('change', () => {
  measure();
  reveals();
});
everyday();
setCurrency(0);
renderShop();
renderMarket();
investmentCards();
renderStart();
measure();
reveals();
