/**
 * Copies required Three.js ES modules into public/vendor/three
 * so the frontend has zero external CDN dependencies.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const threeDir = path.join(root, 'node_modules', 'three');
const targetDir = path.join(root, 'public', 'vendor', 'three');

if (!fs.existsSync(threeDir)) {
  console.log('[copy-three] node_modules/three not found yet, skipping.');
  process.exit(0);
}

fs.mkdirSync(path.join(targetDir, 'controls'), { recursive: true });
fs.mkdirSync(path.join(targetDir, 'exporters'), { recursive: true });
fs.mkdirSync(path.join(targetDir, 'utils'), { recursive: true });

const filesToCopy = [
  ['build/three.module.js', 'three.module.js'],
  ['build/three.core.js', 'three.core.js'],
  ['examples/jsm/controls/OrbitControls.js', 'controls/OrbitControls.js'],
  ['examples/jsm/exporters/GLTFExporter.js', 'exporters/GLTFExporter.js'],
  ['examples/jsm/utils/BufferGeometryUtils.js', 'utils/BufferGeometryUtils.js']
];

for (const [srcRel, destRel] of filesToCopy) {
  const src = path.join(threeDir, srcRel);
  const dest = path.join(targetDir, destRel);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
  }
}

console.log('[copy-three] Copied Three.js modules to public/vendor/three');
