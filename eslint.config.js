import tseslint from 'typescript-eslint';
import astro from 'eslint-plugin-astro';

export default [
  { ignores: ['public/saldo/', 'dist', '.astro', 'node_modules'] },
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
];
