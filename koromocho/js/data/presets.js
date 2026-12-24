// 選択肢の一覧(内蔵)。key は保存される値なので変えないこと。
const pairs = (list) => list.map(([key, label]) => ({ key, label }));

export const COLORS = [
  ['white', '白', '#FFFFFF'], ['ivory', '生成り', '#F1E9D6'], ['gray', 'グレー', '#9B9B9B'], ['black', '黒', '#222222'],
  ['beige', 'ベージュ', '#D8C3A0'], ['brown', '茶', '#7A5334'], ['khaki', 'カーキ', '#8A8456'], ['green', '緑', '#3E7D4F'],
  ['mint', 'ミント', '#A9D9C5'], ['lightblue', '水色', '#A8CDE8'], ['blue', '青', '#3B6FB6'], ['navy', '紺', '#27345C'],
  ['purple', '紫', '#7C5A99'], ['pink', 'ピンク', '#EFB1C0'], ['red', '赤', '#C0392F'], ['orange', 'オレンジ', '#E58A3A'],
  ['yellow', '黄', '#EBCB4B'], ['metallic', 'シルバー・金', '#C2B48A'],
].map(([key, label, hex]) => ({ key, label, hex }));

export const PATTERNS = pairs([
  ['plain', '無地'], ['stripe', 'ストライプ'], ['border', 'ボーダー'], ['check', 'チェック'], ['dot', 'ドット'],
  ['flower', '花柄'], ['logo', 'ロゴ・プリント'], ['animal', 'アニマル'], ['camo', '迷彩'], ['other', 'その他の柄'],
]);

export const MATERIALS = pairs([
  ['cotton', '綿'], ['linen', '麻'], ['wool', 'ウール'], ['knit', 'ニット'], ['denim', 'デニム'],
  ['leather', 'レザー'], ['polyester', 'ポリエステル'], ['nylon', 'ナイロン'], ['fleece', 'フリース'],
  ['down', 'ダウン'], ['silk', 'シルク'], ['corduroy', 'コーデュロイ'], ['other', 'その他の素材'],
]);

export const SIZES = [
  'XS', 'S', 'M', 'L', 'XL', 'XXL', 'フリー',
  '22.0', '22.5', '23.0', '23.5', '24.0', '24.5', '25.0', '25.5', '26.0', '26.5', '27.0', '27.5', '28.0',
];

export const SEASONS = pairs([['spring', '春'], ['summer', '夏'], ['autumn', '秋'], ['winter', '冬']]);

export const WEATHERS = [
  { key: 'sunny', label: '晴れ', icon: 'sun' },
  { key: 'cloudy', label: 'くもり', icon: 'cloud' },
  { key: 'rainy', label: '雨', icon: 'rain' },
  { key: 'snowy', label: '雪', icon: 'snow' },
];

export const DEFAULT_ITEM_TAGS = ['トップス', 'アウター', 'ボトムス', 'ワンピース', '靴', 'バッグ', '帽子', '小物'];
export const DEFAULT_COORD_TAGS = ['ふだん', '学校', 'お出かけ', 'バイト', '特別な日'];

export const PRESET_BRANDS = [
  ['ユニクロ', 'ユニクロ'], ['GU', 'ジーユー'], ['無印良品', 'ムジルシリョウヒン'], ['しまむら', 'シマムラ'],
  ['WEGO', 'ウィゴー'], ['ZARA', 'ザラ'], ['H&M', 'エイチアンドエム'], ['GAP', 'ギャップ'],
  ['SHEIN', 'シーイン'], ['GRL', 'グレイル'], ['ローリーズファーム', 'ローリーズファーム'], ['グローバルワーク', 'グローバルワーク'],
  ['ニコアンド', 'ニコアンド'], ['レプシィム', 'レプシィム'], ['ジーナシス', 'ジーナシス'], ['ヘザー', 'ヘザー'],
  ['earth music&ecology', 'アースミュージックアンドエコロジー'], ['INGNI', 'イング'], ['スピンズ', 'スピンズ'], ['ハニーズ', 'ハニーズ'],
  ['アベイル', 'アベイル'], ['ワークマン', 'ワークマン'], ['ライトオン', 'ライトオン'], ['コムサイズム', 'コムサイズム'],
  ['BEAMS', 'ビームス'], ['UNITED ARROWS', 'ユナイテッドアローズ'], ['SHIPS', 'シップス'], ['URBAN RESEARCH', 'アーバンリサーチ'],
  ['nano・universe', 'ナノユニバース'], ['JOURNAL STANDARD', 'ジャーナルスタンダード'], ['FREAK\'S STORE', 'フリークスストア'], ['studio CLIP', 'スタディオクリップ'],
  ['SNIDEL', 'スナイデル'], ['FRAY I.D', 'フレイアイディー'], ['MOUSSY', 'マウジー'], ['SLY', 'スライ'],
  ['LIZ LISA', 'リズリサ'], ['axes femme', 'アクシーズファム'], ['dazzlin', 'ダズリン'], ['one after another NICE CLAUP', 'ナイスクラップ'],
  ['ナイキ', 'ナイキ'], ['アディダス', 'アディダス'], ['ニューバランス', 'ニューバランス'], ['プーマ', 'プーマ'],
  ['コンバース', 'コンバース'], ['VANS', 'バンズ'], ['ABCマート', 'エービーシーマート'], ['ドクターマーチン', 'ドクターマーチン'],
  ['THE NORTH FACE', 'ザノースフェイス'], ['パタゴニア', 'パタゴニア'], ['コロンビア', 'コロンビア'], ['チャンピオン', 'チャンピオン'],
  ['リーバイス', 'リーバイス'], ['Lee', 'リー'], ['ディッキーズ', 'ディッキーズ'], ['カーハート', 'カーハート'],
  ['X-girl', 'エックスガール'], ['XLARGE', 'エクストララージ'], ['ポロ ラルフローレン', 'ポロラルフローレン'], ['ラコステ', 'ラコステ'],
  ['アニエスベー', 'アニエスベー'],
].map(([name, kana]) => ({ name, kana }));
