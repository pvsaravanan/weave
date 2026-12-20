export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      1,
      'always',
      ['app', 'editor', 'canvas', 'databases', 'model', 'storage', 'sync', 'ui', 'infra', 'docs', 'deps', 'release'],
    ],
    'subject-case': [2, 'always', 'lower-case'],
    'header-max-length': [2, 'always', 72],
  },
};
