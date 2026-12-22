# Survey Lens — SPSS & Stata Codebook Diff

[![CI](https://github.com/any1tan/survey-codebook-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/any1tan/survey-codebook-diff/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-Install-a60ee5)](https://open-vsx.org/extension/any1tan/survey-codebook-diff)

Compare two waves of a survey before merging them. Open local SPSS (`.sav`, `.zsav`) or Stata (`.dta`) files inside **VS Code** to inspect variable names, question wording, value labels, and user-defined missing codes — with zero telemetry and zero uploads.

![Survey Lens missing codes comparison](docs/desk-risk.png)

## Why a Single Missing Code Breaks Your Merge

In the built-in synthetic example (`Survey Lens: Try the Missing Codes Example`), 100 valid ratings sum to `300`, and 20 rows contain `-99` for a skipped question. Wave A marks `-99` as missing; Wave B keeps the `"Skipped"` label but drops the missing-value rule — pulling the mean from **`3.0`** down to **`-14.0`**!

And for `channel`, code `1` switches from `Web` to `Store`, silently corrupting grouped counts if you append without diffing the codebook first.

![Survey Lens codebook overview](docs/desk-demo.png)

## Install

- **Open VSX:** [open-vsx.org/extension/any1tan/survey-codebook-diff](https://open-vsx.org/extension/any1tan/survey-codebook-diff)
- **Manual `.vsix`:** Download the latest `.vsix` from [GitHub Releases](https://github.com/any1tan/survey-codebook-diff/releases/latest) and run:

```bash
code --install-extension survey-codebook-diff-1.0.0.vsix
```

## Usage

1. Right-click a local `.sav`, `.zsav`, or `.dta` file in Explorer and select **Survey Lens – Open Survey Dictionary** (or launch from the Command Palette).
2. Compare two files by choosing Wave A (original) and Wave B (newer).
3. Filter by status: **Check** (merge-breaking differences), **Review** (other label/rule differences), **New** (added variables).
4. Export a clean Markdown summary or structured JSON codebook diff.

## Privacy & Supported Formats

- **100% local processing:** No telemetry, background scans, or network requests. Reports omit case rows and source paths.
- **Formats:** Standard SPSS `.sav` / `.zsav` dictionaries and Stata releases 117–119 (Stata 117 uses Windows-1252 label decoding).
- **Budgets:** Up to 20,000 variables, 60,000 value-label entries, 120,000 label references, and a 12 MiB dictionary budget.

## Free Open-Source Extension vs Pro Mac App (`StatTableDesk`)

| Feature | Survey Lens VS Code (`MIT`) | StatTableDesk for Mac ([Overview](https://scrollytellinggenerator.com/mac)) |
| --- | --- | --- |
| Inspect & diff SAV / ZSAV / DTA codebooks | Free, local, open source | Included |
| Missing-code & value-label risk highlighting | Free | Included |
| Markdown & JSON dictionary diff reports | Free | Included |
| Browse & export raw data rows to CSV / Excel | Not included (metadata only) | Free up to 100 rows; **Pro unlocks full & batch exports** |
| Native macOS app (no VS Code required) | — | [Mac App Store](https://apps.apple.com/us/app/stattabledesk-sav-dta/id6841832475?mt=12) · [Direct DMG](https://scrollytellinggenerator.com/mac/downloads/StatTableDesk.dmg) |

## Run Tests Locally

```bash
npm test
```

Runs 26 unit tests covering SPSS SAV/ZSAV, Stata DTA dictionaries, missing-value detection, Unicode labels, and report export safety.

## License

[MIT](LICENSE)
