extends Control

const GameData = preload("res://scripts/game_data.gd")
const GameWorld = preload("res://scripts/game_world.gd")

var credits = 2500
var owned_weapons = ["pistol"]
var selected_weapon = "pistol"
var sensitivity_multiplier = 1.0
var volume = 0.7
var fullscreen = false
var shop_message = ""
var sensitivity_value_label: Label
var volume_value_label: Label

var screen: Control
var active_game
var current_mode = ""


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_load_profile()
	_apply_settings()
	show_main_menu()


func _clear_screen() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	if is_instance_valid(active_game):
		active_game.queue_free()
		active_game = null
	if is_instance_valid(screen):
		screen.visible = false
		screen.queue_free()
		screen = null


func _begin_screen() -> Control:
	_clear_screen()
	var root = Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(root)
	screen = root
	return root


func _add_background(root: Control, color: Color) -> void:
	var background = ColorRect.new()
	background.color = color
	background.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.add_child(background)


func _label(parent: Control, text: String, pos: Vector2, box_size: Vector2, font_size: int, color: Color = Color.WHITE) -> Label:
	var label = Label.new()
	label.text = text
	label.position = pos
	label.size = box_size
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", color)
	parent.add_child(label)
	return label


func _style_button(button: Button, accent: bool = false) -> void:
	var normal = StyleBoxFlat.new()
	normal.bg_color = Color(0.16, 0.55, 0.72) if accent else Color(0.10, 0.15, 0.23)
	normal.corner_radius_top_left = 8
	normal.corner_radius_top_right = 8
	normal.corner_radius_bottom_left = 8
	normal.corner_radius_bottom_right = 8
	normal.border_width_left = 1
	normal.border_width_top = 1
	normal.border_width_right = 1
	normal.border_width_bottom = 1
	normal.border_color = Color(0.35, 0.75, 0.90) if accent else Color(0.22, 0.32, 0.43)

	var hover = normal.duplicate()
	hover.bg_color = Color(0.20, 0.68, 0.84) if accent else Color(0.15, 0.23, 0.34)

	var pressed = normal.duplicate()
	pressed.bg_color = Color(0.10, 0.40, 0.57) if accent else Color(0.07, 0.11, 0.18)

	button.add_theme_stylebox_override("normal", normal)
	button.add_theme_stylebox_override("hover", hover)
	button.add_theme_stylebox_override("pressed", pressed)
	button.add_theme_stylebox_override("focus", hover)
	button.add_theme_color_override("font_color", Color.WHITE)
	button.add_theme_color_override("font_hover_color", Color.WHITE)
	button.add_theme_color_override("font_pressed_color", Color.WHITE)


func _button(parent: Control, text: String, pos: Vector2, box_size: Vector2, callback: Callable, accent: bool = false) -> Button:
	var button = Button.new()
	button.text = text
	button.position = pos
	button.size = box_size
	button.add_theme_font_size_override("font_size", 22)
	_style_button(button, accent)
	button.pressed.connect(callback)
	parent.add_child(button)
	return button


func _panel(root: Control, pos: Vector2, panel_size: Vector2, color: Color = Color(0.06, 0.10, 0.16, 0.88)) -> ColorRect:
	var panel = ColorRect.new()
	panel.position = pos
	panel.size = panel_size
	panel.color = color
	root.add_child(panel)
	return panel


