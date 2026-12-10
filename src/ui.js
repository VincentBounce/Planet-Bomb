// The UI's components, each defined once (its class in index.html): a tab group, one choice among several in a joined
// frame; an action button, one click does it.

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
