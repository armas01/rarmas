# The journey: Professional page redesign

Approved by Rodo in chat on 2026-12-31.

## Why

The page told its story twice: career sections in plain text, then the best visuals in a separate hobbies
section. Rodo wants his interests to run through the professional story, with a background in harmony with
them, and an opening that says something.

## What it is

One trip from night to sunrise. Each interest explains a part of the work.

| Part         | Visual                         | Message                                                                 |
| ------------ | ------------------------------ | ----------------------------------------------------------------------- |
| Opening      | Night sky, three linked stars  | Strategy, Agentic AI, Projects                                          |
| Strategy     | Camera lens over a chart       | Framing is deciding what to leave out                                   |
| Agentic AI   | Constellations, then robot arm | Agents connect scattered knowledge, then act on it                      |
| Path         | Motorcycle road                | The timeline, one road sign per milestone                               |
| Projects     | Ski, tennis, hike              | Fast (Lucas), back and forth (AI Designing, Macropad), long (Agricultura, Saldo) |
| Off the clock| Photos                         | One gallery, then contact at sunrise                                    |

- **Background:** one landscape behind the whole page. Its light moves blue, violet, cyan, orange, green, dawn.
  The white Projects section goes. Text stays light on dark to the end: dawn is a band at the horizon.
- **Opening:** replaces the old hero, the numbers row and About.
  "I plan the route, then build the machine." / "I'm Rodo, a strategy analyst at Uber Eats and an engineer from
  Santiago. I work out where to go, then build the AI agents that help get there."
- **Moves:** the national #1 score, top 1% and teaching years go to the Path.
- **Goes:** the bench-press spotter, everywhere on the page.
- **Photos:** drawings fill the slots until there are photos.
- **Saldo:** a public project card that links to `/saldo/`.

## Constraints

- No company figures and no phone number in pages, source, docs or tests. Only the CV file has them.
- English and Spanish say the same thing.
- 60 KB gzip of initial JS per page. Scenes load when they are near.
- Scrolling only animates `transform` and `opacity`. No colour or blur is animated on scroll.
- Everything readable without JavaScript, by keyboard, and at 320 px. Text contrast at least 4.5:1.
- `/life/` links and the old `#` addresses still land somewhere sensible.

## Approaches

1. Change only the background. Quick, but the interests stay apart from the work.
2. **The journey** (chosen). The interests carry the message; the drawings already exist.
3. A 3D world. Striking, but heavy on phones and far over the page limit.

## Builder's calls

- The background is a stack of still gradients that cross-fade, so scrolling never repaints the screen.
- A small rider crosses the nearest ridge as the page scrolls, so the background shows how far along you are.
- Charts in Strategy are illustrative and say so to screen readers. They hold no real data.
