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
export const WEAPON_ORDER = ['pistol', 'smg', 'rifle', 'shotgun'];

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
  'smg-neon': {
    id: 'smg-neon', name: 'Неоновый SMG', weapon: 'smg', rarity: 'rare', rarityName: 'Редкий',
    color: 0x4dbbf2, cssColor: '#4dbbf2',
  },
  'smg-viper': {
    id: 'smg-viper', name: 'Змеиный SMG', weapon: 'smg', rarity: 'epic', rarityName: 'Эпический',
    color: 0x65dda4, cssColor: '#65dda4',
  },
  'rifle-sunset': {
    id: 'rifle-sunset', name: 'Закат AR-7', weapon: 'rifle', rarity: 'rare', rarityName: 'Редкий',
    color: 0xf27a40, cssColor: '#f27a40',
  },
  'rifle-phantom': {
    id: 'rifle-phantom', name: 'Призрак AR-7', weapon: 'rifle', rarity: 'epic', rarityName: 'Эпический',
    color: 0xb28cff, cssColor: '#b28cff',
  },
};

export const CASE_DEFINITIONS = [
  {
    id: 'dust-case', name: 'Песчаный кейс', price: 400,
    description: 'Классические скины для вашей арены.',
    rewards: ['pistol-gold', 'smg-neon', 'rifle-sunset'],
  },
  {
    id: 'elite-case', name: 'Элитный кейс', price: 900,
    description: 'Шанс получить эпический скин.',
    rewards: ['pistol-gold', 'smg-viper', 'rifle-phantom'],
  },
];

export function getWeaponSkin(weaponId, selectedSkins = {}) {
  const selected = SKINS[selectedSkins[weaponId]];
  if (selected && selected.weapon === weaponId) return selected;
  return Object.values(SKINS).find((skin) => skin.weapon === weaponId && skin.default) || null;
}
