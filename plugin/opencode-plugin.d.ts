// The host module, as this plugin uses it.
//
// `@opencode/plugin` is supplied by the OpenCode runtime that loads the plugin; it is
// not a dependency of this tree, so there is no package to install and nothing here to
// compile against. This declaration states only what plugin/index.ts uses of it:
// `Plugin.define(spec)` returns the spec it was handed (an identity helper that types
// `setup`), and a spec carries an `id` and a `setup`.
//
// It is deliberately narrow: a member the shim starts using has to be added here, which
// is the reminder that this file is a claim about a host that is not in the repository.
// The checks stub the same shape (`{ loader: "object", exports: { Plugin: { define: (x) =>
// x } } }`), so identity is also what the executable evidence in this tree assumes.
declare module "@opencode/plugin" {
  export interface PluginSpec {
    readonly id: string
    setup(context: any): unknown
  }

  export const Plugin: {
    define<T extends PluginSpec>(spec: T): T
  }
}
