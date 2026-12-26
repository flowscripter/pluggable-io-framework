# Plan: Discriminated Location Option

Refs flowscripter/pluggable-io-framework#18. Spec: [spec.md](spec.md).

Nick approved the spec on #52, including the proposed behaviour with no protocol installed (AC 8, AC 17).

Existing tickets #53 to #57 on this repo are the "Future" items split out of #18 (resume across restarts, packet schema registry, live transports, media stores, libfabric/NMOS). None of them covers the repos or changes below, so the work packages here duplicate nothing and those tickets stay as they are.

## Work packages

### WP1: dynamic-cli-framework-api - `discriminator` on `ComplexOption`

- Repo: `flowscripter/dynamic-cli-framework-api`
- Commit type: `feat` (minor release, additive)
- Blocked by: none
- Changes:
  - `src/argument/ComplexOption.ts`: add `readonly discriminator?: string`, with TSDoc stating the rules from AC 1 to AC 5 and AC 8: it names a property of this option that has `allowableValues`; each allowable value names another property (a group), which may be a simple option or a nested complex option; the selected group is required and the others must be absent; an empty `allowableValues` list is allowed; the discriminator can appear anywhere on the command line.
  - Update the `properties` TSDoc so it says groups of a discriminated option are validated by the discriminator rule rather than by their own `isOptional`.
  - No new `InvalidArgumentReason`: the missing group or field uses `MISSING_VALUE`, and a value for a group that isn't selected, or a discriminator with no available values, uses `ILLEGAL_VALUE` (WP2).
  - `README.md`: a short "Discriminated complex options" paragraph with an example.
- Acceptance criteria covered: 1 (the type and its contract). The behaviour of AC 1 to AC 8 is WP2.
- Tests to add: none (the repo has no tests; checks are `tsc --noEmit`, `bun lint`, `bun fmt --check` and `bun run build`). WP2's tests exercise the type.

### WP2: dynamic-cli-framework - parse, validate, prompt and help for discriminated options

- Repo: `flowscripter/dynamic-cli-framework`
- Commit type: `feat` (minor release)
- Blocked by: WP1
- Changes:
  - `package.json`: `@flowscripter/dynamic-cli-framework-api` to the WP1 release.
  - `src/runtime/command/CommandValidator.ts`, `#validateComplexOption`: when `discriminator` is set, reject (error naming the option) a discriminator that names no property, a discriminator property without `allowableValues` or that is itself complex, an allowable value with no property of that name, and a group that is also the discriminator. An empty `allowableValues` list passes (AC 1).
  - `src/runtime/values/subCommandValuePopulation.ts`: no ordering change is needed, because properties are populated into the object in whatever order they appear and checked afterwards. Add tests that prove it (AC 4).
  - `src/runtime/values/argumentValueValidation.ts`, `validateObjectValue`: for a discriminated option, validate the discriminator property first; then treat the selected group as required (missing group or missing required field is `MISSING_VALUE` naming the field, AC 3), report any value for another group as `ILLEGAL_VALUE` naming that group (AC 5), skip the unselected groups, and with an empty `allowableValues` report `ILLEGAL_VALUE` saying the option has no available values (AC 8). Options without `discriminator` keep the current loop (AC 7).
  - `src/service/argumentPrompter/DefaultArgumentPrompterService.ts`, `#promptForComplexOption`: for a discriminated option, prompt the discriminator first as a single select (still asked with one value, spec Decided), then only the selected group: a simple group through `#argumentToPrompt`, a complex group by recursion with no `Specify ...?` question (AC 2). With an empty `allowableValues`, ask nothing and return a `ILLEGAL_VALUE` invalid argument so the command does not run (AC 8). For every complex option, an optional property with a `defaultValue` is prompted with `defaultOption` set to the default instead of being skipped, so Enter accepts it (AC 11).
  - `src/runtime/runner.ts`: after `attemptPromptForMissingArguments` returns values, run them through the same `validateOptionValue`/`validatePositionalValue` and `runCustomValidation` path used for command-line values, and on failure print the normal parse error and return `RunState.PARSE_ERROR` without executing (AC 9, AC 10). This covers both call sites (sub-command and default command).
  - `src/util/helpHelper.ts`, `getOptionHelpEntry`: for a discriminated option, list the groups under a "one of" note, each labelled `when <discriminator>=<value>` (AC 6). Check `src/util/envVarHelper.ts` and the completion shell handlers still list the group paths unchanged.
  - `README/key-concepts.md`: document discriminated complex options, the argument order rule and the prompt flow. `README/implementation-details.md`: prompted values are validated like command-line values.
