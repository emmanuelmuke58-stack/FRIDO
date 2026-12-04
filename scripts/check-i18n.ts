import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_OPTIONS,
  TRANSLATIONS,
  getTranslationCompletenessReport,
} from '../src/lib/i18n';

function walkDir(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkDir(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function main() {
  const report = getTranslationCompletenessReport();
  let hasErrors = false;

  console.log(`\n[i18n Audit] Total keys: ${report.totalKeys} (Default: ${report.defaultLanguage})`);

  for (const opt of LANGUAGE_OPTIONS) {
    const stats = report.languages[opt.value];
    console.log(
      `  - ${opt.label} (${stats.code}): ${stats.translatedCount}/${stats.totalKeys} (${stats.coveragePercent}%)`
    );

    if (stats.missingKeys.length > 0) {
      hasErrors = true;
      console.error(`    Missing keys in ${opt.value}:`, stats.missingKeys.slice(0, 20));
    }
    if (stats.emptyKeys.length > 0) {
      hasErrors = true;
      console.error(`    Empty translations in ${opt.value}:`, stats.emptyKeys.slice(0, 20));
    }
    if (stats.placeholderMismatchKeys.length > 0) {
      hasErrors = true;
      console.error(
        `    Placeholder mismatches in ${opt.value}:`,
        stats.placeholderMismatchKeys.slice(0, 20)
      );
    }
  }

  // Scan src/ for static translation key usage: t('...') / t("...") / translate(lang, '...')
  const srcRoot = path.resolve(process.cwd(), 'src');
  const sourceFiles = walkDir(srcRoot);
  const missingUsedKeys: Array<{ file: string; key: string }> = [];
  const defaultDict = TRANSLATIONS[DEFAULT_LANGUAGE];

  const tCallRegex = /\bt\(\s*(['"])([a-zA-Z0-9_.-]+)\1/g;
  const translateCallRegex = /\btranslate\([^,]+,\s*(['"])([a-zA-Z0-9_.-]+)\1/g;

  for (const filePath of sourceFiles) {
    const rel = path.relative(process.cwd(), filePath);
    if (rel.startsWith('src/lib/i18n/')) continue;
    const content = fs.readFileSync(filePath, 'utf8');

    for (const regex of [tCallRegex, translateCallRegex]) {
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(content)) !== null) {
        const key = match[2];
        // Ignore single-word test/token strings without a namespace dot
        if (!key.includes('.')) continue;
        if (!defaultDict[key]) {
          missingUsedKeys.push({ file: rel, key });
        }
      }
    }
  }

  if (missingUsedKeys.length > 0) {
    hasErrors = true;
    console.error('\n[i18n Audit] Keys referenced in code but missing from dictionaries:');
    for (const item of missingUsedKeys) {
      console.error(`  - ${item.key} (${item.file})`);
    }
  }

  if (hasErrors || !report.complete) {
    console.error('\n[i18n Audit] FAILED: Fix missing keys, empty strings, or placeholder mismatches.');
    process.exit(1);
  }

  console.log('\n[i18n Audit] PASSED: 100% translation completeness verified across RW, EN, FR, and SW.\n');
}

main();
