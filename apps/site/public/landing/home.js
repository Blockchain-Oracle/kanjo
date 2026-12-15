'use strict';
// Keep bookmarks for the detailed walkthroughs working.
function openTourChapter() {
  if (['#shop', '#setup', '#scene'].includes(location.hash)) location.replace('/explore.html' + location.hash);
}
openTourChapter();
addEventListener('hashchange', openTourChapter);
const media = '/landing/assets/';
const $ = (s) => document.querySelector(s);
const all = (s) => Array.from(document.querySelectorAll(s));
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const currencies = [
  ['NGN', 'Nigerian naira', 'naira', '₦', 'ng', 'naira', '10000'],
  ['GBP', 'British pound', 'pounds', '£', 'gb', 'pound', '10'],
  ['EUR', 'Euro', 'euros', '€', 'eu', 'euro', '10'],
  ['CAD', 'Canadian dollar', 'dollars', 'CA$', 'ca', 'dollar', '10'],
  ['MYR', 'Malaysian ringgit', 'ringgit', 'RM', 'my', 'ringgit', '50'],
  ['AUD', 'Australian dollar', 'dollars', 'A$', 'au', 'dollar', '10'],
  ['PHP', 'Philippine peso', 'pesos', '₱', 'ph', 'peso', '500'],
  ['USD', 'US dollar', 'dollars', '$', 'us', 'dollar', '10'],
].map(([code, name, unit, prefix, flag, sculpt, amount]) => ({ code, name, unit, prefix, flag, sculpt, amount }));
const wrap = (i) => ((i % 8) + 8) % 8;
const turn = $('#rotate'),
  dial = $('#dial');
const svg = (name, attrs, value) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (value) el.textContent = value;
  turn.append(el);
};
for (let i = 0; i < 80; i++) {
  const big = i % 5 === 0;
  svg('rect', {
    x: big ? -3 : -1.6,
    y: -357.2,
    width: big ? 6 : 3.2,
    height: big ? 25.6 : 15.2,
    rx: 1,
    fill: i % 10 === 0 ? '#fffdf6' : big ? '#e3e1da' : '#b4b1ab',
    transform: 'rotate(' + 4.5 * i + ')',
  });
}
currencies.forEach(({ code }, i) =>
  svg(
    'text',
    {
      x: 0,
      y: -276.8,
      dy: '.35em',
      'text-anchor': 'middle',
      transform: 'rotate(' + i * 45 + ')',
      'font-size': 53,
      'font-weight': 700,
      'font-family': 'Arial,sans-serif',
      'letter-spacing': 2,
      fill: '#f6f4ec',
    },
    code,
  ),
);
let index = 0,
  selected = currencies[index],
  angle = reduce.matches ? 0 : 32,
  raf,
  drag;
function draw(deg) {
  angle = deg;
  turn.setAttribute('transform', 'rotate(' + deg + ')');
}
function settle() {
  cancelAnimationFrame(raf);
  const start = angle,
    arc = ((((-index * 45 - start) % 360) + 540) % 360) - 180;
  if (reduce.matches || Math.abs(arc) < 0.01) return draw(-index * 45);
  const duration = 390 + Math.abs(arc) * 1.7,
    begin = performance.now();
  const frame = (now) => {
    const t = Math.max(0, (now - begin) / duration);
    if (t >= 1 || reduce.matches) return draw(-index * 45);
    draw(start + arc * (1 - Math.pow(1 - t, 4)));
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
const money = (value, places = 2) =>
  selected.prefix + value.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places });
