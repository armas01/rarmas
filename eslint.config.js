import tseslint from 'typescript-eslint';
import astro from 'eslint-plugin-astro';

export default [
  { ignores: ['public/saldo/', 'dist', '.astro', 'node_modules'] },
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    // Plain JavaScript has no type checker to catch a name that does not exist.
    files: ['saldo/app/*.js'],
    rules: { 'no-undef': 'error' },
    languageOptions: {
      globals: Object.fromEntries(
        (
          'window document location history navigator localStorage indexedDB crypto caches fetch console self google confirm ' +
          'setTimeout clearTimeout structuredClone queueMicrotask atob btoa matchMedia innerWidth ' +
          'DOMException performance URL URLSearchParams Blob Worker BroadcastChannel AbortController AbortSignal TextEncoder TextDecoder FormData Response'
        )
          .split(' ')
          .map((name) => [name, 'readonly']),
      ),
    },
  },
];
