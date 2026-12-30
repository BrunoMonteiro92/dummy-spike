// Translates ActionScript 3 class sources (Box2DFlashAS3 2.0.x) into a single ES module.
// Usage: node tools/as3tojs.mjs <Box2D source dir> <out.js>
// AS3 semantics that JS lacks are emulated: implicit `this`, static member access,
// int/uint/Boolean coercion of typed assignments, initialisers, parameters and return values.
import fs from 'fs';
import path from 'path';

const [, , srcDir, outFile] = process.argv;

function walk(d) {
  let r = [];
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) r = r.concat(walk(p));
    else if (p.endsWith('.as')) r.push(p);
  }
  return r;
}

// ---------------- tokenizer ----------------
const PUNCT = ['>>>=', '>>>', '===', '!==', '<<=', '>>=', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '.<', '...'];
function tokenize(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      let j = i; while (j < src.length && /\s/.test(src[j])) j++;
      toks.push({ t: 'ws', v: src.slice(i, j) }); i = j; continue;
    }
    if (c === '/' && src[i + 1] === '/') { let j = src.indexOf('\n', i); if (j < 0) j = src.length; toks.push({ t: 'ws', v: '' }); i = j; continue; }
    if (c === '/' && src[i + 1] === '*') { let j = src.indexOf('*/', i) + 2; toks.push({ t: 'ws', v: '' }); i = j; continue; }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j) }); i = j; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
      const m = /^(0x[0-9a-fA-F]+|[0-9]*\.?[0-9]+(e[+-]?[0-9]+)?)/.exec(src.slice(i));
      toks.push({ t: 'num', v: m[0] }); i += m[0].length; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1; while (src[j] !== c) { if (src[j] === '\\') j++; j++; }
      toks.push({ t: 'str', v: src.slice(i, j + 1) }); i = j + 1; continue;
    }
    let p = PUNCT.find(p => src.startsWith(p, i));
    if (p) { toks.push({ t: 'p', v: p }); i += p.length; continue; }
    toks.push({ t: 'p', v: c }); i++;
  }
  return toks;
}

// ---------------- class parsing ----------------
const classes = {};
const files = walk(srcDir);
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  const toks = tokenize(src);
  const sig = toks.map((t, i) => i).filter(i => toks[i].t !== 'ws');
  let k = sig.findIndex(i => toks[i].v === 'class' || toks[i].v === 'interface');
  const name = toks[sig[k + 1]].v;
  let base = null;
  let kk = k + 2;
  if (toks[sig[kk]].v === 'extends') { base = toks[sig[kk + 1]].v; kk += 2; }
  while (toks[sig[kk]].v !== '{') kk++;
  const bodyStart = sig[kk];
  // find matching brace
  let depth = 0, bodyEnd = -1;
  for (let i = bodyStart; i < toks.length; i++) {
    if (toks[i].v === '{') depth++;
    if (toks[i].v === '}') { depth--; if (depth === 0) { bodyEnd = i; break; } }
  }
  const cls = { name, base, file: f, fields: [], methods: [], inst: new Map(), stat: new Map() };
  // iterate members
  let i = bodyStart + 1;
  const next = (i) => { while (i < bodyEnd && toks[i].t === 'ws') i++; return i; };
  while (true) {
    i = next(i);
    if (i >= bodyEnd) break;
    const mods = [];
    while (['public', 'private', 'protected', 'internal', 'override', 'static', 'final', 'virtual'].includes(toks[i].v)) { mods.push(toks[i].v); i = next(i + 1); }
    const kw = toks[i].v;
    if (kw === ';') { i++; continue; }
    const isStatic = mods.includes('static');
    if (kw === 'var' || kw === 'const') {
      i = next(i + 1);
      const fname = toks[i].v; i = next(i + 1);
      let type = '*';
      if (toks[i].v === ':') { i = next(i + 1); type = toks[i].v; i = next(i + 1); }
      let init = null;
      if (toks[i].v === '=') {
        i++;
        const s = i; let d = 0;
        while (!(d === 0 && toks[i].v === ';')) { if ('([{'.includes(toks[i].v)) d++; if (')]}'.includes(toks[i].v)) d--; i++; }
        init = toks.slice(s, i);
      }
      i++; // ;
      const fld = { name: fname, type, init, isStatic };
      cls.fields.push(fld);
      (isStatic ? cls.stat : cls.inst).set(fname, { kind: 'field', type });
    } else if (kw === 'function') {
      i = next(i + 1);
      let accessor = null;
      if ((toks[i].v === 'get' || toks[i].v === 'set') && toks[next(i + 1)].t === 'id') { accessor = toks[i].v; i = next(i + 1); }
      const mname = toks[i].v; i = next(i + 1);
      // params
      if (toks[i].v !== '(') throw new Error('expected ( in ' + f + ' ' + mname);
      const ps = i; let d = 0;
      for (; ; i++) { if (toks[i].v === '(') d++; if (toks[i].v === ')') { d--; if (d === 0) break; } }
      const paramToks = toks.slice(ps + 1, i);
      i = next(i + 1);
      let ret = '*';
      if (toks[i].v === ':') { i = next(i + 1); ret = toks[i].v; i = next(i + 1); }
      // body
      if (toks[i].v !== '{') throw new Error('expected { in ' + f + ' ' + mname);
      const bs = i; d = 0;
      for (; ; i++) { if (toks[i].v === '{') d++; if (toks[i].v === '}') { d--; if (d === 0) break; } }
      const body = toks.slice(bs + 1, i);
      i++;
      const m = { name: mname, accessor, isStatic, paramToks, ret, body, isCtor: mname === name };
      cls.methods.push(m);
      if (!m.isCtor) (isStatic ? cls.stat : cls.inst).set(mname, { kind: accessor ? 'accessor' : 'method', type: ret });
    } else {
      throw new Error('unexpected token ' + kw + ' in ' + f);
    }
  }
  classes[name] = cls;
}

