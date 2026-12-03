# Discriminated Location Option

Refs flowscripter/pluggable-io-framework#18

## Problem

Prompting for a location in `flowscripter-io-cli` is awkward and lets incomplete values through. The CLI builds each location as a complex option with a `protocol` property and one optional group per installed protocol. When prompted, the user is asked `Specify location.<proto>?` for every protocol, including ones they did not choose, and can decline the group for the protocol they did choose. The command then fails with a raw Zod error (`url: expected string, received undefined`).

Three further gaps make it worse:

- The prompter never runs a complex option's `validate` on prompted values, and the runner executes the prompted values without validating them again. A bad prompted value reaches the command and fails there with raw Zod issues instead of the normal invalid-argument message.
- `zodToComplexOption` drops Zod defaults, so `path` (default `/`) shows as "Optional, press Enter to skip". The prompter also skips any optional property that has a default, so passing the default through alone would hide `path` entirely.
- The location option doesn't know which target kinds a command accepts. `hash` needs a single entry, but `filename` is optional and `pattern` is offered, so the user can build a location `hash` rejects (including the "filename and pattern are mutually exclusive" error).

Nick chose option 1 from the [design question](https://github.com/flowscripter/pluggable-io-framework/issues/18#issuecomment-7387823252): a discriminated complex option, where one property picks exactly one group.

## Acceptance criteria

Discriminated complex option (dynamic-cli-framework-api, dynamic-cli-framework):

1. `ComplexOption` has an optional `discriminator` naming one of its properties. That property has `allowableValues`, and each allowable value names a nested complex property (a group) of the same option. A declaration that breaks this (missing property, no `allowableValues`, a value with no matching group) is rejected when the command is registered, with an error naming the option.
2. When a discriminated option is prompted, the discriminator is asked first, then the fields of the matching group only, with that group's own required and optional fields. No `Specify <option>.<group>?` question is asked for any group, and no other group's fields are asked.
3. On the command line, the group matching the discriminator value is required: omitting it, or omitting one of its required fields, is an invalid-argument error naming the missing field.
4. On the command line, a value for any group other than the one the discriminator selects is an invalid-argument error naming that group.
5. Help output shows a discriminated option's groups as "one of", each labelled with the discriminator value that selects it.
6. A complex option without `discriminator` behaves exactly as today (existing tests pass unchanged).

Validation of prompted values (dynamic-cli-framework):

7. Values gathered by prompting go through the same validation as command-line values, including every property's and the complex option's own `validate`, before the command runs.
8. A prompted value that fails validation is reported in the same invalid-argument form as a command-line value that fails it, and the command does not run. For example, a prompted `https` location whose `url` fails the provider's `locationSchema` produces an invalid-argument message, not a raw Zod issue list.

Defaults at the prompt (dynamic-cli-framework, flowscripter-io-cli):

9. An optional property with a `defaultValue` is prompted, shows the default, and pressing Enter accepts the default.
10. `zodToComplexOption` sets `defaultValue` from a Zod `.default(...)`, so the `file` location's `path` prompts as `path` with default `/` rather than "Optional, press Enter to skip".

Target kinds per command (flowscripter-io-cli):

11. `createLocationOption` uses `protocol` as the discriminator: running `flowscripter-io-cli hash` with the `file` and `http` plugins installed and choosing `https` asks for `url` and nothing else, and choosing `file` asks for the `file` fields only.
12. `createLocationOption` takes the target kinds the command accepts and shapes each protocol group from them:
    - `hash` (entry only): `filename` is required and `pattern` is not offered, at the prompt or on the command line.
    - `delete`, `get-properties`, `set-properties` (entry or container): `pattern` is not offered, `filename` stays optional.
    - `list` and the `copy`/`move` source (entry, container or pattern): `path`, `filename` and `pattern` are offered as today.
    - `copy`/`move` destination (entry or container) (proposed): `pattern` is not offered, `filename` stays optional, matching the framework's rejection of a pattern destination.
13. A protocol group with only `url` (http/https, always an entry) is unchanged by the target kinds.
14. In a real terminal, `flowscripter-io-cli hash` with only the `file` plugin installed, answering `file`, then `path` and `filename`, prints the file's sha256 without asking `Specify location.file?` or `pattern`.

Convention (pluggable-io-framework-api):

15. The `IOProviderFactory.locationSchema` docs state the field-name convention the CLI relies on: `path` for the container path, `filename` for a single entry, `pattern` for a glob, and that a location schema without these (such as one with only `url`) always addresses an entry.

## Non-goals

- General dependent options, where `isOptional` or allowable values depend on other values (option 2 in the design question).
- General cardinality groups ("x..y of N", option 3).
- Expanding `~` or environment variables in prompted paths.
- Changing the location schemas of the `file`, `s3` or `http` plugins, or the `LocationTarget` model.
- Changing how string (non-structured) locations are parsed in `ProviderRegistry`.

## Affected repos

From the repo graph (`repos-graph.py --print`):

- **dynamic-cli-framework-api**: adds `discriminator` to `ComplexOption` (a `feat`, additive). Its dependents `example-cli`, `example-cli-plugin` and `plugin-api` need only the routine version bump, since the field is optional.
- **dynamic-cli-framework**: parsing, prompting, help and registration checks for discriminated options; validation of prompted values; prompting optional properties that have a default. Its dependents `example-cli` and `example-cli-plugin` need only the bump.
- **flowscripter-io-cli**: depends on both of the above. `createLocationOption` uses the discriminator and per-command target kinds, and `zodToComplexOption` passes defaults through. This is the end product where the change is verified.
- **pluggable-io-framework-api**: documentation only, on `IOProviderFactory.locationSchema` (AC 15). Its many dependents are unaffected.
- **pluggable-io-framework** (this repo): holds the spec and plan only; no code change.
- **io-plugin-filesystem**, **io-plugin-s3**, **io-plugin-http**: no change. Their location schemas already follow the convention in AC 15.

## Open questions

1. **Copy/move destination.** The issue discussion named the target kinds for `hash`, `delete`, `get-properties`, `set-properties`, `list` and the copy/move source, but not the destination. Recommended: entry or container, so `pattern` is not offered (AC 12, marked proposed), because `copyMove.ts` already rejects a pattern destination.
2. **Only one protocol installed.** The discriminator then has a single allowable value. Recommended: keep asking the discriminator (one-item choice) so the prompt flow is the same with one plugin or several; auto-selecting can be a later change.
