"""Read-only comparisons for the exact ROM payloads documented in Issue #1.
Usage: python tools/compare_roms.py JAPAN.nes USA_REV1.nes
No ROM bytes are written to disk.
"""
import argparse
import hashlib
import json
import struct
from pathlib import Path

def read_rom(path, expected):
    data = Path(path).read_bytes()
    if len(data) < 16 or data[:4] != b"NES\x1a":
        raise ValueError("Expected iNES file")
    if data[6] & 4:
        raise ValueError("Trainer not supported")
    if data[7] & 12:
        raise ValueError("Expected legacy iNES format")
    size = 16 + data[4] * 16384 + data[5] * 8192
    if len(data) != size:
        raise ValueError("ROM length disagrees with header")
    if hashlib.sha1(data[16:]).hexdigest() != expected:
        raise ValueError("Unsupported ROM payload/revision")
    return data

def credit_layout(data, start, end):
    """Count the bounded credits command stream, not text or graphics assets."""
    offset, pages, records = start, 0, 0
    while offset < end:
        if offset + 2 > end:
            raise ValueError('Truncated credit record address')
        address = int.from_bytes(data[offset:offset + 2], 'little')
        if not 0x2000 <= address < 0x2400:
            raise ValueError('Invalid credit PPU address')
        offset += 2
        records += 1
        while True:
            if offset >= end:
                raise ValueError('Unterminated credit record')
            opcode = data[offset]
            offset += 1
            if opcode in (0xFC, 0xFD):
                pages += opcode == 0xFD
                break
            if opcode == 0xF7:
                if offset + 2 > end:
                    raise ValueError('Truncated credit repeat command')
                offset += 2
    return {'file_start': hex(start), 'file_end_exclusive': hex(end),
            'bytes': end - start, 'records': records, 'pages': pages}


def compare(jp, us):
    jlevels = struct.unpack_from("<30H", jp, 0xAC)
    ulevels = struct.unpack_from("<30H", us, 0xF36B)
    return {
        "level_threshold_differences": [
            {"level": i + 1, "jp": a, "us": b}
            for i, (a, b) in enumerate(zip(jlevels, ulevels)) if a != b
        ],
        "base_stats_180_bytes_equal":
            jp[0xBF10:0xBFC4] == us[0x60DD:0x6191],
        "enemy_table_640_bytes_equal":
            jp[0xF24C:0xF4CC] == us[0x5E5B:0x60DB],
        "sprite_table_bytes": {"jp": 256, "us": 1024},
        "sprite_tile_ids": {
            "jp": len(set(jp[0x2848:0x2948:2])),
            "us": len(set(us[0x1344:0x1744:2])),
        },
        "credits": {
            "jp": credit_layout(jp, 0xD710, 0xDACC),
            "us": credit_layout(us, 0x549D, 0x595F),
        },
        "caution": "Table equality does not establish equality of battle calculations.",
    }

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("japan")
    parser.add_argument("usa_rev1")
    args = parser.parse_args()
    jp = read_rom(args.japan, "4e72277dc2ab3b70b29086c0664014caf6e16cb2")
    us = read_rom(args.usa_rev1, "240e445ab95c3a5afbef63e9239eacc9f9fe1e19")
    print(json.dumps(compare(jp, us), indent=2))