- Acceptance criteria covered: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11.
- Tests to add:
  - `tests/runtime/command/CommandValidator.test.ts`: each rejected declaration and the empty-list case (AC 1).
  - `tests/runtime/values/subCommandValuePopulation.test.ts` and `argumentValueValidation.test.ts`: discriminator first and last give the same value (AC 4); missing group, missing required field in the group, a value for another group, simple and complex groups (AC 3, 5); empty `allowableValues` (AC 8); the existing complex option tests unchanged (AC 7).
  - `tests/service/argumentPrompter/DefaultArgumentPrompterService.test.ts`: prompt order and the absence of `Specify` prompts for simple and complex groups (AC 2), empty list (AC 8), optional property with a default prompted with `defaultOption` (AC 11).
  - `tests/runtime/runner.test.ts`: a prompted value failing a property `validate` and a complex option `validate` gives `PARSE_ERROR`, the invalid-argument output and no execution (AC 9, 10).
  - `tests/command/MultiCommandCliHelpCommand.test.ts` and `SingleCommandCliHelpCommand.test.ts`: "one of" output (AC 6).

### WP3: pluggable-io-framework-api - location field-name convention

- Repo: `flowscripter/pluggable-io-framework-api`
- Commit type: `docs` (patch release)
- Blocked by: none
- Changes:
  - `src/provider/IOProviderFactory.ts`: extend the `locationSchema` TSDoc with the convention: `path` is the container path, `filename` a single entry, `pattern` a glob, and a schema without these fields (such as one with only `url`) always addresses an entry. Say that CLIs rely on these names to shape prompts per command.
  - `README.md`: one sentence in the provider section pointing to that convention.
- Acceptance criteria covered: 18.
- Tests to add: none (documentation only).

### WP4: flowscripter-io-cli - discriminated, target-aware location option

- Repo: `flowscripter/flowscripter-io-cli`
- Commit type: `feat` (minor release)
- Blocked by: WP1, WP2
- Changes:
  - `package.json`: `@flowscripter/dynamic-cli-framework` and `@flowscripter/dynamic-cli-framework-api` to the WP2 and WP1 releases (and `pluggable-io-framework-api` to the WP3 release if it is out by then; not required).
  - `src/util/zodToComplexOption.ts`, `unwrap`/`toOption`: carry a Zod `.default(...)` value through as `defaultValue` (AC 12).
  - `src/util/location/createLocationOption.ts`: add a `targetKinds` parameter (`ReadonlyArray<"entry" | "container" | "pattern">`); set `discriminator: "protocol"`; drop `isOptional` from the protocol groups; shape each group from `targetKinds` by field name (WP3 convention): without `pattern` in the kinds, drop the `pattern` property; with only `entry`, make `filename` required; leave groups without these fields (`url`) unchanged (AC 13, 14, 15). The existing `validate` against `locationSchema` stays, and now also runs on prompted values through WP2 (AC 10).
  - Callers pass their kinds: `hash.ts` `["entry"]`; `delete.ts`, `get-properties.ts`, `set-properties.ts` `["entry", "container"]`; `list.ts` and the `copy`/`move` source in `transferCommand.ts` all three; the `copy`/`move` destination `["entry", "container"]` (AC 14).
  - No provider installed (AC 17): when `registry.getProtocols()` is empty, `createLocationOption` marks the location option `isOptional`, so the framework neither prompts for it nor reports it missing, and each location command's `execute` first calls a new `requireProvider(registry)` in `src/util/` that throws `No IO provider plugin is installed. Install one with: flowscripter-io-cli plugin:add <package>`. A location given on the command line in that state is rejected by WP2's empty-list rule before `execute`. `--help` and `plugin:add` are unaffected.
  - `README.md`: the prompt flow per command (which fields each command asks for) and the no-plugin message. `.claude/CLAUDE.md`: the target kinds per command and the field-name convention.
- Acceptance criteria covered: 10 (in the CLI), 11 (in the CLI), 12, 13, 14, 15, 16, 17.
- Tests to add:
  - `tests/util/zodToComplexOption.test.ts`: defaults are passed through (AC 12).
  - `tests/util/location/createLocationOption.test.ts`: discriminator set, groups not optional, the shape for each kind set, the `url`-only group unchanged, and the empty registry (AC 13 to 15, 17).
  - `tests/commands/*.test.ts`: each command builds its location with the right kinds; `hash` rejects `--location.file.pattern` on the command line (AC 14).
  - `functional_tests/features/commands.feature`: `hash` with `--location.file.filename` before `--location.protocol=file` prints the digest; `hash` without `filename` is an invalid-argument error; with no plugin installed, `hash` exits non-zero with the `plugin:add` message (AC 3, 4, 14, 17).
  - AC 13 and AC 16 need a real terminal with the plugins installed: the Verify stage checks them on the released build.

### WP5: example-cli - discriminated option demo and functional tests

