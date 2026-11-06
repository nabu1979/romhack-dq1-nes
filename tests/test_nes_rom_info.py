"""Tests with synthetic bytes only; no game assets or ROM contents."""

import importlib.util
from pathlib import Path
import tempfile
import unittest

SRC = Path(__file__).resolve().parents[1] / "tools" / "nes_rom_info.py"
spec = importlib.util.spec_from_file_location("nes_rom_info", SRC)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def sample_rom(prg_banks, chr_banks, flags6, flags7=0, *, trainer=False):
    header = bytearray(16)
    header[:4] = b"NES\x1a"
    header[4] = prg_banks
    header[5] = chr_banks
    header[6] = flags6 | (4 if trainer else 0)
    header[7] = flags7
    return (bytes(header) + (b"X" * 512 if trainer else b"")
            + b"P" * (prg_banks * 16384) + b"C" * (chr_banks * 8192))


class TestRomInspector(unittest.TestCase):
    def inspect(self, data):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "sample.nes"
            path.write_bytes(data)
            return module.inspect_rom(path)

    def test_famicom_cnrom_profile(self):
        r = self.inspect(sample_rom(2, 4, 0x30))
        self.assertEqual(r["mapper"], 3)
        self.assertEqual(r["prg_bytes"], 32768)
        self.assertEqual(r["chr_bytes"], 32768)
        self.assertFalse(r["battery_sram_flag"])
        self.assertEqual(len(r["prg_bank_md5"]), 2)
        self.assertEqual(r["unparsed_trailing_bytes"], 0)

    def test_nes_mmc1_profile(self):
        r = self.inspect(sample_rom(4, 2, 0x12))
        self.assertEqual(r["mapper"], 1)
        self.assertEqual(r["prg_bytes"], 65536)
        self.assertEqual(r["chr_bytes"], 16384)
        self.assertTrue(r["battery_sram_flag"])
        self.assertFalse(r["matches_nmikstas_dw_prg0_prg_md5"])

    def test_trainer_and_tail(self):
        r = self.inspect(sample_rom(1, 1, 0x00, trainer=True) + b"tail")
        self.assertEqual(r["trainer_bytes"], 512)
        self.assertEqual(r["unparsed_trailing_bytes"], 4)

    def test_invalid_header(self):
        with self.assertRaises(module.UnsupportedRom):
            self.inspect(b"NOT-A-ROM")

    def test_truncation(self):
        with self.assertRaises(module.UnsupportedRom):
            self.inspect(sample_rom(1, 1, 0x00)[:-1])

    def test_nes2_rejected(self):
        with self.assertRaises(module.UnsupportedRom):
            self.inspect(sample_rom(1, 1, 0x00, flags7=0x08))


if __name__ == "__main__":
    unittest.main()
