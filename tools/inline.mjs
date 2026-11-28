// 把 vite 构建产物内联成单个 HTML，可直接双击用浏览器打开（file:// 下无需服务器）
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
let html = readFileSync(join(dist, 'index.html'), 'utf8');

const others = readdirSync(join(dist, 'assets')).filter((f) => !/\.(js|css)$/.test(f));
if (others.length) console.warn('注意：以下资源未内联：', others);

html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/([^"]+\.css)"[^>]*>/, (_, f) => {
  const css = readFileSync(join(dist, 'assets', f), 'utf8');
  return `<style>\n${css}\n</style>`;
});

html = html.replace(/<script type="module"[^>]*src="\.\/assets\/([^"]+\.js)"[^>]*><\/script>/, (_, f) => {
  const js = readFileSync(join(dist, 'assets', f), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">\n${js}\n</script>`;
});

if (/src="\.\/assets|href="\.\/assets/.test(html)) {
  console.error('内联失败：仍有外部 assets 引用');
  process.exit(1);
}

const out = join(dist, '胡闹装修.html');
writeFileSync(out, html);
console.log('单文件版已生成：', out, `(${(html.length / 1024).toFixed(0)} KB)`);
