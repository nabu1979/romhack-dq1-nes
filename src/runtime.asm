; Loaded from CHR bank 5 into $6000-$7FFF at reset.
; $67F0: hero direction (up/right/down/left = 0/1/2/3).
; $67F1: current NPC direction, temporary during drawing.
; $7000-$73FF: NES descriptors. $7400-$74FF: original FC descriptors.

; Replacement for all six original CNROM stores. Preserve A/X/Y/P exactly.
mapper:
    PHP
    PHA
    TXA
    PHA
    TSX
    LDA $0102,X
    AND #$07
selected:
    ASL A
    LDX #$05
serial:
    STA $A000
    LSR A
    DEX
    BNE serial
    PLA
    TAX
    PLA
    PLP
    RTS

; Rendering bank restore is distinct from raw CHR data access.
render_bank:
    LDA $6805
    BMI render_original
    LDA #$34
    JMP mapper
render_original:
    LDA #$30
    JMP mapper

up:
    PHA
    LDA #$00
    STA $67F0
    PLA
    JMP $B705
down:
    PHA
    LDA #$02
    STA $67F0
    PLA
    JMP $B5D9
left:
    PHA
    LDA #$03
    STA $67F0
    PLA
    JMP $B54D
right:
    PHA
    LDA #$01
    STA $67F0
    PLA
    JMP $B456

; Called instead of LDY $4E / STX $4E / LDX $3C.
npc_setup:
    LDY $4E
    STX $4E
    LDA $52,X
    LSR A
    LSR A
    LSR A
    LSR A
    LSR A
    AND #$03
    STA $67F1
    LDX $3C
    RTS

hero_read:
    LDA $6805
    BMI hero_original
    LDA $67F0
    BEQ hero_up
    CMP #$01
    BEQ hero_right
    CMP #$02
    BEQ hero_down
    LDA $7300,X
    RTS
hero_up:
    LDA $7000,X
    RTS
hero_right:
    LDA $7100,X
    RTS
hero_down:
    LDA $7200,X
    RTS
hero_original:
    LDA $7400,X
    RTS

npc_tile:
    LDA $6805
    BMI npc_tile_original
    LDA $67F1
    BEQ npc_tile_up
    CMP #$01
    BEQ npc_tile_right
    CMP #$02
    BEQ npc_tile_down
    LDA $7300,X
    RTS
npc_tile_up:
    LDA $7000,X
    RTS
npc_tile_right:
    LDA $7100,X
    RTS
npc_tile_down:
    LDA $7200,X
    RTS
npc_tile_original:
    LDA $7400,X
    RTS

npc_attr:
    LDA $6805
    BMI npc_attr_original
    LDA $67F1
    BEQ npc_attr_up
    CMP #$01
    BEQ npc_attr_right
    CMP #$02
    BEQ npc_attr_down
    LDA $7301,X
    RTS
npc_attr_up:
    LDA $7001,X
    RTS
npc_attr_right:
    LDA $7101,X
    RTS
npc_attr_down:
    LDA $7201,X
    RTS
npc_attr_original:
    LDA $7401,X
    RTS

; Entry after the existing target search found an NPC (Y = NPC record).
face_npc:
    PHP
    PHA
    TXA
    PHA
    TYA
    PHA
    LDA $67F0
    EOR #$02
    ASL A
    ASL A
    ASL A
    ASL A
    ASL A
    STA $67F1
    LDA $0052,Y
    AND #$9F
    ORA $67F1
    STA $0052,Y
    JSR $AB9B
    JSR $B8ED
    PLA
    TAY
    PLA
    TAX
    PLA
    PLP
    JMP $CF01

