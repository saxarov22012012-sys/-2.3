extends Node3D

signal game_finished(won: bool, stats: Dictionary)
signal exit_requested

const GameData = preload("res://scripts/game_data.gd")
const Bot = preload("res://scripts/bot.gd")

var mode_id = "tdm"
var selected_weapon = "pistol"
var owned_weapons = ["pistol"]
var sensitivity_multiplier = 1.0

var player: CharacterBody3D
var camera: Camera3D
var weapon_model: MeshInstance3D
var bots: Array = []
var world_root: Node3D
var player_spawn = Vector3(0, 0, 12)
var player_velocity = Vector3.ZERO
var player_alive = true
var player_health = 100.0
var player_dead_timer = 0.0

var current_weapon_id = "pistol"
var ammo_left = 12
var reserve_ammo = 60
var shot_cooldown = 0.0
var reloading = false
var reload_timer = 0.0
var input_lock = 0.25

var game_running = false
var paused = false
var kills = 0
var deaths = 0
var score_player = 0
var score_enemy = 0
var time_left = 180.0
var arms_stage = 0

var bomb_site_position = Vector3(-12, 0, -12)
var bomb_planted = false
var bomb_timer = 45.0
var defuse_progress = 0.0
var bomb_visual: MeshInstance3D
var bomb_label: Label3D

var hud_layer: CanvasLayer
var mode_label: Label
var objective_label: Label
var score_label: Label
var health_label: Label
var ammo_label: Label
var message_label: Label
var pause_panel: ColorRect
var shot_player: AudioStreamPlayer
var bot_shot_player: AudioStreamPlayer
var hit_player: AudioStreamPlayer
var message = ""
var message_timer = 0.0


func setup(mode: String, options: Dictionary) -> void:
	mode_id = mode if GameData.MODES.has(mode) else "tdm"
	selected_weapon = str(options.get("selected_weapon", "pistol"))
	owned_weapons = options.get("owned_weapons", ["pistol"])
	sensitivity_multiplier = float(options.get("sensitivity", 1.0))


func _ready() -> void:
	randomize()
	game_running = true
	current_weapon_id = GameData.ARMS_SEQUENCE[0] if mode_id == "arms" else selected_weapon
	if not GameData.WEAPONS.has(current_weapon_id):
		current_weapon_id = "pistol"

	_build_world()
	_build_player()
	_spawn_bots()
	_reset_weapon()
	_build_hud()
	_build_audio()

	if mode_id == "bomb":
		time_left = 90.0
		message = "Оранжевая зона слева впереди. Подойди к ней и нажми E"
	elif mode_id == "arms":
		time_left = 300.0
		message = "Гонка вооружения началась"
	else:
		time_left = 180.0
		message = "Командный бой начался"
	message_timer = 4.0
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	update_hud()


func _exit_tree() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


# ---------------------------------------------------------------------------
# Карта и игрок
# ---------------------------------------------------------------------------

