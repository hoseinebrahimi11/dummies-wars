// Builds dummies-siege.html: index.html with every js/*.js file inlined.
// Run: node scripts/build-single.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const out = html.replace(/<script src="js\/([\w-]+\.js)"><\/script>\n?/g, (m, name, offset) => {
  const code = readFileSync(join(root, 'js', name), 'utf8');
  return '<script>\n/* ==================== ' + name + ' ==================== */\n' + code.replace(/<\/script/gi, '<\\/script') + '\n</script>\n';
});
writeFileSync(join(root, 'dummies-siege.html'), out);
console.log('dummies-siege.html', (out.length / 1024).toFixed(1) + ' KB');
