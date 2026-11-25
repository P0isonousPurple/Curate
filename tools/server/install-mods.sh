#!/usr/bin/env sh
# Downloads the mods that CurseForge does not allow server packs to include (listed in
# server-mods.txt: file|url|sha512). run.sh calls this before starting the server.
# Mods that are already in mods/ are skipped, so it only downloads on the first start.
cd "$(dirname "$0")" || exit 1
fail=0
while IFS='|' read -r file url sha || [ -n "$file" ]; do
    sha=$(printf %s "$sha" | tr -d '\r')
    case "$file" in ''|'#'*) continue ;; esac
    [ -f "mods/$file" ] && continue
    echo "Downloading $file"
    tmp="mods/$file.part"
    if command -v curl >/dev/null 2>&1; then ok=$(curl -fsSL -o "$tmp" "$url" && echo y)
    else ok=$(wget -q -O "$tmp" "$url" && echo y); fi
    if [ "$ok" != y ]; then echo "  download failed: $url"; rm -f "$tmp"; fail=1; continue; fi
    if command -v sha512sum >/dev/null 2>&1; then got=$(sha512sum "$tmp"); else got=$(shasum -a 512 "$tmp"); fi
    got=${got%% *}
    if [ "$got" != "$sha" ]; then echo "  checksum mismatch, file removed"; rm -f "$tmp"; fail=1; continue; fi
    mv "$tmp" "mods/$file"
done < server-mods.txt
exit $fail