const keyStep = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 1, ArrowDown: -1 };
function choose(i, move = true) {
  index = wrap(i);
  const c = (selected = currencies[index]);
  dial.setAttribute('aria-valuenow', index + 1);
  dial.setAttribute('aria-valuetext', c.name);
  $('#unit').textContent = c.unit + '.';
  all('.code').forEach((el) => (el.textContent = c.code));
  all('.long-name').forEach((el) => (el.textContent = c.name));
  all('.in-unit').forEach((el) => (el.textContent = c.unit === 'dollars' ? c.name + 's' : c.unit));
  all('.flag').forEach((el) => (el.src = media + c.flag + '.svg'));
  reflectCurrency(index);
  all('[data-token]').forEach((el) => {
    const value = snapshot.assets[el.dataset.token][c.code];
    el.textContent = money(value, value < 1 ? 4 : 2);
  });
  if (move) settle();
  refreshChart();
  refreshAmount();
}
const reflectCurrency = currencyPicker(currencies, choose, (flag) => media + flag + '.svg');
$('.next').onclick = () => choose(index + 1);
$('.prev').onclick = () => choose(index - 1);
dial.onkeydown = (e) => {
  let i;
  if (keyStep[e.key]) i = index + keyStep[e.key];
  else if (e.key === 'Home') i = 0;
  else if (e.key === 'End') i = 7;
  else return;
  e.preventDefault();
  choose(i);
};
// Convert from the camera plane to the physical dial's local plane.
function local(e) {
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(turn.parentNode.getScreenCTM().inverse());
  return { deg: (Math.atan2(pt.x, -pt.y) * 180) / Math.PI, r: Math.hypot(pt.x, pt.y) };
}
dial.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  cancelAnimationFrame(raf);
  const { deg, r } = local(e);
  drag = {
    id: e.pointerId,
    deg,
    origin: angle,
    direction: Math.abs(deg) > 90 ? -1 : 1,
    x: e.clientX,
    y: e.clientY,
    tap: r < 196 ? index + 1 : Math.round((deg - angle) / 45),
    moved: false,
  };
  dial.setPointerCapture(e.pointerId);
};
dial.onpointermove = (e) => {
  if (e.pointerId !== drag?.id) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
  drag.moved = true;
  const { deg, r } = local(e);
  if (e.pointerType === 'touch') {
    draw(drag.origin + (drag.direction * (e.clientX - drag.x) * 225) / dial.offsetWidth);
  } else if (r > 65) draw(angle + ((deg - drag.deg + 540) % 360) - 180);
  drag.deg = deg;
  const i = wrap(Math.round(-angle / 45));
  if (i !== index) choose(i, false);
};
dial.onpointerup = (e) => {
  if (e.pointerId !== drag?.id) return;
  const { tap, moved } = drag;
  drag = null;
  if (moved) settle();
  else choose(tap);
};
dial.onlostpointercapture = dial.onpointercancel = (e) => {
  if (e.pointerId === drag?.id) {
    drag = null;
    settle();
  }
};
draw(angle);

// Every point uses the same display FX rate, matching the wallet.
const plot = $('#plot'),
  rangeButtons = all('[data-period]');
const dateFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
let period = '7',
  series,
  point;
