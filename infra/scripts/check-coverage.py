#!/usr/bin/env python3
"""
Merges Coverlet Cobertura XML reports across test projects, excludes generated EF Core
Migrations, prints a per-package line-coverage table, and enforces a minimum line-rate gate.

Usage:
  python3 infra/scripts/check-coverage.py backend/TestResults --min-line-rate 55
"""

import argparse
import glob
import os
import sys
import xml.etree.ElementTree as ET


def main() -> int:
    parser = argparse.ArgumentParser(description="Enforce merged Cobertura line-coverage gate.")
    parser.add_argument("results_dir", help="Directory containing coverage.cobertura.xml files")
    parser.add_argument(
        "--min-line-rate",
        type=float,
        default=55.0,
        help="Minimum required merged line coverage percentage (default: 55.0)",
    )
    args = parser.parse_args()

    pattern = os.path.join(args.results_dir, "**", "coverage.cobertura.xml")
    files = sorted(glob.glob(pattern, recursive=True))
    if not files:
        print(f"[coverage-gate] ERROR: No coverage.cobertura.xml files found under {args.results_dir}", file=sys.stderr)
        return 1

    merged: dict[tuple[str, str, str], int] = {}
    for path in files:
        root = ET.parse(path).getroot()
        for pkg in root.findall(".//package"):
            pkg_name = pkg.attrib.get("name", "unknown")
            for cls in pkg.findall(".//class"):
                filename = cls.attrib.get("filename", "")
                if "/Migrations/" in filename or "\\Migrations\\" in filename:
                    continue
                for line in cls.findall(".//line"):
                    key = (pkg_name, filename, line.attrib["number"])
                    hits = int(line.attrib.get("hits", "0"))
                    merged[key] = max(merged.get(key, 0), hits)

    by_pkg: dict[str, list[int]] = {}
    for (pkg_name, _filename, _line_no), hits in merged.items():
        totals = by_pkg.setdefault(pkg_name, [0, 0])
        totals[0] += 1
        if hits > 0:
            totals[1] += 1

    total_lines = sum(v[0] for v in by_pkg.values())
    covered_lines = sum(v[1] for v in by_pkg.values())
    if total_lines == 0:
        print("[coverage-gate] ERROR: No coverable lines found.", file=sys.stderr)
        return 1

    print(f"[coverage-gate] Merged {len(files)} Cobertura report(s) (excluding Migrations/):")
    for pkg_name in sorted(by_pkg):
        tot, cov = by_pkg[pkg_name]
        pct = 100.0 * cov / tot if tot else 0.0
        print(f"  {pkg_name:38s} {cov:4d}/{tot:4d} ({pct:5.1f}%)")

    total_pct = 100.0 * covered_lines / total_lines
    print(f"  {'TOTAL':38s} {covered_lines:4d}/{total_lines:4d} ({total_pct:5.1f}%)")

    if total_pct < args.min_line_rate:
        print(
            f"[coverage-gate] FAIL: Line coverage {total_pct:.1f}% is below required {args.min_line_rate:.1f}%.",
            file=sys.stderr,
        )
        return 1

    print(f"[coverage-gate] PASS: Line coverage {total_pct:.1f}% >= {args.min_line_rate:.1f}%.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
