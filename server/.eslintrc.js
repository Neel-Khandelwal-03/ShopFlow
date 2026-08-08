module.exports = {
  env: {
    node: true,
    es2022: true,
    jest: true,
  },
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  extends: ['eslint:recommended'],
  rules: {
    // Enforce strict mode — important for production Node.js
    strict: ['error', 'global'],

    // Disallow console — use the Winston logger instead
    'no-console': ['warn', { allow: ['warn', 'error'] }],

    // Catch common bugs
    'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    'no-undef': 'error',
    'no-var': 'error',
    'prefer-const': 'error',

    // Async/await safety
    'no-return-await': 'error',
    'require-await': 'warn',

    // Code style
    eqeqeq: ['error', 'always'],
    curly: ['error', 'all'],
    semi: ['error', 'always'],
    quotes: ['warn', 'single', { avoidEscape: true }],
  },
  ignorePatterns: ['node_modules/', 'coverage/', 'dist/'],
};
