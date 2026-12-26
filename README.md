# KxnLy Tool Ultimate — Windows x64 Android PC Servicing Suite

**KxnLy Tool Ultimate** is a **Windows 10/11 (x64 only)** Android PC servicing desktop application featuring a full **Net & Non-Root Ultimate** toolkit powered by authorized ADB, Fastboot, Scrcpy, APK inspection, Partition verification, and local SQLite (`node:sqlite`).

## Default Login Credentials

- **Operator ID**: `Heaven`
- **Password**: `loh yr`

Credentials are hashed with `scrypt` inside local SQLite on first run. You can rotate the password in **Settings** or override them via `KXNLY_OPERATOR_ID` and `KXNLY_OPERATOR_PASSWORD`.

## Key Features

- **Net & Non-Root Ultimate**: Private DNS (Cloudflare, Google, Quad9, AdGuard, custom DoT), Wi-Fi/Data radio toggles, global HTTP proxy, device ping diagnostics, animation scales, DPI/resolution reset, refresh rate & screen timeout controls, safe cache trim & ART dexopt, reversible app disable/enable/force-stop, and allowlisted non-root ADB permission grants (`WRITE_SECURE_SETTINGS`, `DUMP`, `READ_LOGS`, `PACKAGE_USAGE_STATS`).
- **Real ADB & Fastboot**: USB & Wireless ADB (`adb connect`), live device specs, confirmed reboots, and safe shell execution.
- **APK Installer & File Transfer**: Drag-and-drop push to `/sdcard/Download/`, real APK `AndroidManifest.xml` inspection, and `adb install -r`.
- **Partition Manager**: Non-destructive header & SHA-256 verification for `boot.img`, `init_boot.img`, `vbmeta.img`, `vendor_boot.img`, `system.img`, and `super.img`.
- **Scrcpy Screen Mirroring**: Launch/stop real Scrcpy with custom resolution, FPS, bitrate, and window dimensions.
- **Live Terminal & Operation History**: Real-time logs and SQLite audit history exportable to `.txt`.

## Build Windows x64 Desktop App (.exe) via GitHub Actions

Push this repository to GitHub. The included workflow `.github/workflows/build-windows-x64.yml` automatically runs on `windows-latest` with Node.js 22 and builds **Windows x64 only**:

1. Open your GitHub repository -> **Actions** -> **Build Windows x64 Desktop App**.
2. Download the **KxnLy-Tool-Ultimate-Windows-x64** artifact containing:
   - `KxnLy-Tool-Ultimate-1.0.0-win-x64.exe` (NSIS Installer)
   - `KxnLy-Tool-Ultimate-1.0.0-win-x64-Portable.exe` (Portable Executable)

## Local Windows x64 Build

On Windows 10/11 (x64) with Node.js 22+:

```bash
npm install
npm install -D electron@35 electron-builder@25
npm run dist:win
```

Outputs are created in `release/`.

## Optional Host Binaries (Windows)

- **Android Platform Tools (`adb.exe`, `fastboot.exe`)**: `winget install Google.PlatformTools`
- **Scrcpy (`scrcpy.exe`)**: `winget install Genymobile.scrcpy`
- Custom binary paths can also be set inside **Settings**.