func _build_world() -> void:
	world_root = Node3D.new()
	add_child(world_root)

	var world_environment = WorldEnvironment.new()
	var environment = Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color(0.025, 0.045, 0.075)
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color(0.55, 0.65, 0.80)
	environment.ambient_light_energy = 0.55
	world_environment.environment = environment
	world_root.add_child(world_environment)

	var sun = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-55, -35, 0)
	sun.light_color = Color(1.0, 0.90, 0.75)
	sun.light_energy = 1.1
	sun.shadow_enabled = true
	world_root.add_child(sun)

	# Пол и стены. Слои: игрок = 1, боты = 2, мир = 4.
	_add_box(world_root, Vector3(40, 0.2, 40), Vector3(0, -0.1, 0), Color(0.20, 0.25, 0.30))
	_add_box(world_root, Vector3(40, 4, 0.5), Vector3(0, 2, -20), Color(0.25, 0.30, 0.36))
	_add_box(world_root, Vector3(40, 4, 0.5), Vector3(0, 2, 20), Color(0.25, 0.30, 0.36))
	_add_box(world_root, Vector3(0.5, 4, 40), Vector3(-20, 2, 0), Color(0.25, 0.30, 0.36))
	_add_box(world_root, Vector3(0.5, 4, 40), Vector3(20, 2, 0), Color(0.25, 0.30, 0.36))

	# Укрытия делают стрельбу и перемещение интереснее.
	_add_box(world_root, Vector3(3, 1.5, 3), Vector3(-8, 0.75, 0), Color(0.38, 0.43, 0.47))
	_add_box(world_root, Vector3(3, 1.5, 3), Vector3(8, 0.75, 0), Color(0.38, 0.43, 0.47))
	_add_box(world_root, Vector3(4, 1.5, 2), Vector3(0, 0.75, -5), Color(0.33, 0.39, 0.45))
	_add_box(world_root, Vector3(2, 3, 2), Vector3(-12, 1.5, 8), Color(0.35, 0.40, 0.46))
	_add_box(world_root, Vector3(2, 3, 2), Vector3(12, 1.5, 8), Color(0.35, 0.40, 0.46))
	_add_box(world_root, Vector3(2, 2, 5), Vector3(12, 1, -7), Color(0.35, 0.40, 0.46))
	_add_box(world_root, Vector3(5, 1, 2), Vector3(-5, 0.5, -14), Color(0.35, 0.40, 0.46))

	# Оранжевая зона закладки.
	_add_box(world_root, Vector3(5, 0.04, 5), bomb_site_position + Vector3(0, 0.03, 0), Color(0.95, 0.43, 0.10), false)
	_add_label_3d("ЗОНА ЗАЛОЖЕНИЯ", bomb_site_position + Vector3(0, 2.4, 0), Color(1.0, 0.65, 0.25))
	_add_label_3d("СВОЙ СПАВН", Vector3(0, 1.8, 15), Color(0.35, 0.75, 0.95))


func _add_box(parent: Node3D, box_size: Vector3, pos: Vector3, color: Color, solid: bool = true) -> StaticBody3D:
	var body = StaticBody3D.new()
	body.position = pos
	body.collision_layer = 4 if solid else 0
	body.collision_mask = 0
	parent.add_child(body)

	var mesh_instance = MeshInstance3D.new()
	var mesh = BoxMesh.new()
	mesh.size = box_size
	mesh_instance.mesh = mesh
	var material = StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = 0.85
	mesh_instance.material_override = material
	body.add_child(mesh_instance)

	if solid:
		var shape = BoxShape3D.new()
		shape.size = box_size
		var collider = CollisionShape3D.new()
		collider.shape = shape
		body.add_child(collider)
	return body


func _add_label_3d(text: String, pos: Vector3, color: Color) -> void:
	var label = Label3D.new()
	label.text = text
	label.position = pos
	label.font_size = 48
	label.pixel_size = 0.005
	label.modulate = color
	label.outline_size = 8
	world_root.add_child(label)


func _build_player() -> void:
	player = CharacterBody3D.new()
	player.position = player_spawn
	player.collision_layer = 1
	player.collision_mask = 4
	add_child(player)

	var shape = CapsuleShape3D.new()
	shape.radius = 0.35
	shape.height = 1.8
	var collider = CollisionShape3D.new()
	collider.shape = shape
	collider.position = Vector3(0, 0.9, 0)
	player.add_child(collider)

	camera = Camera3D.new()
	camera.position = Vector3(0, 1.65, 0)
	camera.fov = 75.0
	camera.near = 0.05
	camera.current = true
	player.add_child(camera)

	weapon_model = MeshInstance3D.new()
	camera.add_child(weapon_model)
	_update_weapon_model()


func _spawn_bots() -> void:
	if mode_id != "arms":
		_spawn_bot(0, Vector3(-4, 0, 10))
		_spawn_bot(0, Vector3(4, 0, 10))
	_spawn_bot(1, Vector3(-8, 0, -12))
	_spawn_bot(1, Vector3(0, 0, -15))
	_spawn_bot(1, Vector3(8, 0, -12))


func _spawn_bot(team_id: int, spawn: Vector3) -> void:
	var bot = Bot.new()
	bot.setup(self, team_id, spawn)
	add_child(bot)
	bots.append(bot)


