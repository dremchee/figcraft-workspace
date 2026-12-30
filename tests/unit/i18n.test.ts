import assert from 'node:assert/strict'
import { test, onTestFinished } from 'bun:test'
import { en, languages, matchLanguage, isErrorKey } from '../../shared/src/i18n.ts'
import { countLabel, language, locale, t } from '../../client/src/i18n.ts'

test('all dictionaries have semantic identifiers and matching placeholders', async () => {
  const fields = (value: string) => value.match(/\{\w+\}/g)?.sort() ?? []
  for (const tag of Object.keys(languages)) {
    const { default: messages } = await import(`../../shared/src/locales/${tag}.ts`)
    assert.deepEqual(Object.keys(messages).sort(), Object.keys(en).sort())
    for (const [key, value] of Object.entries(en)) {
      assert.match(key, /^[a-z]+(?:\.[a-z][A-Za-z]*)+$/)
      assert.ok(messages[key].trim())
      assert.deepEqual(fields(messages[key]), fields(value), tag + ' ' + key)
    }
  }
})

test('locale negotiation respects preference order, regional variants and English fallback', () => {
  assert.equal(matchLanguage(['it', 'pt-PT', 'de']), 'pt-BR')
  assert.equal(matchLanguage(['zh-Hans']), 'zh-CN')
  assert.equal(matchLanguage(['RU_ru']), 'ru')
  assert.equal(matchLanguage(['it']), 'en')
  assert.equal(matchLanguage([]), 'en')
  assert.ok(isErrorKey('errors.input'))
  assert.ok(!isErrorKey('auth.title'))
  assert.ok(!isErrorKey('errors.unknown'))
})

async function switchTo(code: typeof locale.value) {
  language.value = code
  for (let attempt = 0; attempt < 100 && locale.value !== code; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  assert.equal(locale.value, code)
}

test('interpolation leaves user content intact and plural forms follow the active language', async () => {
  onTestFinished(() => {
    language.value = 'auto'
  })
  await switchTo('ru')
  assert.equal(t('catalog.open', { name: '$& {name}' }), 'Открыть $& {name}')
  assert.equal(countLabel('design', 21), '21 макет')
  assert.equal(countLabel('design', 22), '22 макета')
  assert.equal(countLabel('design', 11), '11 макетов')
  await switchTo('en')
  assert.equal(countLabel('member', 0), '0 members')
  assert.equal(countLabel('member', 1), '1 member')
  await switchTo('ja')
  assert.equal(countLabel('member', 2), '2 人のメンバー')
})