func show_main_menu() -> void:
	var root = _begin_screen()
	_add_background(root, Color(0.018, 0.028, 0.050))
	_panel(root, Vector2(0, 0), Vector2(1280, 8), Color(0.20, 0.70, 0.88))
	_label(root, "Counter Strike 2.33", Vector2(64, 48), Vector2(700, 72), 48, Color(0.90, 0.96, 1.0))
	_label(root, "GODOT  /  3D ARENA PROTOTYPE", Vector2(68, 122), Vector2(600, 30), 16, Color(0.35, 0.75, 0.90))
	_label(root, "Выбирай режим. Стреляй. Побеждай.", Vector2(68, 164), Vector2(600, 32), 20, Color(0.65, 0.72, 0.82))

	_button(root, "Играть", Vector2(64, 236), Vector2(340, 60), show_mode_select, true)
	_button(root, "Магазин", Vector2(64, 314), Vector2(340, 60), show_shop)
	_button(root, "Настройки", Vector2(64, 392), Vector2(340, 60), show_settings)

	_panel(root, Vector2(770, 174), Vector2(440, 350))
	_label(root, "ЧТО ВНУТРИ", Vector2(804, 202), Vector2(360, 32), 20, Color(0.35, 0.75, 0.90))
	_label(root, "• Закладка бомбы\n• Командный бой\n• Гонка вооружения", Vector2(804, 254), Vector2(370, 130), 21, Color(0.88, 0.92, 1.0))
	_label(root, "Простая 3D-карта и боты.\nУправление: WASD + мышь", Vector2(804, 404), Vector2(370, 76), 17, Color(0.60, 0.68, 0.78))
	_label(root, "Кредиты: %d     Оружие: %s" % [credits, GameData.WEAPONS[selected_weapon]["short_name"]], Vector2(68, 510), Vector2(650, 32), 18, Color(0.80, 0.85, 0.92))
	_label(root, "Прототип: механики работают, но это не полная копия CS2.", Vector2(68, 646), Vector2(1100, 30), 16, Color(0.45, 0.53, 0.64))


func show_mode_select() -> void:
	var root = _begin_screen()
	_add_background(root, Color(0.018, 0.028, 0.050))
	_label(root, "ВЫБЕРИ РЕЖИМ", Vector2(64, 48), Vector2(800, 64), 42, Color(0.90, 0.96, 1.0))
	_label(root, "Каждый режим использует одну карту и простых ботов.", Vector2(68, 116), Vector2(900, 32), 18, Color(0.60, 0.68, 0.78))

	var modes = ["bomb", "tdm", "arms"]
	var y_positions = [190, 330, 470]
	for i in range(modes.size()):
		var mode_id = modes[i]
		var mode_data = GameData.MODES[mode_id]
		var y = y_positions[i]
		_button(root, mode_data["name"], Vector2(64, y), Vector2(500, 92), start_game.bind(mode_id), i == 0)
		_label(root, mode_data["description"], Vector2(604, y + 8), Vector2(590, 82), 19, Color(0.72, 0.80, 0.90))

	_button(root, "← Назад", Vector2(64, 620), Vector2(220, 52), show_main_menu)


func start_game(mode_id: String) -> void:
	current_mode = mode_id
	_clear_screen()
	active_game = GameWorld.new()
	active_game.setup(mode_id, {
		"selected_weapon": selected_weapon,
		"owned_weapons": owned_weapons,
		"sensitivity": sensitivity_multiplier
	})
	active_game.game_finished.connect(_on_game_finished)
	active_game.exit_requested.connect(_on_exit_requested)
	add_child(active_game)


func _on_exit_requested() -> void:
	show_main_menu()


func _on_game_finished(won: bool, stats: Dictionary) -> void:
	# Небольшая награда, чтобы магазин был доступен даже новичку.
	var reward = int(stats.get("kills", 0)) * 100 + (250 if won else 50)
	credits += reward
	stats["reward"] = reward
	_save_profile()
	_show_result(won, stats)


func _show_result(won: bool, stats: Dictionary) -> void:
	var root = _begin_screen()
	_add_background(root, Color(0.018, 0.028, 0.050))
	var title = "ПОБЕДА!" if won else "ПОРАЖЕНИЕ"
	var title_color = Color(0.35, 0.90, 0.65) if won else Color(1.0, 0.42, 0.38)
	_label(root, title, Vector2(64, 100), Vector2(1150, 90), 54, title_color)
	_label(root, GameData.MODES[current_mode]["name"], Vector2(68, 204), Vector2(800, 40), 24, Color(0.65, 0.75, 0.88))
	_panel(root, Vector2(64, 280), Vector2(700, 180))
	_label(root, "Убийства: %d     Смерти: %d" % [int(stats.get("kills", 0)), int(stats.get("deaths", 0))], Vector2(96, 318), Vector2(630, 40), 24, Color.WHITE)
	_label(root, "Счёт команды: %d : %d" % [int(stats.get("score_player", 0)), int(stats.get("score_enemy", 0))], Vector2(96, 378), Vector2(630, 40), 22, Color(0.72, 0.82, 0.94))
	_label(root, "Награда: +%d кредитов" % int(stats.get("reward", 0)), Vector2(96, 424), Vector2(630, 30), 18, Color(0.95, 0.78, 0.35))
	_button(root, "Играть снова", Vector2(64, 520), Vector2(300, 60), start_game.bind(current_mode), true)
	_button(root, "В главное меню", Vector2(388, 520), Vector2(300, 60), show_main_menu)


