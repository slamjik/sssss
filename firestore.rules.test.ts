import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesContent = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'));

test('firestore.rules starts with rules_version 2 and default deny catch-all', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('all collections in firebase-blueprint.json have matching rule blocks', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/users/{userId}'));
  assert.ok(paths.includes('/users/{userId}/categories/{categoryId}'));
  assert.ok(paths.includes('/users/{userId}/events/{eventId}'));
  assert.ok(paths.includes('/users/{userId}/reminders/{reminderId}'));

  assert.match(rulesContent, /match \/users\/\{userId\}/);
  assert.match(rulesContent, /match \/categories\/\{categoryId\}/);
  assert.match(rulesContent, /match \/events\/\{eventId\}/);
  assert.match(rulesContent, /match \/reminders\/\{reminderId\}/);
});

test('PII isolation and email verification are enforced', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /match \/users\/\{userId\}[\s\S]*?allow list: if false;/);
});

test('all Dirty Dozen security invariants are enforced in rules', () => {
  // ID poisoning guard
  assert.match(rulesContent, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  // Strict key checking (shadow field prevention)
  assert.match(rulesContent, /data\.keys\(\)\.hasAll/);
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly/);
  // Bounded array validation
  assert.match(rulesContent, /arr\.size\(\) <= 5/);
  // Server timestamp enforcement
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  // Immutability checks
  assert.match(rulesContent, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  // Terminal state locking
  assert.match(rulesContent, /existing\(\)\.status != 'cancelled'/);
  assert.match(rulesContent, /existing\(\)\.status != 'dismissed'/);
  assert.match(rulesContent, /existing\(\)\.status != 'done'/);
  // Master Gate relational check
  assert.match(rulesContent, /parentUserExists\(userId\)/);
  // Secure list queries (no client delegation)
  assert.match(rulesContent, /allow list: if isOwner\(userId\) && resource\.data\.ownerId == request\.auth\.uid;/);
});
