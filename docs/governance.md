# Governance

## Working mode

This project uses `balanced` mode (D-1). The owner decides architecture, product intent, data, privacy, releases, licences, irreversible actions, and governance. Within an approved direction, coding agents decide local conventions and ask before architectural choices.

```docaxioms-allow
{"set":"autonomy","now":"balanced"}
```

## Compatibility policy

During active development, do not add backward-compatibility shims or automatic storage/config migrations for superseded schemas, model IDs, or presets (D-12). Keep stored formats and code clean until a public release requires migration support.

## Licence

WebReader is released under the [MIT licence](../LICENSE) (D-16). Bundled and downloaded third-party code and models keep their own licences. Every package contains `THIRD-PARTY-NOTICES.txt` with the licence of each bundled part, including eSpeak NG under GPL-3.0-or-later, and the store description says so too (D-23). The build writes that file from what it bundles, takes missing texts from `licences/`, and fails when a text is missing.

## Protecting the axioms

The pinned rules live in [`docaxioms/`](../docaxioms/AXIOMS.lock.md) and their SHA-256 hashes are recorded in [`docaxioms.json`](../docaxioms.json).

What keeps them from changing:

- `docaxioms/AXIOMS.lock.md` is set read-only by `docaxioms init` to stop accidental edits.
- `npm run check` (`npx --no-install docaxioms check`) fails if any pinned file differs from its hash in `docaxioms.json`, and under `balanced` mode enforces the floors in [`docaxioms/GUIDE.md`](../docaxioms/GUIDE.md#the-profile).
- Local Git `pre-commit` and `pre-push` hooks run `docaxioms check` before commits and pushes.
- The GitHub Actions workflow `.github/workflows/docaxioms.yml` runs `npx --no-install docaxioms check --require-base` with full git history (`fetch-depth: 0`).

What these mechanisms do not hold:

- Git does not preserve the read-only file mode across clones.
- Local Git hooks can be bypassed with `--no-verify` and must be installed in each clone.
- Without a configured remote, branch protection, and a code-owner rule for `docaxioms/` and `docaxioms.json`, a single machine cannot stop edits to both files.
- `owner` in the `By` column of [`docs/decisions.md`](decisions.md) is a claim, not proof. Enforcing review requires git-host review rules.
