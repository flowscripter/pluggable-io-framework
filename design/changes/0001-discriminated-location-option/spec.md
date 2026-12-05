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

1. `ComplexOption` has an optional `discriminator` naming one of its properties. That property has `allowableValues`, and each allowable value names another property of the same option (a group). A group may be a simple single-value property (for example a `string` or `number`) or a nested complex property. A declaration that breaks this (missing property, no `allowableValues`, a value with no matching group) is rejected when the command is registered, with an error naming the option. An empty `allowableValues` list is a valid declaration, so a CLI whose values come from plugins still starts when none are installed.
2. When a discriminated option is prompted, the discriminator is asked first, then the matching group only: a simple group is asked as one value, and a complex group is asked with its own required and optional fields. No `Specify <option>.<group>?` question is asked for any group, and no other group is asked.
3. On the command line, the group matching the discriminator value is required: omitting it, or omitting one of its required fields, is an invalid-argument error naming the missing field.
4. On the command line, the discriminator does not have to come first. The option's arguments are accepted in any order, so `--location.file.filename=a.txt --location.protocol=file` and `--location.protocol=file --location.file.filename=a.txt` parse to the same value.
5. On the command line, a value for any group other than the one the discriminator selects is an invalid-argument error naming that group.
6. Help output shows a discriminated option's groups as "one of", each labelled with the discriminator value that selects it.
7. A complex option without `discriminator` behaves exactly as today (existing tests pass unchanged).
8. (proposed) When the discriminator's `allowableValues` is empty, prompting the option asks nothing and reports an invalid-argument error saying the option has no available values; on the command line any discriminator value is an invalid-argument error. In both cases the command does not run.

Validation of prompted values (dynamic-cli-framework):

9. Values gathered by prompting go through the same validation as command-line values, including every property's and the complex option's own `validate`, before the command runs.
10. A prompted value that fails validation is reported in the same invalid-argument form as a command-line value that fails it, and the command does not run. For example, a prompted `https` location whose `url` fails the provider's `locationSchema` produces an invalid-argument message, not a raw Zod issue list.

Defaults at the prompt (dynamic-cli-framework, flowscripter-io-cli):

11. An optional property with a `defaultValue` is prompted, shows the default, and pressing Enter accepts the default.
12. `zodToComplexOption` sets `defaultValue` from a Zod `.default(...)`, so the `file` location's `path` prompts as `path` with default `/` rather than "Optional, press Enter to skip".

Target kinds per command (flowscripter-io-cli):

13. `createLocationOption` uses `protocol` as the discriminator: running `flowscripter-io-cli hash` with the `file` and `http` plugins installed and choosing `https` asks for `url` and nothing else, and choosing `file` asks for the `file` fields only.
14. `createLocationOption` takes the target kinds the command accepts and shapes each protocol group from them:
    - `hash` (entry only): `filename` is required and `pattern` is not offered, at the prompt or on the command line.
    - `delete`, `get-properties`, `set-properties` (entry or container): `pattern` is not offered, `filename` stays optional.
    - `list` and the `copy`/`move` source (entry, container or pattern): `path`, `filename` and `pattern` are offered as today.
    - `copy`/`move` destination (entry or container): `pattern` is not offered, `filename` stays optional, matching the framework's rejection of a pattern destination.
15. A protocol group with only `url` (http/https, always an entry) is unchanged by the target kinds.
16. In a real terminal, `flowscripter-io-cli hash` with only the `file` plugin installed, answering `file` (the discriminator is still asked as a one-item choice), then `path` and `filename`, prints the file's sha256 without asking `Specify location.file?` or `pattern`.
17. (proposed) With no provider plugin installed, `flowscripter-io-cli hash` (and every other command taking a location) exits non-zero without prompting, with an error that says no IO provider plugin is installed and names `flowscripter-io-cli plugin:add`. `--help` and `plugin:add` still work.

Convention (pluggable-io-framework-api):

18. The `IOProviderFactory.locationSchema` docs state the field-name convention the CLI relies on: `path` for the container path, `filename` for a single entry, `pattern` for a glob, and that a location schema without these (such as one with only `url`) always addresses an entry.

Demonstration and functional tests (example-cli):

19. example-cli has a command (new, or an existing one such as `prompting` or `arg-parsing` extended) with a discriminated option that has at least one simple group and at least one complex group.
20. Its functional tests (`functional_tests/`, behave) cover, for both a simple and a complex group: prompting in a TTY (discriminator asked first, then only the chosen group), a full value given on the command line with the discriminator not first, and the invalid-argument errors from AC 3 and AC 5.

## Non-goals

- General dependent options, where `isOptional` or allowable values depend on other values (option 2 in the design question).
- General cardinality groups ("x..y of N", option 3).
- Expanding `~` or environment variables in prompted paths.
- Changing the location schemas of the `file`, `s3` or `http` plugins, or the `LocationTarget` model.
- Changing how string (non-structured) locations are parsed in `ProviderRegistry`.

## Affected repos

From the repo graph (`repos-graph.py --print`):

- **dynamic-cli-framework-api**: adds `discriminator` to `ComplexOption` (a `feat`, additive). Its dependents `example-cli-plugin` and `plugin-api` need only the routine version bump, since the field is optional; `example-cli` is covered below.
- **dynamic-cli-framework**: parsing, prompting, help and registration checks for discriminated options; validation of prompted values; prompting optional properties that have a default. `example-cli-plugin` needs only the bump.
- **flowscripter-io-cli**: depends on both framework repos. `createLocationOption` uses the discriminator and per-command target kinds, and `zodToComplexOption` passes defaults through. This is the end product where the change is verified.
- **example-cli**: depends on both framework repos and is the test bed for the framework. Gains the demo command and functional tests (AC 19, 20), so it is a `feat` here, not just a bump.
- **pluggable-io-framework-api**: documentation only, on `IOProviderFactory.locationSchema` (AC 18). Its many dependents are unaffected.
- **pluggable-io-framework** (this repo): holds the spec and plan only; no code change.
- **io-plugin-filesystem**, **io-plugin-s3**, **io-plugin-http**: no change. Their location schemas already follow the convention in AC 18.

## Decided

- **Copy/move destination:** entry or container, so `pattern` is not offered (AC 14). Agreed by Nick on the issue.
- **Only one protocol installed:** the discriminator is still asked as a one-item choice, so the prompt flow is the same with one plugin or several (AC 16). Auto-selecting can be a later change.
- **Group types:** a discriminated option's groups may be simple single-value properties or nested complex properties (AC 1, 2).
- **Argument order:** the discriminator need not come first on the command line (AC 4).

## Open questions

1. **No protocol installed.** Today `protocol` gets an empty `allowableValues` list and the prompt has nothing to offer. Recommended: the framework accepts the empty list at registration (AC 1) and reports an invalid-argument error instead of prompting (AC 8), and `flowscripter-io-cli` checks for an empty registry before prompting and says to run `plugin:add` (AC 17). Both are marked proposed.
