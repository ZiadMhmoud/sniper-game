// أدوات واجهة صغيرة بتستخدمها كل شاشات المنيو

export const $ = (id) => document.getElementById(id);

// ---- screens
export function show(id) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === id));
  document.body.className = 'on-' + id;
}
export function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('on'), 1800);
}

export const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls ?? '', textContent: text ?? '' });

export const btn = (text, cls, fn) => Object.assign(el('button', cls, text), { type: 'button', onclick: fn });
