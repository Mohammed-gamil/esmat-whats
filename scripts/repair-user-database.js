// Repairs an existing desktop database in place so it matches the schema of the
// bundled `prisma/dev.db` template. Useful when a machine already has an old
// database (e.g. "The column `termsAcceptedVersion` does not exist") and you do
// not want to reinstall the app: the packaged app does the same repair
// automatically on next launch, but this can be run while developing.
//
// Usage:
//   node scripts/repair-user-database.js
//   node scripts/repair-user-database.js --db "C:\path\whatsapp_sales_agent.db"
//   node scripts/repair-user-database.js --db <file> --template <dev.db> --dry-run
const fs = require('fs');
const os = require('os');
const path = require('path');
const { syncSqliteFromTemplate } = require('../electron/schema-sync');

const ROOT = path.join(__dirname, '..');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--db') args.db = argv[++i];
    else if (a === '--template') args.template = argv[++i];
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function userDataDirs() {
  const appNames = ['whatsapp-ai-sales-agent', 'WhatsApp AI Sales Agent'];
  const bases = [];
  if (process.platform === 'win32') {
    if (process.env.APPDATA) bases.push(process.env.APPDATA);
  } else if (process.platform === 'darwin') {
    bases.push(path.join(os.homedir(), 'Library', 'Application Support'));
  } else {
    bases.push(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'));
  }
  return bases.flatMap((base) => appNames.map((name) => path.join(base, name, 'database')));
}

function findDatabase(explicit) {
  if (explicit) return path.resolve(explicit);
  for (const dir of userDataDirs()) {
    const candidate = path.join(dir, 'whatsapp_sales_agent.db');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function findTemplate(explicit) {
  if (explicit) return path.resolve(explicit);
  const candidate = path.join(ROOT, 'prisma', 'dev.db');
  return fs.existsSync(candidate) ? candidate : null;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('Usage: node scripts/repair-user-database.js [--db <file>] [--template <dev.db>] [--dry-run]');
    return 0;
  }

  const dbPath = findDatabase(args.db);
  const templatePath = findTemplate(args.template);
  if (!dbPath) {
    console.error('Could not find whatsapp_sales_agent.db. Pass it with --db "<path>".');
    return 1;
  }
  if (!templatePath) {
    console.error('Could not find prisma/dev.db template. Pass it with --template "<path>".');
    return 1;
  }

  console.log(`Database: ${dbPath}`);
  console.log(`Template: ${templatePath}`);

  if (args.dryRun) {
    console.log('Dry run requested - no changes written.');
    return 0;
  }

  const backupPath = `${dbPath}.repair-${stamp()}.bak`;
  fs.copyFileSync(dbPath, backupPath);
  console.log(`Backup:   ${backupPath}`);

  const result = syncSqliteFromTemplate(dbPath, templatePath);
  if (!result) {
    console.error('Repair could not run (node:sqlite unavailable).');
    return 1;
  }

  const { createdTables, addedColumns, createdIndexes } = result;
  console.log(`Created tables:  ${createdTables.length ? createdTables.join(', ') : 'none'}`);
  console.log(`Added columns:   ${addedColumns.length ? addedColumns.join(', ') : 'none'}`);
  console.log(`Created indexes: ${createdIndexes.length ? createdIndexes.join(', ') : 'none'}`);
  console.log('Database repaired successfully.');
  return 0;
}

process.exitCode = main();
