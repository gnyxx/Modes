# Modes Dashboard

A dock-style desktop dashboard for tracking sessions and viewing usage analytics. Built with Electron and Python analytics.

## Features

- **Mode-based sessions** – Switch between modes (Coding, Music, Entertainment, etc.) and track time spent
- **Usage analytics** – View insights and charts generated from your session data
- **Customizable modes** – Add, edit, and remove modes with custom actions (URLs, executables)
- **System tray** – Runs in the background; opens at login on Windows

## Prerequisites

- **Node.js** 18+ and npm
- **Python** 3.x with `matplotlib` (for analytics charts)

## Setup

```bash
# Install Node dependencies
npm install

# Install Python dependencies (optional, for analytics)
pip install -r requirements.txt
```

On some systems, use `python3` and `pip3` instead of `python` and `pip`.

## Run

```bash
npm start
```

### Running in the background

The app runs in the system tray so it stays active even when the dashboard is hidden.

- **Hide the dashboard** – Use the tray menu (right-click the tray icon) and choose **Hide Dashboard**, or use your OS’s minimize/close gestures. The app keeps running in the background.
- **Show the dashboard** – Choose **Show Dashboard** from the tray menu.
- **Start at login** – After install (or when run for the first time), the app registers to open at Windows login and will run in the background automatically.

## Build

```bash
npm run make
```

Creates installers for the current platform (e.g. Windows Squirrel installer).

## Screenshots

Screenshots of the app are available in the `screenshots/` folder.

## Project Structure

- `src/` – Main app (Electron main/renderer, HTML/CSS/JS)
- `src/analytics/` – Python script for SQLite → charts and insights
- `src/analytics/output/` – Generated `insights.json` and PNG charts (gitignored)
- `screenshots/` – App screenshots

## License

MIT