func _update_weapon_model() -> void:
	if not is_instance_valid(weapon_model):
		return
	var mesh = BoxMesh.new()
	mesh.size = Vector3(0.18, 0.18, 0.72) if current_weapon_id == "rifle" else Vector3(0.15, 0.15, 0.55)
	weapon_model.mesh = mesh
	var material = StandardMaterial3D.new()
	material.albedo_color = GameData.weapon_color(current_weapon_id)
	material.roughness = 0.45
	weapon_model.material_override = material
	weapon_model.position = Vector3(0.34, -0.28, -0.65)


# ---------------------------------------------------------------------------
# Ввод и движение
# ---------------------------------------------------------------------------

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var key_code = event.physical_keycode if event.physical_keycode != 0 else event.keycode
		match key_code:
			KEY_ESCAPE:
				_toggle_pause()
			KEY_R:
				_start_reload()
			KEY_E:
				_interact()
			KEY_1:
				_switch_weapon("pistol")
			KEY_2:
				_switch_weapon("smg")
			KEY_3:
				_switch_weapon("rifle")

	if event is InputEventMouseMotion and game_running and not paused and player_alive:
		var sensitivity = 0.0022 * sensitivity_multiplier
		player.rotation.y -= event.relative.x * sensitivity
		camera.rotation.x = clampf(camera.rotation.x - event.relative.y * sensitivity, -1.35, 1.35)


func _physics_process(delta: float) -> void:
	if not game_running or paused or not player_alive:
		return

	var input_x = int(Input.is_physical_key_pressed(KEY_D)) - int(Input.is_physical_key_pressed(KEY_A))
	var input_z = int(Input.is_physical_key_pressed(KEY_S)) - int(Input.is_physical_key_pressed(KEY_W))
	var direction = Vector3(input_x, 0, input_z)
	if direction.length() > 1.0:
		direction = direction.normalized()
	direction = player.transform.basis * direction

	var speed = 7.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 5.2
	player_velocity.x = direction.x * speed
	player_velocity.z = direction.z * speed
	if Input.is_physical_key_pressed(KEY_SPACE) and player.is_on_floor():
		player_velocity.y = 5.5
	elif player.is_on_floor() and player_velocity.y < 0.0:
		player_velocity.y = -0.5
	else:
		player_velocity.y -= 9.8 * delta
	player.velocity = player_velocity
	player.move_and_slide()
	player_velocity = player.velocity

	if input_lock <= 0.0 and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
		_player_shoot()


# ---------------------------------------------------------------------------
# Звук и оружие
# ---------------------------------------------------------------------------

func _build_audio() -> void:
	shot_player = AudioStreamPlayer.new()
	shot_player.stream = _make_sound(0.075, 150.0, 0.65)
	shot_player.volume_db = -7.0
	add_child(shot_player)

	bot_shot_player = AudioStreamPlayer.new()
	bot_shot_player.stream = _make_sound(0.065, 110.0, 0.55)
	bot_shot_player.volume_db = -13.0
	add_child(bot_shot_player)

	hit_player = AudioStreamPlayer.new()
	hit_player.stream = _make_sound(0.045, 650.0, 0.15)
	hit_player.volume_db = -10.0
	add_child(hit_player)


func _make_sound(duration: float, frequency: float, noise_amount: float) -> AudioStreamWAV:
	const SAMPLE_RATE = 22050
	var sample_count = int(SAMPLE_RATE * duration)
	var data = PackedByteArray()
	data.resize(sample_count * 2)
	for i in range(sample_count):
		var progress = float(i) / float(sample_count)
		var envelope = pow(1.0 - progress, 2.0)
		var wave = sin(float(i) * frequency * PI * 2.0 / SAMPLE_RATE) * 0.35
		var sample = (wave + randf_range(-1.0, 1.0) * noise_amount) * envelope
		var value = int(clampf(sample, -1.0, 1.0) * 32767.0)
		data.encode_s16(i * 2, value)
	var stream = AudioStreamWAV.new()
	stream.format = AudioStreamWAV.FORMAT_16_BITS
	stream.mix_rate = SAMPLE_RATE
	stream.stereo = false
	stream.data = data
	return stream


func _play_sound(sound_player: AudioStreamPlayer) -> void:
	if is_instance_valid(sound_player):
		sound_player.stop()
		sound_player.play()


