#!/usr/bin/env node
/**
 * R10 / R-004 — WHO HIV DAK ingestion diff (manual-trigger).
 *
 * Usage: node scripts/dak-ingest-check.mjs --new /path/to/new-ig-jsons
 *
 * Compares a freshly pulled IG snapshot (flat dir of FHIR JSON resources,
 * e.g. from smart.who.int/hiv or `sushi build`) against the deployed
 * snapshot in services/ehr-service/who-smart-guidelines/ and reports:
 *   - added / removed resource ids
 *   - per-resource version changes
 *   - applicability-condition language census (unevaluated CQL count)
 *   - answerValueSet coverage (references vs contained/standalone ValueSets)
 *
 * Exit 0 with a human-dispositioned report. A human records accept/defer
 * per change in remediation/FIXES.jsonl (see IG_VERSION.md). This script
 * never writes into the deployed directory.
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, resolve } from 'path';

const DEPLOYED = resolve('services/ehr-service/who-smart-guidelines');

function fail(msg) {
  console.error(`dak-ingest-check: ${msg}`);
  process.exit(2);
}

function loadDir(dir) {
  const out = new Map();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const d = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      const id = d.id || file.replace(/\.json$/, '');
      out.set(id, { file, type: d.resourceType || '?', version: d.version || '(unstamped)', doc: d });
    } catch (e) {
      console.warn(`  ! skipping unloadable ${file}: ${e.message}`);
    }
  }
  return out;
}

function conditions(doc) {
  const langs = [];
  const walk = (actions) => {
    for (const a of actions || []) {
      for (const c of a.condition || []) {
        langs.push((c.expression || {}).language || '(missing)');
      }
      walk(a.action);
    }
  };
  walk(doc.action);
  return langs;
}

function valueSetCoverage(doc) {
  const refs = new Set();
  const contained = new Set(
    (doc.contained || []).filter((c) => c.resourceType === 'ValueSet').map((c) => `#${c.id}`)
  );
  const walkItems = (items) => {
    for (const it of items || []) {
      if (it.answerValueSet) refs.add(it.answerValueSet);
      walkItems(it.item);
    }
  };
  walkItems(doc.item);
  return { refs, contained };
}

const args = process.argv.slice(2);
const at = args.indexOf('--new');
if (at === -1 || !args[at + 1]) {
  fail('usage: node scripts/dak-ingest-check.mjs --new /path/to/new-ig-jsons');
}
const incoming = resolve(args[at + 1]);
if (!existsSync(DEPLOYED)) fail(`deployed dir missing: ${DEPLOYED}`);
if (!existsSync(incoming)) fail(`incoming dir missing: ${incoming}`);

const oldR = loadDir(DEPLOYED);
const newR = loadDir(incoming);

console.log(`deployed: ${oldR.size} resources | incoming: ${newR.size} resources`);

const added = [...newR.keys()].filter((k) => !oldR.has(k));
const removed = [...oldR.keys()].filter((k) => !newR.has(k));
console.log(`\n## added (${added.length})`);
added.forEach((k) => console.log(`  + ${k} [${newR.get(k).type}] v${newR.get(k).version}`));
console.log(`\n## removed (${removed.length})`);
removed.forEach((k) => console.log(`  - ${k} [${oldR.get(k).type}] v${oldR.get(k).version}`));

console.log('\n## version changes');
let changed = 0;
for (const k of [...oldR.keys()].filter((k) => newR.has(k))) {
  const o = oldR.get(k).version;
  const n = newR.get(k).version;
  if (o !== n) {
    changed++;
    console.log(`  ~ ${k}: ${o} -> ${n}`);
  }
}
if (!changed) console.log('  (none)');

const census = (resources, label) => {
  const counts = {};
  for (const [, r] of resources) {
    if (r.type !== 'PlanDefinition') continue;
    for (const l of conditions(r.doc)) counts[l] = (counts[l] || 0) + 1;
  }
  console.log(`\n## condition-language census (${label})`);
  for (const [l, n] of Object.entries(counts)) {
    const flag = l === 'text/fhirpath' ? '' : '  <-- UNEVALUATED (fail-closed, no CQL engine)';
    console.log(`  ${l}: ${n}${flag}`);
  }
};
census(oldR, 'deployed');
census(newR, 'incoming');

const coverage = (resources, label) => {
  const refs = new Set();
  const contained = new Set();
  for (const [, r] of resources) {
    if (r.type !== 'Questionnaire') continue;
    const { refs: rr, contained: cc } = valueSetCoverage(r.doc);
    rr.forEach((x) => refs.add(x));
    cc.forEach((x) => contained.add(x));
  }
  const dangling = [...refs].filter((x) => !contained.has(x));
  console.log(`\n## answerValueSet coverage (${label})`);
  console.log(`  references: ${refs.size}, contained/standalone ValueSets: ${contained.size}, dangling: ${dangling.length}`);
};
coverage(oldR, 'deployed');
coverage(newR, 'incoming');

console.log('\nDone. Disposition every change above in remediation/FIXES.jsonl before copying anything.');
