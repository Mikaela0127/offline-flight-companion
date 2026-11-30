/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { pickLang, resolveLang, STRINGS, type LocaleLike } from './i18n.ts';

const loc = (languageTag: string, script: string | null = null, region: string | null = null): LocaleLike => ({
  languageTag,
  languageCode: languageTag.split(/[-_]/)[0],
  languageScriptCode: script,
  regionCode: region,
});

test('Chinese script decides Simplified or Traditional', () => {
  assert.equal(resolveLang([loc('zh-Hant-TW', 'Hant', 'TW')]), 'zh-Hant');
  assert.equal(resolveLang([loc('zh-Hans-CN', 'Hans', 'CN')]), 'zh-Hans');
  assert.equal(resolveLang([loc('zh-Hans-HK', 'Hans', 'HK')]), 'zh-Hans'); // script beats region
  assert.equal(resolveLang([loc('zh-Hant-SG', null, 'SG')]), 'zh-Hant'); // script read from the tag
});

test('without a script, the region decides', () => {
  assert.equal(resolveLang([loc('zh-TW', null, 'TW')]), 'zh-Hant');
  assert.equal(resolveLang([loc('zh-HK', null, 'HK')]), 'zh-Hant');
  assert.equal(resolveLang([loc('zh_MO', null, null)]), 'zh-Hant'); // region read from the tag
  assert.equal(resolveLang([loc('zh-CN', null, 'CN')]), 'zh-Hans');
  assert.equal(resolveLang([loc('zh', null, null)]), 'zh-Hans');
  assert.equal(resolveLang([loc('yue-HK', null, 'HK')]), 'zh-Hant');
});

test('extension subtags are not read as script or region', () => {
  assert.equal(resolveLang([loc('zh-TW-u-nu-latn', null, null)]), 'zh-Hant'); // "latn" is not a script here
  assert.equal(resolveLang([loc('zh-HK-u-cf-acct', null, null)]), 'zh-Hant');
  assert.equal(resolveLang([loc('zh-u-rg-twzzzz-x-tw', null, null)]), 'zh-Hans'); // no region before the extension
  assert.equal(resolveLang([loc('en-GB-u-mu-celsius', null, 'GB')]), 'en');
});

test('empty fields fall back to the tag; the language region beats the phone region', () => {
  assert.equal(resolveLang([{ languageTag: 'zh-TW', languageCode: '', languageScriptCode: '', regionCode: '' }]), 'zh-Hant');
  assert.equal(resolveLang([loc('zh-CN', null, 'TW')]), 'zh-Hans'); // phone region TW, language zh-CN
  assert.equal(
    resolveLang([{ languageTag: 'zh', languageCode: 'zh', languageScriptCode: null, languageRegionCode: 'HK', regionCode: 'GB' }]),
    'zh-Hant',
  );
  assert.equal(resolveLang([loc('zh', null, 'TW')]), 'zh-Hant'); // nothing else known: the phone region
});

test('simplified Cantonese stays Simplified', () => {
  assert.equal(resolveLang([loc('yue-Hans-CN', 'Hans', 'CN')]), 'zh-Hans');
});

test('the first supported preferred language wins, else English', () => {
  assert.equal(resolveLang([loc('ja-JP', null, 'JP'), loc('zh-TW', null, 'TW')]), 'zh-Hant');
  assert.equal(resolveLang([loc('en-GB', null, 'GB'), loc('zh-CN', null, 'CN')]), 'en');
  assert.equal(resolveLang([loc('fr-FR', null, 'FR')]), 'en');
  assert.equal(resolveLang([]), 'en');
});

test('an explicit choice overrides the phone', () => {
  const phone = [loc('zh-TW', null, 'TW')];
  assert.equal(pickLang('system', phone), 'zh-Hant');
  assert.equal(pickLang('zh-Hans', phone), 'zh-Hans');
  assert.equal(pickLang('en', phone), 'en');
});

test('every language has every string', () => {
  const keys = Object.keys(STRINGS.en).sort();
  for (const lang of ['zh-Hans', 'zh-Hant'] as const) {
    assert.deepEqual(Object.keys(STRINGS[lang]).sort(), keys, lang);
    for (const [k, v] of Object.entries(STRINGS[lang])) {
      if (typeof v === 'string') assert.ok(v.trim().length > 0, `${lang}.${k}`);
    }
  }
});

test('durations read naturally in each language', () => {
  assert.equal(STRINGS.en.duration(242_000), '4:02');
  assert.equal(STRINGS['zh-Hant'].duration(12_400), '12 秒');
  assert.equal(STRINGS['zh-Hans'].duration(242_000), '4 分 2 秒');
  assert.equal(STRINGS['zh-Hant'].duration(3_909_000), '1 小時 5 分');
  assert.equal(STRINGS['zh-Hans'].duration(3_909_000), '1 小时 5 分');
  assert.equal(STRINGS['zh-Hant'].ago(STRINGS['zh-Hant'].duration(242_000)), '4 分 2 秒前');
});