- Repo: `flowscripter/example-cli`
- Commit type: `feat` (minor release)
- Blocked by: WP1, WP2
- Changes:
  - `package.json`: both framework packages to the WP1 and WP2 releases.
  - `src/commands/arg-parsing.ts`: add a discriminated option `shape` with discriminator `kind` (`circle` | `rectangle`), a simple group `circle` (number, the radius) and a complex group `rectangle` (`width` required, `height` required, `label` optional with a default), and print the parsed value. Keeping it in `arg-parsing` means one command shows both the command-line and prompted forms; the option is optional so the existing `arg-parsing` scenario keeps passing.
  - `functional_tests/features/steps/executable.py`: add steps to launch without `--no-prompt` and answer prompts (`the executable is launched interactively with "{args}"`, `the user answers "{text}"`, `the user selects "{text}"`), using the existing pexpect wrapper. Run them with a temporary `HOME` holding the auto-upgrade answer, so the first-run upgrade prompt doesn't appear.
  - `functional_tests/features/discriminated.feature` (new): for the simple group and the complex group, the TTY prompt order (discriminator first, then only that group, AC 2); the full value on the command line with the discriminator last (AC 4); the missing group or field error (AC 3) and the other-group error (AC 5).
  - `README.md`: list the new option in the `arg-parsing` command description. `.claude/CLAUDE.md`: the interactive steps and the temp `HOME`.
- Acceptance criteria covered: 19, 20.
- Tests to add: the feature above; `tests/cli_test.ts` unchanged.

## Cross-repo testing

No repo here publishes a prerelease channel: every release workflow runs semantic-release on `main` only, so there is no `@next`. Per package:

- WP1 and WP3: standalone, checked in their own CI.
- WP2: in the agent worktree, point `@flowscripter/dynamic-cli-framework-api` at the WP1 branch with a local `bun link` (or a `file:` override that is not committed) to develop and run the full suite before WP1 is released. The PR is opened (or marked ready) only after WP1's release, with `package.json` and `bun.lock` on that version, so CI tests the released API.
- WP4 and WP5: the same, with local links to the WP1 and WP2 branches in the worktree while developing; the PRs go up once WP2 is released and depend on the released versions. The WP4 functional tests use the compiled executable with the released plugins as they do today.

## Cascade

- WP1 release: the `update-dependencies` PRs (flowscripter-only, auto-approved) in `dynamic-cli-framework` (superseded by WP2's own bump), `example-cli-plugin`, `plugin-api` (then `runtime`), `flowscripter-io-cli` and `example-cli` (both superseded by WP4 and WP5).
- WP2 release: bump PRs in `example-cli-plugin` and, if WP4/WP5 are not yet up, `flowscripter-io-cli` and `example-cli`.
- WP3 release: bump PRs in `pluggable-io-framework`, `io-plugin-filesystem`, `io-plugin-filesystem-native`, `io-plugin-http`, `io-plugin-s3`, `io-gateway-http` and `flowscripter-io-cli`. These are documentation-only and need no further action beyond merging.
- End products: `flowscripter-io-cli` released from WP4 (where Verify checks AC 10 to 17 on a real terminal, with the `file` and `http` plugins installed) and `example-cli` released from WP5 (AC 19, 20). Both release workflows update Homebrew and winget as usual.

## Distillation

- WP1: `README.md` (discriminated complex options).
- WP2: `README/key-concepts.md`, `README/implementation-details.md`, and `.claude/CLAUDE.md` (where discriminator handling lives: validator, value validation, prompter, help). A new ADR `design/adr/0001-discriminated-complex-options.md` records why a discriminator was chosen over general dependent options and cardinality groups (options 2 and 3 in the design question) and that prompted values are validated like command-line values.
- WP3: the `locationSchema` TSDoc and `README.md`.
- WP4: `README.md` (prompt flow per command, no-plugin message) and `.claude/CLAUDE.md` (target kinds, field-name convention).
- WP5: `README.md` and `.claude/CLAUDE.md` (interactive functional test steps).

## Risks

- Validating prompted values (WP2, AC 9) runs `validate` functions that today only see command-line values. A CLI whose validator assumed command-line shape could now reject prompted input; `example-cli`'s `prompting` command and the `flowscripter-io-cli` location validators are checked in WP4 and WP5.
- Prompting optional properties that have a default (AC 11) adds prompts to every CLI that has such properties in a complex option, which changes interactive flows beyond locations. The `example-cli` and `flowscripter-io-cli` functional tests run with `--no-prompt` or without a TTY, so this shows up only in the new interactive scenarios and in Verify.
- The interactive behave steps (WP5) are skipped on Windows, where pexpect uses pipes (as `environment.py` already does), so AC 20 is covered on Linux and macOS only.
- AC 17 relies on the location option being optional when no provider is installed. If the framework later starts prompting optional complex options, the CLI would prompt before reaching `requireProvider`; WP4's functional test catches that.
