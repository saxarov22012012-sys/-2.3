export const MOLOTOV = {
  count: 2,
  speed: 11,
  lift: 4.2,
  radius: 2.2,
  duration: 8,
  damageTick: 0.5,
};

export const WEAPONS = {
  pistol: {
    name: 'Пистолет P-20',
    shortName: 'P-20',
    description: 'Начальное оружие. Точное и надёжное.',
    damage: 26,
    rate: 0.30,
    magazine: 12,
    reserve: 60,
    spread: 0.008,
    price: 0,
    automatic: false,
    color: 0xcdd5e0,
    cssColor: '#cdd5e0',
  },
  smg: {
    name: 'Автомат SMG-9',
    shortName: 'SMG-9',
    description: 'Быстрая стрельба на короткой дистанции.',
    damage: 18,
    rate: 0.10,
    magazine: 30,
    reserve: 120,
    spread: 0.018,
    price: 900,
    automatic: true,
    color: 0x4dbbf2,
    cssColor: '#4dbbf2',
  },
  rifle: {
    name: 'Винтовка AR-7',
    shortName: 'AR-7',
    description: 'Сильный и точный штурмовой вариант.',
    damage: 34,
    rate: 0.16,
    magazine: 30,
    reserve: 90,
    spread: 0.010,
    price: 1800,
    automatic: true,
    color: 0xf27a40,
    cssColor: '#f27a40',
  },
  shotgun: {
    name: 'Дробовик SG-12',
    shortName: 'SG-12',
    description: 'Мощный дробовик для близкой дистанции.',
    damage: 62,
    rate: 0.62,
    magazine: 6,
    reserve: 30,
    spread: 0.028,
    price: 2200,
    automatic: false,
    type: 'ДРОБОВИК',
    reloadTime: 1.8,
    color: 0x65dda4,
    cssColor: '#65dda4',
  },
  molotov: {
    name: 'Молотов',
    shortName: 'МОЛОТОВ',
    description: 'Зажигательная смесь: ЛКМ — бросок, G или 4 — выбор.',
    damage: 0,
    rate: 0.65,
    magazine: MOLOTOV.count,
    reserve: 0,
    spread: 0,
    price: 0,
    automatic: false,
    throwable: true,
    type: 'ГРАНАТА',
    color: 0xff8a3d,
    cssColor: '#ff8a3d',
  },
};

export const MODES = {
  bomb: {
    name: 'Закладка бомбы',
    description: '8 раундов со сменой ролей: атакующий выигрывает взрывом, защитник — разминированием. В любой роли можно победить уничтожением всех противников. Больше побед в раундах — победа матча.',
    rounds: 8,
    roundTime: 90,
    bombTime: 45,
    defuseTime: 4,
    enemyPlantDelay: 6,
    roundTransition: 3,
  },
  tdm: {
    name: 'Командный бой',
    description: 'Твоя команда против ботов. Первая команда до 20 очков побеждает.',
  },
  duel: {
    name: 'Дуэль',
    description: 'Один на один с одним ботом. Первый до 5 убийств побеждает.',
    scoreToWin: 5,
  },
  arms: {
    name: 'Гонка вооружения',
    description: 'Каждое убийство даёт следующее оружие. Последнее убийство — победа.',
  },
};

export const ARMS_SEQUENCE = ['pistol', 'smg', 'rifle'];
// Firearms keep their original order for number keys, bots and admin tools.
// The molotov is always available as a separate throwable in the arsenal.
export const WEAPON_ORDER = ['pistol', 'smg', 'rifle', 'shotgun'];
export const ARSENAL_ORDER = [...WEAPON_ORDER, 'molotov'];

export const DEFAULT_TEAM_NAMES = Object.freeze({
  blue: 'Спецназ',
  red: 'Террористы',
});

export function normalizeTeamNames(value) {
  const source = value && typeof value === 'object' ? value : {};
  const normalize = (name, fallback) => (
    typeof name === 'string' && name.trim()
      ? name.trim().replace(/\s+/g, ' ').slice(0, 24)
      : fallback
  );
  return {
    blue: normalize(source.blue, DEFAULT_TEAM_NAMES.blue),
    red: normalize(source.red, DEFAULT_TEAM_NAMES.red),
  };
}

export function getTeamName(team, names = DEFAULT_TEAM_NAMES) {
  const normalized = normalizeTeamNames(names);
  return team === 0 ? normalized.blue : normalized.red;
}

