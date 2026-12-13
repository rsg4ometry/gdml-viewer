# Changelog

All notable changes to GDML Viewer are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Dates are those of
the GitHub release (UTC).

## [Unreleased]

## [0.2.1] - 2026-12-12

### Added

- Export to glTF, binary (`.glb`) or JSON (`.gltf`): the visible volumes in
  the colours and transparency shown, as a node tree that mirrors the
  placement hierarchy, with each volume's path, logical volume, material and
  solid stored as node extras. Placements of the same mesh share it, and the
  scene is scaled to metres. Volumes drawn as wireframes are written as
  surfaces, since glTF has no wireframe material.
- A palette button in the toolbar shows and hides the colour legend, so it
  can be brought back without knowing the L shortcut. It and the properties
  panel button are highlighted while their panel is shown.

## [0.2.0] - 2026-12-12

### Added

- Colour volumes by material, logical volume, solid type, top-level branch,
  hierarchy depth, material density or a single colour, chosen in the display
  controls or with C / Shift+C. A legend over the 3D view shows the colours,
  lets you change them, and shows or hides whole categories.
- Many more keyboard shortcuts, covering every toolbar action, the panels,
  selection (arrow keys move through the hierarchy), visibility, display
  settings and the camera (orbit, pan, zoom and preset views). Press `?` or
  use the new toolbar button to list them all.
- Up to three cut planes at once, one along each axis, replacing the single
  section plane. Each has its own position (shown in mm) and side. A corner
  mode removes only the region on the cut side of every plane. Shortcuts:
  Alt+X/Y/Z toggle a plane, S switches them all off and on, `,` and `.`
  move the active plane, Shift+S flips it.
- Per-volume styles: any volume can be solid, transparent or a wireframe,
  independently of the others, to highlight it. Set from the properties panel
  (optionally with its daughters), the tree's context menu or Alt+1/2/3
  (Alt+0 goes back to the common style). The display controls show how many
  volumes have their own style, with a Reset button, and "Set all" buttons
  make every volume solid, transparent or wireframe at once.
- Caps on cuts (K): the cut faces are filled in the colour of each volume,
  with daughters drawn over their mothers. Clicking a cap selects its volume.
- Quit with Ctrl+Q (Cmd+Q on macOS) and toggle full screen with F11.
- Keyboard navigation in the volume tree: arrow keys, Home/End, Page Up/Down,
  `*` to expand a branch, Enter to zoom, Space to show or hide and Shift+F10
  for the context menu.

### Changed

- The release workflow now starts the website deployment on `main` after
  publishing a release. GitHub Pages only accepts deployments from the default
  branch, so the 0.1.1 website deployment from the release tag was rejected.

## [0.1.1] - 2026-12-12

### Added

- About dialog, opened from the **?** toolbar button or with F1:
  - the app version and build commit, and the rsg4ometry, Tauri and WebView
    versions, with a **Copy details** button for bug reports
  - links to the website, source code, releases, issue tracker and rsg4ometry
  - the app's MIT license
  - the licenses of all bundled Rust crates and JavaScript packages,
    searchable, with their full license texts.
- Project website at <https://rsg4ometry.github.io/gdml-viewer/>, with download
  buttons for the latest release. It is redeployed after each release.

## [0.1.0] - 2026-12-12

First release, for Windows, macOS (Apple Silicon and Intel) and Linux.

### Added

- Open GDML files from a dialog, by drag and drop, from the command line or
  through the `.gdml` file association.
- Every solid supported by [rsg4ometry](https://github.com/rsg4ometry/rsg4ometry)
  0.1.0, with direct, assembly, replica, division, parameterised and reflected
  placements.
- Volume hierarchy tree with search, per-volume visibility, isolate, and
  hide or show by subtree or logical volume.
- Materials panel: show or hide volumes by material and pick colours.
- Properties panel: solid parameters, world-frame placement, material
  composition and auxiliary info, plus solid volume and mass calculations.
- Solid, transparent and wireframe rendering, a depth limit, X/Y/Z section
  planes, preset camera views, axes, grid and a view gizmo.
- Overlap checker for daughter overlaps, protrusions from the mother and
  coplanar surfaces.
- Export to STL, OBJ, PLY, VTK or re-written GDML, and PNG screenshots.
- Adjustable mesh quality and maximum load depth for large geometries.
- Light and dark themes and keyboard shortcuts.
- Tests against the 461 GDML files of the pyg4ometry test data, run in CI on
  all platforms.

[Unreleased]: https://github.com/rsg4ometry/gdml-viewer/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/rsg4ometry/gdml-viewer/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/rsg4ometry/gdml-viewer/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/rsg4ometry/gdml-viewer/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/rsg4ometry/gdml-viewer/releases/tag/v0.1.0
