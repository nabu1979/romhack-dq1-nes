# ベースROMの比較調査

日本FC版をベースに採用済み。実装の詳細は [実装記録](implementation.md) を参照。以下は原版ROMの比較結果。

## 対象と識別

ファイル全体のハッシュは iNES ヘッダーにも依存する。以下の「本体」は 16 バイトを除いた PRG+CHR。

| 対象 | iNES ヘッダー | PRG / CHR | 本体 CRC32 | 本体 SHA-1 | ファイル SHA-1 |
|---|---|---|---|---|---|
| Dragon Quest (Japan) | `4e45531a020431000000000000000000` | 32 KiB / 32 KiB、mapper 3 | `88053d25` | `4e72277dc2ab3b70b29086c0664014caf6e16cb2` | `17aa26ecd1197a2cd2b5f02d71aec3342b229d25` |
| Dragon Warrior (USA) (Rev 1) | `4e45531a040212000000000000000000` | 64 KiB / 16 KiB、mapper 1、battery flag | `2545214c` | `240e445ab95c3a5afbef63e9239eacc9f9fe1e19` | `1ecc63aaac50a9612eaa8b69143858c3e48dd0ae` |

直接計算した PRG/CHR CRC32 は日本版 `84efd927/62ce72f9`、北米版 `c38b1aae/6f6acad9`。それぞれ実カートリッジの [日本版](https://nescartdb.com/profile/view/3521/dragon-quest)、[北米 Revision A](https://nescartdb.com/profile/view/54/dragon-warrior) の記録と一致。日本版のヘッダーを含むファイル CRC32 は `c72e2739`、北米版は `d4d5f5d7`。別のヘッダーの日本版ファイル CRC32 は異なるが [ヘッダーなし SHA-1](https://frameadvance.net/sources/dragon-quest-famicom-rom/) は一致する。

## 直接確認できた比較

- **経験値テーブル**: 北米公開逆アセンブルの [LevelUpTbl](https://github.com/nmikstas/dragon-warrior-disassembly/blob/master/source_files/Bank03.asm) は bank 3 CPU `$F35B`、手元の Rev 1 のファイルオフセット `0xF36B` に 30 個の little-endian 16 bit 値として一致。日本版 PRG の `0x00AC` に先頭 16 水準が一致する 30 語の候補がある。レベル 17 は日本側候補 17000、北米 16000、レベル 29 は 65000 対 62000。日本側 CPU `$EE4A` 付近は `$809C,X` と `$809D,X` の値を RAM `$BA/$BB` と比較し、X を 2 ずつ減らす（ファイル `0x6E5A` 付近）。さらに `$EF59` 付近に同じ表から減算する別コードがある。北米側のレベル判定ループと対応することから、成長判定に使う表の差と判断できる。実動作での追試は未実施。
- **敵データ**: 北米版では [Bank01 EnStatTbl](https://github.com/nmikstas/dragon-warrior-disassembly/blob/master/source_files/Bank01.asm) に従い `0x5E5B` から 40 件×16 byte を確認。前半 8 byte は攻撃・防御・HP・呪文・敏捷・魔法防御・EXP・G と注釈される。日本 ROM の `0xF24C` に 640 byte が完全一致するが、この位置は **CHR ROM** 内。追加の静的解析で戦闘入口 $E328 → CHR 読出し $F0FA → RAM $0100 の参照経路を確認した。テーブルは一致するが、戦闘計算と実獲得値の同一性は未確定。
- 日本側の基本成長表は一致。最終能力値の補正、戦闘処理、セーブ／復活の呪文、会話文、タイトルとスタッフロールの実内容・順序は両 ROM で未照合。この比較では全経路を実行照合していない。

再現時は iNES の trainer の有無・PRG サイズを検証してからオフセットを用いること。上記は今回の入力ファイルに限定する。北米版逆アセンブルは [Rev 0 に対応するとの報告](https://frameadvance.net/sources/dragon-warrior-rev0-nes-rom/) があり、Rev 1 での各コードのバイト一致は別途検証が必要。

## 三機能の実現箇所と方針

北米側は公開逆アセンブルのラベル・CPU アドレスであり、日本側のアドレスではない。

| 機能 | 北米側の根拠 | A: 日本版ベース | B: 北米版ベース |
|---|---|---|---|
| 主人公の向き | [Bank03](https://github.com/nmikstas/dragon-warrior-disassembly/blob/master/source_files/Bank03.asm) `$CAE8-$CB2D` は方向入力時に `CharDirection` を書いて移動処理を呼ぶ。[定義](https://github.com/nmikstas/dragon-warrior-disassembly/blob/master/source_files/Dragon_Warrior_Defines.asm) は `$602F`、上右下左=0〜3。[Bank00](https://github.com/nmikstas/dragon-warrior-disassembly/blob/master/source_files/Bank00.asm) `$B721` は向きを描画に使う | FC 入力・衝突・描画の位置と空き RAM を特定し、向きの更新とスプライト選択を追加。障害物に当たった時も更新する仕様を検証 | 既存機能を維持し、日本側 UI 等の復元が干渉しないか確認 |
| NPC | Bank03 `$C032` は対面方向を決め、`$C04A` 以降は NPC の向きビットと OAM を更新、隣接およびカウンター越しを探索 | FC の NPC 移動・データ形式・描画を調査し、方向保持と絵の選択を実装。特別 NPC やイベントを検証 | 原則維持。地図・イベント復元と NPC 種別の整合を検証 |
| 会話方向 | Bank03 `$CFF9` の `CheckTalk` は主人公の向きを使い、カウンター越しも処理する | FC の方向選択 UI と会話対象探索を特定し、別方向入力の代わりに保持した向きを利用 | 原則維持し、FC 日本語メニューと接続 |

日本版の入力・移動・描画・会話の具体的な位置は [FC 静的解析](fc-static-analysis.md) に追記した。北米版の `$602F` はその RAM マップ固有で、FC への直接移植先を意味しない。PRG のバンク構成や RAM、スプライト形式が異なるためコードをそのままコピーできるとは限らない。

## 容量と互換性

FC は固定 32 KiB PRG、8 KiB 単位で切り替える 32 KiB CHR の CNROM、北米は 64 KiB PRG、16 KiB CHR の MMC1。FC は CHR の総量が多いが **各画面で選択中の 8 KiB に必要な文字・背景・スプライトが同居するか**が重要。4 方向素材は各 8×8・2bpp タイルが 16 byte、16×16 の 1 コマは最大 64 byte。実際の追加量は共有・反転・既存タイル使用・NPC 種別・歩行コマ数次第であり未測定。改造版ではMMC1とCHR拡張を採用した。mapper や容量を変える場合はエミュレータと実機カートリッジ互換性に影響する。

## 追加解析: FC の CHR データ参照

提供 ROM の命令列を静的に確認した。CPU `$EE70` 付近で値 `$31` を PRG 領域へ書き込む（CNROM の bank 1 選択）。続いて PPUADDR `$2006` に `$1F` とレベルから計算したオフセットを書き、`$EE80` の PPUDATA `$2007` のダミー読み後、`$EE83` 以降の読み値を RAM `$C8-$CB`、`$CF`、`$CE` に格納する。CHR bank 1 の PPU `$1F00` はファイル `0xBF10` に対応する。

この位置の 30 レベル×6 byte（180 byte）は北米版 `0x60DD` の BaseStatsTbl と完全一致した。基本成長データの一致は確認済みだが、名前依存補正等も含む最終能力値の一致は未確認。日本版の CHR は画像だけでなくゲームデータを格納しているため、見た目が画像でない領域を空きと判断してはいけない。

レベル必要経験値の全比較では 17〜29 の 13 水準に差があり、1〜16 と 30 は一致した。B 案で FC の成長条件に合わせる対象が具体化した。

### 再現

`python tools/compare_roms.py JAPAN.nes USA_REV1.nes`

[比較スクリプト](../tools/compare_roms.py) は入力の形式・長さ・本体 SHA-1 を検証し、経験値の差、成長データの一致、敵テーブルの一致を JSON で出力する。提供された両 ROM で実行し、13 件の経験値差、基本成長データおよび敵候補データの一致を確認した。ROM の改変や出力は行わない。敵候補データの参照経路、描画の空き領域、エンディングの実動作は引き続き未確認。

