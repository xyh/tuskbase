import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import unusedImports from 'eslint-plugin-unused-imports';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
    {
        ignores: ['dist/**', 'node_modules/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    react.configs.flat.recommended,
    react.configs.flat['jsx-runtime'],
    {
        files: ['**/*.{js,mjs,cjs,ts,tsx}'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: {
                ...globals.browser,
                ...globals.node,
            },
        },
        plugins: {
            '@stylistic': stylistic,
            'react-hooks': reactHooks,
            'unused-imports': unusedImports,
            'simple-import-sort': simpleImportSort,
        },
        settings: {
            react: {
                version: 'detect',
            },
        },
        rules: {
            // React Hooks检查
            ...reactHooks.configs.recommended.rules,

            // Airbnb核心常规质量规则
            'camelcase': ['warn'],
            'dot-notation': ['error', { allowPattern: '^[a-z]+(_[a-z]+)+$' }],
            'eqeqeq': ['error', 'always'],
            'func-names': ['error', 'as-needed'],
            'no-var': ['error'],
            'prefer-const': ['error'],

            // 格式规范（对齐参考项目4空格、单引号、多行尾逗号、单行180）
            '@stylistic/comma-dangle': ['error', 'always-multiline'],
            '@stylistic/eol-last': ['error', 'always'],
            '@stylistic/indent': ['error', 4, { SwitchCase: 1 }],
            '@stylistic/jsx-indent-props': ['error', 4],
            '@stylistic/linebreak-style': ['error', 'unix'],
            '@stylistic/max-len': ['error', { code: 180, ignoreUrls: true }],
            '@stylistic/no-trailing-spaces': ['error'],
            '@stylistic/quote-props': ['error', 'consistent'],
            '@stylistic/quotes': ['error', 'single'],
            '@stylistic/semi': ['error', 'always'],

            // 导入清理与四组排序
            '@typescript-eslint/no-unused-vars': ['off'],
            'unused-imports/no-unused-imports': ['error'],
            'unused-imports/no-unused-vars': [
                'warn',
                {
                    vars: 'all',
                    varsIgnorePattern: '^_',
                    args: 'after-used',
                    argsIgnorePattern: '^_',
                },
            ],
            'simple-import-sort/imports': [
                'error',
                {
                    groups: [
                        ['^react$'],
                        ['^\\u0000', '^@?\\w'],
                        ['^\\u0000.*@/.*$', '^@/.*$'],
                        ['^\\u0000\\..*', '^\\.'],
                    ],
                },
            ],

            // React与TypeScript实用规则
            'react/jsx-filename-extension': ['error', { extensions: ['.js', '.jsx', '.ts', '.tsx'] }],
            'react/jsx-props-no-spreading': ['off'],
            'react/no-array-index-key': ['off'],
            'react/prop-types': ['off'],
            'react/require-default-props': ['off'],
            '@typescript-eslint/no-empty-function': ['off'],
            '@typescript-eslint/no-explicit-any': ['off'],
            '@typescript-eslint/ban-ts-comment': [
                'warn',
                { 'ts-expect-error': 'allow-with-description', 'minimumDescriptionLength': 2 },
            ],
        },
    },
    {
        files: ['**/*.cjs'],
        languageOptions: {
            sourceType: 'commonjs',
        },
    },
];
