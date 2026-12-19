import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanCss, mapRefs, plainCss, scopeCss } from '../../src/lib/clean.js';

test('letters written as escapes and comments cannot hide a url', () => {
  assert.equal(plainCss('a{b:u\\72l(x)} /* c */'), 'a{b:url(x)} ');
  assert.equal(plainCss('.\\31 0{}'), '.\\31 0{}', 'a digit escape in a name stays');
});
test('references that leave the file are taken out, pictures and ids in the file stay', () => {
  const { css, removed } = cleanCss('@import url("http://x/a.css"); a{fill:url(http://x/p) red; b:url(\'//x/b\'); c:url(#grad); d:url(data:image/png;base64,AAAA); e:u\\72l(//x/c)}');
  assert.equal(removed, 4);
  assert.ok(!/http|\/\/x|import/.test(css), css);
  assert.ok(css.includes('url(#grad)') && css.includes('url(data:image/png;base64,AAAA)'));
  assert.equal(cleanCss('a{b:url(data:text/html,<p>)}').removed, 1, 'only data: pictures are kept');
  assert.equal(cleanCss('a{b:image-set("http://x/a.png" 1x)}').removed, 1);
  assert.equal(cleanCss('a{fill:red;stroke:#fff}').removed, 0);
});
test('references are renamed only for ids that exist', () => {
  const ids = new Set(['g1']);
  assert.equal(mapRefs('fill:url(#g1) url("#g1") url(#other)', ids, 'art-'), 'fill:url(#art-g1) url("#art-g1") url(#other)');
});
test('style rules are limited to the art, and a rule about the page is about the art', () => {
  const out = scopeCss('svg{fill:red} .a,.b > path{stroke:#00f} :root{--c:1} body{margin:0} #g1{opacity:.5} * {x:y}', '#orn-art', new Set(['g1']), 'art-');
  assert.equal(out, '#orn-art svg{fill:red}#orn-art .a,#orn-art .b > path{stroke:#00f}#orn-art{--c:1}#orn-art{margin:0}#orn-art #art-g1{opacity:.5}#orn-art *{x:y}');
});
test('media rules are scoped inside, keyframes and font rules are left alone', () => {
  const out = scopeCss('@media (min-width:1px){.a{fill:red}} @keyframes k{from{opacity:0}to{opacity:1}} @font-face{font-family:f;src:none}', '#r', new Set(), 'p-');
  assert.equal(out, '@media (min-width:1px){#r .a{fill:red}}@keyframes k{from{opacity:0}to{opacity:1}}@font-face{font-family:f;src:none}');
});
test('statements before the first rule are kept', () => {
  assert.equal(scopeCss('@charset "utf-8"; .a{fill:red}', '#r', new Set(), 'p-'), '@charset "utf-8"; #r .a{fill:red}'.replace('; #r', ';#r'));
});
test('a call left open at the end of a value is dropped, with unclosed quotes, image-set and src too', () => {
  for (const bad of ['fill:red;mask:url(http://evil/x', 'fill:red;mask:url("http://evil/x', "a:url('http://evil/x) b", 'a:image-set("http://evil/x" 1x', 'a:image-set(url(http://evil/x) 1x', 'a:src("http://evil/x', 'a:-webkit-image-set(url(http://evil/x']) {
    const { css, removed } = cleanCss(bad);
    assert.ok(!/evil/.test(css) && removed >= 1, `${bad} -> ${css}`);
  }
  assert.equal(cleanCss('fill:red;mask:url(http://evil/x').css, 'fill:red;mask:none');
  assert.equal(cleanCss('a:url(#g) b:url(http://evil/x').css, 'a:url(#g) b:none');
});
test('an @import ends at its own semicolon, not one inside quotes or url()', () => {
  const { css, removed } = cleanCss("@import url('https://f.com/css2?family=R:wght@400;700&display=swap');.a{fill:red}");
  assert.equal(css, '.a{fill:red}'); assert.equal(removed, 1);
  assert.equal(cleanCss('@import "a;b.css"; .a{fill:red}').css, ' .a{fill:red}');
  assert.equal(cleanCss('@import url(a;b.css) screen; .a{fill:red}').css, ' .a{fill:red}');
  assert.equal(cleanCss('@import "never closed; .a{fill:red}').css, '');
  assert.equal(cleanCss('.a{fill:red}@import url(x)').css, '.a{fill:red}');
});
