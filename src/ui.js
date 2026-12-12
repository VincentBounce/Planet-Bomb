// The UI's components, each defined once (its class in index.html): a tab group, one choice among several in a joined
// frame; an action button, one click does it; a stick, a thumb's way among 8; a pad button, a touch does it.

// a tab group: items { value, label, title } (label: a text or a picture, a canvas); onChange(value) on a click on
// another tab; grey(reason): greyed, or not
export function tabs(parent, items, value, onChange) {
  const el = document.createElement('div'); el.className = 'tabs';
  const set = (v) => { value = v; for (const b of el.children) b.classList.toggle('on', b.dataset.value === v); };
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'tab'; b.title = it.title; b.dataset.value = it.value;
    if (typeof it.label === 'string') b.textContent = it.label; else b.appendChild(it.label);
    b.onclick = () => { if (it.value !== value) { set(it.value); onChange(it.value); } };
    el.appendChild(b);
  }
  set(value);
  parent.appendChild(el);
  // (greyed, all its tabs, its reason in their tooltips; null: back as they were)
  const grey = (reason) => { for (const [k, b] of [...el.children].entries()) { b.disabled = !!reason; b.title = reason ?? items[k].title; } };
  return { set, el, grey };
}

// an action button
export function button(parent, label, title, onClick) {
  const b = document.createElement('button');
  b.className = 'btn'; b.textContent = label; b.title = title; b.onclick = onClick;
  parent.appendChild(b);
  return b;
}

// a stick: a see-through ring, its knob dragged within it by a thumb (or the mouse), back to its middle let go;
// onMove([x, y]) as its way changes: the nearest of the 8 ways (the arrow keys': x, y in −1, 0, 1, up the screen's y),
// [0, 0] near its middle or let go
export function stick(parent, onMove) {
  const el = document.createElement('div'), knob = document.createElement('div');
  el.className = 'stick'; knob.className = 'knob';
  el.appendChild(knob);
  parent.appendChild(el);
  let way = '0,0';
  const tell = (w) => { if (String(w) !== way) { way = String(w); onMove(w); } };
  const move = (e) => {
    const box = el.getBoundingClientRect(), r = box.width / 2;
    let dx = e.clientX - box.left - r, dy = e.clientY - box.top - r;
    const d = Math.hypot(dx, dy);
    if (d > r) { dx *= r / d; dy *= r / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const a = (Math.PI / 4) * Math.round(Math.atan2(-dy, dx) / (Math.PI / 4));
    tell(d < r * 0.3 ? [0, 0] : [Math.round(Math.cos(a)), Math.round(Math.sin(a))]);
  };
  const up = () => { knob.style.transform = ''; tell([0, 0]); };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); move(e); });
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) move(e); });
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  return el;
}

// a pad button, over the game: round, see-through, its label a text or a picture (an svg); onPress as a finger (or the
// mouse) comes down on it, other fingers down or not (a click never comes while another finger is down, on an iPad)
export function pad(parent, label, title, onPress) {
  const b = document.createElement('button');
  b.className = 'pad'; b.title = title;
  if (typeof label === 'string') b.textContent = label; else b.appendChild(label);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); onPress(); });
  parent.appendChild(b);
  return b;
}
