"""Build French Coach desktop apps for Windows, Linux and macOS from Electron's official prebuilt zips.

Usage:  python build_desktop.py <folder with electron-vX-<os>-<arch>.zip files> [targets...]
Targets: win32-x64 linux-x64 darwin-x64 darwin-arm64 (default: all).  Output: ./dist/

Works on any OS with Python 3 and only the standard library. The zips are copied entry by entry, so Unix
permissions and the symlinks inside the macOS bundle are kept even when building on Windows.
"""
import io, json, os, re, shutil, stat, subprocess, sys, tarfile, time, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
DIST = os.path.join(HERE, 'dist')
NAME, VERSION, ELECTRON = 'French Coach', '1.0.0', '33.4.11'
WEB_FILES = ['index.html', 'styles.css', 'app.js', 'content.js', 'bible.js', 'manifest.webmanifest']


def app_files():
    """(relative path, bytes) for everything that goes in resources/app."""
    out = [('package.json', json.dumps({'name': 'french-coach', 'productName': NAME, 'version': VERSION, 'main': 'main.js'}).encode()),
           ('main.js', open(os.path.join(HERE, 'main.js'), 'rb').read()),
           ('icon.png', open(os.path.join(HERE, 'icon.png'), 'rb').read())]
    for f in WEB_FILES:
        out.append(('app/' + f, open(os.path.join(WEB, f), 'rb').read()))
    for d in ('bible', 'icons'):
        for f in sorted(os.listdir(os.path.join(WEB, d))):
            out.append((f'app/{d}/{f}', open(os.path.join(WEB, d, f), 'rb').read()))
    return out


def src_zip(edir, target):
    p = os.path.join(edir, f'electron-v{ELECTRON}-{target}.zip')
    if not os.path.exists(p):
        sys.exit(f'Missing {p} - download it from https://github.com/electron/electron/releases/tag/v{ELECTRON}')
    return zipfile.ZipFile(p)


def copy_entry(dst, info, data, newname):
    zi = zipfile.ZipInfo(newname, info.date_time)
    zi.external_attr, zi.create_system = info.external_attr, info.create_system
    zi.compress_type = zipfile.ZIP_DEFLATED
    dst.writestr(zi, data)


def add_file(dst, name, data, mode=0o644):
    zi = zipfile.ZipInfo(name, time.localtime()[:6])
    zi.external_attr, zi.create_system, zi.compress_type = (stat.S_IFREG | mode) << 16, 3, zipfile.ZIP_DEFLATED
    dst.writestr(zi, data)


def build_windows(edir):
    root = 'French Coach'
    stage = os.path.join(DIST, 'stage-win')
    shutil.rmtree(stage, ignore_errors=True)
    with src_zip(edir, 'win32-x64') as z:
        z.extractall(os.path.join(stage, root))
    base = os.path.join(stage, root)
    os.remove(os.path.join(base, 'resources', 'default_app.asar'))
    os.rename(os.path.join(base, 'electron.exe'), os.path.join(base, 'French Coach.exe'))
    for rel, data in app_files():
        p = os.path.join(base, 'resources', 'app', *rel.split('/'))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'wb').write(data)
    rcedit = next((os.path.join(dp, f) for dp, _, fs in os.walk(os.path.join(HERE, 'node_modules')) for f in fs if f == 'rcedit-x64.exe'), None)
    if rcedit and os.name == 'nt':
        subprocess.run([rcedit, os.path.join(base, 'French Coach.exe'), '--set-icon', os.path.join(HERE, 'icon.ico'),
                        '--set-version-string', 'FileDescription', 'French Coach - For my Christine',
                        '--set-version-string', 'ProductName', NAME, '--set-version-string', 'OriginalFilename', 'French Coach.exe',
                        '--set-file-version', VERSION, '--set-product-version', VERSION], check=True)
    else:
        print('  (rcedit not found: the .exe keeps the default Electron icon)')
    open(os.path.join(base, 'README.txt'), 'w', encoding='utf-8').write(
        'French Coach - For my Christine\r\n\r\nDouble-click "French Coach.exe" to start. No installation needed; works offline.\r\n'
        'Tip: right-click "French Coach.exe" > Pin to Start / Send to > Desktop (create shortcut).\r\n'
        'If Windows SmartScreen warns you, click "More info" then "Run anyway" (the app is not code-signed).\r\n')
    out = os.path.join(DIST, 'FrenchCoach-Windows-x64.zip')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dst:
        for dp, _, fs in os.walk(base):
            for f in fs:
                full = os.path.join(dp, f)
                dst.write(full, os.path.relpath(full, stage))
    shutil.rmtree(stage, ignore_errors=True)
    return out


