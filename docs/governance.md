# Governance

## Working mode

This project uses `balanced` mode (D-1): the owner decides architecture, product intent, data, privacy, releases, licences, irreversible actions, and governance; within an approved direction, coding agents decide local conventions and ask before architectural choices.

```docaxioms-allow
{"set":"autonomy","now":"balanced"}
```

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
- Without a configured remote, branch protection, and a code-owner review rule covering `docaxioms/` and `docaxioms.json`, nothing on a single machine stops someone from editing both a pinned file and its hash.
- `owner` in the `By` column of [`docs/decisions.md`](decisions.md) is a claim, not proof; enforcing review requires git-host review rules.
