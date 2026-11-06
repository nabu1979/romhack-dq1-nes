#!/usr/bin/env python3
"""Read-only inspection of iNES (v1) ROM metadata and PRG bank fingerprints.

This tool never modifies the given ROM and never outputs any ROM bytes.
Only use ROM files you are authorized to possess.
"""

import argparse
import hashlib
import json
from pathlib import Path
import sys

PRG_BANK_BYTES = 16 * 1024
CHR_BANK_BYTES = 8 * 1024
TRAINER_BYTES = 512
HEADER_BYTES = 16

# Documented checksums from nmikstas/dragon-warrior-disassembly/build_script.
# These belong to an identified North American build (Rev 0 / PRG0),
# not to every released Dragon Warrior ROM.
DW_PRG0_BANK_MD5 = (
    "4494467c3c7f3401a5ea25947814b8bd",
    "e34c39bfb3069bc6c563b0e614b22a49",
    "0135d12602c3efb5728a0f220ae916fd",
    "aae638b52ffc7a720a63d6ef1700a2b3",
)


class UnsupportedRom(ValueError):
    """The supplied file is not a supported iNES 1.0 ROM."""


def digest(data: bytes, algorithm: str = "sha1") -> str:
    h = hashlib.new(algorithm)
    h.update(data)
    return h.hexdigest()


def inspect_rom(path: Path) -> dict:
    """Inspect and fingerprint the file without modifying it."""
    data = path.read_bytes()
    if len(data) < HEADER_BYTES or data[:4] != b"NES\x1a":
        raise UnsupportedRom("not an iNES ROM (16-byte NES\\x1a header missing)")
    header = data[:HEADER_BYTES]
    if header[7] & 0x0C == 0x08:
        raise UnsupportedRom("NES 2.0 header: not supported by this iNES 1.0 inspector")

    flags6, flags7 = header[6], header[7]
    trainer_bytes = TRAINER_BYTES if flags6 & 0x04 else 0
    prg_len = header[4] * PRG_BANK_BYTES
    chr_len = header[5] * CHR_BANK_BYTES
    required_len = HEADER_BYTES + trainer_bytes + prg_len + chr_len
    if len(data) < required_len:
        raise UnsupportedRom(
            f"truncated ROM: header declares {required_len} bytes, file has {len(data)}"
        )

    prg_start = HEADER_BYTES + trainer_bytes
    prg = data[prg_start:prg_start + prg_len]
    chr_data = data[prg_start + prg_len:prg_start + prg_len + chr_len]
    prg_bank_md5 = [
        digest(prg[i:i + PRG_BANK_BYTES], "md5")
        for i in range(0, prg_len, PRG_BANK_BYTES)
    ]
    mapper = (flags6 >> 4) | (flags7 & 0xF0)
    mirroring = (
        "four-screen" if flags6 & 0x08 else
        "vertical" if flags6 & 0x01 else "horizontal"
    )

    return {
        "file": str(path),
        "format": "iNES 1.0",
        "file_bytes": len(data),
        "sha1_file": digest(data),
        "sha1_prg": digest(prg),
        "sha1_chr": digest(chr_data) if chr_data else None,
        "mapper": mapper,
        "prg_bytes": prg_len,
        "chr_bytes": chr_len,
        "prg_banks_16k": header[4],
        "chr_banks_8k": header[5],
        "trainer_bytes": trainer_bytes,
        "battery_sram_flag": bool(flags6 & 0x02),
        "mirroring": mirroring,
        "unparsed_trailing_bytes": len(data) - required_len,
        "prg_bank_md5": prg_bank_md5,
        "matches_nmikstas_dw_prg0_prg_md5": tuple(prg_bank_md5) == DW_PRG0_BANK_MD5,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rom", type=Path, nargs="+", help="local iNES ROM file(s)")
    parser.add_argument("--json", action="store_true", help="output JSON instead of text")
    args = parser.parse_args(argv)
    results, failures = [], []
    for path in args.rom:
        try:
            results.append(inspect_rom(path))
        except (OSError, ValueError) as exc:
            failures.append({"file": str(path), "error": str(exc)})

    if args.json:
        print(json.dumps({"roms": results, "errors": failures}, indent=2, ensure_ascii=False))
    else:
        for result in results:
            print(f"File: {result['file']}")
            for key, value in result.items():
                if key != "file":
                    print(f"  {key}: {value}")
        for entry in failures:
            print(f"Error: {entry['file']}: {entry['error']}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
