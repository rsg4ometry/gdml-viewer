# GDML Viewer

[![build](https://github.com/rsg4ometry/gdml-viewer/actions/workflows/build.yml/badge.svg)](https://github.com/rsg4ometry/gdml-viewer/actions/workflows/build.yml)
[![release](https://img.shields.io/github/v/release/rsg4ometry/gdml-viewer)](https://github.com/rsg4ometry/gdml-viewer/releases/latest)

A cross-platform desktop viewer for [GDML](https://gdml.web.cern.ch/) (Geant4)
geometry files. It runs on Linux, Windows and macOS.

* **Backend:** Rust + [Tauri 2](https://tauri.app). GDML parsing, placement
  flattening, meshing, overlap checks, masses and export all use
  [rsg4ometry](https://github.com/rsg4ometry/rsg4ometry), a pure-Rust port of
  pyg4ometry. It needs no Geant4, ROOT, VTK or Python.
* **Frontend:** React 19 + TypeScript (Vite). The 3D view uses three.js via
  [react-three-fiber](https://r3f.docs.pmnd.rs/) and drei. The UI is built
  with [MUI](https://mui.com/).

![screenshot](docs/screenshot.png)

## Download

Get the installer for your system from the
**[website](https://rsg4ometry.github.io/gdml-viewer/)** or the
**[latest release](https://github.com/rsg4ometry/gdml-viewer/releases/latest)**:

| System | File |
|---|---|
| Windows | `GDML.Viewer_<version>_x64-setup.exe` or `.msi` |
| macOS (Apple Silicon) | `GDML.Viewer_<version>_aarch64.dmg` |
| macOS (Intel) | `GDML.Viewer_<version>_x64.dmg` |
| Linux | `.deb` (Debian, Ubuntu), `.rpm` (Fedora, openSUSE) or `.AppImage` (any distribution) |

The installers are not code-signed, so the system warns the first time you
open the app. On macOS, right-click the app and choose **Open**. On Windows,
click **More info**, then **Run anyway**.

## Features

* Open a file with a dialog, by dragging it onto the window, from the
  [command line](#command-line) (`gdml-viewer detector.gdml`) or through the
  `.gdml` file association.
* Every GDML solid that rsg4ometry supports: booleans, tessellated solids,
  twisted solids and more. Volumes can be placed directly, through assemblies,
  replicas, divisions or parameterisations, and reflected placements are
  handled.
* Volume hierarchy tree: search, per-volume visibility (Shift-click hides or
  shows the daughters too), and a context menu to isolate a volume, hide or
  show a subtree or every placement of a logical volume, zoom, and copy the
  path.
* Materials panel: show or hide volumes by material and pick colours. Shows
  density, state and whether the material is NIST.
* Colour by material, logical volume, solid type, top-level branch (each
  daughter of the world with everything inside it), hierarchy depth, material
  density (logarithmic scale) or a single colour. A legend over the 3D view
  lists the colours: pick any of them, show or hide a whole category, or
  reset them. The palette button in the toolbar (or L) shows and hides the
  legend.
* Properties panel: logical volume, solid type and evaluated parameters, the
  world-frame placement, material composition and auxiliary info. A button
  computes the solid volume, its mass and the mass including daughters.
* Display: solid, transparent (with an opacity slider) or wireframe rendering;
  a depth limit; preset camera views; axes, grid and a view gizmo.
* Per-volume styles: draw any volume solid, transparent or as a wireframe,
  whatever the others use, to make it stand out. Set it in the properties
  panel (optionally for the daughters too), from the tree's context menu or
  with Alt+1/2/3. The tree marks volumes with their own style. The "Set all"
  buttons make every volume solid, transparent or wireframe in one go.
* Cut planes: up to three at once, one along each axis, each with its own
  position and side. With two or more, either everything on the cut side of
  any plane is removed, or (corner mode) only the corner on the cut side of
  all of them. Optional caps fill the cut faces in each volume's colour, with
  daughters drawn over their mothers; click a cap to select its volume.
* Click to select a volume, double-click to zoom to it.
* Overlap checker: daughter–daughter overlaps, protrusions from the mother and,
  optionally, coplanar surfaces. Click a finding to highlight its volumes.
* Export to STL, OBJ, PLY or VTK, or re-write the GDML through rsg4ometry.
  Save PNG screenshots.
* Export to glTF (`.glb` or `.gltf`) for Blender, web viewers and
  presentations: the visible volumes in the colours and transparency shown,
  as a node tree that mirrors the placement hierarchy (each node carries its
  path, logical volume, material and solid as extras). Placements of the same
  mesh share one copy of it, and the scene is in metres, the glTF unit.
* Mesh quality (nslice/nstack) and a maximum load depth can be set for very
  large geometries.
* Light and dark themes.
* Full keyboard control: [shortcuts](#keyboard-shortcuts) for every toolbar
  action, the panels, selection, visibility, display settings and the camera,
  and arrow-key navigation in the volume tree. Press `?` in the app to see
  them all.
* About dialog (toolbar ? button or F1): the app, rsg4ometry, Tauri and
  WebView versions, with a "Copy details" button for bug reports, links to
  the repository, the MIT license, and the licenses of every bundled Rust
  crate and JavaScript package.

### Keyboard shortcuts

Press `?` (or click the keyboard button in the toolbar) to see these in the
app. Ctrl/Cmd means Ctrl on Linux and Windows and Cmd on macOS. Shortcuts
without Ctrl/Cmd are ignored while typing in a text field, and Tab moves
between the toolbar, panels and controls.

**File**

| Key | Action |
|---|---|
| `Ctrl/Cmd+O` | Open a GDML file |
| `Ctrl/Cmd+R` or `F5` | Reload the file |
| `Ctrl/Cmd+E` | Export (STL, OBJ, PLY, VTK, glTF, GDML) |
| `Ctrl/Cmd+Shift+S` | Save a screenshot |
| `Ctrl/Cmd+,` | Meshing options |
| `Ctrl/Cmd+Shift+O` | Check overlaps |
| `Ctrl/Cmd+Q` | Quit |

**Panels**

| Key | Action |
|---|---|
| `Ctrl/Cmd+1` | Show the Volumes tab |
| `Ctrl/Cmd+2` | Show the Materials tab |
| `Ctrl/Cmd+3` | Show the Info tab |
| `Ctrl/Cmd+F` or `/` | Search volumes |
| `T` | Move keyboard focus to the volume tree |
| `Ctrl/Cmd+B` | Show or hide the side panel |
| `Ctrl/Cmd+Alt/Option+B` | Show or hide the properties panel |
| `D` | Expand or collapse the display controls |
| `L` | Show or hide the colour legend |
| `Ctrl/Cmd+Shift+L` | Switch between light and dark themes |
| `F11` | Full screen |
| `?` or `Ctrl/Cmd+/` | Keyboard shortcuts |
| `F1` | About GDML Viewer |

**Selection**

| Key | Action |
|---|---|
| `↓` | Select the next sibling volume |
| `↑` | Select the previous sibling volume |
| `←` or `Backspace` | Select the mother volume |
| `→` | Select the first daughter volume |
| `F` or `Enter` | Zoom to the selection (everything if none) |
| `Esc` | Clear the selection and highlights |
| `Ctrl/Cmd+C` | Copy the selected volume's path |

**Visibility**

| Key | Action |
|---|---|
| `H` | Hide the selection |
| `Shift+H` | Hide the selection and its daughters |
| `Space` | Show or hide the selection |
| `I` | Show only the selection and its daughters |
| `U` | Show everything |
| `W` | Show or hide the world volume |
| `[` | Show one level less of the hierarchy |
| `]` | Show one level more of the hierarchy |

**Display**

| Key | Action |
|---|---|
| `1` | Solid (volumes without their own style) |
| `2` | Transparent (volumes without their own style) |
| `3` | Wireframe (volumes without their own style) |
| `Alt/Option+1` | Make the selection solid |
| `Alt/Option+2` | Make the selection transparent |
| `Alt/Option+3` | Make the selection a wireframe |
| `Alt/Option+0` | Selection back to the common style |
| `Ctrl/Cmd+Alt/Option+0` | Clear all per-volume styles |
| `{` | Less opaque (transparent mode) |
| `}` | More opaque (transparent mode) |
| `C` | Colour by the next criterion |
| `Shift+C` | Colour by the previous criterion |
| `Alt/Option+X` | Cut plane along X on/off |
| `Alt/Option+Y` | Cut plane along Y on/off |
| `Alt/Option+Z` | Cut plane along Z on/off |
| `S` | All cut planes off, or back on |
| `Shift+S` | Flip the active cut plane (the last one changed) |
| `,` or `<` | Move the active cut plane back (< finer) |
| `.` or `>` | Move the active cut plane forward (> finer) |
| `K` | Caps on cut faces on/off |
| `Alt/Option+C` | Corner cut (remove only where all planes cut) on/off |
| `G` | Show or hide the grid |
| `Shift+G` | Show or hide the axes |

**Camera**

| Key | Action |
|---|---|
| `A` | Fit all visible volumes |
| `Home` | Isometric view of everything visible |
| `0` | Isometric view |
| `X` or `Shift+X` | Look from +X (Shift: from −X) |
| `Y` or `Shift+Y` | Look from +Y (Shift: from −Y) |
| `Z` or `Shift+Z` | Look from +Z (Shift: from −Z) |
| `Shift+arrow keys` | Orbit |
| `Alt/Option+arrow keys` | Pan |
| `+` or `=` | Zoom in |
| `-` | Zoom out |

**In the volume tree** (click it or press `T` to focus it)

| Key | Action |
|---|---|
| `↑` / `↓` | Previous / next row |
| `←` / `→` | Collapse, or go to the mother / expand, or go to the first daughter |
| `Home` / `End` | First / last row |
| `PageUp` / `PageDown` | Up / down a page |
| `*` | Expand the selected volume and all its daughters |
| `Enter` | Zoom to the volume |
| `Space` | Show or hide the volume (`Shift`: with its daughters) |
| `Shift+F10` or the Menu key | Context menu |
| `Esc` | Clear the search |

In the search box, `↓` or `Enter` moves into the results.

## Command line

```
gdml-viewer [FILE]
```

`FILE` is a GDML file to open at startup. The path can be absolute or
relative to the current directory. With no file, the app starts empty.

GDML Viewer has no command-line options or flags. It opens the first argument
that doesn't start with `-` and ignores every other argument, so a file whose
name starts with `-` has to be given with a directory, as in `./-name.gdml`.
Opening a `.gdml` file from the file manager uses the same mechanism (macOS
delivers it as an "open file" event instead).

How to run it from a terminal on each system:

| System | Command |
|---|---|
| Linux (.deb or .rpm) | `gdml-viewer detector.gdml` (installed in `/usr/bin`) |
| Linux (AppImage) | `./GDML.Viewer_<version>_amd64.AppImage detector.gdml` |
| macOS | `open -a "GDML Viewer" detector.gdml` |
| Windows (PowerShell) | `& "$env:LOCALAPPDATA\GDML Viewer\gdml-viewer.exe" detector.gdml` |
| Development build | `npm run tauri dev -- -- -- "$PWD/examples/sample_detector.gdml"` |

On Windows, that is the default folder of the `.exe` installer; the `.msi`
installs to `C:\Program Files\GDML Viewer\`, and either can be changed during
installation. The app is not added to `PATH`, returns control to the terminal
straight away and prints nothing.

In a development build, give an absolute path: the app runs from
`src-tauri/`, not the directory you started it in. Of the three `--`, the
first ends npm's arguments, the second starts the arguments for `cargo run`,
and everything after the third goes to the app.

### Environment variables

| Variable | Used by | Effect |
|---|---|---|
| `WEBKIT_DISABLE_DMABUF_RENDERER=1` | the app, on Linux | Works around a blank window or WebGL failure with some NVIDIA drivers (a WebKitGTK setting). |
| `GDML_VIEWER_TESTDATA` | `cargo test` | Directory of the pyg4ometry test data to use instead of the `src-tauri/testdata` submodule. |
| `GDML_VIEWER_BENCH` | the `bench_file` test | GDML file to time; see [Tests](#tests). |
| `GDML_VIEWER_DUMP` | the `sample_details` and `bench_file` tests | Directory to write the scene metadata, mesh buffer and volume details to, for testing the user interface with a mocked backend. |

## Building

### Prerequisites

* [Rust](https://rustup.rs) 1.92 or newer
* [Node.js](https://nodejs.org) 20.19+ or 22.12+ with npm
* The platform's Tauri dependencies (see the
  [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)):
  * **Linux (Debian/Ubuntu):**
    `sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`
  * **Linux (Fedora):**
    `sudo dnf install webkit2gtk4.1-devel openssl-devel curl wget file libappindicator-gtk3-devel librsvg2-devel`
    plus `sudo dnf group install c-development`
  * **Windows:** Microsoft C++ Build Tools ("Desktop development with C++")
    and WebView2, which is preinstalled on Windows 10 and 11
  * **macOS:** Xcode Command Line Tools (`xcode-select --install`)

### Commands

```sh
npm install              # frontend dependencies and the Tauri CLI
npm run tauri dev        # run in development mode with hot reload
npm run tauri build      # release build and installers for this platform
```

Installers are written to `src-tauri/target/release/bundle/`: `.deb`, `.rpm`
and `.AppImage` on Linux, `.msi` and `.exe` (NSIS) on Windows, `.app` and
`.dmg` on macOS. Tauri does not cross-compile, so build each platform on that
platform. The GitHub Actions workflow in `.github/workflows/build.yml` builds
all three.

### Tests

```sh
git submodule update --init  # pyg4ometry test data (about 24 MB)
cd src-tauri && cargo test   # backend: scene building, IPC commands, export
npm run typecheck            # frontend type check
```

The backend tests use the GDML files from pyg4ometry's test data,
[g4edge/testdata](https://github.com/g4edge/testdata). rsg4ometry is
validated against the same files. The data is the `src-tauri/testdata` git
submodule; `GDML_VIEWER_TESTDATA` can point at another checkout. Without
either, those tests are skipped. The tests check that:

* every GDML file in the data loads, except four known-bad files (two
  missing entity includes, one deliberately malformed file, one non-GDML
  document), and gives a consistent scene. The checks cover the tree
  structure, transforms, the binary mesh buffer, mesh sharing, materials and
  the properties panel for every volume.
* for every file, every volume drawn as a shared mesh plus transform lands
  exactly where rsg4ometry's own per-volume meshes put it.
* replicas, parameterised volumes, divisions, assemblies and reflections give
  the expected copies, and the large ATF2 beam line loads.
* loading, mesh transfer and STL export work through Tauri's IPC layer on
  test-data files.

`examples/sample_detector.gdml` is a small toy detector for trying the viewer.
It uses booleans, a polycone, an assembly, a replica, a division, a reflection
and custom materials. To time the backend on any file:

```sh
cd src-tauri
GDML_VIEWER_BENCH=/path/to/file.gdml cargo test --release bench_file -- --ignored --nocapture
```

## Releasing

Pushing a tag that starts with `v` runs `.github/workflows/release.yml`. It
builds the installers on Linux, Windows and macOS (Apple Silicon and Intel)
and publishes them as a GitHub release, with notes generated from the
commits. A tag with a suffix, such as `v0.2.0-rc.1`, becomes a pre-release.

1. Set the same version in `package.json`, `src-tauri/Cargo.toml` and
   `src-tauri/tauri.conf.json`. The workflow stops if they don't match the
   tag.
2. In `CHANGELOG.md`, rename the "Unreleased" section to the new version and
   date, and update the comparison links at the bottom.
3. Commit, then tag and push:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

The release stays a draft until every platform has built. If a build fails,
fix it, delete the draft release and the tag, and push the tag again.

The installers are not code-signed. macOS Gatekeeper and Windows SmartScreen
warn when they are first opened.

### Website

The page in `site/` is published to
[rsg4ometry.github.io/gdml-viewer](https://rsg4ometry.github.io/gdml-viewer/)
by `.github/workflows/pages.yml`, with download buttons for the latest
release. The release workflow starts it on `main` after each release. Run it
from the Actions tab (on `main`) after publishing a release by hand, or to
publish changes to the page between releases. To preview it locally:

```sh
scripts/build-site.sh && python3 -m http.server -d _site
```

Without a `release.json` the preview asks the GitHub API for the latest
release. Before the first deployment, set Settings → Pages → Source to
"GitHub Actions".

## Architecture

```
src-tauri/src/scene.rs   GDML → flattened placement tree → shared meshes + per-volume transforms
src-tauri/src/lib.rs     Tauri commands: load_gdml, take_mesh_data, volume_details,
                         volume_properties, check_overlaps, export_file, save_bytes, ...
src/api.ts               typed wrappers; turns the binary mesh buffer into BufferGeometries
src/state/store.ts       zustand store: scene, visibility, selection, colouring, display options
src/coloring.ts          colour-by modes: per-volume colours and the legend
src/gltf.ts              glTF/GLB writer for the scene as shown
src/caps.ts              cut-plane caps: mesh/plane cross-sections, outlines and triangulation
src/shortcuts.ts         keyboard shortcut table, used by the key handler and the shortcuts dialog
src/components/          Viewport (r3f), HierarchyTree, MaterialsPanel, PropertiesPanel,
                         ViewControls, ColorLegend, OverlapDialog, SettingsDialog, InfoPanel,
                         AboutDialog, ShortcutsDialog
scripts/licenses.ts      Vite plugin: lists the licenses of the shipped Rust crates
                         (cargo metadata) and npm packages (package-lock.json)
```

* `rsg4ometry::analysis::flatten` expands the world into placed volumes:
  physical volumes, assembly members, and replica, division and parameterised
  copies.
* Each distinct solid is meshed once in its own frame. Identical replica or
  division copies share a mesh. The frontend draws all placements of a mesh as
  one `THREE.InstancedMesh`, so tens of thousands of volumes stay
  interactive.
* Mesh data reaches the webview as a single binary buffer (`f32` positions,
  `u32` indices) through `tauri::ipc::Response`, not as JSON. Metadata (the
  tree, transforms, materials and statistics) travels as JSON.
* Heavy work (loading, mass, overlap checks, export) runs on a blocking
  thread. Loading reports progress to the UI through the `load-progress`
  event.

## Notes and limitations

* As in Geant4 visualisation, mother volumes are drawn whole: daughters are
  not subtracted. Use transparent mode, the depth slider or "isolate" to look
  inside.
* Section planes cut the surfaces but do not cap them.
* The world volume is hidden by default. It must be a logical volume, not an
  assembly.
* Overlap checks and masses use rsg4ometry's BSP mesh booleans with its
  default tolerances. See the rsg4ometry README for their limits.
* **Linux:** if the window stays blank or WebGL fails (seen with some NVIDIA
  drivers and WebKitGTK), start the app with `WEBKIT_DISABLE_DMABUF_RENDERER=1`.

## Contributing

Bug reports, problem geometry files and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) for how to report a bug, set up a
development build and run the checks.

## License

MIT. See [LICENSE](LICENSE).
