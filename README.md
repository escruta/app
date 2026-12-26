# Escruta - App

Desktop application for the Escruta research platform. It provides an interface for source management, notebook organization, and AI-assisted document analysis.

Built with React, TypeScript, Tailwind CSS, Vite, and Tauri.

> [!IMPORTANT]
> This application is part of the Escruta ecosystem and requires the core service to be running for full functionality. The project is under development and may contain incomplete features or breaking changes.

## Getting Started

- `pnpm install` - Install dependencies.
- `pnpm run dev` - Launch the app in development with hot reload (Vite dev server plus the Tauri shell).
- `pnpm run build` - Build and package installable desktop applications.
- `pnpm run check` - Run lint, format, and typecheck.

> [!NOTE]
> The desktop shell requires Rust and the [Tauri system dependencies](https://v2.tauri.app/start/prerequisites/) for your platform.

## Configuration

### Environment Variables

- `VITE_ESCRUTA_CORE_URL`: Core API URL (defaults to `http://localhost:8787`).

> [!NOTE]
> It can be set using a `.env` file in the app root directory.

## Local Data

The app keeps its own data in JSON files, in the directory each platform reserves for that kind of data:

| File            | Content                                                                  | Linux                    | macOS                                   | Windows                  |
| --------------- | ------------------------------------------------------------------------ | ------------------------ | --------------------------------------- | ------------------------ |
| `settings.json` | Preferences: theme, density, accessibility, AI, workspace, notifications | `~/.config/escruta`      | `~/Library/Application Support/escruta` | `%APPDATA%\escruta`      |
| `session.json`  | Session token and cached user                                            | `~/.local/share/escruta` | `~/Library/Application Support/escruta` | `%APPDATA%\escruta`      |
| `state.json`    | Interface state: open tabs, panel sizes, layout                          | `~/.local/state/escruta` | `~/Library/Application Support/escruta` | `%LOCALAPPDATA%\escruta` |

On Linux the directories follow the XDG Base Directory variables (`XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME`) when they are set. Files and directories are created so that only the current user can read them.

> [!NOTE]
> The data directory names are set with `app > appDirectoriesOverride` in `src-tauri/tauri.conf.json`. The webview's own data (cache, cookies) stays in the directory Tauri uses by default, `com.escruta.desktop`.
