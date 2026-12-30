import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import { defineConfig, includeIgnoreFile } from 'eslint/config'
import vue from 'eslint-plugin-vue'
import globals from 'globals'
import ts from 'typescript-eslint'

export default defineConfig(
  includeIgnoreFile(fileURLToPath(new URL('.gitignore', import.meta.url))),
  js.configs.recommended,
  {
    files: ['**/*.{ts,vue}'],
    extends: [ts.configs.recommended],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  },
  {
    files: ['**/*.vue'],
    extends: [vue.configs['flat/essential']],
    languageOptions: { parserOptions: { parser: ts.parser } },
    rules: {
      // vue-tsc resolves TypeScript types and browser globals in script setup.
      'no-undef': 'off',
      'vue/multi-word-component-names': [
        'error',
        { ignores: ['Canvas', 'Icon', 'Library', 'Modal', 'Settings', 'Thumbnail'] },
      ],
    },
  },
  {
    files: ['client/public/preview-bridge.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['client/public/viewer-*.js'],
    languageOptions: { globals: globals.worker },
  },
  {
    files: ['**/*.{cjs,mjs}', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Playwright evaluates callbacks in the page and its workers.
    files: ['tests/integration/{preview,team-ui,workspace}.mjs'],
    languageOptions: { globals: globals.browser },
  },
)
