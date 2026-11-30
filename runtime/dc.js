// Minimal standalone runtime for the prototype's `.dc.html` screens.
// Reads the <x-dc> template and the `text/x-dc` logic script on each page and
// renders them with Preact, so the screens run as a plain static site.
import { h, render, Component } from 'preact';

const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
const WHOLE = /^\{\{\s*([^}]+?)\s*\}\}$/;
const BOOL_ATTRS = new Set(['disabled', 'checked', 'readonly', 'hidden', 'required', 'multiple', 'selected', 'autofocus', 'open']);

function lookup(expr, scope) {
  if (expr === 'true') return true;
  if (expr === 'false') return false;
  if (expr === 'null') return null;
  if (expr === 'undefined') return undefined;
  if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);
  if (/^(['"]).*\1$/.test(expr)) return expr.slice(1, -1);
  let cur = scope;
  for (const part of expr.split('.')) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

function evalAttr(raw, scope) {
  const whole = raw.match(WHOLE);
  if (whole) return lookup(whole[1], scope);
  if (!raw.includes('{{')) return raw;
  return raw.replace(HOLE, (_, e) => { const v = lookup(e, scope); return v == null ? '' : String(v); });
}

// DOM -> plain tree, once.
function toTree(node) {
  if (node.nodeType === 3) {
    const t = node.nodeValue;
    if (!t.trim() && t.includes('\n')) return null;
    return { text: t };
  }
  if (node.nodeType !== 1) return null;
  const tag = node.localName;
  const attrs = Array.from(node.attributes).map((a) => [a.name, a.value]);
  const children = [];
  for (const c of node.childNodes) { const t = toTree(c); if (t) children.push(t); }
  return { tag, attrs, children, svg: node.namespaceURI === 'http://www.w3.org/2000/svg' };
}

const SVG_CASE = { viewbox: 'viewBox', preserveaspectratio: 'preserveAspectRatio' };

function renderList(nodes, scope, out) {
  for (const n of nodes) renderNode(n, scope, out);
  return out;
}

function renderNode(n, scope, out) {
  if (n.text != null) {
    const t = n.text;
    if (!t.includes('{{')) { out.push(t); return; }
    const whole = t.match(WHOLE);
    if (whole) { const v = lookup(whole[1], scope); out.push(v == null || v === false ? '' : String(v)); return; }
    out.push(evalAttr(t, scope));
    return;
  }
  const get = (name) => { const a = n.attrs.find(([k]) => k === name); return a ? evalAttr(a[1], scope) : undefined; };
  if (n.tag === 'sc-if') {
    if (get('value')) renderList(n.children, scope, out);
    return;
  }
  if (n.tag === 'sc-for') {
    const list = get('list') || [];
    const as = (n.attrs.find(([k]) => k === 'as') || [0, 'item'])[1];
    list.forEach((item, i) => {
      const s = Object.create(scope);
      s[as] = item; s.$index = i;
      renderList(n.children, s, out);
    });
    return;
  }
  const props = {};
  for (const [rawName, rawVal] of n.attrs) {
    if (rawName.startsWith('hint-')) continue;
    let v = evalAttr(rawVal, scope);
    let name = rawName;
    if (n.svg && SVG_CASE[name]) name = SVG_CASE[name];
    if (/^on[a-z]+$/i.test(rawName) && rawName.length > 2) {
      // attribute names arrive lower-cased from the HTML parser: onclick -> onClick
      const ev = rawName.slice(2).toLowerCase();
      if (typeof v !== 'function') continue;
      const isText = n.tag === 'input' || n.tag === 'textarea';
      name = ev === 'change' && isText ? 'onInput' : 'on' + ev.charAt(0).toUpperCase() + ev.slice(1);
    } else if (rawName === 'ref') {
      if (typeof v !== 'function') continue;
    } else if (BOOL_ATTRS.has(rawName) && rawVal === '') {
      v = true;
    }
    props[name] = v;
  }
  out.push(h(n.tag, props, ...renderList(n.children, scope, [])));
}

function readProps(script) {
  const out = {};
  let decl = {};
  try { decl = JSON.parse(script.getAttribute('data-props') || '{}'); } catch (e) { /* ignore */ }
  for (const [k, v] of Object.entries(decl)) {
    if (k.startsWith('$')) continue;
    if (v && typeof v === 'object' && 'default' in v) out[k] = v.default;
  }
  const q = new URLSearchParams(location.search);
  for (const [k, v] of q) if (k in decl) out[k] = v;
  return out;
}

function showError(err) {
  console.error(err);
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;max-height:40vh;overflow:auto;padding:12px;margin:0;background:#fdecea;color:#c4271f;font:12px/1.4 monospace;white-space:pre-wrap;z-index:9999;border-radius:8px';
  box.textContent = String(err && err.stack || err);
  document.body.appendChild(box);
}

function boot() {
  const host = document.querySelector('x-dc');
  const script = document.querySelector('script[data-dc-script]');
  if (!host || !script) return;
  const helmet = host.querySelector('helmet');
  if (helmet) {
    for (const el of Array.from(helmet.children)) document.head.appendChild(el.cloneNode(true));
    helmet.remove();
  }
  const roots = [];
  for (const c of host.childNodes) { const t = toTree(c); if (t) roots.push(t); }

  class DCLogic extends Component {
    render() {
      try {
        const vals = (this.renderVals && this.renderVals()) || {};
        const out = renderList(roots, vals, []);
        return out.length === 1 ? out[0] : h('div', { style: 'display: contents' }, ...out);
      } catch (e) { showError(e); return null; }
    }
  }
  let Logic;
  try {
    Logic = new Function('DCLogic', script.textContent + '\n;return Component;')(DCLogic);
  } catch (e) { showError(e); return; }

  const mount = document.createElement('div');
  mount.id = 'dc-root';
  host.replaceWith(mount);
  render(h(Logic, readProps(script)), mount);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
window.addEventListener('error', (e) => showError(e.error || e.message));
