/*
 * Hesap Defteri v2 — arayüz yardımcıları: olay yönlendirme, form penceresi,
 * bildirim (geri al düğmeli), erişilebilirlik.
 *
 * Satır içi onclick kullanılmaz (İçerik Güvenlik Politikası buna izin vermez).
 * Düğmeler data-action="fonksiyonAdı" ve isteğe bağlı data-arg / data-args
 * (JSON liste) taşır; burada tek bir dinleyici ilgili fonksiyonu çağırır.
 * Kullanıcı metni hiçbir zaman JavaScript koduna girmez.
 */
(function (root) {
  'use strict';
  const C = root.Core;
  const actions = Object.create(null);

  function register(map) { Object.keys(map).forEach(k => { actions[k] = map[k]; }); }

  function argsOf(el) {
    if (el.dataset.args) { try { return JSON.parse(el.dataset.args); } catch (e) { return []; } }
    if (el.dataset.arg !== undefined) return [el.dataset.arg];
    return [];
  }

  function dispatch(attr, ev) {
    const el = ev.target.closest('[' + attr + ']');
    if (!el || !document.body.contains(el)) return;
    const name = el.getAttribute(attr);
    const fn = actions[name];
    if (typeof fn !== 'function') { console.warn('Bilinmeyen eylem', name); return; }
    if (attr === 'data-action' && (el.tagName === 'A' || el.type === 'submit')) ev.preventDefault();
    fn.apply(el, [...argsOf(el), ev, el]);
  }

  document.addEventListener('click', ev => dispatch('data-action', ev));
  document.addEventListener('change', ev => dispatch('data-change', ev));
  document.addEventListener('input', ev => dispatch('data-input', ev));
  document.addEventListener('keydown', ev => {
    // Tıklanabilir satırlar (role=button) klavyeyle de açılabilsin.
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('[role="button"][data-action]')) {
      ev.preventDefault(); dispatch('data-action', ev);
    }
  });

  // Seçim düğmelerinin "active" sınıfını aria-pressed ile eşler, böylece ekran
  // okuyucu hangi seçeneğin seçili olduğunu söyler.
  const TOGGLE_SEL = '.scope-toggle button, .type-toggle button, .method-toggle button, .invest-subtabs button';
  function syncPressed(btn) { btn.setAttribute('aria-pressed', btn.classList.contains('active') ? 'true' : 'false'); }
  function initPressed() {
    document.querySelectorAll(TOGGLE_SEL).forEach(syncPressed);
    new MutationObserver(muts => {
      muts.forEach(m => { if (m.target.matches && m.target.matches(TOGGLE_SEL)) syncPressed(m.target); });
    }).observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
    // Alt menüde geçerli ekranı belirt.
    new MutationObserver(() => {
      document.querySelectorAll('nav.bottom button').forEach(b => {
        if (b.classList.contains('active')) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      });
    }).observe(document.querySelector('nav.bottom'), { attributes: true, subtree: true, attributeFilter: ['class'] });
  }

  // Metin olarak gelen data-args için güvenli öznitelik değeri.
  function argsAttr(list) { return 'data-args="' + C.escapeHtml(JSON.stringify(list)) + '"'; }

  // ---------- bildirim ----------
  let toastTimer = null;
  function toast(msg, opts) {
    opts = opts || {};
    const t = document.getElementById('toast');
    t.textContent = '';
    const span = document.createElement('span');
    span.textContent = msg;
    t.appendChild(span);
    if (opts.actionLabel && opts.onAction) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'toast-action';
      b.textContent = opts.actionLabel;
      b.addEventListener('click', () => { hide(); opts.onAction(); });
      t.appendChild(b);
    }
    t.classList.add('show');
    t.classList.toggle('interactive', !!opts.actionLabel);
    clearTimeout(toastTimer);
    function hide() { t.classList.remove('show', 'interactive'); }
    toastTimer = setTimeout(hide, opts.duration || (opts.actionLabel ? 7000 : 2200));
  }

  // ---------- form penceresi (prompt() yerine) ----------
  // fields: [{name, label, type:'number'|'text'|'date'|'select'|'checkbox'|'info', value, step, min, max, options:[{value,label}], required, help}]
  // Sonuç: değerler nesnesi ya da vazgeçilirse null.
  function form(cfg) {
    return new Promise(resolve => {
      const overlay = document.getElementById('modal');
      const box = overlay.querySelector('.modal-box');
      const prevFocus = document.activeElement;
      const fid = 'mf' + Math.random().toString(36).slice(2, 7);
      const rows = (cfg.fields || []).map((f, i) => {
        const id = fid + '_' + i;
        const help = f.help ? `<div class="field-help" id="${id}_h">${C.escapeHtml(f.help)}</div>` : '';
        const desc = f.help ? ` aria-describedby="${id}_h"` : '';
        if (f.type === 'info') return `<div class="modal-info">${C.escapeHtml(f.label)}</div>`;
        if (f.type === 'checkbox') {
          return `<div class="field field-check"><input type="checkbox" id="${id}" name="${C.escapeHtml(f.name)}" ${f.value ? 'checked' : ''}${desc}><label for="${id}">${C.escapeHtml(f.label)}</label>${help}</div>`;
        }
        if (f.type === 'select') {
          const opts = (f.options || []).map(o => `<option value="${C.escapeHtml(o.value)}" ${String(o.value) === String(f.value) ? 'selected' : ''}>${C.escapeHtml(o.label)}</option>`).join('');
          return `<div class="field"><label for="${id}">${C.escapeHtml(f.label)}</label><select id="${id}" name="${C.escapeHtml(f.name)}"${desc}>${opts}</select>${help}</div>`;
        }
        const type = f.type === 'number' ? 'text' : (f.type || 'text');
        const attrs = [
          f.type === 'number' ? 'inputmode="decimal" autocomplete="off"' : '',
          f.type === 'password' ? 'inputmode="numeric" autocomplete="off"' : '',
          f.required ? 'required' : '',
        ].join(' ');
        // Sayılar virgülle yazılır ki "34.125" gibi bir değer binlik sanılmasın.
        const raw = f.value == null ? '' : (f.type === 'number' && typeof f.value === 'number' ? String(f.value).replace('.', ',') : f.value);
        const val = C.escapeHtml(raw);
        return `<div class="field"><label for="${id}">${C.escapeHtml(f.label)}</label><input type="${type}" id="${id}" name="${C.escapeHtml(f.name)}" value="${val}" ${attrs}${desc}>${help}</div>`;
      }).join('');
      const danger = cfg.danger ? ' danger' : '';
      const buttons = (cfg.choices || [{ value: 'ok', label: cfg.submitLabel || 'Tamam', primary: true }]).map(ch =>
        `<button type="${ch.primary ? 'submit' : 'button'}" class="modal-btn${ch.primary ? ' primary' + danger : ''}" data-choice="${C.escapeHtml(ch.value)}">${C.escapeHtml(ch.label)}</button>`).join('');
      box.innerHTML = `<form novalidate>
        <h2 class="modal-title" id="${fid}_t">${C.escapeHtml(cfg.title || '')}</h2>
        ${cfg.message ? `<p class="modal-msg">${C.escapeHtml(cfg.message)}</p>` : ''}
        ${rows}
        <div class="modal-error" role="alert"></div>
        <div class="modal-actions"><button type="button" class="modal-btn" data-choice="__cancel">${C.escapeHtml(cfg.cancelLabel || 'Vazgeç')}</button>${buttons}</div>
      </form>`;
      box.setAttribute('aria-labelledby', fid + '_t');
      overlay.classList.add('show');
      const formEl = box.querySelector('form');
      const first = formEl.querySelector('input,select') || formEl.querySelector('.modal-btn.primary') || formEl.querySelector('.modal-btn');
      setTimeout(() => first && first.focus(), 30);

      function collect() {
        const out = {};
        (cfg.fields || []).forEach((f, i) => {
          if (f.type === 'info') return;
          const el = document.getElementById(fid + '_' + i);
          if (!el) return;
          if (f.type === 'checkbox') out[f.name] = el.checked;
          else if (f.type === 'number') out[f.name] = el.value === '' ? null : C.parseNumber(el.value);
          else out[f.name] = el.value;
        });
        return out;
      }
      function close(result) {
        overlay.classList.remove('show');
        box.innerHTML = '';
        document.removeEventListener('keydown', onKey, true);
        if (prevFocus && prevFocus.focus) prevFocus.focus();
        resolve(result);
      }
      function finish(choice) {
        if (choice === '__cancel') return close(null);
        const vals = collect();
        if (cfg.validate) {
          const err = cfg.validate(vals, choice);
          if (err) { formEl.querySelector('.modal-error').textContent = err; return; }
        }
        vals.__choice = choice;
        close(vals);
      }
      function onKey(ev) {
        if (ev.key === 'Escape') { ev.preventDefault(); close(null); }
        if (ev.key === 'Tab') {
          const f = [...box.querySelectorAll('input,select,button')].filter(x => !x.disabled);
          if (!f.length) return;
          if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
          else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
        }
      }
      document.addEventListener('keydown', onKey, true);
      formEl.addEventListener('submit', ev => { ev.preventDefault(); const p = formEl.querySelector('.modal-btn.primary'); finish(p ? p.dataset.choice : 'ok'); });
      formEl.addEventListener('click', ev => {
        const b = ev.target.closest('[data-choice]');
        if (b && b.type !== 'submit') finish(b.dataset.choice);
      });
      overlay.onclick = ev => { if (ev.target === overlay) close(null); };
    });
  }

  function confirmBox(title, message, okLabel, danger) {
    return form({ title, message, fields: [], submitLabel: okLabel || 'Tamam', danger }).then(r => !!r);
  }

  root.UI = { register, initPressed, argsAttr, toast, form, confirm: confirmBox, actions };
})(typeof self !== 'undefined' ? self : this);