func _reset_weapon() -> void:
	var data = GameData.WEAPONS[current_weapon_id]
	ammo_left = int(data["magazine"])
	reserve_ammo = int(data["reserve"])
	reloading = false
	reload_timer = 0.0
	shot_cooldown = 0.20
	_update_weapon_model()


func _switch_weapon(weapon_id: String) -> void:
	if not game_running or paused or not player_alive or mode_id == "arms":
		return
	if not owned_weapons.has(weapon_id) or not GameData.WEAPONS.has(weapon_id):
		return
	current_weapon_id = weapon_id
	_reset_weapon()
	show_message(GameData.WEAPONS[weapon_id]["name"], 1.5)
	update_hud()


func _start_reload() -> void:
	if not game_running or paused or not player_alive or reloading:
		return
	var data = GameData.WEAPONS[current_weapon_id]
	if ammo_left >= int(data["magazine"]) or reserve_ammo <= 0:
		return
	reloading = true
	reload_timer = 1.35
	show_message("Перезарядка...", 1.35)


func _finish_reload() -> void:
	var data = GameData.WEAPONS[current_weapon_id]
	var needed = int(data["magazine"]) - ammo_left
	var loaded = mini(needed, reserve_ammo)
	ammo_left += loaded
	reserve_ammo -= loaded
	reloading = false


func _player_shoot() -> void:
	if not game_running or paused or not player_alive or reloading or shot_cooldown > 0.0:
		return
	var data = GameData.WEAPONS[current_weapon_id]
	if ammo_left <= 0:
		_start_reload()
		return

	ammo_left -= 1
	shot_cooldown = float(data["rate"])
	_play_sound(shot_player)
	var spread = float(data["spread"])
	var direction = camera.global_transform.basis * Vector3(
		randf_range(-spread, spread),
		randf_range(-spread, spread),
		-1.0
	).normalized()
	var origin = camera.global_position
	var query = PhysicsRayQueryParameters3D.create(origin, origin + direction * 100.0, 6, [player.get_rid()])
	var hit = get_world_3d().direct_space_state.intersect_ray(query)
	if not hit.is_empty():
		var collider = hit.get("collider")
		if is_instance_valid(collider) and collider.has_method("take_damage") and collider.team != 0:
			_play_sound(hit_player)
			collider.take_damage(float(data["damage"]), player)
	update_hud()


func bot_fire(shooter, target) -> void:
	if not game_running or paused or not is_instance_valid(shooter) or not is_instance_valid(target):
		return
	_play_sound(bot_shot_player)
	if not (target is Node3D):
		return
	var origin = shooter.global_position + Vector3(0, 1.2, 0)
	var target_position = target.global_position + Vector3(0, 1.0, 0)
	var direction = (target_position - origin).normalized()
	direction += Vector3(randf_range(-0.025, 0.025), randf_range(-0.018, 0.018), randf_range(-0.025, 0.025))
	direction = direction.normalized()
	var query = PhysicsRayQueryParameters3D.create(origin, origin + direction * 45.0, 7, [shooter.get_rid()])
	var hit = get_world_3d().direct_space_state.intersect_ray(query)
	if hit.is_empty():
		return
	var collider = hit.get("collider")
	if collider != target:
		return
	if target == player:
		_damage_player(randf_range(7.0, 13.0), shooter)
	elif is_instance_valid(collider) and collider.has_method("take_damage"):
		collider.take_damage(randf_range(7.0, 13.0), shooter)


func has_line_of_sight(from: Vector3, to: Vector3, exclude, target) -> bool:
	var query = PhysicsRayQueryParameters3D.create(from, to, 7, [exclude.get_rid()])
	var hit = get_world_3d().direct_space_state.intersect_ray(query)
	if hit.is_empty():
		return true
	return hit.get("collider") == target


# ---------------------------------------------------------------------------
# Боты, урон и правила
# ---------------------------------------------------------------------------

func can_bots_act() -> bool:
	return game_running and not paused


