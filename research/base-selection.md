# FC版／NES版 ベースROM選定の技術調査

- 調査日：2026-11-06
- 関連：[#1 ベースROM選定](https://github.com/nabu1979/romhack-dq1-nes/issues/1)
- 状態：**公開情報・NES逆アセンブルの一次調査完了／実ROM照合とFC側のコード位置特定は未実施**
- 決定：**未決定**。本書はベース選定のための判断材料であり、改造開始の承認ではない。

## 1. 目的と変更範囲

完成形は日本FC版『ドラゴンクエストI』に準拠し、北米NES版『Dragon Warrior』の次の3点だけを取り入れる。

1. 主人公の上下左右への向きとその表示。
2. NPCの上下左右への向きとその表示。
3. 「はなす」で方向選択を別途行わず、主人公の向きから話しかける方向を決定する。

それ以外（日本語、タイトル画面、メニュー、ストーリー、エンディング、**スタッフロールの内容・順序・表記**、成長・戦闘の数値、セーブ方法等）は原則として**日本FC版準拠**。NES版独自の便利機能やバッテリーセーブを自動的に採用しない。

## 2. 確認したハード・プログラム構成

| 観点 | 日本FC版 | 北米NES版 | 根拠 |
| --- | --- | --- | --- |
| Mapper | **CNROM (mapper 3)** | **MMC1 (mapper 1)** | [nesdevの地域版比較][S3]、[FC/NES双方を扱う逆アセンブル][S2] |
| PRG ROM | **32 KiB** | **64 KiB** | [S3] |
| CHR ROM | **32 KiB** | **16 KiB** | [S3] |
| セーブ | 復活の呪文（パスワード） | バッテリーSRAM（8 KiB） | [S3]、[DQ Wiki][S1] |
| 人物表示 | 基本的に正面向きのみ | 主人公・移動するNPCに方向別画像あり | [S1] |
| 会話対象 | 「はなす」後に方向選択 | それまでに向いている方向で決定 | [S1] |
| 北米ROMリビジョン | 該当なし | PRG0／PRG1 (Rev 0／Rev 1) に別版あり | [S1]、[S2]、[S4] |

**重要：** NES版のルーチン・アドレスをFC版へそのまま上書きすることはできない。マッパー、バンク構成、RAM配置、スプライトデータ格納位置を調整する必要がある。特にFC版CHR領域の一部は画像以外のデータ置き場としても使われるとの解析者の指摘がある [S3]。実ROM上の空き容量は未計測。

### 逆アセンブル資源

- **日本FC版・北米NES版の両方**：[segaloco/dq1disasm][S2]。ca65形式、FC=CNROM／北米=MMC1を対象。公開記録では双方を元のROMに照合して再構築した事例がある。ただし、2地域版の共通化は未完了との説明。**今回はGitLabの個別ファイルが取得できず、FC側の正確なコードアドレスを直接検証できていない。**
- **北米NES版**：[nmikstas/dragon-warrior-disassembly][S4]。4本の16 KiB PRGバンクを含むコメント付きOphisソース。北米版の方向・会話ルーチンをこのソースで確認。元のリポジトリの `build_script` には各バンクのMD5が記されている（PRG0系とされる）。
- ROM改造支援：[TheAnsarya/dragon-warrior-info][S5]。北米版の文字・マップ・モンスター等の抽出・変更ツール群。ただし適用対象のリビジョン、出力物、完全性は今後確認が必要。

## 3. NES版の必須3機能に関する具体的な解析箇所

以下のラベルとアドレスは**北米版の公開逆アセンブル内のもの**であり、FC版で使用できるROMオフセットではない。

| 仕組み | NES版の処理・データ | 参照 |
| --- | --- | --- |
| 主人公の方向保持 | `CharDirection`（上0、右1、下2、左3。NES版ではRAM $602F） | [Defines][S6] |
| 方向キー処理 | `CheckJoyUp/Down/Left/Right` が移動処理より先に `CharDirection` を更新する（壁にぶつかった時も向きが変わる設計と読める） | [Bank03 #L1416-L1452][S7] |
| 主人公スプライト描画 | `DoSprites` 系で `CharDirection` を使い、`SprtFacingBaseAddr` で方向別スプライトテーブルを選ぶ | [Bank00 #L6143-L6225][S8] |
| NPCの向き格納 | NPCのY座標情報の上位ビット（ビット5-6）を方向として使用する処理あり | [Bank03 #L120-L148][S9] |
| NPCとの会話時の向き | `NPCNewDir` で主人公と逆方向へNPCを向け、`NPCFacePlayer` が表示を更新 | [Bank03 #L94-L133][S10] |
| 会話対象の方向決定 | `CheckTalk` が `CharDirection` を取得し、前方のタイル／NPCを探索 | [Bank03 #L2332-L2410][S11] |
| カウンター越しの会話 | NES版の会話探索はカウンター越しのNPCも判定する | [Bank03 #L2347-L2420][S11] |

**推論：** FC版移植では、入力処理への向き変数追加、描画テーブルとCHR素材の追加、NPCの方向保持・描画更新、方向指定ウィンドウの省略と会話対象計算が主な改造箇所。処理を一つコピーすれば済むわけではない。

## 4. 既存のNES日本語化という選択肢

北米NES版向けの日本語化パッチ「**Dw1_ja／DragonWarrior1j**」（コザクラインコ氏）が存在する。

- [BAKUTENDO実機使用報告][S12]：北米NES版への日本語化パッチ適用と動作例が記録されている。
- [日本語化パッチの使用レビュー][S13]：会話・コマンドが日本語になるが**タイトル画面は変わらない**との報告。
- [Chaotic Gate追加改変][S14]：「Dw1_ja」に重ねて、キャラ外見・ウィンドウ表記を変更する別パッチが公開されている。

**未確認：** パッチ本体の取得可否、適用元ROMの正確なリビジョン、権利・再配布条件、全文章のFC版一致度、スタッフロールの内容、セーブ・成長データの変更範囲。したがって「日本語化パッチがある＝NESベースで完成可能」とはまだ判断できない。

## 5. 比較評価（実ROM未確認段階の推定）

| 評価軸 | A：日本FC版をベース | B：北米NES版をベース |
| --- | --- | --- |
| 日本語・原作タイトル | **原則そのまま維持** | 日本語化・タイトル画像の復元が必要。既存パッチを活用できる可能性 |
| スタッフロールをFC版準拠に | **原則維持** | 内容・順序・表記をFC版へ戻す必要 |
| 3つの向き・会話機能 | **移植が必要** | **既に実装済み** |
| 成長・戦闘の数値 | 原則維持 | 両版比較・必要箇所の修正が必要 |
| セーブ方法 | FC版の復活の呪文を維持 | FC版に合わせるなら復活の呪文の再実装が必要 |
| MapperとROM容量 | CNROM上で追加コード・画像の容量を確保する必要（容量不足なら拡張も検討） | MMC1の既存環境をそのまま利用 |
| 回帰試験範囲 | 移植した3機能と関連イベント中心 | 言語・表示・タイトル・ロール・成長・保存を広く検証 |
| 主なリスク | FC版の空き容量不足、描画／会話フローへの組み込み | 日本FC版との差分の見落とし、修復対象の肥大化 |

**暫定推奨：A（日本FC版ベース）。確信度：中程度。**

理由：今回の狙いは「FC版に対して3つだけ変更する」ことだから。FC版ベースは日本語、タイトル、エンディングロール、パスワード、戦闘・成長のデータを無変更で維持できる可能性が高い。NES版ベースは既存日本語化パッチがある一方、FC版準拠のために復元すべき対象が多数ある。

ただし、**FC版に方向別スプライトと必要コードを収容できない場合**は評価が逆転し得る。どちらが本当に少工数かは、元ROMとFC側コードの具体的な変更箇所を検証してから確定する。

### 数値差で注意すること

- [FC版レベル表][S15]と[NES版レベル表][S16]は、**Lv17の累計必要EXPがFC=17,000／NES=16,000**など、Lv17以降に差がある。
- **Lv30は両版65,535**とする資料がある。NES版を65,000とする二次資料もあり、誤記・版差・レベル到達表示等の区別が必要。現時点では65,000と断定しない。
- 敵のHP、攻守、獲得経験値・Gの完全一致／不一致は、今回**両版ROMを直接照合できていない**ため未確定。北米版の敵データは[Bank01の `EnStatTbl`][S17]で検査できる。

## 6. 続けて行う検証と停止条件

1. ユーザーが保持する日本FC版と北米NES版の正規に用意したROMをローカルで解析し、iNESヘッダ、Mapper、PRG/CHRサイズ、ハッシュ、リビジョンを特定する。**ROM自体をリポジトリへアップロードしない。**
2. [segaloco/dq1disasm][S2] のFC版の入力・会話・スプライト処理を確認し、移植対象のコード位置と空き領域を計測する。
3. 北米版の既存日本語化パッチの適合版、適用範囲を検証する（利用するなら配布条件も確認）。
4. **A案の方向追加に必要な容量／変更点**と、**B案のFC版への巻き戻し変更点**を実データで計数する。
5. 検証結果を踏まえてベースROMの推奨を確定し、**ユーザーにベースを選択してもらう**。決定前にROM改造の実装は進めない。

現時点で取得できたのは公開資料・北米版の逆アセンブル。ローカル実ROMやパッチ本体のバイナリ検証、エミュレータでの動作確認は未実施。

## 7. 参照資料

[S1]: https://dragon-quest.org/w/index.php?title=List_of_version_differences_in_Dragon_Quest_I
[S2]: https://gitlab.com/segaloco/dq1disasm
[S3]: https://forums.nesdev.org/viewtopic.php?t=336
[S4]: https://github.com/nmikstas/dragon-warrior-disassembly
[S5]: https://github.com/TheAnsarya/dragon-warrior-info
[S6]: https://github.com/nmikstas/dragon-warrior-disassembly/blob/ebe6a13da77a3593c67300f54d95ed49c23effc2/source_files/Dragon_Warrior_Defines.asm
[S7]: https://github.com/nmikstas/dragon-warrior-disassembly/blob/ebe6a13da77a3593c67300f54d95ed49c23effc2/source_files/Bank03.asm#L1416-L1452
[S8]: https://github.com/nmikstas/dragon-warrior-disassembly/blob/ebe6a13da77a3593c67300f54d95ed49c23effc2/source_files/Bank00.asm#L6143-L6225
[S9]: https://github.com/nmikstas/dragon-warrior-disassembly/blob/ebe6a13da77a3593c67300f54d95ed49c23effc2/source_files/Bank03.asm#L120-L148
[S10]: https://github.com/nmikstas/dragon-warrior-disassembly/blob/ebe6a13da77a3593c67300f54d95ed49c23effc2/source_files/Bank03.asm#L94-L133
[S11]: https://github.com/nmikstas/dragon-warrior-disassembly/blob/ebe6a13da77a3593c67300f54d95ed49c23effc2/source_files/Bank03.asm#L2332-L2420
[S12]: https://bakutendo.net/blog-entry-150.html
[S13]: https://ameblo.jp/gradius777/entry-12335128616.html
[S14]: https://advent.ivory.ne.jp/gate/_files-ex/index.html
[S15]: https://gcgx.games/dq1/lv.html
[S16]: https://guides.gamercorner.net/dw/levels/
[S17]: https://github.com/nmikstas/dragon-warrior-disassembly/blob/ebe6a13da77a3593c67300f54d95ed49c23effc2/source_files/Bank01.asm
