extends RefCounted

# Все числа здесь — только для небольшого прототипа. Их удобно менять,
# не трогая остальной код игры.
const WEAPONS = {
	"pistol": {
		"name": "Пистолет P-20",
		"short_name": "P-20",
		"description": "Начальное оружие. Точное и недорогое.",
		"damage": 26.0,
		"rate": 0.30,
		"magazine": 12,
		"reserve": 60,
		"spread": 0.008,
		"price": 0,
		"automatic": false
	},
	"smg": {
		"name": "Автомат SMG-9",
		"short_name": "SMG-9",
		"description": "Быстрая стрельба на короткой дистанции.",
		"damage": 18.0,
		"rate": 0.10,
		"magazine": 30,
		"reserve": 120,
		"spread": 0.018,
		"price": 900,
		"automatic": true
	},
	"rifle": {
		"name": "Винтовка AR-7",
		"short_name": "AR-7",
		"description": "Сильный и точный штурмовой вариант.",
		"damage": 34.0,
		"rate": 0.16,
		"magazine": 30,
		"reserve": 90,
		"spread": 0.010,
		"price": 1800,
		"automatic": true
	}
}

const MODES = {
	"bomb": {
		"name": "Закладка бомбы",
		"description": "Найди оранжевую зону, нажми E и защити бомбу до взрыва."
	},
	"tdm": {
		"name": "Командный бой",
		"description": "Твоя команда против ботов. Первая до 20 очков побеждает."
	},
	"arms": {
		"name": "Гонка вооружения",
		"description": "Каждое убийство даёт следующее оружие. Последнее убийство — победа."
	}
}

const ARMS_SEQUENCE = ["pistol", "smg", "rifle"]

static func weapon_color(weapon_id: String) -> Color:
	match weapon_id:
		"smg":
			return Color(0.30, 0.75, 0.95)
		"rifle":
			return Color(0.95, 0.48, 0.25)
		_:
			return Color(0.80, 0.84, 0.90)
