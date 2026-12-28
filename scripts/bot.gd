extends CharacterBody3D

# Простой бот: выбирает ближайшую цель, идёт к ней и стреляет
# через ту же физическую карту, что и игрок.
var game
var team = 1
var health = 100.0
var dead = false
var respawn_timer = 0.0
var spawn_position = Vector3.ZERO
var move_speed = 3.1
var shot_cooldown = 0.0
var think_timer = 0.0
var avoidance_timer = 0.0
var avoidance_sign = 1.0
var target = null


func setup(game_ref, team_id: int, spawn: Vector3) -> void:
	game = game_ref
	team = team_id
	spawn_position = spawn
	position = spawn


func _ready() -> void:
	collision_layer = 2
	collision_mask = 4
	set_meta("team", team)

	var shape = CapsuleShape3D.new()
	shape.radius = 0.35
	shape.height = 1.8
	var collider = CollisionShape3D.new()
	collider.shape = shape
	collider.position = Vector3(0, 0.9, 0)
	add_child(collider)
	_make_visual()


func _make_visual() -> void:
	var material = StandardMaterial3D.new()
	material.albedo_color = Color(0.25, 0.65, 0.95) if team == 0 else Color(0.95, 0.30, 0.25)
	material.roughness = 0.75

	var body = MeshInstance3D.new()
	var body_mesh = CylinderMesh.new()
	body_mesh.top_radius = 0.32
	body_mesh.bottom_radius = 0.38
	body_mesh.height = 1.15
	body.mesh = body_mesh
	body.material_override = material
	body.position = Vector3(0, 0.72, 0)
	add_child(body)

	var head = MeshInstance3D.new()
	var head_mesh = SphereMesh.new()
	head_mesh.radius = 0.24
	head_mesh.height = 0.48
	head.mesh = head_mesh
	head.material_override = material
	head.position = Vector3(0, 1.52, 0)
	add_child(head)

	var gun_material = StandardMaterial3D.new()
	gun_material.albedo_color = Color(0.08, 0.09, 0.12)
	var gun = MeshInstance3D.new()
	var gun_mesh = BoxMesh.new()
	gun_mesh.size = Vector3(0.16, 0.16, 0.65)
	gun.mesh = gun_mesh
	gun.material_override = gun_material
	gun.position = Vector3(0.34, 1.0, -0.36)
	add_child(gun)


func _physics_process(delta: float) -> void:
	if dead or not is_instance_valid(game) or not game.can_bots_act():
		return

	shot_cooldown = maxf(0.0, shot_cooldown - delta)
	avoidance_timer = maxf(0.0, avoidance_timer - delta)
	think_timer -= delta
	if think_timer <= 0.0 or not is_instance_valid(target):
		target = game.get_target_for_bot(self)
		think_timer = randf_range(0.25, 0.50)

	if not is_instance_valid(target) or not (target is Node3D):
		velocity = Vector3.ZERO
		return

	var target_position: Vector3 = target.global_position
	var target_distance = _flat_distance(target_position)
	var move_position = target_position
	var site_distance = 9999.0

	# В режиме бомбы противники после закладки стараются подойти
	# к зоне и начать разминирование.
	if game.mode_id == "bomb" and game.bomb_planted and team == 1:
		move_position = game.bomb_site_position
		site_distance = _flat_distance(move_position)

	var look_direction = target_position - global_position
	look_direction.y = 0.0
	if look_direction.length() > 0.1:
		rotation.y = atan2(-look_direction.x, -look_direction.z)

	var move_direction = move_position - global_position
	move_direction.y = 0.0
	var move_distance = move_direction.length()
	var should_stop_for_defuse = site_distance < 2.2
	if move_distance > 6.0 and not should_stop_for_defuse:
		move_direction = move_direction.normalized()
		if avoidance_timer > 0.0:
			var side_direction = Vector3(-move_direction.z, 0, move_direction.x) * avoidance_sign
			velocity.x = side_direction.x * move_speed
			velocity.z = side_direction.z * move_speed
		else:
			velocity.x = move_direction.x * move_speed
			velocity.z = move_direction.z * move_speed
	else:
		velocity.x = 0.0
		velocity.z = 0.0

	if is_on_floor() and velocity.y < 0.0:
		velocity.y = -0.5
	else:
		velocity.y -= 9.8 * delta
	move_and_slide()
	if is_on_wall() and avoidance_timer <= 0.0 and move_distance > 6.0 and not should_stop_for_defuse:
		avoidance_timer = 0.65
		avoidance_sign *= -1.0

	var can_shoot = target_distance < 24.0 and shot_cooldown <= 0.0 and not should_stop_for_defuse
	if can_shoot and game.has_line_of_sight(
		global_position + Vector3(0, 1.2, 0),
		target_position + Vector3(0, 1.0, 0),
		self,
		target
	):
		game.bot_fire(self, target)
		shot_cooldown = randf_range(0.65, 1.10)


func _flat_distance(point: Vector3) -> float:
	return Vector2(global_position.x - point.x, global_position.z - point.z).length()


func take_damage(amount: float, attacker) -> void:
	if dead:
		return
	health -= amount
	if health <= 0.0:
		health = 0.0
		dead = true
		visible = false
		collision_layer = 0
		collision_mask = 0
		velocity = Vector3.ZERO
		game.on_bot_killed(self, attacker)


func respawn() -> void:
	dead = false
	health = 100.0
	visible = true
	collision_layer = 2
	collision_mask = 4
	global_position = spawn_position + Vector3(randf_range(-1.5, 1.5), 0, randf_range(-1.5, 1.5))
	velocity = Vector3.ZERO
	target = null
	think_timer = 0.0
	avoidance_timer = 0.0
	shot_cooldown = randf_range(0.2, 0.8)