; Princess follower. 16-pixel path delay, sampled from world pixel coordinates.
; State $67F2-$67FF; ring arrays $6900/$6920/$6940/$6960/$6980.
; Four OAM entries $0210-$021F are reserved before the NPC list.
follower:
    PHP
    TXA
    PHA
    TYA
    PHA
    LDA $0A
    PHA
    LDA $0B
    PHA
    LDA $3C
    PHA
    LDA $3D
    PHA
    LDA $3E
    PHA
    LDA $3F
    PHA
    LDA $40
    PHA
    LDA $41
    PHA
    LDA $42
    PHA
    LDA $43
    PHA
    LDA $6805
    BEQ follower_field
    JMP follower_exit
follower_field:
    LDA $DF
    AND #$01
    BNE follower_active
    STA $67F2
    JMP follower_hide
follower_active:
    LDA $67F2
    BEQ follower_reset
    LDA $45
    CMP $67F3
    BNE follower_reset
    LDA $90
    SEC
    SBC $67F4
    STA $67F8
    LDA $91
    SBC $67FE
    STA $6800
    LDA $92
    SEC
    SBC $67F5
    STA $67F9
    LDA $93
    SBC $67FF
    STA $6801
    JSR follower_valid_delta
    BCS follower_delta_ok
    JMP follower_reset
follower_delta_ok:
    LDA $67F8
    BEQ follower_y
    LDA $67F9
    BNE follower_reset
    LDA $67F8
    CMP #$11
    BCC follower_right
    CMP #$F0
    BCS follower_left
    JMP follower_reset
follower_y:
    LDA $67F9
    BNE follower_y_moved
    JMP follower_draw
follower_y_moved:
    CMP #$11
    BCC follower_down
    CMP #$F0
    BCS follower_up
follower_reset:
    LDA #$01
    STA $67F2
    LDA $45
    STA $67F3
    LDA $90
    STA $67F4
    STA $6802
    LDA $92
    STA $67F5
    STA $6803
    LDA $91
    STA $67FE
    LDA $93
    STA $67FF
    LDA #$00
    STA $67F6
    LDA $67F0
    STA $6804
    STA $67F7
    LDX #$0F
follower_fill:
    JSR follower_store
    DEX
    BPL follower_fill
    JMP follower_draw
follower_right:
    LDA #$01
    STA $67F7
    LDA $67F8
    JMP follower_count
follower_left:
    LDA #$03
    STA $67F7
    LDA $67F8
    JMP follower_negative
follower_down:
    LDA #$02
    STA $67F7
    LDA $67F9
    JMP follower_count
follower_up:
    LDA #$00
    STA $67F7
    LDA $67F9
follower_negative:
    EOR #$FF
    CLC
    ADC #$01
follower_count:
    STA $67FC
follower_step:
    LDX $67F6
    JSR follower_store
    INX
    TXA
    AND #$0F
    STA $67F6
    LDA $67F7
    BEQ follower_step_up
    CMP #$01
    BEQ follower_step_right
    CMP #$02
    BEQ follower_step_down
    LDA $67F4
    BNE follower_left_low
    DEC $67FE
follower_left_low:
    DEC $67F4
    JMP follower_step_end
follower_step_up:
    LDA $67F5
    BNE follower_up_low
    DEC $67FF
follower_up_low:
    DEC $67F5
    JMP follower_step_end
follower_step_right:
    INC $67F4
    BNE follower_step_end
    INC $67FE
    JMP follower_step_end
follower_step_down:
    INC $67F5
    BNE follower_step_end
    INC $67FF
follower_step_end:
    DEC $67FC
    BNE follower_step
follower_draw:
    JSR follower_facing
    LDX $67F6
    LDA $6960,X
    STA $42
    LDA $6980,X
    STA $43
    JSR $BC6E
    LDA $40
    CMP #$FF
    BNE follower_hide
    LDX $67F6
    LDA $6900,X
    SEC
    SBC $90
    CLC
    ADC #$80
    STA $67FA
    LDA $6920,X
    SEC
    SBC $92
    CLC
    ADC #$6F
    STA $67FB
    LDA $6804
    STA $67F1
    LDA $50
    AND #$08
    ORA #$D0
    TAX
    LDY #$10
    JSR follower_emit
    JSR follower_x_plus
    JSR follower_emit
    LDA $67FA
    SEC
    SBC #$08
    STA $67FA
    LDA $67FB
    CLC
    ADC #$08
    STA $67FB
    JSR follower_emit
    JSR follower_x_plus
    JSR follower_emit
    JMP follower_exit
