/**
 * Obfuscates Electron main/preload/license source files inside the Electron Forge
 * staging `buildPath` during `packageAfterCopy` — never mutating source files.
 */
const fs = require('fs');
const path = require('path');

function obfuscateElectronBuild(buildPath) {
  let JavaScriptObfuscator;
  try {
    JavaScriptObfuscator = require('javascript-obfuscator');
  } catch (err) {
    console.warn('[protect-build] javascript-obfuscator unavailable, skipping:', err.message);
    return;
  }

  const electronDir = path.join(buildPath, 'electron');
  if (!fs.existsSync(electronDir)) return;

  const targetFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) targetFiles.push(full);
    }
  };
  walk(electronDir);

  let protectedCount = 0;
  for (const filePath of targetFiles) {
    const code = fs.readFileSync(filePath, 'utf8');
    const result = JavaScriptObfuscator.obfuscate(code, {
      compact: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.5,
      deadCodeInjection: false,
      debugProtection: false, // keep false for Electron main process stability
      disableConsoleOutput: false,
      identifierNamesGenerator: 'hexadecimal',
      renameGlobals: false,
      selfDefending: true,
      splitStrings: true,
      splitStringsChunkLength: 8,
      stringArray: true,
      stringArrayEncoding: ['rc4'],
      stringArrayThreshold: 0.75,
      target: 'node',
      transformObjectKeys: true,
    });
    fs.writeFileSync(filePath, result.getObfuscatedCode(), 'utf8');
    protectedCount += 1;
  }

  console.log(`[protect-build] Obfuscated ${protectedCount} Electron runtime file(s) in staging build.`);
}

module.exports = { obfuscateElectronBuild };
