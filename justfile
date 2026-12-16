# Chess Opening Trainer tasks. Run `just` to list them.

set windows-shell := ["powershell.exe", "-NoLogo", "-Command"]

# List recipes
default:
    @just --list --unsorted

# Install npm packages and Stockfish for this machine
install:
    npm ci
    npm run fetch-stockfish

# Install Stockfish binaries for the given Rust target triples (default: the source, and the binary for this machine)
stockfish *targets:
    node scripts/fetch-stockfish.mjs {{targets}}

# Run the desktop app in development mode
dev:
    npm run tauri dev

alias run := dev

# Run the UI in a browser at http://localhost:1420, with engine and database bridges
web:
    npm run dev

# Run all tests
test: test-ts test-rust

# Run TypeScript tests; pass a file or name filter to narrow them
test-ts *args:
    npx vitest run {{args}}

# Run TypeScript tests in watch mode
test-watch:
    npx vitest

# Run Rust tests
test-rust:
    cargo test --manifest-path src-tauri/Cargo.toml

# Type-check the app and the Vite config
typecheck:
    npm run typecheck

# Run Clippy on the Rust code
lint:
    cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings

# Format TypeScript, CSS, JSON, Markdown and Rust
fmt:
    npx prettier --write .
    cargo fmt --manifest-path src-tauri/Cargo.toml

# Fail if any file is not formatted
fmt-check:
    npx prettier --check .
    cargo fmt --manifest-path src-tauri/Cargo.toml -- --check

# Run every check that should pass before a commit
check: typecheck lint fmt-check test

# Build release bundles for this platform (macOS: .app and .dmg; Windows: .msi and .exe)
build:
    npm run tauri build

# Build only the macOS .app bundle, the fastest release build
build-app:
    npm run tauri build -- --bundles app

# Build an Apple Silicon .app and .dmg in dist-mac/ (macOS)
[macos]
dmg:
    npm run tauri build -- --target aarch64-apple-darwin --bundles app,dmg
    rm -rf dist-mac && mkdir dist-mac
    cp -R "src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Chess Opening Trainer.app" dist-mac/
    cp src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/*.dmg dist-mac/
    @ls -1 dist-mac

# Signs with the Developer ID certificate in the keychain and notarizes with a notarytool
# keychain profile; create one with `xcrun notarytool store-credentials <profile>`.
# Build a signed, notarized and stapled .app and .dmg in dist-mac/ (macOS)
[macos]
release profile="notary":
    #!/usr/bin/env bash
    set -euo pipefail
    # Several certificates can share a name, which makes the name ambiguous to codesign. Sign
    # with the SHA-1 hash of the one that expires last.
    identity=""
    latest=0
    for hash in $(security find-identity -v -p codesigning | awk '/"Developer ID Application: /{print $2}'); do
        end=$(security find-certificate -a -Z -p | awk -v h="SHA-1 hash: $hash" '$0 == h {f = 1; next} /^SHA-1 hash:/ {f = 0} f' | openssl x509 -noout -enddate | cut -d= -f2)
        epoch=$(date -j -f "%b %e %T %Y %Z" "$end" +%s)
        if [ "$epoch" -gt "$latest" ]; then
            identity=$hash
            latest=$epoch
        fi
    done
    if [ -z "$identity" ]; then
        echo "No Developer ID Application certificate in the keychain" >&2
        exit 1
    fi
    echo "Signing with the Developer ID Application certificate $identity, valid until $(date -r "$latest" +%Y-%m-%d)"
    # Tauri signs the .app and .dmg and warns that it skips notarization, which follows here.
    APPLE_SIGNING_IDENTITY="$identity" just dmg
    app="dist-mac/Chess Opening Trainer.app"
    dmg=$(ls dist-mac/*.dmg)
    result=$(mktemp)
    xcrun notarytool submit "$dmg" --keychain-profile "{{profile}}" --wait --output-format plist > "$result"
    status=$(plutil -extract status raw "$result")
    id=$(plutil -extract id raw "$result")
    if [ "$status" != "Accepted" ]; then
        echo "Notarization $status. Apple's log:" >&2
        xcrun notarytool log "$id" --keychain-profile "{{profile}}" >&2
        exit 1
    fi
    xcrun stapler staple "$dmg"
    xcrun stapler staple "$app"
    spctl --assess --type execute "$app"
    spctl --assess --type open --context context:primary-signature "$dmg"
    echo "Notarized: $dmg"

# Run the iOS app in a simulator, with the UI served by the Vite dev server (macOS)
[macos]
ios device="iPhone 16 Pro":
    npx tauri ios dev "{{device}}"

# Build the web assets only
build-web:
    npm run build

# Build the .app and copy it to /Applications (macOS)
[macos]
install-app: build-app
    rm -rf "/Applications/Chess Opening Trainer.app"
    cp -R "src-tauri/target/release/bundle/macos/Chess Opening Trainer.app" /Applications/

# Build the installer and run it (Windows)
[windows]
install-app: build
    Start-Process -Wait (Get-ChildItem src-tauri/target/release/bundle/nsis/*.exe | Select-Object -First 1).FullName

# Refetch opening popularity into data/popularity.json (set LICHESS_TOKEN for the player database)
popularity:
    node scripts/fetch-popularity.mjs

# iOS masks a full-bleed opaque square, so the iOS project uses assets/icon-ios.png: the
# artwork of assets/icon.png without the transparent margin and rounded corners.
# Regenerate the app icons in src-tauri/icons from assets/icon.png and the iOS project from assets/icon-ios.png
icons:
    npx tauri icon assets/icon.png
    node -e "for (const d of ['android', 'ios']) require('fs').rmSync('src-tauri/icons/' + d, { recursive: true, force: true })"
    npx tauri icon assets/icon-ios.png -o src-tauri/target/ios-icons
    node -e "const fs = require('fs'); const src = 'src-tauri/target/ios-icons/ios/'; for (const f of fs.readdirSync(src)) fs.copyFileSync(src + f, 'src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/' + f); fs.rmSync('src-tauri/target/ios-icons', { recursive: true, force: true })"

# Delete the browser dev database in .dev-data/
reset-dev-data:
    node -e "require('fs').rmSync('.dev-data', { recursive: true, force: true })"

# Delete build output: dist/, dist-mac/ and the Rust target directory
clean:
    node -e "for (const d of ['dist', 'dist-mac']) require('fs').rmSync(d, { recursive: true, force: true })"
    cargo clean --manifest-path src-tauri/Cargo.toml
