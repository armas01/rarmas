import { z } from 'zod';
import en from './content.json';
import es from './content.es.json';

const Text = z.string().min(1);
const Link = z.object({ label: Text, href: Text });

/** Which kind of effort a project is, drawn as a line on the mountain. */
const Line = z.enum(['ski', 'tennis', 'hike']);
const Effort = z.object({ label: Text, body: Text });

const Meta = z.object({ title: Text, description: Text });
/** A photo still to come: `note` says which one, and shows only in the preview with frames. */
const Photo = z.object({ src: Text.nullable(), alt: Text, note: Text });
const Hero = z.object({
  headline: Text,
  lede: Text,
  primary: Link,
  secondary: Link,
  starsLabel: Text,
  stars: z.array(Link).length(3),
  // src: a photo, or a silent .mp4 with its still image as poster. null leaves the drawn sky.
  media: Photo.extend({ poster: Text.nullable() }),
});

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
    // Without an event: morning, afternoon, evening
    hello: z.array(Text).length(3),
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
    airdropHint: Text,
    close: Text,
    message: Text.refine((v) => v.includes('{event}')),
    messageNoEvent: Text,
    flip: Text,
    flipBack: Text,
    cv: Text,
    qrHint: Text,
    // The side a visitor finds when turning the card over
    askTitle: Text,
    asks: z.array(Text).length(3),
    turn: Text,
    // After the contact file is handed over
    saved: Text,
    sayHi: Text,
  }),
  strategy: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    hint: Text, // how to interact with the lens
    aperture: Text,
    chartAlt: Text,
    // source: whose idea the step is
    steps: z.array(z.object({ title: Text, body: Text, source: Text })).length(3),
    sourcesLabel: Text,
    sources: z.array(Link).min(1),
  }),
  agents: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    hint: Text,
    hub: Text,
    sources: z.array(Text).length(6),
    // links: indexes into `sources`, the stars this question joins to the hub
    questions: z
      .array(z.object({ ask: Text, answer: Text, links: z.array(z.number().int().min(0).max(5)).min(2) }))
      .length(3),
    act: z.object({ eyebrow: Text, title: Text, body: Text, hint: Text, grip: Text, release: Text }),
  }),
  path: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    hint: Text,
    stops: z.array(z.object({ date: Text, title: Text, org: Text, body: Text, photo: Photo.optional() })).length(7),
  }),
  linkedin: z.object({ eyebrow: Text, title: Text, cta: Text, prev: Text, next: Text }),
  projects: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    hint: Text,
    labels: z.object({ private: Text, open: Text, visit: Text }),
    lines: z.object({ ski: Effort, tennis: Effort, hike: Effort }),
    items: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z0-9-]{1,40}$/),
          name: Text,
          summary: Text,
          status: Text,
          href: Text.nullable(),
          ownerHref: Text.nullable(),
          line: Line,
          // src: a path under public/. Until there is a photo, the card shows its drawing.
          photo: z.object({ src: Text, alt: Text }).nullable(),
          note: Text.optional(),
        }),
      )
      .min(4),
  }),
  gallery: z.object({
    eyebrow: Text,
    title: Text,
    body: Text,
    expand: Text,
    close: Text,
    cta: Link,
    photos: z
      .array(
        z.object({
          drawing: z.enum(['sky', 'road', 'summit', 'ski', 'tennis', 'workbench']),
          caption: Text,
          // Describes what is shown: update it together with src.
          alt: Text,
          // A path under public/ (e.g. "/photos/andes.jpg"); null shows the drawing.
          src: Text.nullable(),
          note: Text,
        }),
      )
      .length(6),
  }),
  privacy: z.object({
    title: Text,
    intro: Text,
    sections: z.array(z.object({ title: Text, body: Text })).min(1),
    forget: z.object({ title: Text, body: Text, button: Text, none: Text, done: Text, failed: Text }),
  }),
  ui: z.object({
    visitor: z.object({
      aria: Text,
      text: Text,
      accept: Text,
      review: Text,
      necessary: Text,
      necessaryBody: Text,
      analytics: Text,
      analyticsBody: Text,
      off: Text,
      saveChoice: Text,
      saved: Text,
      preferences: Text,
      close: Text,
      privacy: Text,
      nameTitle: Text,
      nameLabel: Text,
      save: Text,
      thanks: Text,
      failed: Text,
    }),
    skip: Text,
    scrollNext: Text,
    menu: Text,
    readOnLinkedIn: Text,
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
export type Line = z.infer<typeof Line>;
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
