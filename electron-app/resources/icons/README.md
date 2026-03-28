# App Icons

Place the CashPulse app icons here before running a packaging build.

## Required Files

| File | Platform | Size |
|------|----------|------|
| `icon.icns` | macOS | Multi-resolution ICNS bundle (at minimum: 16x16, 32x32, 128x128, 256x256, 512x512, 1024x1024) |
| `icon.ico` | Windows | Multi-resolution ICO bundle (at minimum: 16x16, 32x32, 48x48, 256x256) |
| `icon.png` | Linux / fallback | 512x512 PNG |

## Generating Icon Files

From a single high-resolution source PNG (1024x1024 recommended):

### macOS ICNS

```bash
# Using Electron Builder's built-in conversion (requires sharp or nativeimage):
# Place a 1024x1024 icon.png in this directory and electron-builder will auto-convert.

# Or use iconutil on macOS:
mkdir icon.iconset
sips -z 16 16     icon.png --out icon.iconset/icon_16x16.png
sips -z 32 32     icon.png --out icon.iconset/icon_16x16@2x.png
sips -z 32 32     icon.png --out icon.iconset/icon_32x32.png
sips -z 64 64     icon.png --out icon.iconset/icon_32x32@2x.png
sips -z 128 128   icon.png --out icon.iconset/icon_128x128.png
sips -z 256 256   icon.png --out icon.iconset/icon_128x128@2x.png
sips -z 256 256   icon.png --out icon.iconset/icon_256x256.png
sips -z 512 512   icon.png --out icon.iconset/icon_256x256@2x.png
sips -z 512 512   icon.png --out icon.iconset/icon_512x512.png
sips -z 1024 1024 icon.png --out icon.iconset/icon_512x512@2x.png
iconutil -c icns icon.iconset
```

### Windows ICO

```bash
# Using ImageMagick:
convert icon.png -resize 16x16   icon-16.png
convert icon.png -resize 32x32   icon-32.png
convert icon.png -resize 48x48   icon-48.png
convert icon.png -resize 256x256 icon-256.png
convert icon-16.png icon-32.png icon-48.png icon-256.png icon.ico
```

## Note

The `icon.icns` and `icon.ico` files are listed in `.gitignore` to prevent binary files
from being committed to the repository. Generate them locally before packaging.
