import { build } from 'esbuild';
await build({
  entryPoints: ['app/live.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  outfile: 'dist/live.bundle.js',
  minify: true,
  inject: ['scripts/browser-shim.js'],
  banner: { js: "var process={env:{NODE_ENV:'production'},browser:true,versions:{},version:''};" },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});