func get_target_for_bot(bot):
	var candidates: Array = []
	if player_alive and bot.team != 0:
		candidates.append(player)
	for other in bots:
		if is_instance_valid(other) and other != bot and not other.dead and other.team != bot.team:
			candidates.append(other)
	if candidates.is_empty():
		return null

	var nearest = null
	var best_distance = INF
	for candidate in candidates:
		var distance = bot.global_position.distance_squared_to(candidate.global_position)
		if distance < best_distance:
			best_distance = distance
			nearest = candidate
	return nearest


func on_bot_killed(bot, attacker) -> void:
	if not game_running:
		return
	var killer_team = -1
	if attacker == player:
		killer_team = 0
		kills += 1
	elif is_instance_valid(attacker) and attacker is Node and attacker.get("team") != null:
		killer_team = int(attacker.get("team"))

	if mode_id == "tdm":
		if killer_team == 0:
			score_player += 1
		elif killer_team == 1:
			score_enemy += 1

	if mode_id == "arms" and attacker == player:
		if arms_stage >= GameData.ARMS_SEQUENCE.size() - 1:
			bot.respawn_timer = 999.0
			end_game(true)
			return
		arms_stage += 1
		current_weapon_id = GameData.ARMS_SEQUENCE[arms_stage]
		_reset_weapon()
		show_message("Новое оружие: %s" % GameData.WEAPONS[current_weapon_id]["name"], 3.0)
	elif attacker == player:
		show_message("Убийство!", 1.5)

	bot.respawn_timer = 8.0 if mode_id == "bomb" else 3.0
	if mode_id == "tdm":
		_check_tdm_score()
	update_hud()


func _damage_player(amount: float, attacker) -> void:
	if not player_alive or not game_running:
		return
	player_health = maxf(0.0, player_health - amount)
	if player_health <= 0.0:
		_on_player_killed(attacker)
	update_hud()


func _on_player_killed(attacker) -> void:
	if not player_alive:
		return
	player_alive = false
	player_health = 0.0
	deaths += 1
	player.collision_layer = 0
	if is_instance_valid(weapon_model):
		weapon_model.visible = false
	if mode_id == "tdm":
		score_enemy += 1
		_check_tdm_score()
		if not game_running:
			return
	if mode_id == "bomb":
		end_game(false)
		return
	player_dead_timer = 2.5
	show_message("Ты погиб. Возрождение через несколько секунд...", 2.5)


func _respawn_player() -> void:
	player_alive = true
	player_health = 100.0
	player.global_position = player_spawn
	player.rotation = Vector3.ZERO
	camera.rotation = Vector3.ZERO
	player.collision_layer = 1
	player_velocity = Vector3.ZERO
	if is_instance_valid(weapon_model):
		weapon_model.visible = true
	input_lock = 0.5
	show_message("Возрождение!", 1.5)


func _respawn_bot(bot) -> void:
	if game_running and is_instance_valid(bot) and bot.dead:
		bot.respawn()


func _check_tdm_score() -> void:
	if score_player >= 20:
		end_game(true)
	elif score_enemy >= 20:
		end_game(false)


func _time_expired() -> void:
	if mode_id == "tdm":
		if score_player > score_enemy:
			end_game(true)
		else:
			end_game(false)
	else:
		end_game(false)


# ---------------------------------------------------------------------------
# Бомба
# ---------------------------------------------------------------------------

func _interact() -> void:
	if mode_id != "bomb" or not game_running or paused or not player_alive:
		return
	var distance = Vector2(player.global_position.x - bomb_site_position.x, player.global_position.z - bomb_site_position.z).length()
	if not bomb_planted and distance < 3.5:
		bomb_planted = true
		bomb_timer = 45.0
		defuse_progress = 0.0
		_create_bomb_visual()
		show_message("Бомба заложена! Защищай зону 45 секунд.", 4.0)
	elif bomb_planted and distance < 3.5:
		show_message("Бомба уже заложена. Защищай зону!", 2.0)
	else:
		show_message("Подойди к оранжевой зоне закладки.", 2.0)