// ---------------- helpers ----------------
function lookupInst(cname, member) {
  for (let c = classes[cname]; c; c = classes[c.base]) if (c.inst.has(member)) return { owner: c.name, ...c.inst.get(member) };
  return null;
}
function lookupStat(cname, member) {
  for (let c = classes[cname]; c; c = classes[c.base]) if (c.stat.has(member)) return { owner: c.name, ...c.stat.get(member) };
  return null;
}
const INTY = new Set(['int', 'uint']);
function coerceOpen(type) { return type === 'int' ? '__int(' : type === 'uint' ? '__uint(' : type === 'Boolean' ? '!!(' : null; }
function defaultFor(type) {
  if (type === 'int' || type === 'uint') return '0';
  if (type === 'Number') return 'NaN';
  if (type === 'Boolean') return 'false';
  if (type === '*') return 'undefined';
  return 'null';
}

// parse params into [{name,type,def}]
function parseParams(ptoks) {
  const out = [];
  const sig = ptoks.filter(t => t.t !== 'ws');
  let i = 0;
  while (i < sig.length) {
    let rest = false;
    if (sig[i].v === '...') { rest = true; i++; }
    const name = sig[i].v; i++;
    let type = '*';
    if (sig[i] && sig[i].v === ':') { type = sig[i + 1].v; i += 2; }
    let def = null;
    if (sig[i] && sig[i].v === '=') {
      i++; const s = i; let d = 0;
      while (i < sig.length && !(d === 0 && sig[i].v === ',')) { if ('([{'.includes(sig[i].v)) d++; if (')]}'.includes(sig[i].v)) d--; i++; }
      def = sig.slice(s, i);
    }
    if (sig[i] && sig[i].v === ',') i++;
    out.push({ name, type, def, rest });
  }
  return out;
}

const KEYWORDS = new Set(['var', 'const', 'if', 'else', 'while', 'for', 'do', 'return', 'new', 'null', 'true', 'false', 'this', 'super', 'switch', 'case', 'default', 'break', 'continue', 'function', 'typeof', 'in', 'instanceof', 'delete', 'void', 'undefined', 'NaN', 'Infinity', 'Math', 'Array', 'Object', 'Number', 'String', 'Boolean', 'Error', 'each', 'is', 'as', 'int', 'uint', 'trace', 'throw', 'try', 'catch', 'finally']);

