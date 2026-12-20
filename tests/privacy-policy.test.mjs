import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const privacyPath = path.join(ROOT, 'src/pages/privacy-policy.astro');
const footerPath = path.join(ROOT, 'src/components/Footer.astro');
const robotsPath = path.join(ROOT, 'public/robots.txt');

test('Privacy Policy page exists with exact SEO, canonical, and public indexability', () => {
  const src = fs.readFileSync(privacyPath, 'utf8');
  assert.match(src, /title="Privacy Policy \| THE MARSHANS"/);
  assert.match(src, /canonical="https:\/\/themarshans\.shop\/privacy-policy\/"/);
  assert.match(src, /noindex=\{false\}/);
  assert.match(src, /Effective Date:/);
  assert.match(src, /Last Updated:/);
});

test('Privacy Policy includes all 13 required sections and accurate third-party disclosures', () => {
  const src = fs.readFileSync(privacyPath, 'utf8');
  for (let i = 1; i <= 13; i += 1) {
    assert.match(src, new RegExp(`id="section-${i}"`), `Missing #section-${i}`);
  }
  assert.match(src, /WhatsApp Business Platform/i);
  assert.match(src, /not.*automatic consent.*promotional/i);
  assert.match(src, /Razorpay/);
  assert.match(src, /does <strong>not<\/strong> collect, view, or store complete credit or debit card numbers/i);
  assert.match(src, /G-2XPFN32BRR/);
  assert.match(src, /official@themarshans\.shop/);
  assert.match(src, /36GTSPM5280F1Z3/);
  assert.match(src, /Hyderabad-500090, Telangana, India/);
});

test('Footer links to /privacy-policy/ and robots.txt does not block /privacy-policy/', () => {
  const footer = fs.readFileSync(footerPath, 'utf8');
  assert.match(footer, /href="\/privacy-policy\/"/);

  const robots = fs.readFileSync(robotsPath, 'utf8');
  assert.doesNotMatch(robots, /Disallow:\s*\/privacy-policy/i);
});