export const SKINS = {
  'pistol-standard': {
    id: 'pistol-standard', name: 'Стандарт', weapon: 'pistol', rarity: 'common', rarityName: 'Базовый',
    color: 0xcdd5e0, cssColor: '#cdd5e0', default: true,
  },
  'pistol-gold': {
    id: 'pistol-gold', name: 'Золотой P-20', weapon: 'pistol', rarity: 'rare', rarityName: 'Редкий',
    color: 0xf2c14e, cssColor: '#f2c14e',
  },
  'pistol-strike': {
    id: 'pistol-strike', name: 'Красный удар P-20', weapon: 'pistol', rarity: 'rare', rarityName: 'Редкий',
    color: 0xff5d5d, cssColor: '#ff5d5d',
  },
  'pistol-frost': {
    id: 'pistol-frost', name: 'Мороз P-20', weapon: 'pistol', rarity: 'epic', rarityName: 'Эпический',
    color: 0x8ed8ff, cssColor: '#8ed8ff',
  },
  'pistol-phantom': {
    id: 'pistol-phantom', name: 'Призрак P-20', weapon: 'pistol', rarity: 'epic', rarityName: 'Эпический',
    color: 0xb28cff, cssColor: '#b28cff',
  },
  'smg-standard': {
    id: 'smg-standard', name: 'Стандарт SMG-9', weapon: 'smg', rarity: 'common', rarityName: 'Базовый',
    color: 0x8fa8bd, cssColor: '#8fa8bd',
  },
  'smg-neon': {
    id: 'smg-neon', name: 'Неоновый SMG', weapon: 'smg', rarity: 'rare', rarityName: 'Редкий',
    color: 0x4dbbf2, cssColor: '#4dbbf2',
  },
  'smg-viper': {
    id: 'smg-viper', name: 'Змеиный SMG', weapon: 'smg', rarity: 'epic', rarityName: 'Эпический',
    color: 0x65dda4, cssColor: '#65dda4',
  },
  'smg-crystal': {
    id: 'smg-crystal', name: 'Хрустальный SMG', weapon: 'smg', rarity: 'rare', rarityName: 'Редкий',
    color: 0xc4f5ff, cssColor: '#c4f5ff',
  },
  'smg-phantom': {
    id: 'smg-phantom', name: 'Призрак SMG', weapon: 'smg', rarity: 'epic', rarityName: 'Эпический',
    color: 0xb28cff, cssColor: '#b28cff',
  },
  'rifle-standard': {
    id: 'rifle-standard', name: 'Стандарт AR-7', weapon: 'rifle', rarity: 'common', rarityName: 'Базовый',
    color: 0xb6c2cc, cssColor: '#b6c2cc',
  },
  'rifle-sunset': {
    id: 'rifle-sunset', name: 'Закат AR-7', weapon: 'rifle', rarity: 'rare', rarityName: 'Редкий',
    color: 0xf27a40, cssColor: '#f27a40',
  },
  'rifle-phantom': {
    id: 'rifle-phantom', name: 'Призрак AR-7', weapon: 'rifle', rarity: 'epic', rarityName: 'Эпический',
    color: 0xb28cff, cssColor: '#b28cff',
  },
  'rifle-crystal': {
    id: 'rifle-crystal', name: 'Хрусталь AR-7', weapon: 'rifle', rarity: 'rare', rarityName: 'Редкий',
    color: 0x70e1ff, cssColor: '#70e1ff',
  },
  'rifle-ash': {
    id: 'rifle-ash', name: 'Пепел AR-7', weapon: 'rifle', rarity: 'epic', rarityName: 'Эпический',
    color: 0xff6b4a, cssColor: '#ff6b4a',
  },
  'shotgun-standard': {
    id: 'shotgun-standard', name: 'Стандарт SG-12', weapon: 'shotgun', rarity: 'common', rarityName: 'Базовый',
    color: 0xa8b8c4, cssColor: '#a8b8c4',
  },
  'shotgun-gold': {
    id: 'shotgun-gold', name: 'Золотой SG-12', weapon: 'shotgun', rarity: 'rare', rarityName: 'Редкий',
    color: 0xf2c14e, cssColor: '#f2c14e',
  },
  'shotgun-viper': {
    id: 'shotgun-viper', name: 'Змеиный SG-12', weapon: 'shotgun', rarity: 'epic', rarityName: 'Эпический',
    color: 0x65dda4, cssColor: '#65dda4',
  },
  'shotgun-frost': {
    id: 'shotgun-frost', name: 'Мороз SG-12', weapon: 'shotgun', rarity: 'rare', rarityName: 'Редкий',
    color: 0x8ed8ff, cssColor: '#8ed8ff',
  },
  'shotgun-phantom': {
    id: 'shotgun-phantom', name: 'Призрак SG-12', weapon: 'shotgun', rarity: 'epic', rarityName: 'Эпический',
    color: 0xb28cff, cssColor: '#b28cff',
  },
};

export const CASE_DEFINITIONS = [
  {
    id: 'dust-case', name: 'Песчаный кейс', price: 400,
    description: 'Классические скины для вашей арены.',
    rewards: [
      'pistol-standard', 'pistol-gold', 'pistol-strike',
      'smg-standard', 'smg-neon', 'smg-viper',
      'rifle-standard', 'rifle-sunset', 'rifle-phantom', 'shotgun-standard',
    ],
  },
  {
    id: 'elite-case', name: 'Элитный кейс', price: 900,
    description: 'Шанс получить эпический скин.',
    rewards: [
      'pistol-frost', 'pistol-phantom', 'smg-crystal', 'smg-phantom',
      'rifle-crystal', 'rifle-ash', 'shotgun-gold', 'shotgun-viper',
      'shotgun-frost', 'shotgun-phantom',
    ],
  },
];

export function getWeaponSkin(weaponId, selectedSkins = {}) {
  const selected = SKINS[selectedSkins[weaponId]];
  if (selected && selected.weapon === weaponId) return selected;
  return Object.values(SKINS).find((skin) => skin.weapon === weaponId && skin.default) || null;
}