// find end index (exclusive) of expression starting at i in sig list
function exprEnd(sig, i) {
  let d = 0;
  for (; i < sig.length; i++) {
    const v = sig[i].v;
    if ('([{'.includes(v) && v.length === 1) d++;
    else if (')]}'.includes(v) && v.length === 1) { if (d === 0) return i; d--; }
    else if (d === 0 && (v === ';' || v === ',')) return i;
    // statement without semicolon (ASI): next statement keyword ends the expression
    else if (d === 0 && sig[i].t === 'id' && ['var', 'const', 'if', 'for', 'while', 'return', 'do', 'switch'].includes(v)) return i;
  }
  return i;
}

const warnings = [];

// Transform a function body (or expression) for class cname.
// locals: Map name->type
function transform(tokens, cname, locals, isStaticCtx) {
  // Work on significant tokens but keep whitespace attached to following token
  const sig = [];
  let pendingWs = '';
  for (const t of tokens) {
    if (t.t === 'ws') { pendingWs += t.v; continue; }
    sig.push({ ...t, ws: pendingWs }); pendingWs = '';
  }
  // collect var declarations (including comma lists: var a:T = x, b:U;) and mark type annotations to skip
  const skip = new Set();
  const openAt = new Map(); // sig index -> text emitted right before this token
  const closeAt = new Map(); // sig index -> array of strings to emit BEFORE this token
  const addClose = (idx, s) => { if (!closeAt.has(idx)) closeAt.set(idx, []); closeAt.get(idx).push(s); };
  for (let i = 0; i < sig.length; i++) {
    if ((sig[i].v === 'var' || sig[i].v === 'const') && sig[i + 1] && sig[i + 1].t === 'id') {
      let k = i + 1, d = 0, expectName = true;
      for (; k < sig.length; k++) {
        const v = sig[k].v;
        if (d === 0 && (v === ';' || v === 'in' || v === 'of' || v === ')')) break;
        if ('([{'.includes(v) && v.length === 1) d++;
        else if (')]}'.includes(v) && v.length === 1) d--;
        if (d === 0 && v === ',') { expectName = true; continue; }
        if (expectName && sig[k].t === 'id') {
          let type = '*';
          let after = k + 1;
          if (sig[k + 1] && sig[k + 1].v === ':') {
            type = sig[k + 2].v;
            skip.add(k + 1); skip.add(k + 2);
            after = k + 3;
            if (sig[k + 3] && sig[k + 3].v === '.<') { skip.add(k + 3); skip.add(k + 4); skip.add(k + 5); after = k + 6; }
          }
          locals.set(sig[k].v, type);
          // coerce typed initialisers (var i:int = a / 2 truncates in AS3)
          const co = coerceOpen(type);
          if (co && sig[after] && sig[after].v === '=') {
            const s = after + 1, e = exprEnd(sig, s);
            openAt.set(s, (openAt.get(s) || '') + co);
            addClose(e, ')');
          }
          expectName = false;
        }
      }
    }
  }
  // type of a member-chain ending at index j (inclusive), backwards. Returns class type or null
  function typeOfChain(startIdx, endIdx) {
    // tokens startIdx..endIdx form id(.id)*
    let type = null;
    const first = sig[startIdx].v;
    let k = startIdx;
    if (first === 'this') { type = cname; }
    else if (locals.has(first)) type = locals.get(first);
    else if (lookupInst(cname, first) && !isStaticCtx) type = lookupInst(cname, first).type;
    else if (lookupStat(cname, first)) type = lookupStat(cname, first).type;
    else if (classes[first]) type = '#' + first; // class ref
    else return null;
    for (k = startIdx + 2; k <= endIdx; k += 2) {
      const mem = sig[k].v;
      if (!type) return null;
      if (type.startsWith('#')) { const s = lookupStat(type.slice(1), mem); type = s ? s.type : null; }
      else { const s = lookupInst(type, mem); type = s ? s.type : null; }
    }
    return type;
  }

  const out = [];
  for (let i = 0; i < sig.length; i++) {
    const tk = sig[i];
    let ws = tk.ws;
    if (closeAt.has(i)) { out.push(closeAt.get(i).reverse().join('')); closeAt.delete(i); }
    if (openAt.has(i)) ws = ws + openAt.get(i);
    const prev = sig[i - 1], nxt = sig[i + 1];
    // strip type annotations in var declarations
    if (skip.has(i)) continue;
    if (tk.v === 'as' && tk.t === 'id' && prev && (prev.t === 'id' || prev.v === ')' || prev.v === ']')) {
      i++; // skip type
      continue;
    }
    if (tk.v === 'is' && tk.t === 'id' && prev && (prev.t === 'id' || prev.v === ')' || prev.v === ']')) {
      out.push(ws + 'instanceof'); continue;
    }
    if (tk.t === 'id' && (tk.v === 'int' || tk.v === 'uint') && nxt && nxt.v === '(') {
      out.push(ws + '__' + tk.v); continue;
    }
    if (tk.t === 'id' && (tk.v === 'int' || tk.v === 'uint') && nxt && nxt.v === '.') {
      // int.MAX_VALUE etc
      const prop = sig[i + 2].v;
      const vals = { 'int.MAX_VALUE': '2147483647', 'int.MIN_VALUE': '-2147483648', 'uint.MAX_VALUE': '4294967295', 'uint.MIN_VALUE': '0' };
      out.push(ws + vals[tk.v + '.' + prop]); i += 2; continue;
    }
    if (tk.t === 'id' && tk.v === 'trace') { out.push(ws + 'console.log'); continue; }
    if (tk.t === 'id' && tk.v === 'each' && prev && prev.v === 'for') { warnings.push('for each in ' + cname); continue; }

    let emitted = null;
    if (tk.t === 'id' && !(prev && (prev.v === '.' || prev.v === '.<')) && !KEYWORDS.has(tk.v) && !locals.has(tk.v)) {
      // object literal key?
      if (nxt && nxt.v === ':' && prev && (prev.v === '{' || prev.v === ',')) emitted = ws + tk.v;
      else if (!isStaticCtx && lookupInst(cname, tk.v)) emitted = ws + 'this.' + tk.v;
      else if (lookupStat(cname, tk.v)) emitted = ws + lookupStat(cname, tk.v).owner + '.' + tk.v;
      else emitted = ws + tk.v;
    }

    // assignment coercion: detect chain start at i where chain followed by assignment op
    if (tk.t === 'id' && !(prev && (prev.v === '.' || prev.v === '.<'))) {
      // compute chain end
      let j = i;
      while (sig[j + 1] && sig[j + 1].v === '.' && sig[j + 2] && sig[j + 2].t === 'id') j += 2;
      const op = sig[j + 1] && sig[j + 1].v;
      if (op && ['=', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '<<=', '>>=', '>>>='].includes(op)) {
        const ty = typeOfChain(i, j);
        const co = ty && coerceOpen(ty);
        if (co) {
          // emit chain normally, then op, then coerced expression
          const end = exprEnd(sig, j + 2);
          // we will rewrite: chain = co chain op (rhs) )  for compound; chain = co rhs ) for '='
          const chainText = [];
          // re-run transform for chain tokens via recursion-lite: produce text
          for (let q = i; q <= j; q++) {
            const t = sig[q];
            if (q === i) chainText.push(emitted !== null ? emitted.trimStart() : t.v);
            else chainText.push(t.v);
          }
          const chainStr = chainText.join('');
          out.push(ws + chainStr + ' =' + ' ' + co + (op === '=' ? '' : chainStr + ' ' + op.slice(0, -1) + ' ('));
          addClose(end, op === '=' ? ')' : '))');
          i = j + 1; // skip op; continue with rhs tokens
          continue;
        }
      }
    }
    out.push(emitted !== null ? emitted : ws + tk.v);
  }
  if (closeAt.has(sig.length)) out.push(closeAt.get(sig.length).reverse().join(''));
  return out.join('') + pendingWs;
}

