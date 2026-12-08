# @gpu-ui/motion-assets

Pure, in-memory [Motion IR](../../specs/motion-ir-contract.md) asset exchange. No filesystem, network, browser storage, renderer, animation execution, or global registry state.

```ts
import { MotionPresetRegistry, importMotion, exportMotion, migrateIR } from '@gpu-ui/motion-assets';

const { document, migrations } = importMotion(jsonText); // preserves explicit 1.0 / 1.1 / 1.2
const upgraded = importMotion(jsonText, { migrate: true }); // explicit 1.0 → 1.1
const sameUpgrade = migrateIR(document, { to: '1.1' });
const canonicalJSON = exportMotion(upgraded.document);

const registry = new MotionPresetRegistry();
registry.register(document); // also accepts JSON text
registry.register({ id: 'custom', name: 'Custom preset', tags: ['entrance'], document });
registry.register(document, { overwrite: true });
registry.get('custom');
registry.has('custom');
registry.list({ tag: 'entrance', query: 'custom' });
registry.delete('custom');
```

## Contract

- Every document passes the full `@gpu-ui/motion-ir` validator, plus duplicate-tag and strict JSON-data checks. Unknown envelope fields, accessors, malformed/non-JSON data, unsupported versions, prototype keys, sparse/extended arrays, and invalid options throw `AssetExchangeError`.
- Registry accepts a document, JSON text, or `{ id?, name?, tags?, document }`. Descriptor overrides affect only the preset descriptor, never the embedded IR identity/provenance. `document` may itself be JSON text. Missing descriptor values derive from the document.
- `register` returns `{ id, name, tags, document, canonicalJSON }`; all returned objects/arrays and nested documents are recursively frozen, with defensive copying of caller-owned data. Failed duplicate registration or validation does not mutate the Map. Overwrite requires `{ overwrite: true }`.
- `get` returns a descriptor or `undefined`; `has` / `delete` return booleans. `list` returns a frozen array sorted by ID using code-unit ordering; optional exact `tag` and case-insensitive substring `query` filters combine with AND. Query searches descriptor ID, name, and tags.
- `exportMotion(document, { canonical: true })` is the default. It sorts object keys recursively, preserves array order, uses two-space indentation, and adds no trailing newline. This is deterministic semantic JSON, **not** an RFC 8785 signature format. `{ canonical: false }` preserves input object insertion order. Exported UTF-8 bytes must fit the IR byte budget.
- `importMotion(json, { migrate: false })` returns `{ document, migrations: [] }` and never silently upgrades. All supported profiles (1.0, 1.1, 1.2) retain their explicit version. The input JSON byte budget is enforced before parsing.
- `migrateIR(document, { to: '1.1' })` and explicit import migration return `{ document, migrations }`. Migration clones validated 1.0 data, advances the version, appends `ir-migrated-from-1.0` once to metadata tags, validates again, and records a frozen `{ from, to, notes }` audit entry. Existing `source` (including absence), author, createdAt, identity, defaults, targets, keyframes and track ordering are preserved. Import migration preserves 1.1 and 1.2 inputs with no audit entry. Explicit downgrade from 1.2 to 1.1 throws. A full 64-tag set that lacks the marker fails rather than dropping tags.

The existing 1.0 profile already supports every structural field being migrated (targets, selectors, tracks, composition, numeric properties, metadata and linear/preset easing). Version 1.1 additionally permits richer easing. Migration does not invent richer easing or reinterpret 1.0 tracks: it only widens the profile and records the migration tag.

## Tests

`pnpm exec vitest run packages/motion-assets/src/index.test.ts` covers deterministic round trips, strict validation, clone/freeze, overwrite/atomicity, descriptor filtering, explicit migration, provenance and migration tag budgets.
