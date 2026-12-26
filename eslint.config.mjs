import eslintConfigXo from 'eslint-config-xo'
import eslintPluginImportX from 'eslint-plugin-import-x'
import eslintPluginUnicorn from 'eslint-plugin-unicorn'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const xoBase = eslintConfigXo({ browser: true, space: false }).find(config => config.name === 'xo/base')

const plugins = {
  import: eslintPluginImportX,
  unicorn: eslintPluginUnicorn
}

export default [
  {
    plugins
  },
  {
    ...xoBase,
    plugins: {
      ...xoBase.plugins,
      ...plugins
    },
    rules: {
      ...Object.fromEntries(Object.entries(xoBase.rules).filter(([name]) => !name.startsWith('import-x/'))),
      ...eslintPluginUnicorn.configs.recommended.rules,
      'import/default': 'error',
      'import/export': 'error',
      'import/named': 'error',
      'import/namespace': 'error',
      'import/no-unresolved': 'error'
    }
  },
  ...tseslint.configs.recommended.map(config => ({ ...config, files: ['**/*.ts', '**/*.tsx'] })),
  {
    ignores: [
      '**/*.json',
      '**/*.min.js',
      '**/*.vue',
      '**/.astro/',
      '**/.babelrc.js',
      '**/coverage/',
      '**/dist/',
      '**/node_modules/',
      '.cache/'
    ]
  },
  {
    rules: {
      '@stylistic/comma-dangle': 'off',
      '@stylistic/curly-newline': 'off',
      '@stylistic/function-paren-newline': 'off',
      '@stylistic/indent': 'off',
      '@stylistic/indent-binary-ops': 'off',
      '@stylistic/jsx-quotes': 'off',
      '@stylistic/max-len': 'off',
      '@stylistic/object-curly-spacing': 'off',
      '@stylistic/operator-linebreak': 'off',
      '@stylistic/quotes': 'off',
      '@stylistic/semi': 'off',
      'arrow-body-style': 'off',
      'capitalized-comments': 'off',
      'comma-dangle': ['error', 'never'],
      'import/extensions': [
        'error',
        'ignorePackages',
        {
          js: 'always',
          ts: 'always',
          tsx: 'never'
        }
      ],
      'import/first': 'error',
      'import/newline-after-import': 'error',
      'import/no-absolute-path': 'error',
      'import/no-amd': 'error',
      'import/no-cycle': [
        'error',
        {
          ignoreExternal: true
        }
      ],
      'import/no-duplicates': 'error',
      'import/no-extraneous-dependencies': 'error',
      'import/no-mutable-exports': 'error',
      'import/no-named-as-default': 'error',
      'import/no-named-as-default-member': 'error',
      'import/no-named-default': 'error',
      'import/no-self-import': 'error',
      'import/no-unassigned-import': [
        'error',
        {
          allow: ['@testing-library/jest-dom/vitest']
        }
      ],
      'import/no-unresolved': [
        'error',
        {
          ignore: ['^@coreui/input-mask(/auto)?$', '^@coreui/react-input-mask$', '^typescript-eslint$', '^vitest/config$', '^@vitest/']
        }
      ],
      'import/no-useless-path-segments': 'error',
      'import/order': 'error',
      indent: [
        'error',
        2,
        {
          MemberExpression: 'off',
          SwitchCase: 1
        }
      ],
      'logical-assignment-operators': 'off',
      'max-params': ['warn', 5],
      'multiline-ternary': ['error', 'always-multiline'],
      'n/file-extension-in-import': 'off',
      'new-cap': [
        'error',
        {
          properties: false
        }
      ],
      'no-console': 'error',
      'no-negated-condition': 'off',
      'no-shadow': 'off',
      'object-curly-spacing': ['error', 'always'],
      'operator-linebreak': ['error', 'after'],
      'prefer-object-has-own': 'off',
      'prefer-template': 'error',
      'require-unicode-regexp': 'off',
      semi: ['error', 'never'],
      strict: 'error',
      'unicorn/consistent-boolean-name': 'off',
      'unicorn/consistent-class-member-order': 'off',
      'unicorn/dom-node-dataset': 'off',
      'unicorn/explicit-length-check': 'off',
      'unicorn/explicit-timer-delay': 'off',
      'unicorn/filename-case': 'off',
      'unicorn/max-nested-calls': 'off',
      'unicorn/name-replacements': 'off',
      'unicorn/no-anonymous-default-export': 'off',
      'unicorn/no-array-callback-reference': 'off',
      'unicorn/no-array-method-this-argument': 'off',
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      'unicorn/no-computed-property-existence-check': 'off',
      'unicorn/no-null': 'off',
      'unicorn/no-return-array-push': 'off',
      'unicorn/no-this-outside-of-class': 'off',
      'unicorn/no-top-level-assignment-in-function': 'off',
      'unicorn/no-typeof-undefined': 'off',
      'unicorn/no-unreadable-for-of-expression': 'off',
      'unicorn/no-unused-properties': 'error',
      'unicorn/numeric-separators-style': 'off',
      'unicorn/prefer-array-flat': 'off',
      'unicorn/prefer-at': 'off',
      'unicorn/prefer-await': 'off',
      'unicorn/prefer-continue': 'off',
      'unicorn/prefer-default-parameters': 'off',
      'unicorn/prefer-dom-node-dataset': 'off',
      'unicorn/prefer-dom-node-html-methods': 'off',
      'unicorn/prefer-early-return': 'off',
      'unicorn/prefer-global-this': 'off',
      'unicorn/prefer-iterator-to-array': 'off',
      'unicorn/prefer-module': 'off',
      'unicorn/prefer-number-coercion': 'off',
      'unicorn/prefer-private-class-fields': 'off',
      'unicorn/prefer-query-selector': 'off',
      'unicorn/prefer-scoped-selector': 'off',
      'unicorn/prefer-simple-condition-first': 'off',
      'unicorn/prefer-spread': 'off',
      'unicorn/prefer-string-raw': 'off',
      'unicorn/prefer-string-replace-all': 'off',
      'unicorn/prefer-structured-clone': 'off',
      'unicorn/prefer-ternary': 'off',
      'unicorn/prefer-then-catch': 'off',
      'unicorn/prefer-toggle-attribute': 'off',
      'unicorn/prevent-abbreviations': 'off',
      'unicorn/require-css-escape': 'off',
      'unicorn/single-line-block-comment-style': 'off',
      'xo/import-specifier-newline': 'off'
    }
  },
  {
    settings: {
      'import/resolver': {
        typescript: {
          alwaysTryTypes: true,
          project: ['packages/*/tsconfig.json']
        },
        node: {
          extensions: ['.js', '.ts', '.tsx', '.d.ts']
        }
      }
    }
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: {
      sourceType: 'module'
    }
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      indent: 'off',
      'import/named': 'off',
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': 'error'
    }
  },
  {
    files: ['**/*.config.{mjs,ts}', '**/build/*.mjs', 'scripts/*.mjs'],
    languageOptions: {
      globals: globals.node
    },
    rules: {
      'no-console': 'off',
      'unicorn/no-top-level-side-effects': 'off'
    }
  },
  {
    files: ['scripts/docs-api.mjs'],
    rules: {
      'no-bitwise': 'off'
    }
  },
  {
    files: ['packages/docs/src/content/docs/snippets/**/*.js'],
    languageOptions: {
      globals: { CoreUIInputMask: 'readonly', CoreUIInputMaskDate: 'readonly', CoreUIInputMaskNumber: 'readonly' }
    }
  },
  {
    files: ['packages/input-mask/src/browser.ts', 'packages/input-mask/tests/types/consumer.ts'],
    rules: {
      'import/no-unassigned-import': ['error', { allow: ['**/auto.ts', '@coreui/input-mask/auto'] }]
    }
  },
  {
    files: ['packages/input-mask/src/declarative.ts'],
    rules: {
      'no-console': ['error', { allow: ['error'] }]
    }
  },
  {
    files: ['packages/angular-input-mask/**/*.ts', 'packages/docs-angular/**/*.ts'],
    rules: {
      '@stylistic/lines-between-class-members': 'off',
      'import/no-unassigned-import': ['error', { allow: ['@angular/compiler', 'zone.js'] }],
      'import/no-unresolved': 'off',
      'new-cap': ['error', { capIsNew: false, properties: false }]
    }
  },
  {
    files: ['**/tests/**'],
    rules: {
      'no-await-in-loop': 'off',
      'no-return-assign': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/no-unnecessary-parameters': 'off'
    }
  }
]
