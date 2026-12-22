# Vendored Foundry libs (no Git submodules at repo root)

## Policy

The monorepo **does not use a root `.gitmodules`**. Solidity dependencies under `packages/**/lib/` are **vendored** and committed as normal files.

| Library     | Canonical copy              | Replicate command        |
|------------|-----------------------------|--------------------------|
| `forge-std` | `packages/permit2/lib/forge-std` | `yarn sync:forge-std`    |
| `solmate`   | `packages/permit2/lib/solmate`   | `yarn sync:solmate`      |

Upstream URLs stay fixed in scripts: **foundry-rs/forge-std**, **transmissions11/solmate**.

## Upgrading

```bash
FORGE_STD_TAG=v1.x.y yarn sync:forge-std
SOLMATE_REF=main yarn sync:solmate
```

Copy-only (no `forge install` / network):

```bash
yarn sync:forge-std -- --sync-only
yarn sync:solmate -- --sync-only
```

Sync scripts normalize text files under each tree to **LF** (skips binary) so Windows checkouts do not trigger long `CRLF will be replaced by LF` lists on `git add`. If you already staged files, run sync again then `git add --renormalize` on the paths you changed.

### Orphan gitlinks in the index (`160000`)

List submodule entries still recorded in the index (PowerShell):

```powershell
git ls-files -s | Select-String "^160000"
```

On Git Bash: `git ls-files -s | grep '^160000'`.

**Automated cleanup** (drops each gitlink with `git rm --cached`, re-stages the on-disk tree as normal files; on Windows renames reserved filenames like `nul` under those trees first):

```bash
yarn clean:gitlinks
```

If you already removed gitlinks and only need to **stage** the working trees again (e.g. `D` + `??` in `git status`):

```bash
yarn clean:gitlinks:readd-vendor
```

Implementation: `scripts/clean-gitlink-index.mjs` (`--dry-run`, `--readd <dir>…`, `--readd-vendor-packages`).

### `fatal: pathspec 'packages/**/lib/solmate' did not match any files` (PowerShell)

**PowerShell does not expand `**`.** `git` on Windows also does not glob that pattern for you. Use an explicit list (same trees as `scripts/sync-solmate.mjs`):

```powershell
git add --renormalize `
  packages/permit2/lib/solmate `
  packages/permit2-sdk/lib/solmate `
  packages/permit2-sdk/permit2/lib/solmate `
  packages/v4-periphery/lib/permit2/lib/solmate `
  packages/v4-periphery/lib/v4-core/lib/solmate
