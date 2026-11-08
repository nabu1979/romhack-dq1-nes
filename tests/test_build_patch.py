"""ROM-free checks for assembly validation and IPS interoperability."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('build_patch', Path(__file__).resolve().parents[1]/'tools/build_patch.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def apply_ips(source, patch):
    result = bytearray(source)
    assert patch[:5] == b'PATCH'
    pos = 5
    while patch[pos:pos+3] != b'EOF':
        offset = int.from_bytes(patch[pos:pos+3], 'big')
        size = int.from_bytes(patch[pos+3:pos+5], 'big')
        assert size  # builder uses literal records only
        pos += 5
        result.extend(bytes(max(0, offset+size-len(result))))
        result[offset:offset+size] = patch[pos:pos+size]
        pos += size
    assert pos+3 == len(patch)
    return bytes(result)


class BuildTests(unittest.TestCase):
    def test_ips_extension_and_record_boundary(self):
        original = bytes(range(256))*300
        target = b'NES\x1a'+original[4:40]+bytes(70000)+original[70040:]+bytes(32768)
        self.assertEqual(apply_ips(original, builder.make_ips(original,target)),target)

    def test_ips_unchanged(self):
        self.assertEqual(builder.make_ips(b'abc',b'abc'),b'PATCHEOF')

    def test_assembler_modes_and_branch(self):
        binary, labels = builder.assemble('start:\n LDA #$42\n STA $00\n LDA $0052,Y\n BNE start\n RTS',0x6000)
        self.assertEqual(binary,bytes.fromhex('a9 42 85 00 b9 52 00 d0 f7 60'))
        self.assertEqual(labels,{'start':0x6000})

    def test_assembler_rejects_invalid_input(self):
        for source in ['x:\nx:', 'BAD $00', 'LDA #$100', 'BNE far\n'+'RTS\n'*129+'far:\nRTS']:
            with self.subTest(source=source[:20]), self.assertRaises(ValueError):
                builder.assemble(source,0x6000)

    def test_counter_bits_and_signatures(self):
        import json
        entries = json.loads((builder.ROOT/'src/counter-facing.json').read_text())
        data = bytearray(65552)
        for e in entries:
            o = int(e['offset'],16)
            data[o:o+3] = bytes.fromhex(e['expected'])
        original = bytes(data)
        builder.apply_counter_facing(data)
        differences = [i for i,(a,b) in enumerate(zip(original,data)) if a != b]
        self.assertEqual(len(entries),27)
        self.assertEqual(len(differences),24)
        self.assertTrue(all((original[i]^data[i]) & ~0x60 == 0 for i in differences))
        with self.assertRaisesRegex(ValueError,'signature'):
            builder.apply_counter_facing(bytearray(65552))

    def test_battle_runtime_and_table_bounds(self):
        import json
        entries = json.loads((builder.ROOT/'src/battle-messages.json').read_text())
        self.assertEqual(len(entries),13)
        self.assertEqual(sum(e['batch'] for e in entries),11)
        self.assertLessEqual(len(entries),50)
        self.assertEqual(len({e['original_pointer'] for e in entries}),len(entries))
        code, labels = builder.assemble((builder.ROOT/'src/runtime.asm').read_text(),0x6000)
        self.assertLess(len(code),0x7F0)
        for name in ['battle_text','battle_text_step','battle_text_finish']:
            self.assertIn(name,labels)
        self.assertLess(sum(len(bytes.fromhex(e['replacement_hex'])) for e in entries),0xA00)
        for e in entries:
            self.assertIn(bytes.fromhex(e['replacement_hex'])[-1],(0xFC,0xFF))

    def test_wrong_rom_is_rejected(self):
        with self.assertRaisesRegex(ValueError,'checksum'):
            builder.build(bytes(65552),bytes(81936))


if __name__ == '__main__':
    unittest.main()
