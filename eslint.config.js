import globals from 'globals';

export default [
  { ignores: ['node_modules/**', '_site/**'] },
  {
    files: ['src/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.browser },
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': ['error',
        { object: 'document', property: 'write', message: 'Use h() from ui/h.js.' },
        { property: 'innerHTML', message: 'No innerHTML: use h() / textContent.' },
        { property: 'outerHTML', message: 'No outerHTML: use h() / textContent.' },
        { property: 'insertAdjacentHTML', message: 'No insertAdjacentHTML.' }],
      'no-unused-vars': 'error',
    },
  },
  {
    // The engine must be pure and deterministic and run in a browser, a worker and Node.
    files: ['src/engine/**/*.js'],
    languageOptions: { globals: { ...globals.es2021 } },
    rules: {
      'no-restricted-globals': ['error',
        { name: 'window', message: 'Engine is DOM-free.' },
        { name: 'document', message: 'Engine is DOM-free.' },
        { name: 'localStorage', message: 'Engine is DOM-free.' },
        { name: 'Date', message: 'Engine must not read the clock (use the in-game calendar).' },
        { name: 'performance', message: 'Engine must not read the clock.' }],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'Use the keyed PRNG.' },
        { object: 'Date', property: 'now', message: 'Engine must not read the clock.' }],
    },
  },
  {
    files: ['server/**/*.mjs', 'tools/**/*.mjs', 'tests/**/*.mjs', 'tests/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: globals.node },
    rules: { 'no-unused-vars': 'error' },
  },
];
