# AZ61 Connector

AZ61は、積み重ねたリーフの信号線と電源線をつなぐコネクタです。取り付け方と3Dモデルは [Leafonyの技術資料](https://docs.leafony.com/leaf/others/az61/#leaf-3d-model) で確認できます。

| 資料 | 用途 |
| --- | --- |
| [3D図面（ZIP）](AZ61_Connector_3D.zip) | STEP、IGES、Parasolid、3D PDFをまとめて取得 |
| [試験結果（日本語PDF）](AZ61_Connector_SpecSheet_JA.pdf) | コネクタの試験結果を確認 |
| [3Dモデル（GLB）](output/board.glb) | ビューアー用のモデルを取得 |

## 3Dモデルの再生成

Node.js 22.21.1と `unzip` を用意し、リポジトリのルートで実行します。

```sh
npm ci
npm run export:model
```

`main` に変更を取り込むと、GitHub Actionsがモデルを生成し、差分があれば `output/board.glb` を更新します。

## ライセンス

設計資料はLeafonyによる [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) です。GLBは[元のAZ61設計資料](https://github.com/leafony/HW-Design-Files/tree/c569e0384f2a4ac4c703027bab8f4b770bfbc51c/AZ61_Connector) から変換した表示用モデルです。
