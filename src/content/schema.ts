import { z } from 'zod';
import en from './content.json';
import es from './content.es.json';

const Text = z.string().min(1);
const Link = z.object({ label: Text, href: Text });

const Slot = z.object({ src: Text.nullable(), alt: Text, caption: z.string() });
const ChapterId = z.enum(['astronomy', 'photography', 'motorcycling', 'robotics', 'adventure']);

const Meta = z.object({ title: Text, description: Text });
const Hero = z.object({ eyebrow: Text, headline: Text, lede: Text, primary: Link, secondary: Link });

export const ContentSchema = z.object({
  meta: Meta,
  cardMeta: Meta,
  nav: z.object({
    // short: label used on phones, where the full labels don't fit
    views: z.array(Link.extend({ short: Text })).length(2),
    links: z.array(Link).min(1),
    cta: Link,
  }),
  hero: Hero,
  card: z.object({
    name: Text,
    role: Text,
    org: Text,
    tagline: Text,
    location: Text,
    // {event} is replaced with the sanitized ?met= query value
    greeting: Text.refine((v) => v.includes('{event}')),
    save: Text,
    share: Text,
    shareTitle: Text,
    eventLabel: Text,
    eventPlaceholder: Text,
    previewLabel: Text,
    more: Text,
    previewNone: Text,
    ownerNote: Text,
    ownerExit: Text,
    copy: Text,
    copied: Text,
    copyFailed: Text,
    whatsapp: Text,
    showEventQr: Text,
    close: Text,
    message: Text.refine((v) => v.includes('{event}')),
    messageNoEvent: Text,
    flip: Text,
    flipBack: Text,
    cv: Text,
    qrHint: Text,
  }),
  stats: z.array(z.object({ value: z.number(), suffix: z.string(), label: Text })).length(4),
  about: z.object({
    eyebrow: Text,
    body: Text,
    // src: a path under public/ (e.g. "/me.jpg"); null renders a placeholder frame.
    portrait: z.object({ src: Text.nullable(), alt: Text }),
  }),
  work: z.object({
    eyebrow: Text,
    title: Text,
    projects: z.array(z.object({ tag: Text, title: Text, summary: Text, href: Text, cta: Text })).length(3),
  }),
  agents: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    left: z.object({ title: Text, body: Text }),
    hub: z.object({ title: Text, body: Text }),
    sources: z.array(Text).min(3),
    points: z.array(z.object({ title: Text, body: Text })).length(3),
  }),
  timeline: z.object({
    eyebrow: Text,
    title: Text,
    entries: z.array(z.object({ date: Text, role: Text, org: Text, body: Text })).length(4),
  }),
  linkedin: z.object({ eyebrow: Text, title: Text, cta: Text }),
  // Photo src: a path under public/ (e.g. "/photos/andes.jpg"); null renders a placeholder frame.
  beyond: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    chapters: z
      .array(
        z.object({
          id: ChapterId,
          eyebrow: Text,
          title: Text,
          body: Text,
          hint: Text, // how to interact with the visual
          labels: z.record(z.string(), Text), // visual-specific strings
          cta: Link.nullable(),
          photos: z.array(Slot).min(2),
        }),
      )
      .length(5),
  }),
  projects: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    labels: z.object({ private: Text, open: Text, visit: Text }),
    items: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z0-9-]{1,40}$/),
          name: Text,
          summary: Text,
          status: Text,
          href: Text.nullable(),
          ownerHref: Text.nullable(),
          image: Slot,
        }),
      )
      .min(4),
  }),
  privacy: z.object({
    title: Text,
    intro: Text,
    sections: z.array(z.object({ title: Text, body: Text })).min(1),
  }),
  ui: z.object({
    skip: Text,
    scrollNext: Text,
    menu: Text,
    photoSoon: Text,
    readOnLinkedIn: Text,
    postsSoon: Text,
    mainNav: Text,
    viewNav: Text,
    langSwitch: Text,
    langShort: Text,
    cardAria: Text,
    qrAria: Text,
    moreAboutMe: Text,
    proSite: Text,
    account: Text,
    privacy: Text,
    printQr: Text,
    linkToShare: Text,
    downloadCv: Text,
    accountFailed: Text,
    emailMenu: z.object({
      title: Text,
      mailApp: Text,
      gmail: Text,
      outlook: Text,
      copy: Text,
      copied: Text,
      copyFailed: Text,
      close: Text,
    }),
  }),
  contact: z.object({ eyebrow: Text, headline: Text, cta: Link, footerNote: Text }),
});

export type Content = z.infer<typeof ContentSchema>;
export const locales = ['en', 'es'] as const;
export type Locale = (typeof locales)[number];

const byLocale: Record<Locale, Content> = { en: ContentSchema.parse(en), es: ContentSchema.parse(es) };

/** Content for a locale (Astro.currentLocale); English is the default. */
export function getContent(locale?: string): Content {
  return locale === 'es' ? byLocale.es : byLocale.en;
}
export const content: Content = byLocale.en;

/** The same page in the other language: /card/ ⇄ /es/card/. */
export function otherLocalePath(pathname: string, locale?: string): string {
  if (locale === 'es') return pathname.replace(/^\/es(?=\/|$)/, '') || '/';
  return `/es${pathname === '/' ? '/' : pathname}`;
}