// ---------------- emit ----------------
let js = `/*
* Box2DFlashAS3 2.0.1 (revision fe0592cd, June 2008), mechanically translated from ActionScript 3
* to JavaScript by tools/as3tojs.mjs. ALTERED SOURCE: translated to JavaScript, and b2Body has an extra
* "e_bodytype" field used by the game. Do not edit by hand.
*
* Copyright (c) 2006-2007 Erin Catto http://www.gphysics.com
*
* This software is provided 'as-is', without any express or implied
* warranty.  In no event will the authors be held liable for any damages
* arising from the use of this software.
* Permission is granted to anyone to use this software for any purpose,
* including commercial applications, and to alter it and redistribute it
* freely, subject to the following restrictions:
* 1. The origin of this software must not be misrepresented; you must not
* claim that you wrote the original software. If you use this software
* in a product, an acknowledgment in the product documentation would be
* appreciated but is not required.
* 2. Altered source versions must be plainly marked as such, and must not be
* misrepresented as being the original software.
* 3. This notice may not be removed or altered from any source distribution.
*/
/* eslint-disable */\nconst __int = (x) => x | 0;\nconst __uint = (x) => x >>> 0;\n\n`;

// class order: base classes before derived
const order = [];
const seen = new Set();
function visit(n) { if (seen.has(n) || !classes[n]) return; seen.add(n); visit(classes[n].base); order.push(n); }
Object.keys(classes).sort().forEach(visit);

