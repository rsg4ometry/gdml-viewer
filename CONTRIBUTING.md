# Contributing to GDML Viewer

Thanks for helping. Bug reports, geometry files that don't display right,
fixes, features and documentation are all welcome.

## Reporting a bug

Open an [issue](https://github.com/rsg4ometry/gdml-viewer/issues) and include:

- **Your versions.** In the app, press F1 (or click the **?** button), then
  **Copy details**, and paste the result.
- **The GDML file**, or the smallest file that shows the problem. If you can't
  share the geometry, say which solids and placements it uses.
- **What you did, what you expected and what happened.** A screenshot helps
  for display problems.

GDML parsing, meshing, overlap checks, masses and export come from
[rsg4ometry](https://github.com/rsg4ometry/rsg4ometry). If a file fails to
load, or a solid has the wrong shape, the cause is often there. Report it here
anyway if you're not sure; we'll move it if needed.

For a feature request, describe what you're trying to do with your geometry
and why the current tools don't cover it.

## Setting up

You need Rust 1.92 or newer, Node.js 20 or newer, and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your
platform. The [README](README.md#building) has the details for each OS.

```sh
git clone --recurse-submodules https://github.com/rsg4ometry/gdml-viewer.git
cd gdml-viewer
npm ci
npm run tauri dev
```

`--recurse-submodules` fetches the
[pyg4ometry test data](https://github.com/g4edge/testdata) into
`src-tauri/testdata`. In an existing clone, run
`git submodule update --init`. `examples/sample_detector.gdml` is a small file
to try things on.

The [Architecture](README.md#architecture) section of the README explains how
the code is organised: the Rust backend in `src-tauri/src/` parses and meshes
the geometry, and the React frontend in `src/` draws it.

## Before you open a pull request

Run the same checks as CI:

```sh
npm run typecheck

cd src-tauri
cargo fmt
cargo clippy --all-targets -- -D warnings
cargo test
```

`cargo test` loads all 461 files of the test data and checks every scene, so
it takes a few seconds. Without the submodule those tests skip themselves.
Point `GDML_VIEWER_TESTDATA` at another copy of the data to use that instead.

CI runs these on Linux, Windows and macOS, and a pull request needs to pass on
all of them.

### Tests

- Backend changes need tests. Unit tests sit next to the code in
  `src-tauri/src/scene.rs` and `src-tauri/src/lib.rs`. Tests that run against
  the test data are in `src-tauri/src/testdata_tests.rs`.
- `EXPECTED_FAILURES` in `testdata_tests.rs` lists the test files that are
  known not to load, with the error each one gives. If your change makes one
  of them load, or makes another file fail, update the list and say why in the
  pull request.
- The frontend has no automated tests. For user interface changes, check the
  change in the running app, in both light and dark themes, and with a large
  geometry such as
  `src-tauri/testdata/data/gdml/CompoundExamples/ATF2/atf2.gdml` (4,814
  volumes) if it affects the 3D view or the volume tree. Add screenshots to
  the pull request.

### Code style

- **Rust:** `cargo fmt` formats the code (configured in
  `src-tauri/rustfmt.toml`), and clippy must report no warnings.
- **TypeScript:** there is no formatter configured yet. Follow the style of
  the surrounding code: 2-space indentation, double quotes, semicolons, and
  MUI components with styles in `sx`.
- Write comments that explain why, not what the code does.

## Pull requests

- Keep each pull request to one change. Split unrelated fixes into separate
  pull requests.
- Write commit messages with a short summary line in the imperative ("Add
  section plane caps", not "Added…"), and explain the reason in the body when
  it isn't obvious.
- For changes users will notice, add a line under **Unreleased** in
  [CHANGELOG.md](CHANGELOG.md).
- Update the README if you change features, shortcuts, build steps or
  requirements.
- New dependencies add to the app's size and to the third-party licenses
  listed in the About dialog. Mention why you need one in the pull request.

## License

GDML Viewer is released under the [MIT License](LICENSE). By contributing,
you agree that your contributions are released under the same license.

## Releases

Maintainers make releases by pushing a version tag; see
[Releasing](README.md#releasing) in the README.
