// Tests of the 404 page (404.html, web/nicht-gefunden.css, web/nicht-gefunden.js).
// Run: node --test werkzeuge/test/
//
// Pins what a later edit could break silently: the German content and meta, no Webflow parts, every
// file reference root-absolute (Netlify serves the same file at /a/b/c), the hint block hidden in the
// static HTML, and the hint decision of the script, which runs here in node:vm with a stubbed
// `location` and `document`. Offline: reads repo files only; the HTML checks take the text as an
// argument so the counter-checks run on mutated copies.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (name) => readFileSync(join(ROOT, name), 'utf8');

const HTML = read('404.html');
const CSS = read('web/nicht-gefunden.css');
const SCRIPT = read('web/nicht-gefunden.js');

// ---------- the page ----------

const attrValues = (html, tag, attr) =>
  [...html.matchAll(new RegExp(`<${tag}\\b[^>]*?\\s${attr}="([^"]*)"`, 'gi'))].map((m) => m[1]);

// The visible text and the meta values of the page, without markup, scripts and styles.
function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
}

// Returns the problems found in the text of 404.html (empty = fine).
function pageProblems(html) {
  const problems = [];
  if (!/<html lang="de">/.test(html)) problems.push('html lang is not de');

  const english = ['Page Not Found', 'Go Home', "doesn't exist", 'doesn&#x27;t exist', 'has been moved'];
  for (const text of english) {
    if (visibleText(html).includes(text)) problems.push(`old English string: ${text}`);
  }

  const titles = [...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
  if (titles.length !== 1) problems.push(`${titles.length} titles`);
  else if (!titles[0].includes('Seite nicht gefunden') || !titles[0].includes('Loop Studio')) {
    problems.push(`title is "${titles[0]}"`);
  }

  if (!/<meta name="robots" content="noindex">/.test(html)) problems.push('noindex missing');
  if (/rel="canonical"/.test(html)) problems.push('canonical link present');
  if (/content="[^"]*\bindex\b/i.test(html.replace(/noindex/gi, ''))) problems.push('index directive');

  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1]);
  if (h1s.length !== 1) problems.push(`${h1s.length} h1`);
  else if (!/nicht gefunden/i.test(h1s[0])) problems.push('h1 does not say the page was not found');
  const satz = html.match(/<h1\b[\s\S]*?<\/h1>\s*<p class="gross nf__satz">([^<]*)<\/p>/);
  if (!satz) problems.push('no sentence below the h1');
  else if (!/nicht/.test(satz[1])) problems.push('sentence does not say the address was not found');

  const startLinks = [...html.matchAll(/<a\b[^>]*\bhref="\/"[^>]*>([^<]*)<\/a>/g)];
  if (startLinks.length !== 1) problems.push(`${startLinks.length} links to the start page`);
  else if (!startLinks[0][0].includes('class="btn') || /Go Home/i.test(startLinks[0][1]) || !/[A-Za-zÄÖÜäöü]/.test(startLinks[0][1])) {
    problems.push('start page link is not a German primary button');
  }

  if (/prefers-color-scheme/.test(html)) problems.push('prefers-color-scheme in 404.html');

  for (const word of ['jquery', 'webflow-legal.js', 'page-not-found.svg', 'loopstudio-app.webflow.shared.min.css']) {
    if (html.toLowerCase().includes(word)) problems.push(`Webflow part: ${word}`);
  }
  if (/class="[^"]*\bw-[a-z]/.test(html)) problems.push('class starting with w-');
  if (/utility-page/.test(html)) problems.push('utility-page class');

  const scripts = attrValues(html, 'script', 'src').filter((src) => src !== '');
  const unexpected = scripts.filter((src) => src !== '/web/nicht-gefunden.js' && !src.startsWith('https://plausible.io/'));
  if (unexpected.length) problems.push(`unexpected scripts: ${unexpected.join(', ')}`);
  if (!scripts.includes('/web/nicht-gefunden.js')) problems.push('hint script missing');

  const refs = [
    ...attrValues(html, 'link', 'href'),
    ...attrValues(html, 'script', 'src'),
    ...attrValues(html, 'img', 'src'),
    ...attrValues(html, 'a', 'href'),
  ].filter((ref) => !/^(https?:|mailto:|#)/.test(ref));
  for (const ref of refs) {
    if (!ref.startsWith('/') || ref.startsWith('//')) problems.push(`not root-absolute: ${ref}`);
    else if (!existsSync(join(ROOT, ref.split(/[?#]/)[0]))) problems.push(`file does not exist: ${ref}`);
  }

  const hinweis = html.match(/<div\b[^>]*\bid="app-hinweis"[^>]*>([\s\S]*?)<\/div>/);
  if (!hinweis) problems.push('hint block missing');
  else {
    if (!/\bhidden\b/.test(hinweis[0].slice(0, hinweis[0].indexOf('>')))) problems.push('hint block has no hidden attribute');
    const link = hinweis[1].match(/<a\b[^>]*\bhref="([^"]*)"/);
    if (!link || !/^https:\/\/app\.loopstudio\.app\/?$/.test(link[1])) problems.push('hint link is not https://app.loopstudio.app');
    if (!/App/.test(hinweis[1])) problems.push('hint text is not German');
  }
  return problems;
}

test('404.html passes every static check', () => {
  assert.deepEqual(pageProblems(HTML), []);
});

test('the checks catch the mistakes they are meant to catch', () => {
  const mutations = {
    'lang en': [HTML.replace('<html lang="de">', '<html lang="en">'), 'html lang'],
    'old English headline': [HTML.replace('Seite nicht gefunden</h1>', 'Page Not Found</h1>'), 'Page Not Found'],
    'second title': [HTML.replace('</title>', '</title><title>x</title>'), '2 titles'],
    'no noindex': [HTML.replace('<meta name="robots" content="noindex">', ''), 'noindex missing'],
    'canonical': [HTML.replace('</head>', '<link rel="canonical" href="https://loopstudio.app/"></head>'), 'canonical'],
    'relative asset': [HTML.replace('href="/web/stil.css"', 'href="web/stil.css"'), 'not root-absolute: web/stil.css'],
    'missing file': [HTML.replace('/web/stil.css', '/web/gibt-es-nicht.css'), 'file does not exist'],
    'jquery': [HTML.replace('</body>', '<script src="/js/jquery-3.5.1.min.js"></script></body>'), 'jquery'],
    'webflow class': [HTML.replace('class="nf"', 'class="nf w-button"'), 'class starting with w-'],
    'dark mode': [HTML.replace('</head>', '<style>@media (prefers-color-scheme: dark){}</style></head>'), 'prefers-color-scheme'],
    'hint without hidden': [HTML.replace(' id="app-hinweis" hidden', ' id="app-hinweis"'), 'no hidden attribute'],
    'hint link elsewhere': [HTML.replace('href="https://app.loopstudio.app"', 'href="https://example.com"'), 'hint link'],
    'second start link': [HTML.replace('</main>', '<a class="btn" href="/">Noch einmal</a></main>'), '2 links to the start page'],
    'second h1': [HTML.replace('</main>', '<h1>Noch eine</h1></main>'), '2 h1'],
  };
  for (const [name, [html, expected]] of Object.entries(mutations)) {
    const found = pageProblems(html);
    assert.ok(
      found.some((p) => p.includes(expected)),
      `${name}: expected a problem containing "${expected}", got ${JSON.stringify(found)}`,
    );
  }
});

test('web/nicht-gefunden.css is light only and takes its values from the landing tokens', () => {
  assert.doesNotMatch(CSS, /prefers-color-scheme/);
  const code = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b/, 'no colour literal: use the tokens of web/stil.css');
  assert.doesNotMatch(code, /\brgba?\(/, 'no colour literal: use the tokens of web/stil.css');
  assert.doesNotMatch(code, /animation|@keyframes|transition/, 'no animation');
});

// SHA-256 of design-system/loopstudio/mascot/loopi/lupe.png, the approved Loopi still (spec criterion 21),
// computed from that file itself and recorded here; a recoloured or swapped image changes it.
const LOOPI_LUPE_SHA256 = 'e327994678d546ef545df332266765530d28f8dff4209efe44b6c2f1e47e94b5';

test('the mascot is the unchanged Loopi still of the repo, with a German alt and a recorded source', () => {
  const img = HTML.match(/<img\b[^>]*src="\/bilder\/loopi\/lupe\.png"[^>]*>/);
  assert.ok(img, 'Loopi image missing');
  assert.match(img[0], /alt="[^"]*Loopi[^"]*Lupe[^"]*"/);
  assert.ok(existsSync(join(ROOT, 'bilder/loopi/lupe.png')));
  assert.equal(
    createHash('sha256').update(readFileSync(join(ROOT, 'bilder/loopi/lupe.png'))).digest('hex'),
    LOOPI_LUPE_SHA256,
    'bilder/loopi/lupe.png is not the approved still of the design system',
  );
  assert.match(read('BILDHERKUNFT.md'), /`bilder\/loopi\/lupe\.png`/);
  assert.doesNotMatch(HTML, /bilder\/lupi\//, 'Loopi and Lupi never share a screen');
});

test('README.md and CLAUDE.md describe the page as it is', () => {
  const readme = read('README.md');
  assert.doesNotMatch(readme, /404\.html[^.\n]*(still|retired)[^.\n]*Webflow/i);
  assert.doesNotMatch(readme, /404 is still the (retired )?Webflow export/i);
  assert.match(read('CLAUDE.md'), /404\.html[^\n]*root-absolute/);
});

// ---------- the hint script ----------

// Runs web/nicht-gefunden.js with the given stubs; returns whether the hint was shown and what the
// script wrote. `element` is the stub of #app-hinweis (null = the element is missing).
function runScript({ pathname, noLocation = false, noPathname = false, noElement = false, source = SCRIPT }) {
  const writes = [];
  const element = {
    removed: [],
    removeAttribute(name) {
      this.removed.push(name);
    },
  };
  for (const prop of ['innerHTML', 'textContent', 'innerText', 'outerHTML']) {
    Object.defineProperty(element, prop, { set: (value) => writes.push(`${prop}=${value}`), get: () => '' });
  }
  const document = {
    getElementById: (id) => (id === 'app-hinweis' && !noElement ? element : null),
    write: (text) => writes.push(`write:${text}`),
    writeln: (text) => writes.push(`writeln:${text}`),
  };
  const context = { document };
  if (!noLocation) context.location = noPathname ? {} : { pathname };
  vm.runInNewContext(source, vm.createContext(context));
  return { shown: element.removed.includes('hidden'), removed: element.removed, writes };
}

const SHOWN = ['/admin', '/admin/', '/admin/x/y', '/Admin', '/login', '/login/x', '/app', '/app/overview', '//admin', '/admin/admin', '/%61dmin'];
const HIDDEN = [
  '/', '', '/404.html', '/does-not-exist', '/administrator', '/login.php', '/app-store', '/apple', '/a/admin',
  '/impressum-x', '/%E0%A4%A', '/' + 'a'.repeat(10000), '/' + 'admin'.repeat(2000),
];

for (const pathname of SHOWN) {
  test(`hint is shown for ${JSON.stringify(pathname)}`, () => {
    const result = runScript({ pathname });
    assert.equal(result.shown, true);
    assert.deepEqual(result.removed, ['hidden']);
    assert.deepEqual(result.writes, []);
  });
}

for (const pathname of HIDDEN) {
  test(`hint stays hidden for ${JSON.stringify(pathname.length > 40 ? pathname.slice(0, 20) + '...' : pathname)}`, () => {
    const result = runScript({ pathname });
    assert.equal(result.shown, false);
    assert.deepEqual(result.writes, []);
  });
}

test('the script does not throw when location, pathname or the hint element is missing', () => {
  for (const options of [{ noLocation: true }, { noPathname: true }, { pathname: '/admin', noElement: true }]) {
    assert.doesNotThrow(() => runScript(options), JSON.stringify(options));
    assert.equal(runScript(options).shown, false);
  }
});

test('the script writes nothing into the page and never echoes the path', () => {
  assert.doesNotMatch(SCRIPT.replace(/\/\*[\s\S]*?\*\//g, ''), /innerHTML|textContent|innerText|outerHTML|document\.write|insertAdjacent|\.href\s*=/);
  const result = runScript({ pathname: '/admin/<img src=x onerror=alert(1)>' });
  assert.deepEqual(result.writes, []);
});

test('counter-check: a prefix match would show the hint for /administrator, and the test above would catch it', () => {
  const prefixVersion = SCRIPT.replace('APP_PFADE.indexOf(segment) !== -1', 'APP_PFADE.some(function (p) { return segment.indexOf(p) === 0; })');
  assert.notEqual(prefixVersion, SCRIPT, 'mutation did not apply');
  assert.equal(runScript({ pathname: '/administrator', source: prefixVersion }).shown, true);
});

test('counter-check: without the try/catch a malformed escape would throw', () => {
  const noCatch = SCRIPT.replace(/try \{\s*return decodeURIComponent\(segment\);\s*\} catch \(fehler\) \{[\s\S]*?\n    \}/, 'return decodeURIComponent(segment);');
  assert.notEqual(noCatch, SCRIPT, 'mutation did not apply');
  assert.throws(() => runScript({ pathname: '/%E0%A4%A', source: noCatch }));
});

// ---------- served at any depth (criteria 11 and 12) ----------

// A throwaway static server on a free port: files by path, unknown paths answered with 404.html and
// status 404 (what Netlify does). Nothing is added to the repo; the server ends with the test.
async function withServer(run) {
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    const file = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const known = file.startsWith(ROOT) && existsSync(file) && statSync(file).isFile();
    res.writeHead(known ? 200 : 404, { 'content-type': known ? 'application/octet-stream' : 'text/html; charset=utf-8' });
    res.end(readFileSync(known ? file : join(ROOT, '404.html')));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

// Everything the page requests: the files it names plus the fonts its own stylesheets name (url()).
function requestedFiles() {
  const direct = [...attrValues(HTML, 'link', 'href'), ...attrValues(HTML, 'script', 'src'), ...attrValues(HTML, 'img', 'src')].filter(
    (ref) => ref.startsWith('/') && ref !== '/',
  );
  const fonts = [];
  for (const sheet of direct.filter((ref) => ref.endsWith('.css'))) {
    const dir = sheet.slice(0, sheet.lastIndexOf('/') + 1);
    for (const m of read(sheet.slice(1)).matchAll(/url\(["']?([^"')]+\.(?:woff2?|ttf))["']?\)/g)) fonts.push(dir + m[1]);
  }
  return [...new Set([...direct, ...fonts])];
}

for (const path of ['/does-not-exist', '/a/b/c', '/a/b/c/d/e/f/g/h/i/j', '/a//b']) {
  test(`an unknown path ${path} answers 404 with the page and every file it requests answers 200`, async () => {
    await withServer(async (base) => {
      const page = await fetch(base + path);
      assert.equal(page.status, 404);
      assert.match(await page.text(), /<h1 class="h2 nf__titel">Seite nicht gefunden<\/h1>/);
      const files = requestedFiles();
      assert.ok(files.includes('/web/nicht-gefunden.css') && files.includes('/web/fonts/Thunder-BoldLC.woff2'));
      for (const file of files) {
        assert.equal((await fetch(base + file)).status, 200, `${file} requested from ${path}`);
      }
    });
  });
}

test('/404.html itself answers 200 with its stylesheets, script, fonts and images (criterion 12, any static server)', async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(base + '/404.html')).status, 200);
    for (const file of requestedFiles()) assert.equal((await fetch(base + file)).status, 200, file);
  });
});