const staticInits = [];
for (const n of order) {
  const c = classes[n];
  js += `export class ${n}${c.base ? ' extends ' + c.base : ''} {\n`;
  const ctor = c.methods.find(m => m.isCtor);
  // constructor
  {
    const params = ctor ? parseParams(ctor.paramToks) : [];
    const locals = new Map(params.map(p => [p.name, p.type]));
    let body = ctor ? transform(ctor.body, n, locals, false) : '';
    // pull super(...) to top
    let superCall = '';
    const sm = /\bsuper\s*\(([^;]*)\)\s*;/.exec(body);
    if (sm) { superCall = c.base ? `super(${sm[1]});` : ''; body = body.replace(sm[0], ''); }
    else if (c.base) superCall = 'super();';
    const defaults = c.fields.filter(f => !f.isStatic).map(f => {
      const init = f.init ? transform(f.init, n, new Map(), false).trim() : defaultFor(f.type);
      return `this.${f.name} = ${init};`;
    }).join('\n    ');
    const pstr = params.map(p => (p.rest ? '...' : '') + p.name + (p.def ? ' = ' + transform(p.def, n, new Map(), false).trim() : '')).join(', ');
    js += `  constructor(${pstr}) {\n    ${superCall}\n    ${defaults}\n${body}\n  }\n`;
  }
  for (const m of c.methods) {
    if (m.isCtor) continue;
    const params = parseParams(m.paramToks);
    const locals = new Map(params.map(p => [p.name, p.type]));
    let body = transform(m.body, n, locals, m.isStatic);
    const coercions = params.filter(p => INTY.has(p.type)).map(p => `${p.name} = __${p.type}(${p.name});`).join(' ');
    if (INTY.has(m.ret)) {
      body = body.replace(/\breturn\b([^;]+);/g, (a, e) => `return __${m.ret}(${e});`);
    }
    const pstr = params.map(p => (p.rest ? '...' : '') + p.name + (p.def ? ' = ' + transform(p.def, n, new Map(), m.isStatic).trim() : '')).join(', ');
    js += `  ${m.isStatic ? 'static ' : ''}${m.accessor ? m.accessor + ' ' : ''}${m.name}(${pstr}) {${coercions ? '\n    ' + coercions : ''}${body}}\n`;
  }
  js += `}\n\n`;
  for (const f of c.fields.filter(f => f.isStatic)) {
    const init = f.init ? transform(f.init, n, new Map(), true).trim() : defaultFor(f.type);
    const deps = f.init ? f.init.filter(t => t.t === 'id' && classes[t.v] && t.v !== n).map(t => t.v) : [];
    // also implicit static refs resolved to other owners
    staticInits.push({ cls: n, name: f.name, code: `${n}.${f.name} = ${init};`, deps, text: init });
  }
}
// order static inits so that referenced statics are initialised first
const emitted = new Set();
const pending = staticInits.slice().sort((a, b) => (b.cls === "b2Settings") - (a.cls === "b2Settings"));
let guard = 0;
while (pending.length && guard++ < 10000) {
  for (let i = 0; i < pending.length; i++) {
    const s = pending[i];
    const refs = [...s.text.matchAll(/\b(b2\w+|Features|ClipVertex)\.(\w+)/g)].map(m => m[1] + '.' + m[2]);
    const ok = refs.every(r => emitted.has(r) || !staticInits.find(x => x.cls + '.' + x.name === r) || r === s.cls + '.' + s.name);
    if (ok) { js += s.code + '\n'; emitted.add(s.cls + '.' + s.name); pending.splice(i, 1); i--; }
  }
}
if (pending.length) throw new Error('static init cycle ' + pending.map(p => p.code).join('\n'));
fs.writeFileSync(outFile, js);
console.log('classes', order.length, 'warnings', warnings);