func show_shop() -> void:
	var root = _begin_screen()
	_add_background(root, Color(0.018, 0.028, 0.050))
	_label(root, "МАГАЗИН", Vector2(64, 48), Vector2(500, 64), 42, Color(0.90, 0.96, 1.0))
	_label(root, "Кредиты: %d" % credits, Vector2(820, 62), Vector2(390, 40), 24, Color(0.95, 0.78, 0.35))
	if shop_message != "":
		_label(root, shop_message, Vector2(68, 122), Vector2(1000, 30), 18, Color(0.35, 0.85, 0.70))

	var weapon_ids = ["pistol", "smg", "rifle"]
	var y_positions = [180, 320, 460]
	for i in range(weapon_ids.size()):
		var weapon_id = weapon_ids[i]
		var data = GameData.WEAPONS[weapon_id]
		var y = y_positions[i]
		_panel(root, Vector2(64, y - 12), Vector2(1150, 112), Color(0.06, 0.10, 0.16, 0.88))
		_label(root, data["name"], Vector2(88, y), Vector2(500, 34), 25, GameData.weapon_color(weapon_id))
		_label(root, data["description"], Vector2(88, y + 44), Vector2(650, 30), 17, Color(0.65, 0.73, 0.84))
		var owned = owned_weapons.has(weapon_id)
		var button_text = "Выбрать" if owned else "Купить · %d" % int(data["price"])
		if weapon_id == selected_weapon:
			button_text = "Выбрано"
		_button(root, button_text, Vector2(850, y + 20), Vector2(320, 56), _on_shop_weapon.bind(weapon_id), not owned)

	_button(root, "← Назад", Vector2(64, 626), Vector2(220, 52), show_main_menu)


func _on_shop_weapon(weapon_id: String) -> void:
	if owned_weapons.has(weapon_id):
		selected_weapon = weapon_id
		shop_message = "Оружие выбрано: %s" % GameData.WEAPONS[weapon_id]["name"]
		_save_profile()
		show_shop()
		return

	var price = int(GameData.WEAPONS[weapon_id]["price"])
	if credits < price:
		shop_message = "Недостаточно кредитов. Начни матч, чтобы получить кредиты."
		show_shop()
		return

	credits -= price
	owned_weapons.append(weapon_id)
	selected_weapon = weapon_id
	shop_message = "Куплено: %s" % GameData.WEAPONS[weapon_id]["name"]
	_save_profile()
	show_shop()