```

Git Bash does not make `**` work inside a single quoted string passed to `git` either—use the same explicit paths.

### `Pathspec '…' is in submodule 'packages/permit2'`

Same class of issue as below: the index records **`packages/permit2` as a gitlink (`160000`)**, so **`git add` from the repo root cannot touch `packages/permit2/lib/solmate`** (or any path under `packages/permit2`).

Check:

```bash
git ls-files -s packages/permit2
```

**If this monorepo should vendor `packages/permit2` as normal files** (matches the no-root-`.gitmodules` policy), convert the gitlink once:

```powershell
# From repo root — back up or commit submodule-side work first if needed
git submodule deinit -f packages/permit2 2>$null
git rm -f packages/permit2
```

If **`git rm -f` fails** with `could not remove 'packages/permit2'` (often on Windows), drop only the gitlink and keep files on disk: **`git rm --cached -f packages/permit2`**. If **`deinit -f` emptied** `packages/permit2`, restore the tree (e.g. from a copy made before deinit, or re-init submodule once and copy files out), then remove nested `.git` if present.

If **`packages/permit2` still exists on disk** with submodule metadata, remove the nested repo marker so Git treats the tree as plain files (`.git` may be a **file** pointing at `.git/modules/...`):

```powershell
Remove-Item -Recurse -Force packages/permit2/.git -ErrorAction SilentlyContinue
yarn sync:forge-std -- --sync-only
yarn sync:solmate -- --sync-only
git add packages/permit2
```

If the **directory was removed** after `git rm`, restore the vendored tree (e.g. from your branch’s expected layout or upstream), run the `yarn sync:*` lines, then `git add packages/permit2`.

**If you intentionally keep `packages/permit2` as a submodule:** stage line endings and vendored libs **inside** that submodule’s repository, then in the parent run `git add packages/permit2` only to update the submodule commit pointer.

### `Pathspec '…' is in submodule 'packages/permit2-sdk/permit2'`

The index can still record **`packages/permit2-sdk/permit2` as a gitlink (mode `160000`)** even after deleting root `.gitmodules`. Git then refuses `git add` for anything under that path.

Check:

```bash
git ls-files -s | findstr /R "^160000"
```

**Convert that path to a normal vendored directory** (one-time; adjust copy source if your layout differs):

```powershell
# From repo root — back up first if this tree has local-only edits
git submodule deinit -f packages/permit2-sdk/permit2 2>$null
git rm -f packages/permit2-sdk/permit2
Remove-Item -Recurse -Force packages/permit2-sdk/permit2 -ErrorAction SilentlyContinue
Copy-Item -Recurse -Force packages/permit2 packages/permit2-sdk/permit2
yarn sync:forge-std -- --sync-only
yarn sync:solmate -- --sync-only
git add packages/permit2-sdk/permit2
```

Then `git add --renormalize` on individual `lib/solmate` paths under **non-submodule** trees works. PowerShell does **not** expand `packages/**/lib/solmate`; list paths explicitly or use `git add -A` under a known directory.

## Removing submodule metadata from an old clone

If Git still tracks `packages/permit2-sdk/lib/solmate` (or similar) as a submodule after you pull these changes:

```bash
git submodule deinit -f packages/permit2-sdk/lib/solmate
git rm -f packages/permit2-sdk/lib/solmate
yarn sync:solmate -- --sync-only
git add packages/permit2-sdk/lib/solmate
```

## Nested `packages/*/.gitmodules`

Nested `.gitmodules` files under `packages/**` have been **removed** so they do not conflict with vendored trees. Do not re-add them when syncing from upstream forks; use `yarn sync:*` instead.

### `fatal: unable to stat '…/.gitmodules': No such file or directory`

The **index** can still list those paths after you delete the files on disk. `git add --renormalize` then tries to read them and fails.

List stale entries:

```bash
git ls-files | findstr /I ".gitmodules$"
```

Drop them from the index only (keeps your no-`.gitmodules` policy):

```bash
git rm --cached -f .gitmodules
git rm --cached -f packages/v4-periphery/.gitmodules
git rm --cached -f packages/v4-periphery/lib/permit2/.gitmodules
git rm --cached -f packages/v4-periphery/lib/permit2/lib/forge-gas-snapshot/.gitmodules
git rm --cached -f packages/v4-periphery/lib/permit2/lib/forge-std/.gitmodules
git rm --cached -f packages/v4-periphery/lib/permit2/lib/solmate/.gitmodules
git rm --cached -f packages/v4-periphery/lib/v4-core/.gitmodules
git rm --cached -f packages/v4-periphery/lib/v4-core/lib/openzeppelin-contracts/.gitmodules
git rm --cached -f packages/v4-periphery/lib/v4-core/lib/openzeppelin-contracts/lib/forge-std/.gitmodules
git rm --cached -f packages/v4-periphery/lib/v4-core/lib/solmate/.gitmodules
```

Re-run `git ls-files | findstr /I ".gitmodules$"` until empty, then `git add --renormalize …` again.

### `unable to stat '…/solmate/…'` (missing `package-lock.json`, `src/mixins/ERC4626.sol`, etc.)

The index can still list **old solmate paths** (e.g. removed `package-lock.json`, or `ERC4626` under `src/mixins/` before layout moved to `src/tokens/`) while disk already matches **`yarn sync:solmate`**. `git add --renormalize` walks the old index entries and fails.

Refresh the index for those trees, then add the current files:

```bash
yarn sync:solmate -- --sync-only
git rm -r --cached -f packages/v4-periphery/lib/permit2/lib/solmate packages/v4-periphery/lib/v4-core/lib/solmate
git add packages/v4-periphery/lib/permit2/lib/solmate packages/v4-periphery/lib/v4-core/lib/solmate
```

Use the same pattern for any other `lib/solmate` path that still errors. Prefer plain `git add <dir>` after sync; use `--renormalize` only when the index already matches disk and you only need EOL fixes.
