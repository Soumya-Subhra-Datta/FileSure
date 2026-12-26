import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createPoolFromConfig } from '../src/db/pool.js';
import { CsvFormatError, parseCompaniesCsv } from '../src/modules/companies/csv.js';
import { importCompanies, type ImportMode } from '../src/modules/companies/import.service.js';

interface CliOptions {
  file?: string;
  mode: ImportMode;
}

function parseArgs(argv: string[]): CliOptions {
  let file: string | undefined;
  let mode: ImportMode = 'dry-run';
  let sawDryRun = false;
  let sawApply = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--apply') {
      sawApply = true;
      mode = 'apply';
    } else if (arg === '--dry-run') {
      sawDryRun = true;
      mode = 'dry-run';
    } else if (arg === '--file') {
      const value = argv[i + 1];
      if (!value) throw new Error('--file requires a path.');
      file = value;
      i += 1;
    } else if (arg.startsWith('--file=')) {
      file = arg.slice('--file='.length);
    }
  }

  if (sawDryRun && sawApply) {
    throw new Error('Use either --dry-run or --apply, not both.');
  }
  return { file, mode };
}

// npm workspace scripts run with cwd set to the workspace directory. INIT_CWD
// preserves where the command was invoked from, so paths like
// `data/source/companies.csv` work from the repository root as documented.
function invocationDirectories(): string[] {
  const directories = [process.cwd()];
  const initCwd = process.env.INIT_CWD;
  if (initCwd && initCwd !== process.cwd()) directories.push(initCwd);
  return directories;
}

function resolveSourceFile(file?: string): string {
  const directories = invocationDirectories();
  if (file) {
    const tried = directories.map((directory) => path.resolve(directory, file));
    const resolved = tried.find((candidate) => existsSync(candidate));
    if (!resolved) throw new Error(`CSV file not found. Tried: ${tried.join(', ')}`);
    return resolved;
  }
  const candidates: string[] = [];
  for (const directory of directories) {
    for (const relative of [
      'data/source/companies.csv',
      'companies.csv',
      '../../data/source/companies.csv',
      '../../companies.csv',
    ]) {
      const candidate = path.resolve(directory, relative);
      if (!candidates.includes(candidate)) candidates.push(candidate);
    }
  }
  const resolved = candidates.find((candidate) => existsSync(candidate));
  if (resolved) return resolved;
  throw new Error(`No CSV file found. Pass --file <path>. Tried: ${candidates.join(', ')}`);
}

function displayPath(sourceFile: string): string {
  const bases = invocationDirectories();
  const insideBase = bases.find((directory) => {
    const relative = path.relative(directory, sourceFile);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
  });
  return path.relative(insideBase ?? process.cwd(), sourceFile) || path.basename(sourceFile);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const sourceFile = resolveSourceFile(options.file);
  const buffer = readFileSync(sourceFile);
  const sourceSha256 = createHash('sha256').update(buffer).digest('hex');
  const displayFile = displayPath(sourceFile);

  let parsed;
  try {
    parsed = parseCompaniesCsv(buffer);
  } catch (error) {
    if (error instanceof CsvFormatError) {
      console.error(`Import aborted: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  if (parsed.failedRows > 0) {
    console.error(
      JSON.stringify(
        {
          mode: options.mode,
          sourceFile: displayFile,
          sourceSha256,
          totalRows: parsed.totalRows,
          validRows: parsed.rows.length,
          skippedRows: parsed.skippedRows,
          failedRows: parsed.failedRows,
          issues: parsed.issues,
        },
        null,
        2,
      ),
    );
    console.error(`Import aborted: ${parsed.failedRows} row(s) failed validation.`);
    process.exitCode = 1;
    return;
  }

  const config = loadConfig();
  const pool = createPoolFromConfig(config);
  try {
    const report = await importCompanies({
      rows: parsed.rows,
      issues: parsed.issues,
      totalRows: parsed.totalRows,
      skippedRows: parsed.skippedRows,
      failedRows: parsed.failedRows,
      mode: options.mode,
      sourceFile: displayFile,
      sourceSha256,
      pool,
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (pool) await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