function inspect(i) {
  point = Math.max(0, Math.min(series.length - 1, i));
  const { t, v, x, y } = series[point];
  const diff = (v / series[0].v - 1) * 100;
  const date = new Date(t);
  $('#price').textContent = money(v * snapshot.fx[selected.code]);
  $('#change').textContent = (diff < 0 ? '−' : diff > 0 ? '+' : '') + Math.abs(diff).toFixed(2) + '%';
  $('#chart-time').dateTime = date.toISOString();
  $('#chart-time').textContent = dateFmt.format(date) + ' · ' + timeFmt.format(date) + ' UTC';
  plot.classList.toggle('inspecting', point < series.length - 1);
  plot.style.setProperty('--x', x / 5 + '%');
  plot.style.setProperty('--y', y / 1.9 + '%');
  plot.setAttribute('aria-valuenow', point + 1);
  plot.setAttribute(
    'aria-valuetext',
    $('#price').textContent + ', ' + $('#change').textContent + ', ' + $('#chart-time').textContent,
  );
}
function refreshChart() {
  const samples = snapshot.history[period];
  const vals = samples.map((p) => p[1]);
  const low = Math.min(...vals),
    high = Math.max(...vals);
  const start = samples[0][0],
    end = samples.at(-1)[0];
  series = samples.map(([t, v]) => ({
    t,
    v,
    x: ((t - start) * 500) / (end - start),
    y: 181 - ((v - low) * 172) / (high - low || 1),
  }));
  const path = 'M' + series.map((p) => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('L');
  $('#line').setAttribute('d', path);
  $('#area').setAttribute('d', path + 'L500 190H0Z');
  plot.setAttribute('aria-valuemax', series.length);
  inspect(series.length - 1);
}
function scrub(e) {
  const box = plot.getBoundingClientRect();
  const x = ((e.clientX - box.left) * 500) / box.width;
  const i = series.findIndex((s) => s.x >= x);
  inspect(i < 0 ? series.length - 1 : i === 0 || series[i].x - x < x - series[i - 1].x ? i : i - 1);
}
plot.onpointerdown = plot.onpointermove = scrub;
plot.onpointerleave = (e) => {
  if (e.pointerType === 'mouse') inspect(series.length - 1);
};
plot.onkeydown = (e) => {
  const k = e.key;
  if (keyStep[k]) inspect(point + keyStep[k]);
  else if (k === 'Home') inspect(0);
  else if (k === 'End' || k === 'Escape') inspect(series.length - 1);
  else return;
  e.preventDefault();
};
plot.onblur = () => inspect(series.length - 1);
rangeButtons.forEach(
  (button) =>
    (button.onclick = () => {
      if (period === button.dataset.period) return;
      rangeButtons.forEach((b) => b.setAttribute('aria-pressed', b === button));
      period = button.dataset.period;
      refreshChart();
      if (!reduce.matches) plot.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 280 });
    }),
);

// Human input is in local minor units. Keep all arithmetic integral up to the
// last USDC micro-unit and round upward, just as Kanjo's request composer does.
const amount = $('#amount'),
  estimate = $('#estimate');
function micros(minor) {
  const [int, frac = ''] = snapshot.usdc[selected.code].split('.');
  const denom = BigInt(int + frac) * 100n;
  return (minor * 10n ** BigInt(6 + frac.length) + denom - 1n) / denom;
}
function quote() {
  const input = amount.value.trim();
  const valid = /^(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{0,2})?$/.test(input) || /^\.\d{1,2}$/.test(input);
  amount.setAttribute('aria-invalid', !valid && input !== '');
  if (!valid) {
    estimate.textContent = input
      ? 'Use up to 9 digits and 2 decimal places.'
      : 'Enter an amount to see the USDC value.';
    return;
  }
  const raw = input.replaceAll(',', '');
  const [whole, fraction = ''] = raw.split('.');
  const minor = BigInt((whole || '0') + fraction.padEnd(2, '0'));
  if (minor === 0n) {
    estimate.textContent = 'Enter an amount above zero.';
    amount.setAttribute('aria-invalid', 'true');
    return;
  }
  const micro = micros(minor);
  const decimals = String(micro % 1000000n)
    .padStart(6, '0')
    .replace(/0+$/, '');
  const number = (micro / 1000000n).toLocaleString('en-US') + (decimals ? '.' + decimals : '');
  const output = document.createElement('b');
  output.textContent = number + ' USDC';
  estimate.replaceChildren('You’d receive ', output);
  return raw;
}
function formatAmount() {
  const raw = quote();
  if (raw)
    amount.value = Number(raw).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  fit();
}
function fit() {
  const n = amount.value.length + (selected.prefix.length - 1);
  amount.style.fontSize = n < 10 ? '' : Math.max(0.48, 9 / n) + 'em';
}
function refreshAmount() {
  $('#symbol').textContent = selected.prefix;
  const src = media + selected.sculpt + '.webp';
  if ($('.sculpt').getAttribute('src') !== src) $('.sculpt').src = src;
  amount.value = selected.amount;
  formatAmount();
}
amount.oninput = () => {
  selected.amount = amount.value;
  fit();
  quote();
};
amount.onfocus = () => {
  if (quote()) amount.value = amount.value.replaceAll(',', '').replace(/\.00$/, '');
  fit();
  amount.select();
};
amount.onblur = formatAmount;
$('.typing').onclick = (e) => {
  if (e.target !== amount) amount.focus();
};
choose(0);

