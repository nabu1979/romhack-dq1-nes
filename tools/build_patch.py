#!/usr/bin/env python3
"""Build the FC four-direction hack from two user-supplied, verified ROMs.

No ROM or third-party asset is embedded in this source. Python 3.10+ only.
The generated ROM is private local output. Distribute the IPS patch instead.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JP_SHA1 = '17aa26ecd1197a2cd2b5f02d71aec3342b229d25'
US_SHA1 = '1ecc63aaac50a9612eaa8b69143858c3e48dd0ae'

# Deliberately small assembler for the documented source files. Unknown
# instructions, duplicate labels, or out-of-range branches are hard errors.
OP = {
    'LDA': {'imm':0xA9,'zp':0xA5,'zpx':0xB5,'abs':0xAD,'abx':0xBD,'aby':0xB9,'iny':0xB1},
    'LDX': {'imm':0xA2,'zp':0xA6,'abs':0xAE}, 'LDY': {'imm':0xA0,'zp':0xA4},
    'STA': {'zp':0x85,'abs':0x8D,'abx':0x9D,'aby':0x99,'iny':0x91},
    'STX': {'zp':0x86}, 'AND': {'imm':0x29}, 'ORA': {'imm':0x09,'abs':0x0D},
    'EOR': {'imm':0x49}, 'CPX': {'imm':0xE0}, 'CMP': {'imm':0xC9,'zp':0xC5,'abs':0xCD}, 'BIT': {'abs':0x2C},
    'ASL': {'acc':0x0A}, 'LSR': {'acc':0x4A}, 'INC': {'zp':0xE6,'abs':0xEE}, 'DEC': {'abs':0xCE}, 'ADC': {'imm':0x69,'abs':0x6D}, 'SBC': {'imm':0xE9,'zp':0xE5,'abs':0xED},
    'JMP': {'abs':0x4C}, 'JSR': {'abs':0x20},
    'BNE': {'rel':0xD0}, 'BEQ': {'rel':0xF0}, 'BMI': {'rel':0x30}, 'BCC': {'rel':0x90}, 'BCS': {'rel':0xB0}, 'BPL': {'rel':0x10},
    'RTS': {'imp':0x60}, 'PHA': {'imp':0x48}, 'PLA': {'imp':0x68},
    'PHP': {'imp':0x08}, 'PLP': {'imp':0x28}, 'TXA': {'imp':0x8A},
    'TYA': {'imp':0x98}, 'TAX': {'imp':0xAA}, 'TAY': {'imp':0xA8},
    'TSX': {'imp':0xBA}, 'DEX': {'imp':0xCA}, 'INY': {'imp':0xC8}, 'INX': {'imp':0xE8}, 'CLC': {'imp':0x18}, 'SEC': {'imp':0x38},
}

def assemble(source, origin):
    labels, instructions, pc = {}, [], origin
    for number, line in enumerate(source.splitlines(), 1):
        line = line.split(';')[0].strip()
        if not line:
            continue
        if line.endswith(':'):
            name = line[:-1]
            if name in labels:
                raise ValueError(f'Duplicate label {name}')
            labels[name] = pc
            continue
        parts = line.split(None, 1)
        mnemonic = parts[0].upper()
        operand = parts[1].replace(' ', '') if len(parts) > 1 else ''
        if mnemonic not in OP:
            raise ValueError(f'Unknown instruction on line {number}: {line}')
        if 'rel' in OP[mnemonic]:
            mode, value = 'rel', operand
        elif not operand:
            mode, value = 'imp', ''
        elif operand == 'A':
            mode, value = 'acc', ''
        elif operand.startswith('#'):
            mode, value = 'imm', operand[1:]
        elif operand.startswith('(') and operand.endswith('),Y'):
            mode, value = 'iny', operand[1:-3]
        else:
            suffix = operand[-2:] if operand.endswith((',X', ',Y')) else ''
            value = operand[:-2] if suffix else operand
            short = bool(re.fullmatch(r'\$[0-9A-Fa-f]{1,2}', value))
            mode = ('zp' if short else 'abs') if not suffix else (
                ('zpx' if suffix == ',X' else 'zpy') if short else
                ('abx' if suffix == ',X' else 'aby'))
        if mode not in OP[mnemonic]:
            raise ValueError(f'Unsupported address mode on line {number}: {line}')
        size = 1 if mode in ('imp','acc') else 3 if mode in ('abs','abx','aby') else 2
        instructions.append((pc, mnemonic, mode, value, size))
        pc += size
    result = bytearray()
    for pc, mnemonic, mode, value, size in instructions:
        result.append(OP[mnemonic][mode])
        if size == 1:
            continue
        v = int(value[1:], 16) if value.startswith('$') else labels[value]
        if mode == 'rel':
            v -= pc + 2
            if not -128 <= v <= 127:
                raise ValueError(f'Branch out of range at {pc:04X}')
            v &= 255
        if not 0 <= v < 256 ** (size - 1):
            raise ValueError(f'Operand out of range at {pc:04X}')
        result.extend(v.to_bytes(size - 1, 'little'))
    return bytes(result), labels

def read_verified(path, digest):
    data = Path(path).read_bytes()
    if hashlib.sha1(data).hexdigest() != digest:
        raise ValueError(f'Unsupported ROM or header: {path}; expected SHA-1 {digest}')
    return data

def make_ips(original, modified):
    out = bytearray(b'PATCH')
    pos = 0
    while pos < len(modified):
        if pos < len(original) and original[pos] == modified[pos]:
            pos += 1
            continue
        start = pos
        while pos < len(modified) and pos - start < 65535:
            if pos < len(original) and original[pos] == modified[pos]:
                break
            pos += 1
        if start == 0x454F46:
            raise ValueError('IPS reserved record offset')
        out.extend(start.to_bytes(3, 'big'))
        out.extend((pos-start).to_bytes(2, 'big'))
        out.extend(modified[start:pos])
    return bytes(out + b'EOF')

def apply_counter_facing(out):
    """Explicit audited placements, never infer actors from nearby furniture."""
    placements = json.loads((ROOT/'src/counter-facing.json').read_text())
    for entry in placements:
        offset = int(entry['offset'], 16)
        expected = bytes.fromhex(entry['expected'])
        if bytes(out[offset:offset+3]) != expected:
            raise ValueError(f'Counter NPC signature mismatch at {offset:04X}')
        direction = entry['direction']
        if direction not in range(4):
            raise ValueError('Invalid NPC direction')
        out[offset+1] = (out[offset+1] & 0x9F) | (direction << 5)
    return placements


def build(jp, us):
    if hashlib.sha1(jp).hexdigest() != JP_SHA1 or hashlib.sha1(us).hexdigest() != US_SHA1:
        raise ValueError('Input ROM checksum mismatch')
    boot, boot_labels = assemble((ROOT/'src/bootstrap.asm').read_text(), 0xA838)
    code, labels = assemble((ROOT/'src/runtime.asm').read_text(), 0x6000)
    if len(boot) > 256 or len(code) > 0x7F0:
        raise ValueError('Injected code exceeds reserved space')
    out = bytearray(jp)
    out[5] = 8                       # 64 KiB CHR ROM
    out[6] = 0x11                    # MMC1, vertical, no battery
    out[8] = 1                       # 8 KiB volatile PRG RAM
    counter_facing = apply_counter_facing(out)
    original_table = jp[0x2848:0x2948]
    out[0x2848:0x2948] = boot.ljust(256, b'\xEA')
    hooks = []
    def patch(cpu, expected, replacement, reason):
        offset = cpu - 0x8000 + 16
        expected = bytes.fromhex(expected)
        if bytes(out[offset:offset+len(expected)]) != expected:
            raise ValueError(f'Hook signature mismatch at {cpu:04X}')
        if len(expected) != len(replacement):
            raise ValueError('Hook length mismatch')
        out[offset:offset+len(expected)] = replacement
        hooks.append({'cpu':f'{cpu:04X}', 'bytes':len(expected), 'purpose':reason})
    def call(name):
        return b'\x20' + labels[name].to_bytes(2, 'little')
    patch(0xC46F,'20 8d c5',call('battle_text'),'Battle-only concise message pointers; reuse original decoder')
    patch(0xC481,'20 9b ab',b'\x4c'+labels['battle_text_step'].to_bytes(2,'little'),'Bounded batch rendering for audited battle text')
    patch(0xC475,'20 31 c5',call('battle_text_finish'),'Keep a readable 60-frame hold after batched battle messages')
    patch(0xE436,'20 16 c4 e8',b'\xea'*4,'Omit redundant battle command prompt; menu remains')
    # The original 112-byte CHR read nearly fills NTSC vblank with one CNROM
    # store. Two MMC1 serial selections add enough time to spill into rendering.
    # Keep the original bounded-copy loop and all pointer/length arithmetic;
    # lower its three shared chunk-size immediates to 80 bytes.
    for address in [0xF10B, 0xF112, 0xF121]:
        patch(address, '70', b'\x50', 'Bound CHR data reads to 80 bytes per vblank for MMC1')
    patch(0xC79E,'a9 88 8d 00 20',b'\x20'+boot_labels['start'].to_bytes(2,'little')+b'\xea\xea','MMC1 boot and helper load')
    for address, original in [(0xC495,'8d 94 c4'),(0xC5F3,'8d f2 c5'),(0xC5F9,'8d f8 c5'),(0xC5FF,'8d fe c5'),(0xC605,'8d 04 c6'),(0xEE73,'8d 72 ee')]:
        patch(address, original, call('mapper'), 'CNROM to MMC1 CHR selection')
    for address in [0xC5EB,0xC7FA]:
        patch(address,'20 f1 c5',call('render_bank'),'Restore gameplay graphics separately from raw CHR reads')
    for address, original, name in [(0xC94E,'20 05 b7','up'),(0xC95D,'20 d9 b5','down'),(0xC96C,'20 4d b5','left'),(0xC979,'20 56 b4','right')]:
        patch(address,original,call(name),'Remember direction before movement/collision')
    for address in [0xB949,0xB951]:
        patch(address,'bd 38 a8',call('hero_read'),'Hero directional tile/attribute lookup')
    patch(0xBBD4,'a4 4e 86 4e a6 3c',call('npc_setup')+b'\xea'*3,'Read NPC direction before OAM rendering')
    patch(0xBBFC,'bd 38 a8',call('npc_tile'),'NPC directional tile lookup')
    patch(0xBC02,'bd 39 a8',call('npc_attr'),'NPC directional attribute lookup')
    patch(0xCE16,'20 cc bf 05 c9 ff d0 03 4c 87 cd',b'\xad\xf0\x67'+b'\xea'*8,'Talk in held direction without selection window')
    patch(0xCEF4,'4c 01 cf',b'\x4c'+labels['face_npc'].to_bytes(2,'little'),'Turn the addressed NPC toward the hero')
    patch(0xE3BD,'a5 8d 09 80',call('battle_begin')+b'\xea','Track battle entry independently of overworld NPC sentinel')
    patch(0xEC74,'85 8d a9 02',call('battle_end')+b'\xea','Clear battle state on victory or escape')
    patch(0xB2F8,'20 68 b2',call('map_reset'),'Clear battle state on map load or death return')
    patch(0xB901,'a5 df',b'\xa9\x00','Draw equipped hero normally while princess follows')
    patch(0xBB02,'a9 10',b'\xa9\x20','Reserve four OAM sprites for princess follower')
    patch(0xBC47,'a5 4f 29 0f',call('follower')+b'\xea','Update path history and render princess after NPCs')
    patch(0xCBC8,'a5 3c 85 e0',call('auto_stairs')+b'\xea','Use existing stairs handler only after successful walking entry')
    patch(0xCD91,'a5 d7 c9 01',call('menu_selection')+b'\xea','Map six cursor positions to original command handlers')
    patch(0xCDF0,'4c ee de',b'\x4c'+labels['search_or_take'].to_bytes(2,'little'),'Search unopened chests with the original TAKE routine')
    patch(0x829A,'0a',b'\x08','Shrink field command window and cursor bounds to three rows')
    # Reuse the original field-menu template and Japanese character encoding.
    # $F8 is a dakuten modifier and does not occupy another character column.
    old_menu = jp[0x44F:0x4AB]
    parts = old_menu.split(b'\xff')
    new_rows = [
        '3c 5f 23 1e 16 5f 5f 5f 15 f8 3a 2c 37 5f 5b', # talk / spell
        '3c 5f 15 30 26 f8 32 5f 5f 1d f8 0c 11 f8 5f 5f 5b', # search / item
        '3c 5f 1d 24 f8 30 5f 5f 5f 1b 2f 14 5f 5f 5b', # door / status
    ]
    menu = b'\xff'.join(parts[:3]+[bytes.fromhex(row) for row in new_rows])+b'\xff'
    patch(0x843F,old_menu.hex(),menu.ljust(len(old_menu),b'\xff'),'Reorder field menu to talk/spell, search/item, door/status')
    # All four original CHR banks remain byte-identical.
    graphics = jp[0x8010:0x9010] + us[0x12010:0x13010]
    helper = bytearray(8192)
    helper[:len(code)] = code
    descriptors = bytearray(us[0x1344:0x1744])
    # The donor's princess side-facing entries are inconsistent between frames.
    # Use its complete right-facing head for both phases, then mirror each whole
    # right-facing metasprite for the left-facing page (including attributes).
    head = bytes(descriptors[0x3D0:0x3D4])
    for phase in (0, 8):
        right = 0x1D0 + phase
        left = 0x3D0 + phase
        descriptors[right:right+4] = head
        for target, source in enumerate((1, 0, 3, 2)):
            descriptors[left+target*2] = descriptors[right+source*2]
            descriptors[left+target*2+1] = descriptors[right+source*2+1] ^ 0x40
    helper[0x1000:0x1400] = descriptors
    helper[0x1400:0x1500] = original_table
    battle_messages = json.loads((ROOT/'src/battle-messages.json').read_text())
    if len(battle_messages) > 50:
        raise ValueError('Battle message pointer table exceeds 256 bytes')
    cursor = 0x1600
    for i, entry in enumerate(battle_messages):
        pointer = int(entry['original_pointer'], 16)
        original = bytes.fromhex(entry['original_hex'])
        if jp[0xA010+pointer:0xA010+pointer+len(original)] != original:
            raise ValueError(f'Battle message signature mismatch {entry["id"]}')
        replacement = bytes.fromhex(entry['replacement_hex'])
        if not replacement or replacement[-1] not in (0xFC, 0xFF):
            raise ValueError('Battle message must have original-engine terminator')
        if cursor + len(replacement) > 0x2000:
            raise ValueError('Battle text exceeds reserved RAM image')
        offset = 0x1500 + 5*i
        helper[offset:offset+5] = pointer.to_bytes(2,'little') + (0x6000+cursor).to_bytes(2,'little') + bytes([int(entry['batch'])])
        helper[cursor:cursor+len(replacement)] = replacement
        entry['replacement_cpu'] = f'{0x6000+cursor:04X}'
        cursor += len(replacement)
    out.extend(graphics + helper + bytes(16384))
    assert len(out) == 16 + 32768 + 65536
    assert out[0x8010:0x10010] == jp[0x8010:0x10010]
    manifest = {'battle_messages':battle_messages,'counter_facing':counter_facing,'base_sha1':JP_SHA1,'donor_sha1':US_SHA1,'mapper':1,
                'prg_bytes':32768,'chr_bytes':65536,'work_ram_bytes':8192,
                'battery':False,'bootstrap_bytes':len(boot),'runtime_bytes':len(code),
                'symbols':{k:f'{v:04X}' for k,v in labels.items()},'hooks':hooks,
                'output_sha1':hashlib.sha1(out).hexdigest()}
    return bytes(out), manifest

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('japan', type=Path)
    parser.add_argument('usa_rev1', type=Path)
    parser.add_argument('--rom-out', type=Path, default=ROOT/'build/dq1-four-directions.nes')
    parser.add_argument('--ips-out', type=Path, default=ROOT/'build/dq1-four-directions.ips')
    parser.add_argument('--manifest-out', type=Path, default=ROOT/'build/manifest.json')
    args = parser.parse_args()
    inputs = {args.japan.resolve(), args.usa_rev1.resolve()}
    outputs = [args.rom_out, args.ips_out, args.manifest_out]
    if len({p.resolve() for p in outputs}) != 3 or any(p.resolve() in inputs for p in outputs):
        parser.error('Output paths must be distinct and must not overwrite input ROMs')
    jp = read_verified(args.japan, JP_SHA1)
    us = read_verified(args.usa_rev1, US_SHA1)
    result, manifest = build(jp, us)
    for path in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
    args.rom_out.write_bytes(result)
    args.ips_out.write_bytes(make_ips(jp,result))
    args.manifest_out.write_text(json.dumps(manifest,indent=2)+'\n')
    print(json.dumps(manifest,indent=2))

if __name__ == '__main__':
    main()
