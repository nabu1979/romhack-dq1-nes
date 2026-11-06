; MMC1: 32 KiB PRG, 8 KiB CHR banks, vertical mirroring, 8 KiB work RAM.
; Runs in the former FC sprite descriptor table, before NMI is enabled.
start:
    LDA #$80
    STA $8000
    LDA #$02
    LDX #$05
control:
    STA $8000
    LSR A
    DEX
    BNE control
    LDA #$00
    LDX #$05
prg:
    STA $E000
    LSR A
    DEX
    BNE prg
    LDA #$0A
    JSR chr
    BIT $2002
    LDA #$00
    STA $2006
    STA $2006
    STA $00
    LDA #$60
    STA $01
    LDA $2007
    LDX #$20
    LDY #$00
copy:
    LDA $2007
    STA ($00),Y
    INY
    BNE copy
    INC $01
    DEX
    BNE copy
    LDA #$08
    JSR chr
    ; Start facing the king above the hero in the opening throne room.
    LDA #$00
    STA $67F0
    LDA #$00
    STA $00
    STA $01
    LDA #$88
    STA $2000
    RTS
chr:
    LDX #$05
chr_loop:
    STA $A000
    LSR A
    DEX
    BNE chr_loop
    RTS
