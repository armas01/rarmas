// Writes the invented mailbox the browser tests use.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { py, root } from './python.mjs';

const text = py.runPython('import make_mailbox; make_mailbox.make()');
await writeFile(join(root, 'tests/mailbox.json'), text + '\n');
console.log(`${JSON.parse(text).messages.length} invented emails`);