def build_linux(edir):
    root = 'french-coach'
    out = os.path.join(DIST, 'FrenchCoach-Linux-x64.tar.gz')
    with src_zip(edir, 'linux-x64') as z, tarfile.open(out, 'w:gz') as tar:
        def put(name, data, mode, linkname=None):
            ti = tarfile.TarInfo(f'{root}/{name}')
            ti.mtime, ti.mode = int(time.time()), mode
            if linkname is not None:
                ti.type, ti.linkname = tarfile.SYMTYPE, linkname
                tar.addfile(ti)
            else:
                ti.size = len(data)
                tar.addfile(ti, io.BytesIO(data))
        for info in z.infolist():
            if info.is_dir() or info.filename == 'resources/default_app.asar':
                continue
            mode = (info.external_attr >> 16) or 0o644
            name = 'french-coach' if info.filename == 'electron' else info.filename
            data = z.read(info)
            if stat.S_ISLNK(mode):
                put(name, b'', 0o777, data.decode())
            else:
                put(name, data, (stat.S_IMODE(mode) or 0o644) | (0o755 if name in ('french-coach', 'chrome_crashpad_handler') else 0))
        for rel, data in app_files():
            put('resources/app/' + rel, data, 0o644)
        put('French-Coach.sh', b'#!/bin/sh\n# Start French Coach (works offline).\nDIR="$(cd "$(dirname "$0")" && pwd)"\nexec "$DIR/french-coach" --no-sandbox "$@"\n', 0o755)
        put('install-menu-shortcut.sh', (
            '#!/bin/sh\n# Adds French Coach to your applications menu.\nDIR="$(cd "$(dirname "$0")" && pwd)"\n'
            'mkdir -p "$HOME/.local/share/applications"\n'
            'cat > "$HOME/.local/share/applications/french-coach.desktop" <<EOF\n[Desktop Entry]\nType=Application\nName=French Coach\n'
            'Comment=Learn French by speaking - For my Christine\nExec="$DIR/French-Coach.sh"\nIcon=$DIR/resources/app/icon.png\n'
            'Categories=Education;Languages;\nTerminal=false\nEOF\necho "French Coach added to your applications menu."\n').encode(), 0o755)
        put('README.txt', b'French Coach - For my Christine\n\nExtract, then run ./French-Coach.sh (or double-click it).\n'
            b'Run ./install-menu-shortcut.sh once to add it to your applications menu. Works offline.\n', 0o644)
    return out


def build_mac(edir, arch):
    out = os.path.join(DIST, f'FrenchCoach-macOS-{"AppleSilicon" if arch == "arm64" else "Intel"}.zip')
    old, new = 'Electron.app/', 'French Coach.app/'
    res = new + 'Contents/Resources/'
    with src_zip(edir, f'darwin-{arch}') as z, zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as dst:
        for info in z.infolist():
            if not info.filename.startswith(old) or info.filename.endswith('default_app.asar'):
                continue
            name = new + info.filename[len(old):]
            data = b'' if info.is_dir() else z.read(info)
            if name == res + 'electron.icns':
                data = open(os.path.join(HERE, 'icon.icns'), 'rb').read()
            elif name == new + 'Contents/Info.plist':
                t = data.decode('utf-8')
                t = re.sub(r'(<key>CFBundleDisplayName</key>\s*<string>)[^<]*', r'\g<1>' + NAME, t)
                t = re.sub(r'(<key>CFBundleName</key>\s*<string>)[^<]*', r'\g<1>' + NAME, t)
                t = re.sub(r'(<key>CFBundleIdentifier</key>\s*<string>)[^<]*', r'\g<1>com.frenchcoach.app', t)
                t = re.sub(r'(<key>CFBundleShortVersionString</key>\s*<string>)[^<]*', r'\g<1>' + VERSION, t)
                data = t.encode('utf-8')
            copy_entry(dst, info, data, name)
        for rel, data in app_files():
            add_file(dst, res + 'app/' + rel, data)
        add_file(dst, 'HOW TO OPEN ON MAC.txt', (
            'French Coach - For my Christine\n\n1. Drag "French Coach.app" into your Applications folder.\n'
            '2. The app is not signed by Apple, so the first time macOS may say it "cannot be opened" or "is damaged".\n'
            '   Fix it once: open Terminal and paste:\n\n      xattr -cr "/Applications/French Coach.app"\n\n'
            '   then open the app normally (or right-click it > Open > Open).\n3. Everything works offline.\n').encode())
    return out


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    edir, targets = sys.argv[1], sys.argv[2:] or ['win32-x64', 'linux-x64', 'darwin-x64', 'darwin-arm64']
    os.makedirs(DIST, exist_ok=True)
    for t in targets:
        print('Building', t)
        p = build_windows(edir) if t == 'win32-x64' else build_linux(edir) if t == 'linux-x64' else build_mac(edir, t.split('-')[1])
        print('  ->', p, f'({os.path.getsize(p) / 1e6:.0f} MB)')
