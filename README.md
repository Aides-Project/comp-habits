# Writing

This Aides component edits a supplied paragraph. Test Edit prose in a disposable debug workspace, enable it in one Area and select it in a Chat. Try the synthetic paragraph in [the fixture](test/fixtures/edit.json). The Skill needs no network, script or file permission.

## Develop a component

Create a repository with **Use this template**. Clone the generated repository and use Node.js 24.12 or later for development. Read [AGENTS.md](AGENTS.md) for the full checklist. Keep all runtime files under component/ and all development files outside it.

~~~sh
git clone https://github.com/Aides-Project/components.git .aides-tools
git -C .aides-tools checkout --detach "$(awk -F@ '/uses: Aides-Project/{print $2}' .github/workflows/check.yml)"
export AIDES_COMPONENT_CLI="$PWD/.aides-tools/cli/index.mts"
node .aides-tools/cli/index.mts inspect
node .aides-tools/cli/index.mts locales
node .aides-tools/cli/index.mts validate
node .aides-tools/cli/index.mts test
node --test test/*.test.mjs
node .aides-tools/cli/index.mts package
node .aides-tools/cli/index.mts verify dist/*.zip dist/*.sha256
~~~

For this example the output is dist/writing-1.0.0.zip. Inspect and install the final ZIP in an isolated workspace before tagging a version. See [the public specification](https://github.com/Aides-Project/components/tree/e1337eb75ffa3eab055106543100abb69d5bdae2/specifications/v1) for capabilities and package limits.

## Publish your own component

Replace the sample and its tests. Protect the release tag and pin the two reusable workflows to one reviewed commit. After the manifest and changelog agree, run the checks above in a clean clone. With release approval, push the matching vX.Y.Z tag. The independent release workflow verifies the draft ZIP and checksum before publishing them on GitHub. Check both assets and the commit before sharing the repository URL.

Production Aides only installs from its official signed catalog. Use local archives solely for isolated development. No Aides registry registration, signing credentials or storage accounts are needed. The official Aides catalog is reserved for verified organization repositories. A fork with the same manifest ID has its own installation, bindings and permissions.

## Component languages

Native presentation 4 requires Aides 0.8.0. Keep complete English source messages in
`component/locales/en.json`. Add a canonical language file such as `fr.json`
with the same keys. Missing translations use English. Keep IDs, option values,
paths, operation inputs, and approval details unchanged. Check coverage with
`node .aides-tools/cli/index.mts locales component` with the pinned checkout.


### Try a View and Widget

From a disposable copy with the pinned checkout, run

~~~sh
node .aides-tools/cli/index.mts add component view overview
node .aides-tools/cli/index.mts add component widget summary
cp examples/locales/zh-Hans.json component/locales/
node .aides-tools/cli/index.mts locales component
node .aides-tools/cli/index.mts preview component views/overview.json normal - zh-Hans
node .aides-tools/cli/index.mts preview component widgets/summary.json empty - en
~~~

The generated English file matches [the example](examples/locales/en.json).
The [optional translation](examples/locales/zh-Hans.json) can be partial.
Set AIDES_DESKTOP to an isolated debug executable for offline previews.
The tests use AIDES_COMPONENT_CLI from the setup above to repeat generation
and archive verification in a temporary directory.

## Contract checks

Start with the smallest entry. Native presentation 4 and host v1 operations require Aides 0.8.0 or later. Keep dataset versions separate. Consult the caller matrix in the pinned specification. Declare every script read and proposed mutation. Test missing grants, changed records, offline service and revoked access before testing a successful action. Compare both languages and empty, denied and error states. Use the inspected ZIP and checksum in a temporary debug workspace before requesting review.

Use a disposable debug AidesServer and the [isolated developer flow](https://github.com/Aides-Project/components/blob/e1337eb75ffa3eab055106543100abb69d5bdae2/docs/development.md#reproduce-an-isolated-installation) for ZIP checks. Production uses only the official signed catalog.

### Try a host v1 operation

The [standalone example](examples/host/component/connector/files.json) asks for
read access to a selected directory. Its synthetic file reference and size
demonstrate the contract in the host operation matrix in
`.aides-tools/specifications/v1/README.md`.
These commands check the declarations offline. They leave the Writing Skill unchanged.

~~~sh
node "$AIDES_COMPONENT_CLI" inspect examples/host/component
node "$AIDES_COMPONENT_CLI" test examples/host/component examples/host/contracts.json
node "$AIDES_COMPONENT_CLI" package examples/host/component dist/host
node "$AIDES_COMPONENT_CLI" verify dist/host/*.zip dist/host/*.sha256
~~~

Expect one file.read operation in hostOperations, one directory resource and
eight contract cases. Only agent and view can call the example. The cases
reject other callers, arbitrary path fields and unexpected output. A valid
contract grants no access. Before using a real handler, match its exact input,
output and profile on the target host. Exercise the live grants and receipts
in isolation. Keep fixtures outside component/. Put your own declarations
under component/connector/, link them in component/component.json and add
test/fixtures/contracts.json for the shared workflow. Replace the starter
tests and remove unused examples when creating your own package.

Keep schemaVersion 1 and set minAidesVersion to at least 0.8.0 for host
operations. Use execution.version 1. The client and server must both advertise
`file` version 1 in `hostCapabilities` for this example. Check every capability
in the installation’s `hostRequirements` and request an upgrade if any are
missing or incompatible. Access still requires a separate grant.
Read the pinned schemas/v1/host.json
and sdk/typescript/index.d.ts before choosing effects, callers and resources.
The pinned publisher blocks host operations in the legacy production catalog.
Use an isolated compatible test catalog until a supported distribution path is available.