func _create_bomb_visual() -> void:
	bomb_visual = MeshInstance3D.new()
	var mesh = SphereMesh.new()
	mesh.radius = 0.35
	mesh.height = 0.7
	bomb_visual.mesh = mesh
	var material = StandardMaterial3D.new()
	material.albedo_color = Color(0.95, 0.12, 0.08)
	material.emission_enabled = true
	material.emission = Color(0.65, 0.02, 0.01)
	bomb_visual.material_override = material
	bomb_visual.position = bomb_site_position + Vector3(0, 0.4, 0)
	world_root.add_child(bomb_visual)

	bomb_label = Label3D.new()
	bomb_label.position = bomb_site_position + Vector3(0, 1.3, 0)
	bomb_label.font_size = 56
	bomb_label.pixel_size = 0.005
	bomb_label.modulate = Color(1.0, 0.25, 0.15)
	bomb_label.outline_size = 8
	world_root.add_child(bomb_label)


func _update_bomb(delta: float) -> void:
	if not bomb_planted:
		time_left -= delta
		if time_left <= 0.0:
			end_game(false)
		return

	bomb_timer -= delta
	if is_instance_valid(bomb_label):
		bomb_label.text = "БОМБА\n%d" % int(ceil(bomb_timer))
	if bomb_timer <= 0.0:
		end_game(true)
		return

	var defusing = false
	for bot in bots:
		if is_instance_valid(bot) and not bot.dead and bot.team == 1:
			var distance = Vector2(bot.global_position.x - bomb_site_position.x, bot.global_position.z - bomb_site_position.z).length()
			if distance < 2.4:
				defusing = true
	if defusing:
		defuse_progress += delta
		if defuse_progress >= 4.0:
			end_game(false)
	else:
		defuse_progress = maxf(0.0, defuse_progress - delta)


# ---------------------------------------------------------------------------
# Основной цикл
# ---------------------------------------------------------------------------

func _process(delta: float) -> void:
	if not game_running or paused:
		return

	input_lock = maxf(0.0, input_lock - delta)
	shot_cooldown = maxf(0.0, shot_cooldown - delta)
	if message_timer > 0.0:
		message_timer = maxf(0.0, message_timer - delta)

	if reloading:
		reload_timer -= delta
		if reload_timer <= 0.0:
			_finish_reload()

	if not player_alive:
		player_dead_timer -= delta
		if player_dead_timer <= 0.0 and mode_id != "bomb":
			_respawn_player()

	for bot in bots:
		if is_instance_valid(bot) and bot.dead:
			bot.respawn_timer -= delta
			if bot.respawn_timer <= 0.0:
				_respawn_bot(bot)

	if mode_id == "bomb":
		_update_bomb(delta)
	else:
		time_left -= delta
		if time_left <= 0.0:
			_time_expired()

	if game_running:
		update_hud()


func _toggle_pause() -> void:
	if not game_running:
		return
	paused = not paused
	if is_instance_valid(pause_panel):
		pause_panel.visible = paused
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if paused else Input.MOUSE_MODE_CAPTURED
	if not paused:
		input_lock = 0.20


func _request_exit() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	exit_requested.emit()


func end_game(won: bool) -> void:
	if not game_running:
		return
	game_running = false
	paused = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	var stats = {
		"kills": kills,
		"deaths": deaths,
		"score_player": score_player,
		"score_enemy": score_enemy
	}
	game_finished.emit(won, stats)


func show_message(text: String, duration: float = 2.0) -> void:
	message = text
	message_timer = duration


# ---------------------------------------------------------------------------
# Интерфейс в игре
# ---------------------------------------------------------------------------

