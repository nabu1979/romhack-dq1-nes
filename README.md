# romhack-dq1-nes

日本FC版『ドラゴンクエストI』に、北米NES版の主人公・NPCの四方向表示と、向いている相手へ直接話しかける操作を移植するパッチです。追加要望により、救出後の姫は抱きかかえず、主人公の通った道を一歩後ろから歩いて追います。

2026-11-06、比較調査後にユーザーが日本FC版ベースと必要な容量拡張・Mapper変更を採用。実装は MMC1、PRG 32 KiB、CHR 64 KiB、揮発性 RAM 8 KiB。保存方式は復活の呪文です。

[生成済み IPS パッチ](patches/dq1-four-directions.ips) · [変更箇所と出力ハッシュ](patches/manifest.json)

フィールドで正面向きに戻る不具合と、姫の横向きが歩行コマで反転する不具合を修正済みです。旧版のステートセーブを使わず、修正版を再起動してください。

コマンドは次の2列×3行へ整理しました。「しらべる」で宝箱も取得します。「とる」「かいだん」はメニューから削除し、階段へ歩いて入ると自動でフロアを移動します。移動先では勝手に戻らず、一度離れて入り直すと再使用できます。ゲーム開始時は王のいる上方向を向きます。

| 左列 | 右列 |
| --- | --- |
| はなす | じゅもん |
| しらべる | どうぐ |
| とびら | つよさ |

街・城とフィールドの切替時の一瞬の描画崩れは、CHRデータ転送が表示開始までにはみ出す問題を修正しました。[原因と検証](docs/map-transitions.md)

[メニュー改修と検証](docs/command-menu.md) · [階段自動移動と検証](docs/auto-stairs.md)

戦闘では「コマンド？」の重複表示を削除し、ダメージ・呪文など13種類の文章を短縮しました。うち11種類はまとめて描画し、読む時間は残します。経験値・ゴールドは逐次表示を維持します。[DQ1/DQ3比較](research/battle-message-comparison.md) · [改修・検証](docs/battle-messages.md)

## ビルド

Python 3.10 以降と、次の iNES ヘッダ付き ROM を手元に用意します。別リビジョン・異なるヘッダは誤適用防止のため拒否します。

| 入力 | ファイル全体の SHA-1 |
| --- | --- |
| 日本FC版 | `17aa26ecd1197a2cd2b5f02d71aec3342b229d25` |
| 北米NES版 Rev 1（画像素材の抽出元） | `1ecc63aaac50a9612eaa8b69143858c3e48dd0ae` |

```sh
python3 tools/build_patch.py /path/to/Japan.nes /path/to/USA-Rev1.nes
```

`build/` に改造 ROM、`dq1-four-directions.ips`、ハッシュ・配置・変更箇所を記録した `manifest.json` を生成します。入力ファイルは変更しません。IPS を使用する場合は、上記 SHA-1 の未改造日本版へ一度だけ適用してください。IPS 自体には入力チェックサムがないため、ビルドツールの利用を推奨します。

出力は Mapper 1 と 8 KiB の PRG RAM に対応するエミュレータで起動します。元の CNROM カートリッジ基板向けではありません。元 ROM のステートセーブは使わず、電源投入状態から開始してください。

## 変更と保持範囲

- 主人公は移動方向へ向きます。壁や人物に阻まれても向きが変わります。
- NPC は既存の方向情報で描画し、会話相手はこちらを向きます。カウンター内の店主など27配置は最初からカウンター側を向きます（24配置変更、既存の上向き3配置は維持）。他のNPCと目の画像は変更しません。[対象・検証](docs/counter-facing.md)
- 「はなす」の方向選択画面を省略し、主人公の向きで既存の隣接・カウンター探索へ進みます。
- 救出後も主人公は装備に応じた通常の姿。姫は専用の四方向画像で追従します。壁に向き直るだけでは移動せず、マップ切替・ワープ後は主人公位置から追従を再開します。

日本語、タイトル、スタッフロールの内容・順序・表記、マップ、経験値・成長・敵数値、復活の呪文はFC版のデータと処理を保持します。元の CHR 32 KiB は完全一致で残し、戦闘では元の画像バンクを使用します。バッテリー保存や北米版の経験値調整は導入しません。

## 検証

```sh
python3 -m unittest discover -s tests -v
node tools/test_patch.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/Japan.nes /path/to/USA-Rev1.nes
node tools/test_stairs.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/Japan.nes /path/to/USA-Rev1.nes
node tools/test_menu.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/Japan.nes /path/to/USA-Rev1.nes
node tools/test_stair_routes.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/Japan.nes /path/to/USA-Rev1.nes
node tools/test_transitions.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/Japan.nes /path/to/USA-Rev1.nes
node tools/test_counter_facing.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/Japan.nes /path/to/USA-Rev1.nes
node tools/test_battle_messages.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/previous-transition-fix.nes /path/to/Japan.nes
node tools/test_battle_edges.mjs /path/to/jsnes/src/nes.js build/dq1-four-directions.nes /path/to/previous-transition-fix.nes
```

JSNES の固定リビジョンは `b8a45d088e922b6abcd87c4eb1b7237919e9d3d2`。検証範囲と実機・通しプレイ等の未確認範囲は [実装・検証記録](docs/implementation.md) を参照してください。ROM 本体・抽出素材・エミュレータ状態はリポジトリに含めません。

## 調査記録

- [ベース選定と比較結果](research/decision-gate.md)
- [FC／NES比較](research/base-selection.md)
- [FCコード位置](docs/fc-static-analysis.md)
- [実ROMの識別と数値](docs/base-rom-investigation.md)
- [比較結果JSON](research/rom-observations.json)
- [元ROMの操作スモーク](tools/smoke_fc.mjs)
- [調査Issue #1](https://github.com/nabu1979/romhack-dq1-nes/issues/1)

