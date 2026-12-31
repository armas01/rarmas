import data from './ai-designing.json';
import type { Group, Item, Locale } from '../scripts/ai-designing/library';

export { filterItems, progress, GROUPS } from '../scripts/ai-designing/library';
export type { CheckState, Group, Item, Locale } from '../scripts/ai-designing/library';

export const items = data as Item[];

interface Ui {
  title: string;
  pageTitle: string;
  description: string;
  eyebrow: string;
  intro: string;
  total: string;
  toolbar: string;
  search: string;
  placeholder: string;
  filter: string;
  all: string;
  countAll: string;
  countSome: string;
  empty: string;
  clear: string;
  groups: Record<Group, { name: string; note: string }>;
}

export const ui: Record<Locale, Ui> = {
  en: {
    title: 'AI Designing',
    pageTitle: 'AI Designing · Rodo Armas',
    description:
      'My working library for building with AI: design principles with live demos, safety checks, hack tests, domain setup and the engineering must-dos.',
    eyebrow: 'My design library',
    intro:
      'What I check when I build with AI: how it should look and move, how it gets broken, and what has to be in place before it ships.',
    total: 'entries',
    toolbar: 'Search and filter',
    search: 'Search the library',
    placeholder: 'Try “payment” or “backup”',
    filter: 'Filter by group',
    all: 'All',
    countAll: '{total} entries',
    countSome: '{n} of {total} entries',
    empty: 'Nothing matches that search.',
    clear: 'Clear',
    groups: {
      principles: {
        name: 'Principles and motion',
        note: 'What makes an interface read well and feel alive. Sixteen of them you can try.',
      },
      safety: { name: 'Safety', note: 'Small legal and privacy traps that are cheap to avoid.' },
      hacks: {
        name: 'Hack validation',
        note: 'Attacks to try on your own app, never on anyone else’s, and what has to happen.',
      },
      domains: { name: 'Domains', note: 'Where the site, the product and each kind of email should live.' },
      must: { name: 'Must-do', note: 'What a project needs before real people depend on it.' },
    },
  },
  es: {
    title: 'AI Designing',
    pageTitle: 'AI Designing · Rodo Armas',
    description:
      'Mi biblioteca para construir con IA: principios de diseño con demos, resguardos, pruebas de hackeo, dominios y lo imprescindible de ingeniería.',
    eyebrow: 'Mi biblioteca de diseño',
    intro:
      'Lo que reviso cuando construyo con IA: cómo debe verse y moverse, por dónde se rompe y qué tiene que estar listo antes de publicar.',
    total: 'fichas',
    toolbar: 'Buscar y filtrar',
    search: 'Buscar en la biblioteca',
    placeholder: 'Prueba «pago» o «respaldo»',
    filter: 'Filtrar por grupo',
    all: 'Todo',
    countAll: '{total} fichas',
    countSome: '{n} de {total} fichas',
    empty: 'Nada coincide con esa búsqueda.',
    clear: 'Limpiar',
    groups: {
      principles: {
        name: 'Principios y movimiento',
        note: 'Lo que hace que una interfaz se lea bien y se sienta viva. Dieciséis se pueden probar.',
      },
      safety: { name: 'Resguardos', note: 'Trampas legales y de privacidad que cuesta poco evitar.' },
      hacks: {
        name: 'Pruebas de hackeo',
        note: 'Ataques para probar en tu propia app, nunca en la de otros, y lo que debe pasar.',
      },
      domains: { name: 'Dominios', note: 'Dónde deben vivir el sitio, el producto y cada tipo de correo.' },
      must: {
        name: 'Imprescindibles',
        note: 'Lo que un proyecto necesita antes de que la gente dependa de él.',
      },
    },
  },
};