func show_settings() -> void:
	var root = _begin_screen()
	_add_background(root, Color(0.018, 0.028, 0.050))
	_label(root, "НАСТРОЙКИ", Vector2(64, 48), Vector2(600, 64), 42, Color(0.90, 0.96, 1.0))
	_panel(root, Vector2(64, 164), Vector2(1150, 370))

	_label(root, "Чувствительность мыши", Vector2(104, 204), Vector2(500, 34), 22, Color.WHITE)
	var sensitivity_slider = HSlider.new()
	sensitivity_slider.position = Vector2(104, 250)
	sensitivity_slider.size = Vector2(700, 32)
	sensitivity_slider.min_value = 0.3
	sensitivity_slider.max_value = 2.5
	sensitivity_slider.step = 0.1
	sensitivity_slider.value = sensitivity_multiplier
	sensitivity_slider.value_changed.connect(_on_sensitivity_changed)
	root.add_child(sensitivity_slider)
	sensitivity_value_label = _label(root, "× %.1f" % sensitivity_multiplier, Vector2(850, 246), Vector2(160, 34), 20, Color(0.35, 0.75, 0.90))

	_label(root, "Громкость", Vector2(104, 326), Vector2(500, 34), 22, Color.WHITE)
	var volume_slider = HSlider.new()
	volume_slider.position = Vector2(104, 372)
	volume_slider.size = Vector2(700, 32)
	volume_slider.min_value = 0.0
	volume_slider.max_value = 1.0
	volume_slider.step = 0.05
	volume_slider.value = volume
	volume_slider.value_changed.connect(_on_volume_changed)
	root.add_child(volume_slider)
	volume_value_label = _label(root, "%d %%" % int(volume * 100), Vector2(850, 368), Vector2(160, 34), 20, Color(0.35, 0.75, 0.90))

	var fullscreen_check = CheckButton.new()
	fullscreen_check.text = "Полноэкранный режим"
	fullscreen_check.position = Vector2(100, 438)
	fullscreen_check.size = Vector2(400, 48)
	fullscreen_check.button_pressed = fullscreen
	fullscreen_check.add_theme_font_size_override("font_size", 21)
	fullscreen_check.add_theme_color_override("font_color", Color.WHITE)
	fullscreen_check.toggled.connect(_on_fullscreen_toggled)
	root.add_child(fullscreen_check)

	_label(root, "Управление: WASD — движение, мышь — обзор, LMB — огонь, R — перезарядка, E — действие, Esc — пауза.", Vector2(68, 574), Vector2(1140, 34), 17, Color(0.60, 0.68, 0.78))
	_button(root, "← Назад", Vector2(64, 630), Vector2(220, 52), show_main_menu)


func _on_sensitivity_changed(value: float) -> void:
	sensitivity_multiplier = value
	if is_instance_valid(sensitivity_value_label):
		sensitivity_value_label.text = "× %.1f" % value
	_save_profile()


func _on_volume_changed(value: float) -> void:
	volume = value
	if is_instance_valid(volume_value_label):
		volume_value_label.text = "%d %%" % int(value * 100)
	_apply_settings()
	_save_profile()


func _on_fullscreen_toggled(value: bool) -> void:
	fullscreen = value
	_apply_settings()
	_save_profile()


func _apply_settings() -> void:
	AudioServer.set_bus_volume_db(0, linear_to_db(max(volume, 0.001)))
	AudioServer.set_bus_mute(0, volume <= 0.001)
	if DisplayServer.get_name() != "headless":
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN if fullscreen else DisplayServer.WINDOW_MODE_WINDOWED)


func _save_profile() -> void:
	var config = ConfigFile.new()
	config.set_value("profile", "credits", credits)
	config.set_value("profile", "owned_weapons", owned_weapons)
	config.set_value("profile", "selected_weapon", selected_weapon)
	config.set_value("profile", "sensitivity", sensitivity_multiplier)
	config.set_value("profile", "volume", volume)
	config.set_value("profile", "fullscreen", fullscreen)
	config.save("user://profile.cfg")


func _load_profile() -> void:
	var config = ConfigFile.new()
	if config.load("user://profile.cfg") != OK:
		return
	credits = int(config.get_value("profile", "credits", credits))
	var saved_owned = config.get_value("profile", "owned_weapons", owned_weapons)
	if saved_owned is Array:
		owned_weapons.clear()
		for id in saved_owned:
			var weapon_id = str(id)
			if GameData.WEAPONS.has(weapon_id) and not owned_weapons.has(weapon_id):
				owned_weapons.append(weapon_id)
	if not owned_weapons.has("pistol"):
		owned_weapons.append("pistol")
	var saved_selected = str(config.get_value("profile", "selected_weapon", selected_weapon))
	if owned_weapons.has(saved_selected):
		selected_weapon = saved_selected
	sensitivity_multiplier = float(config.get_value("profile", "sensitivity", sensitivity_multiplier))
	volume = clampf(float(config.get_value("profile", "volume", volume)), 0.0, 1.0)
	fullscreen = bool(config.get_value("profile", "fullscreen", fullscreen))
