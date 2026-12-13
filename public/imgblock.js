// An image block with numbered annotations, built as DOM so it works inside the lesson flow.
// Numbered badges sit on the picture and the labels sit in a legend underneath: text over a photo
// overlaps and becomes unreadable at phone width, and a leader line always crosses something.
// Tapping a badge or a legend row outlines the box and opens its one-sentence note.
const esc = (s) => String(s == null ? '' : s);

export function renderImageBlock(block) {
  const fig = document.createElement('figure');
  fig.className = 'iab';
  const pic = document.createElement('div'); pic.className = 'pic';
  // The picture is inline markup when the block carries it. A file under /img/ lived on the deploy
  // host's disk, which a redeploy wipes: every generated diagram 404'd while the lesson still showed
  // its legend, so the labels sat under nothing. The SVG is text, stored with the assignment.
  if (block.svg && String(block.svg).indexOf('<svg') >= 0) {
    const holder = document.createElement('div');
    holder.className = 'svgpic';
    holder.innerHTML = String(block.svg);
    pic.append(holder);
  } else {
    const img = document.createElement('img');
    img.src = block.src; img.alt = block.alt || ''; img.loading = 'lazy'; img.decoding = 'async';
    pic.append(img);
  }
  const list = Array.isArray(block.annotations) ? block.annotations : [];
  list.forEach((a, i) => {
    const [x, y, w, h] = (a.box || [0, 0, 0, 0]).map(Number);
    const ring = document.createElement('span');
    ring.className = 'ring'; ring.dataset.i = String(i);
    ring.style.left = (x * 100).toFixed(2) + '%'; ring.style.top = (y * 100).toFixed(2) + '%';
    ring.style.width = (w * 100).toFixed(2) + '%'; ring.style.height = (h * 100).toFixed(2) + '%';
    const big = w * h > 0.4;
    const cx = big ? Math.min(1, x + 0.03) : x + w / 2;
    const cy = big ? Math.min(1, y + 0.05) : y + h / 2;
    // A drawn template knows where its badge should sit: beside a small symbol rather than on top of
    // it, because a 44px badge centred on a symbol hides the symbol it is labelling.
    const pin = Array.isArray(a.badge) && a.badge.length === 2 && a.badge.every((v) => isFinite(Number(v))) ? a.badge.map(Number) : null;
    const hot = document.createElement('button');
    hot.type = 'button'; hot.className = 'hot'; hot.dataset.i = String(i);
    hot.style.left = ((pin ? pin[0] : cx) * 100).toFixed(2) + '%'; hot.style.top = ((pin ? pin[1] : cy) * 100).toFixed(2) + '%';
    hot.setAttribute('aria-label', esc(a.label));
    hot.innerHTML = '<span>' + (i + 1) + '</span>';
    pic.append(ring, hot);
  });
  fig.append(pic);
  if (block.caption) { const cap = document.createElement('figcaption'); cap.textContent = block.caption; fig.append(cap); }
  const ol = document.createElement('ol'); ol.className = 'legend';
  list.forEach((a, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lg'; b.dataset.i = String(i);
    // The label is a span with its own colour: a page-level button rule was painting the text white
    // on white, so the badge showed and the word did not.
    b.innerHTML = '<b>' + (i + 1) + '</b> <span class="lb">' + esc(a.label) + '</span>';
    const p = document.createElement('p');
    p.className = 'note'; p.id = 'note-' + i; p.hidden = true; p.textContent = a.note || '';
    li.append(b, p); ol.append(li);
  });
  if (list.length) fig.append(ol);
  const pick = (i) => {
    fig.querySelectorAll('.ring').forEach((r) => r.classList.toggle('on', r.dataset.i === String(i)));
    fig.querySelectorAll('.note').forEach((p) => { p.hidden = p.id !== 'note-' + i; });
  };
  fig.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.hot, .lg');
    if (b) pick(b.dataset.i);
  });
  return fig;
}
