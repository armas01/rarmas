// Shape the old chapter drawings expect. Goes away with the last of them.
export interface Chapter {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  hint: string;
  labels: Record<string, string>;
  cta: { label: string; href: string } | null;
  photos: { src: string | null; alt: string; caption: string }[];
}
