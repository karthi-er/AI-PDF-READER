import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

test('Security spec and hardened Firestore rules enforce Eight Pillars invariants', () => {
  const targetPath = fs.existsSync(rulesPath) ? rulesPath : draftPath;
  const rules = fs.readFileSync(targetPath, 'utf8');

  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/{document=\*\*}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /email_verified == true/);
  assert.match(rules, /karthikbanakar97@gmail\.com/);
  assert.match(rules, /match \/private\/\{docId\}/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /existing\(\)\.status != 'archived'/);
  assert.match(rules, /isProjectOwner\(projectId\)/);
});