follower_hide:
    LDA #$F0
    STA $0210
    STA $0214
    STA $0218
    STA $021C
follower_exit:
    PLA
    STA $43
    PLA
    STA $42
    PLA
    STA $41
    PLA
    STA $40
    PLA
    STA $3F
    PLA
    STA $3E
    PLA
    STA $3D
    PLA
    STA $3C
    PLA
    STA $0B
    PLA
    STA $0A
    PLA
    TAY
    PLA
    TAX
    PLP
    LDA $4F
    AND #$0F
    RTS
follower_x_plus:
    LDA $67FA
    CLC
    ADC #$08
    STA $67FA
    RTS
follower_emit:
    LDA $67FB
    STA $0200,Y
    JSR npc_tile
    STA $0201,Y
    JSR npc_attr
    STA $0202,Y
    LDA $67FA
    STA $0203,Y
    INX
    INX
    INY
    INY
    INY
    INY
    RTS
follower_store:
    LDA $67F4
    STA $6900,X
    LSR A
    LSR A
    LSR A
    LSR A
    STA $67FD
    LDA $67FE
    ASL A
    ASL A
    ASL A
    ASL A
    ORA $67FD
    STA $6960,X
    LDA $67F5
    STA $6920,X
    LSR A
    LSR A
    LSR A
    LSR A
    STA $67FD
    LDA $67FF
    ASL A
    ASL A
    ASL A
    ASL A
    ORA $67FD
    STA $6980,X
    LDA $67F7
    STA $6940,X
    RTS

; Reject same-map teleports, including low-byte aliases 256 pixels apart.
follower_valid_delta:
    LDX #$00
follower_validate_axis:
    LDA $6800,X
    BEQ follower_validate_positive
    CMP #$FF
    BNE follower_invalid
    LDA $67F8,X
    CMP #$F0
    BCC follower_invalid
    JMP follower_validate_next
follower_validate_positive:
    LDA $67F8,X
    CMP #$11
    BCS follower_invalid
follower_validate_next:
    INX
    CPX #$02
    BNE follower_validate_axis
    SEC
    RTS
follower_invalid:
    CLC
    RTS

; Face the direction the follower actually travelled. Hold facing while idle.
; Ring entries describe the next outgoing step, which is too early at corners.
follower_facing:
    LDX $67F6
    LDA $6900,X
    SEC
    SBC $6802
    BEQ follower_facing_y
    BMI follower_facing_left
    LDA #$01
    BNE follower_facing_set
follower_facing_left:
    LDA #$03
    BNE follower_facing_set
follower_facing_y:
    LDA $6920,X
    SEC
    SBC $6803
    BEQ follower_facing_save
    BMI follower_facing_up
    LDA #$02
    BNE follower_facing_set
follower_facing_up:
    LDA #$00
follower_facing_set:
    STA $6804
follower_facing_save:
    LDA $6900,X
    STA $6802
    LDA $6920,X
    STA $6803
    RTS

; $8D=$FF is shared by overworld exploration AND overworld battles.
; Track the real battle lifecycle without altering the game's $8D semantics.
battle_begin:
    LDA $8D
    ORA #$80
    STA $6805
    RTS
battle_end:
    STA $8D
    LDA #$00
    STA $6805
    JSR render_bank
    LDA #$02
    RTS
map_reset:
    LDA #$00
    STA $6805
    JMP $B268

; Only the four normal-input movement completions reach $CBC8 via $B41C.
; Collision/idle/map-arrival paths do not. Reuse the resolved tile from $AD95,
; including its hidden-stair discovery check. The original stairs body is untouched.
auto_stairs:
    LDA $3C
    STA $E0
    CMP #$03
    BEQ auto_stairs_enter
    CMP #$05
    BEQ auto_stairs_enter
    RTS

