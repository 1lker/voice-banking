/**
 * Bun preload for the conversation eval. Platform modules `import 'server-only'`
 * (a Next.js guard that throws outside a server bundle); map it to an empty
 * module so they load in a plain Bun process. Bun resolves the tsconfig '@/*'
 * alias natively.
 */
interface PluginBuilder {
  module(specifier: string, cb: () => { exports: Record<string, unknown>; loader: 'object' }): void;
}
const { Bun } = globalThis as unknown as {
  Bun: { plugin(p: { name: string; setup(b: PluginBuilder): void }): void };
};

Bun.plugin({
  name: 'server-only-stub',
  setup(b) {
    b.module('server-only', () => ({ exports: {}, loader: 'object' }));
  }
});
