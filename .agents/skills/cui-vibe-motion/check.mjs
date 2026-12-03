import { readFile } from 'node:fs/promises';
import { parseMotionDocument } from '../../../packages/motion-ir/src/index.ts';
import { serializeRecipe } from '../../../packages/site-motion/src/transport/transition-recipe.ts';

try {
  const [kind, file] = process.argv.slice(2);
  if (!file || !['ir', 'transfer'].includes(kind)) throw new Error('Usage: check.mjs <ir|transfer> <asset.json>');
  const text = await readFile(file, 'utf8');
  console.log(kind === 'ir' ? JSON.stringify(parseMotionDocument(text), null, 2) : serializeRecipe(text));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