// The two films are actual web captures, including their original currency.
const films = [
  [
    'Kanjo-markets-to-request.mp4',
    'crypto.jpg',
    'Markets and a payment request',
    'From a seven-day chart to a ₦10,000 request, all in the same wallet.',
  ],
  [
    'Kanjo-pay-to-markets.mp4',
    'pay.jpg',
    'Pay and token details',
    'Paste an address in Pay to identify the token and see its price chart.',
  ],
];
const video = $('video'),
  play = $('.replay'),
  fallback = $('.failed');
let clip = 0;
function tellVideo() {
  play.hidden = !!video.error || (!video.paused && !video.ended);
  play.setAttribute('aria-label', video.ended ? 'Replay wallet recording' : 'Play wallet recording');
  fallback.hidden = !video.error;
}
async function runFilm(next = clip) {
  const [file, poster, label, story] = films[next];
  if (clip !== next || video.error) {
    clip = next;
    all('[data-movie]').forEach((b, i) => b.setAttribute('aria-pressed', i === clip));
    video.setAttribute('aria-label', label);
    video.poster = media + poster;
    video.src = media + file;
    $('#story').textContent = story;
    fallback.hidden = true;
    video.load();
  }
  if (video.ended) video.currentTime = 0;
  try {
    await video.play();
  } catch {
    tellVideo();
  }
}
['play', 'pause', 'ended', 'error', 'loadeddata'].forEach((k) => video.addEventListener(k, tellVideo));
tellVideo();
play.onclick = () => runFilm();
$('.failed button').onclick = () => runFilm();
$('.watch').onclick = (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  video.focus({ preventScroll: true });
  $('.screen').scrollIntoView({ block: 'center' });
  runFilm(0);
};
all('[data-movie]').forEach(
  (button, i) =>
    (button.onclick = () => {
      if (clip === i && !video.paused) video.currentTime = 0;
      runFilm(i);
      if (video.getBoundingClientRect().bottom > innerHeight) $('.screen').scrollIntoView({ block: 'center' });
    }),
);
if ('IntersectionObserver' in window) {
  const watchFilm = new IntersectionObserver(
    (entries) => {
      if (!entries[0].isIntersecting) video.pause();
    },
    { threshold: 0 },
  );
  watchFilm.observe(video);
  if (!reduce.matches) {
    const show = new IntersectionObserver(
      (entries) => {
        entries.forEach(({ isIntersecting, target }) => {
          if (!isIntersecting) return;
          target.classList.remove('waiting');
          target.classList.add('arriving');
          show.unobserve(target);
        });
      },
      { threshold: 0.12 },
    );
    all('.reveal').forEach((el) => {
      el.classList.add('waiting');
      show.observe(el);
    });
    reduce.addEventListener('change', () => all('.waiting').forEach((el) => el.classList.remove('waiting')));
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) video.pause();
});
const menu = $('#nav'),
  hamb = $('.hamb');
function showMenu(visible) {
  menu.classList.toggle('visible', visible);
  hamb.setAttribute('aria-expanded', visible);
}
hamb.onclick = () => {
  showMenu(!menu.classList.contains('visible'));
  if (menu.classList.contains('visible')) $('nav a').focus();
};
document.addEventListener('click', (e) => {
  if (!hamb.contains(e.target)) showMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.classList.contains('visible')) {
    showMenu(false);
    hamb.focus();
  }
});
document.addEventListener('focusin', (e) => {
  if (!menu.contains(e.target) && !hamb.contains(e.target)) showMenu(false);
});
const qr = $('dialog[aria-labelledby=qrTitle]');
if (qr) {
  $('.qr').onclick = () => {
    $('.qr').focus({ preventScroll: true });
    qr.showModal();
  };
  $('.close').onclick = () => qr.close();
  qr.onclick = (e) => {
    const r = qr.getBoundingClientRect();
    if (e.target === qr && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom))
      qr.close();
  };
}