auto_stairs_enter:
    ; Discard only this hook's JSR return. The existing stairs/map loader must
    ; return to the original movement caller, not resume tile hazard handling.
    PLA
    PLA
    JMP $D7AF

; Convert the new column-major six-item cursor index to the original dispatch.
; [talk, search, door, spell, item, status] -> [0, 6, 3, 4, 5, 1].
menu_selection:
    LDA $D7
    BEQ menu_selected
    CMP #$01
    BEQ menu_search
    CMP #$05
    BEQ menu_status
    CLC
    ADC #$01
    BNE menu_selected
menu_search:
    LDA #$06
    BNE menu_selected
menu_status:
    LDA #$01
menu_selected:
    STA $D7
    CMP #$01
    RTS

; Keep both original implementations intact, including inventory-full handling
; and all hidden discoveries. Only an unopened chest uses the TAKE routine.
search_or_take:
    LDA $3A
    STA $3C
    LDA $3B
    STA $3E
    JSR $AD95
    LDA $3C
    CMP #$0C
    BEQ search_chest
    JMP $DEEE
search_chest:
    JMP $DFCE

; Original decoder setup first. Battle-only replacement pointers are ROM-built
; records at $7500: original CHR address(lo,hi), RAM address(lo,hi), batch flag.
; A zero original address terminates the table. All registers/flags preserved.
battle_text:
    JSR $C58D
    PHP
    PHA
    TXA
    PHA
    TYA
    PHA
    LDA #$00
    STA $6806
    LDA #$3C
    STA $6807
    LDA $6805
    BPL battle_text_done
    LDX #$00
battle_text_scan:
    LDA $7500,X
    BNE battle_text_compare
    LDA $7501,X
    BEQ battle_text_done
battle_text_compare:
    LDA $7500,X
    CMP $DC
    BNE battle_text_next
    LDA $7501,X
    CMP $DD
    BNE battle_text_next
    LDA $7502,X
    STA $99
    LDA $7503,X
    STA $9A
    LDA $7504,X
    STA $6806
    JSR $AB9B
    JMP battle_text_done
battle_text_next:
    INX
    INX
    INX
    INX
    INX
    BNE battle_text_scan
battle_text_done:
    PLA
    TAY
    PLA
    TAX
    PLA
    PLP
    RTS


; Batch only the audited replacement strings. Original messages/dictionary,
; field conversations and input wait instructions keep the original path.
; The PPU queue holds 64 three-byte writes; reserve room for voiced marks.
battle_text_step:
    LDA $6806
    BEQ battle_text_original_step
    LDA $9A
    CMP #$03
    BEQ battle_text_original_step
    LDA $04
    CMP #$90
    BCC battle_text_ready
    JSR $AB9B
battle_text_ready:
    LDY #$00
    LDA ($99),Y
    CMP #$FB
    BNE battle_text_decode
    ; Original FB still runs. Add only the remainder of a 60-frame read hold.
    LDA $E5
    ASL A
    ASL A
    ASL A
    STA $6807
    ASL A
    CLC
    ADC $6807
    CLC
    ADC #$03
    CMP #$3C
    BCS battle_text_no_extra
    STA $6807
    LDA #$3C
    SEC
    SBC $6807
    JMP battle_text_save_extra
battle_text_no_extra:
    LDA #$00
battle_text_save_extra:
    STA $6807
battle_text_decode:
    JMP $C4D2
battle_text_original_step:
    JSR $AB9B
    JMP $C484

battle_text_finish:
    LDA $6806
    BEQ battle_text_finish_original
    ; Flush final queued glyphs before starting the read hold.
    JSR $AB9B
    LDX $6807
    BEQ battle_text_finish_clear
battle_text_hold:
    JSR $AB9B
    DEX
    BNE battle_text_hold
battle_text_finish_clear:
    LDA #$00
    STA $6806
battle_text_finish_original:
    JMP $C531
