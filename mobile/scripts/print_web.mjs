// From mobile: node scripts/print_web.mjs
import { rolldown } from 'rolldown';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const preview = join(mobile, 'preview');
const version = JSON.parse(await readFile(join(mobile, 'app.json'), 'utf8')).expo.version;
const destination = resolve(mobile, '..', '发布', version, '体验', '另一天.html');
const fromMobile = createRequire(join(mobile, 'package.json'));

const marker = '<!--bundle-->';
const icon = await readFile(join(mobile,'assets','holiday-icon.png'));
const icons = join(mobile, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons');
const font = await readFile(join(icons, 'Fonts/Ionicons.ttf'));
const template = (await readFile(join(preview, 'page.html'), 'utf8'))
  .replace('__DAYPRINT_MARK__',icon.toString('base64')).replace('__IONICONS_FONT__',font.toString('base64'));
if (template.split(marker).length !== 2) throw Error('Expected one <!--bundle--> slot in preview/page.html');

const web = join(mobile, 'node_modules', 'react-native-web', 'dist');
const silent = '\0web-svg-no-android-click';
const bundle = await rolldown({
  cwd: mobile,
  input: join(preview, 'main.jsx'),
  platform: 'browser',
  resolve: {
    extensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'],
    mainFields: ['browser', 'module', 'main'],
  },
  // react-native-web uses global.cancelAnimationFrame when a stamp is interrupted.
  transform: { define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' } },
  onwarn(warning, warn) {
    if (warning.code === 'UNRESOLVED_IMPORT') throw Error(warning.message);
    if (warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning);
  },
  plugins: [{
    name: 'offline-day-tickets',
    resolveId(id) {
      if (id === './ThemeLayers') return join(preview,'ThemeLayers.jsx');
      if (id === '@expo/vector-icons') return join(preview,'Icons.jsx');
      if (id === '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json') return join(icons,'glyphmaps/Ionicons.json');
      if (id === 'react-native-safe-area-context') return '\0offline-layout';
      if (['../../assets/village.webp','../../assets/bell.webp'].includes(id)) return '\0illustration:'+id.split('/').at(-1);
      if (/(^|\/)store\/AppContext(?:\.tsx?)?$/.test(id)) return join(preview, 'AppContext.jsx');
      if (/^(react|react-dom|scheduler)(\/|$)/.test(id)) return fromMobile.resolve(id);
      if (id === 'react-native') return join(web, 'index.js');
      if (id === 'react-native-svg') return join(mobile, 'node_modules/react-native-svg/lib/module/elements.web.js');
      if (id === '@react-native/assets-registry/registry') return join(web, 'modules/AssetRegistry/index.js');
      // SVG's touch mixin statically requires the Android sound module, even on web.
      if (id === '../fabric/NativeSvgSoundModule') return silent;
    },
    async load(id) {
      if (id === '\0offline-layout') return "export { View as SafeAreaView } from 'react-native';";
      if (id.startsWith('\0illustration:')) {
        const data=await readFile(join(mobile,'assets',id.slice(id.indexOf(':')+1)));
        return "module.exports={uri:'data:image/webp;base64,"+data.toString("base64")+"'}";
      }
      if (id === silent) return 'export default {playTouchSound(){}}';
    },
  }],
});

try {
  const { output } = await bundle.generate({ format: 'iife', codeSplitting: false, minify: true });
  const chunk = output[0];
  if (output.length !== 1 || chunk.type !== 'chunk' || chunk.imports.length || chunk.dynamicImports.length) {
    throw Error('The offline preview needs one self-contained script.');
  }
  if (chunk.moduleIds.some(id => /[\\/]src[\\/](db|repo|store)[\\/]/.test(id))) {
    throw Error('A ledger data source reached the synthetic preview.');
  }
  const safe = chunk.code.replace(/<\/script/gi, '<\\/script');
  const html = template.replace(marker, () => '<script>' + safe + '\n</script>');
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, html, 'utf8');
  console.log('Offline preview written to', destination, '(' + Buffer.byteLength(html) + ' bytes)');
} finally {
  await bundle.close();
}
