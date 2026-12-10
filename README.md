# repocheck

Cheap, deterministic hygiene checks on a repository's working tree: missing
README or LICENSE, missing `.gitignore`, credential-shaped files, oversized files,
committed dependency/build directories, and a TODO pile-up.

This sees **the files present now**. It does not read git history, so a key that
was committed and later deleted is invisible here; and it only recognises
credential shapes by filename, so a secret pasted into `config.js` is missed. The
README says that because a hygiene score that implies more invites false comfort.

## Run

Node 20+, no dependencies:

```sh
node bin/repocheck.js check <dir>
node bin/repocheck.js check <dir> --json
node bin/repocheck.js check <dir> --fail-on-high
node bin/repocheck.js check <dir> --max-size 2 --todo-limit 10
```

`--fail-on-high` exits 1 when any `high` finding exists, so it can gate CI.
`--max-size` is in MB (default 5), `--todo-limit` defaults to 25.

## Rules

| id | severity | check |
|---|---|---|
| R001 | high | no README (`.md`, `.rst`, `.txt` variants accepted) |
| R002 | medium | no LICENSE / LICENCE |
| R003 | medium | no `.gitignore` |
| R004 | high | credential-shaped filename: `.env`, `*.pem`, `*.key`, `id_rsa`, `credentials.json` … |
| R005 | medium | file larger than `--max-size` (default 5 MB) |
| R006 | high | committed `node_modules/`, `vendor/`, `dist/`, `build/`, `target/` |
| R007 | low | more than `--todo-limit` TODO/FIXME markers in source files |

Scoring: 100 minus 10 per high, 5 per medium, 2 per low, floored at 0.

## Example

```sh
$ node bin/repocheck.js check /path/to/a/messy-repo
repocheck repocheck/report/v1 files=5
score=58 high=3 medium=2 low=1 pass=false
HIGH R001 No README
MEDIUM R002 No LICENSE
MEDIUM R003 No .gitignore
HIGH R004 Credential-shaped file in the tree
  credential-shaped file(s) present: .env, server.pem
HIGH R006 Vendored dependency or build output committed
LOW R007 Many TODO/FIXME markers
  30 TODO/FIXME markers (limit 25)
```

Committed dependency directories are listed once and never descended into, so the
check stays fast on a repo that accidentally shipped `node_modules`.

## Tests

```sh
npm test
```

13 tests cover every rule's positive and negative case, filename variants, size and
TODO thresholds, source-file detection, scoring and formatting.

## Limits

- Reads the working tree only; git history is not inspected.
- Credential detection is filename-based (no content scanning).
- A committed `node_modules` is reported as one entry, not per file.
- TODO counting skips files over 512 KB and non-source extensions.
- Not a substitute for a secret scanner such as gitleaks or trufflehog.

## License

MIT