func _build_hud() -> void:
	hud_layer = CanvasLayer.new()
	add_child(hud_layer)
	var hud = Control.new()
	hud.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud_layer.add_child(hud)

	_hud_panel(hud, Vector2(20, 18), Vector2(620, 92), Color(0.02, 0.04, 0.07, 0.72))
	mode_label = _hud_label(hud, "", Vector2(36, 28), Vector2(580, 30), 20, Color(0.35, 0.80, 0.95))
	objective_label = _hud_label(hud, "", Vector2(36, 62), Vector2(590, 42), 16, Color(0.85, 0.90, 1.0))

	score_label = _hud_label(hud, "", Vector2(700, 24), Vector2(550, 40), 23, Color.WHITE)
	score_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT

	_hud_panel(hud, Vector2(20, 614), Vector2(280, 86), Color(0.02, 0.04, 0.07, 0.72))
	health_label = _hud_label(hud, "", Vector2(38, 626), Vector2(240, 64), 21, Color(0.55, 0.95, 0.70))

	_hud_panel(hud, Vector2(970, 594), Vector2(290, 106), Color(0.02, 0.04, 0.07, 0.72))
	ammo_label = _hud_label(hud, "", Vector2(988, 608), Vector2(250, 78), 21, Color(0.90, 0.94, 1.0))
	ammo_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT

	message_label = _hud_label(hud, "", Vector2(280, 534), Vector2(720, 48), 20, Color(1.0, 0.82, 0.35))
	message_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	var crosshair = _hud_label(hud, "+", Vector2(626, 342), Vector2(28, 32), 28, Color.WHITE)
	crosshair.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hud_label(hud, "WASD  ·  Space прыжок  ·  LMB огонь  ·  R перезарядка  ·  Esc пауза", Vector2(300, 686), Vector2(680, 24), 14, Color(0.60, 0.68, 0.78)).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	pause_panel = ColorRect.new()
	pause_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	pause_panel.color = Color(0.01, 0.02, 0.04, 0.82)
	pause_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	pause_panel.visible = false
	hud.add_child(pause_panel)
	_hud_label(pause_panel, "ПАУЗА", Vector2(440, 160), Vector2(400, 70), 44, Color.WHITE).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hud_button(pause_panel, "Продолжить", Vector2(490, 300), Vector2(300, 58), _toggle_pause)
	_hud_button(pause_panel, "В главное меню", Vector2(490, 382), Vector2(300, 58), _request_exit)
	_hud_label(pause_panel, "Esc — продолжить", Vector2(490, 470), Vector2(300, 30), 17, Color(0.65, 0.72, 0.82)).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER


func _hud_panel(parent: Control, pos: Vector2, panel_size: Vector2, color: Color) -> void:
	var panel = ColorRect.new()
	panel.position = pos
	panel.size = panel_size
	panel.color = color
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(panel)


func _hud_label(parent: Control, text: String, pos: Vector2, box_size: Vector2, font_size: int, color: Color) -> Label:
	var label = Label.new()
	label.text = text
	label.position = pos
	label.size = box_size
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", color)
	parent.add_child(label)
	return label


func _hud_button(parent: Control, text: String, pos: Vector2, button_size: Vector2, callback: Callable) -> void:
	var button = Button.new()
	button.text = text
	button.position = pos
	button.size = button_size
	button.add_theme_font_size_override("font_size", 22)
	button.pressed.connect(callback)
	parent.add_child(button)


func update_hud() -> void:
	if not is_instance_valid(mode_label):
		return
	mode_label.text = GameData.MODES[mode_id]["name"]
	match mode_id:
		"bomb":
			if bomb_planted:
				objective_label.text = "Защити бомбу. Противники пытаются её разминировать."
				score_label.text = "ВЗРЫВ  %02d" % int(ceil(bomb_timer))
			else:
				objective_label.text = "Оранжевая зона слева впереди. Нажми E рядом с ней."
				score_label.text = "ЗАКЛАДКА  %02d" % int(ceil(time_left))
		"tdm":
			objective_label.text = "Синие — своя команда. Красные — противники. До 20 очков."
			score_label.text = "%d : %d   ·   %02d" % [score_player, score_enemy, int(ceil(time_left))]
		"arms":
			objective_label.text = "Каждое убийство даёт следующее оружие."
			score_label.text = "ЭТАП %d / %d" % [arms_stage + 1, GameData.ARMS_SEQUENCE.size()]

	if player_alive:
		health_label.text = "ЗДОРОВЬЕ\n%d" % int(ceil(player_health))
	else:
		health_label.text = "ВОССТАНОВЛЕНИЕ..."
	if reloading:
		ammo_label.text = "ПЕРЕЗАРЯДКА..."
	else:
		ammo_label.text = "%s\n%d / %d" % [GameData.WEAPONS[current_weapon_id]["short_name"], ammo_left, reserve_ammo]
	message_label.text = message if message_timer > 0.0 else ""
