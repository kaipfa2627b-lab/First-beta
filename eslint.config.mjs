import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'android-apks/**/*', 'node_modules/**/*', 'uploads/**/*', 'aaa/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
