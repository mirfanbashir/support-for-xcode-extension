# Support for Xcode

VS Code helper for opening, selecting, and running Xcode projects/workspaces without leaving the editor. It discovers Xcode targets in your workspace, lets you pick schemes and devices, runs `xcodebuild`, and (for simulators) installs/launches the built app.

## Features
- Workspace scan for `.xcodeproj` / `.xcworkspace` (ignores DerivedData, Pods, build, etc.); auto-refresh via file watchers.
- Status bar actions:
  - **Open in Xcode** — one-click open via `xed`, respects saved default target.
  - **Scheme** — pick and persist a default scheme per target (cached scheme list).
  - **Device** — pick and persist destination from `xcodebuild -showdestinations` (shows friendly device name).
  - **Debug** — runs `xcodebuild ... test` for the chosen target/scheme/device.
- Simulator flow: after a successful run, auto-boot simulator, install the built `.app`, launch it, and bring Simulator to front.
- App path resolution: prefers platform-matching products (sim/device/Catalyst), falls back to searching DerivedData; reads bundle id from `Info.plist`.
- Logging: everything goes to the **Support for Xcode** output channel (scans, picks, builds, sim actions).

## Commands
- `support-for-xcode.openInXcode` — open default target (or pick if none/default missing)
- `support-for-xcode.selectDefaultTarget` — choose and set default target
- `support-for-xcode.resetDefaultTarget` — clear default target
- `support-for-xcode.pickTarget` — pick and open a target
- `support-for-xcode.pickScheme` — pick default scheme for the current target
- `support-for-xcode.pickDevice` — pick default destination for the current target/scheme
- `support-for-xcode.startDebug` — run `xcodebuild ... test` for default target/scheme/device

## Requirements
- macOS only.
- Xcode command-line tools on PATH: `xcodebuild`, `xed`, `xcrun simctl`, `/usr/libexec/PlistBuddy`.

## Usage
1) Open a workspace containing `.xcodeproj` / `.xcworkspace`.  
2) Use the status bar to pick target → scheme → device.  
3) Click **Open in Xcode** to open, or **Debug** to build/test (and auto-install/launch on simulator).  
4) View logs in `View → Output → Support for Xcode`.

## Notes
- Defaults are saved per workspace (target, scheme, device).
- Activation triggers on workspaces containing Xcode targets or when commands run.
